#!/usr/bin/env python3
"""Accende la striscia LED di PianPiano su un Raspberry Pi.

Riceve dall'app, via WebSocket, quali LED accendere e con quale colore. Non conosce note né
brani: se il collegamento cade o l'app tace, spegne tutto.

    sudo python3 pianpiano_leds.py               striscia WS2812B sul GPIO18 (pin 12)
    python3 pianpiano_leds.py --simulate         nessun hardware: stampa i LED accesi
    sudo python3 pianpiano_leds.py --test        scorre rosso, verde e blu, poi esce
    sudo python3 pianpiano_leds.py --code 4721   accetta solo l'app che conosce questo codice

Chi può comandare la striscia: le pagine aperte da localhost (l'app sul computer di casa) e i
programmi senza pagina web; con --code serve anche il codice, da scrivere nelle impostazioni
dell'app. Le altre pagine web vengono rifiutate, a meno di elencarle con --allow-origin.
"""
import argparse
import asyncio
import hmac
import json
import logging
import os
import signal
import time
from urllib.parse import urlsplit

DEFAULT_PORT = 8765
MAX_LEDS = 300
MAX_MESSAGE = 32 * 1024
#: Senza messaggi per questo tempo (l'app manda un ping ogni 2 s) la striscia si spegne.
SILENCE_SECONDS = 6
#: Consumo tipico di un WS2812B: 20 mA per colore al massimo, circa 1 mA da spento.
MA_PER_CHANNEL = 20
MA_IDLE = 1
#: Dopo un codice sbagliato si aspetta prima di rispondere: provarli tutti diventa lunghissimo.
WRONG_CODE_DELAY = 1.5
LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1")

log = logging.getLogger("pianpiano-leds")


class ProtocolError(ValueError):
    """Messaggio non valido: va segnalato all'app, non deve fermare il servizio."""


def origin_allowed(origin, extra=()):
    """Decide se una pagina web può collegarsi, guardando l'intestazione Origin.

    Senza Origin non è un browser (uno script, i test): passa, e a proteggere resta il codice.
    Le pagine aperte da localhost sono l'app sul computer di casa. Tutto il resto va elencato.
    """
    if origin is None:
        return True
    if origin in extra:
        return True
    try:
        host = urlsplit(origin).hostname
    except ValueError:
        return False
    return host in LOCAL_HOSTS or (host or "").endswith(".localhost")


def origins_from(text):
    """Pagine autorizzate dall'installazione: indirizzi separati da spazi, senza barra finale."""
    return [o.rstrip("/") for o in text.split() if o.startswith(("https://", "http://"))]


def origin_of(socket):
    """L'intestazione Origin della richiesta, con le versioni vecchie e nuove di websockets."""
    request = getattr(socket, "request", None)
    headers = getattr(request, "headers", None) or getattr(socket, "request_headers", None)
    return headers.get("Origin") if headers is not None else None


def parse_frame(message, count):
    """Restituisce {indice: (r, g, b)} oppure solleva ProtocolError."""
    leds = message.get("leds")
    if not isinstance(leds, list) or len(leds) > MAX_LEDS:
        raise ProtocolError("elenco dei LED mancante o troppo lungo")
    frame = {}
    for item in leds:
        if (
            not isinstance(item, list)
            or len(item) != 4
            or not all(isinstance(v, int) and not isinstance(v, bool) for v in item)
        ):
            raise ProtocolError("ogni LED deve essere [indice, r, g, b]")
        index, *color = item
        if not all(0 <= c <= 255 for c in color):
            raise ProtocolError("i colori vanno da 0 a 255")
        if 0 <= index < count:
            frame[index] = tuple(color)
    return frame


def limit_power(frame, count, max_ma):
    """Riduce la luminosità in proporzione se il consumo stimato supera il limite."""
    budget = max_ma - count * MA_IDLE
    needed = sum(sum(c) for c in frame.values()) / 255 * MA_PER_CHANNEL
    if needed <= budget:
        return frame
    scale = max(0.0, budget / needed)
    return {i: tuple(int(v * scale) for v in c) for i, c in frame.items()}


class SimulatedStrip:
    def __init__(self, count):
        self.count = count
        self.last = {}

    def show(self, frame):
        self.last = dict(frame)
        print("LED:", " ".join(f"{i}=#{r:02x}{g:02x}{b:02x}" for i, (r, g, b) in sorted(frame.items())) or "spenti", flush=True)


class Ws2812Strip:
    def __init__(self, count, gpio):
        from rpi_ws281x import PixelStrip, ws

        self.count = count
        # Si crea sempre alla lunghezza massima: cambiare numero di LED non richiede un riavvio.
        self._strip = PixelStrip(MAX_LEDS, gpio, 800000, 10, False, 255, 0, ws.WS2811_STRIP_GRB)
        self._strip.begin()

    def show(self, frame):
        for i in range(MAX_LEDS):
            r, g, b = frame.get(i, (0, 0, 0))
            self._strip.setPixelColorRGB(i, r, g, b)
        self._strip.show()


class Server:
    def __init__(self, strip, max_ma, code=None, origins=()):
        self.strip = strip
        self.max_ma = max_ma
        #: Codice condiviso con l'app; None = nessun codice richiesto.
        self.code = code or None
        self.origins = tuple(origins)
        self.owner = None
        self.frame = {}

    def knows_code(self, text):
        """True se il messaggio porta il codice giusto (o se non ne serve nessuno)."""
        if self.code is None:
            return True
        try:
            given = json.loads(text).get("code")
        except (TypeError, ValueError, AttributeError):
            return False
        return isinstance(given, str) and hmac.compare_digest(given.encode(), self.code.encode())

    def apply(self, frame):
        frame = limit_power(frame, self.strip.count, self.max_ma)
        if frame != self.frame:
            self.frame = frame
            self.strip.show(frame)

    def handle(self, text):
        """Elabora un messaggio; restituisce la risposta da inviare, se serve."""
        try:
            message = json.loads(text)
        except (TypeError, ValueError):
            raise ProtocolError("il messaggio non è JSON") from None
        if not isinstance(message, dict):
            raise ProtocolError("il messaggio deve essere un oggetto")
        kind = message.get("type")
        if kind == "frame":
            self.apply(parse_frame(message, self.strip.count))
            return None
        if kind == "config":
            count = message.get("count")
            if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= MAX_LEDS:
                raise ProtocolError(f"il numero di LED va da 1 a {MAX_LEDS}")
            self.strip.count = count
            self.apply({i: c for i, c in self.frame.items() if i < count})
            return {"type": "ready", "count": count}
        if kind == "ping":
            return {"type": "pong"}
        raise ProtocolError("tipo di messaggio sconosciuto")

    async def session(self, socket, *_):
        from websockets.exceptions import ConnectionClosed

        if not origin_allowed(origin_of(socket), self.origins):
            log.warning("rifiutata una pagina non autorizzata: %s", origin_of(socket))
            await socket.send(json.dumps({"type": "error", "reason": "origin", "message": "questa pagina non può comandare la striscia"}))
            await socket.close()
            return
        # Senza codice comanda subito; con il codice solo dopo averlo presentato.
        trusted = self.code is None
        if trusted:
            # Comanda l'ultima scheda aperta: le precedenti restano collegate ma vengono ignorate.
            self.owner = socket
            log.info("app collegata")
        try:
            while True:
                try:
                    text = await asyncio.wait_for(socket.recv(), SILENCE_SECONDS)
                except asyncio.TimeoutError:
                    if self.owner is socket:
                        self.apply({})
                    continue
                if not trusted:
                    if not self.knows_code(text):
                        log.warning("codice mancante o sbagliato: collegamento chiuso")
                        await asyncio.sleep(WRONG_CODE_DELAY)
                        await socket.send(json.dumps({"type": "error", "reason": "code", "message": "codice mancante o sbagliato"}))
                        await socket.close()
                        return
                    trusted = True
                    self.owner = socket
                    log.info("app collegata")
                if self.owner is not socket:
                    continue
                try:
                    reply = self.handle(text)
                except ProtocolError as err:
                    reply = {"type": "error", "message": str(err)}
                if reply:
                    await socket.send(json.dumps(reply))
        except ConnectionClosed:
            pass
        finally:
            if self.owner is socket:
                self.owner = None
                self.apply({})
                log.info("app scollegata: striscia spenta")


async def serve(server, host, port):
    import websockets

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:  # Windows
            pass
    async with websockets.serve(server.session, host, port, max_size=MAX_MESSAGE):
        log.info("in ascolto sulla porta %d", port)
        await stop.wait()
    server.strip.show({})


def self_test(strip):
    for color in ((60, 0, 0), (0, 60, 0), (0, 0, 60)):
        for i in range(strip.count):
            strip.show({i: color})
            time.sleep(0.012)
    strip.show({})


def main():
    p = argparse.ArgumentParser(description="Striscia LED per PianPiano")
    p.add_argument("--host", default="0.0.0.0")
    p.add_argument("--port", type=int, default=DEFAULT_PORT)
    p.add_argument("--count", type=int, default=144, help="numero di LED (poi lo comunica l'app)")
    p.add_argument("--gpio", type=int, default=18)
    p.add_argument("--max-ma", type=int, default=3000, help="consumo massimo della striscia in mA")
    p.add_argument("--simulate", action="store_true")
    p.add_argument("--test", action="store_true")
    p.add_argument("--code", default=os.environ.get("PIANPIANO_LEDS_CODE"), help="codice che l'app deve presentare (anche dalla variabile PIANPIANO_LEDS_CODE)")
    p.add_argument("--allow-origin", action="append", default=origins_from(os.environ.get("PIANPIANO_LEDS_ORIGINS", "")), metavar="URL", help="pagina web autorizzata oltre a quelle aperte da localhost (ripetibile)")
    args = p.parse_args()
    if not 1 <= args.count <= MAX_LEDS:
        p.error(f"--count va da 1 a {MAX_LEDS}")
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    strip = SimulatedStrip(args.count) if args.simulate else Ws2812Strip(args.count, args.gpio)
    if args.test:
        self_test(strip)
        return
    strip.show({})
    if args.code:
        log.info("codice richiesto: l'app deve averlo nelle impostazioni della striscia")
    else:
        log.info("nessun codice: accetto l'app da localhost e i programmi della rete di casa")
    asyncio.run(serve(Server(strip, args.max_ma, args.code, args.allow_origin), args.host, args.port))


if __name__ == "__main__":
    main()
