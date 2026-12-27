"""python3 -m unittest (serve il pacchetto websockets, non serve hardware)."""
import asyncio
import json
import unittest
from unittest import mock

import pianpiano_leds as p


class Quiet(p.SimulatedStrip):
    def show(self, frame):
        self.last = dict(frame)


class Messages(unittest.TestCase):
    def setUp(self):
        self.strip = Quiet(144)
        self.server = p.Server(self.strip, 3000)

    def send(self, **m):
        return self.server.handle(json.dumps(m))

    def test_accende_e_spegne(self):
        self.send(type="frame", leds=[[5, 0, 10, 200], [500, 1, 1, 1]])
        self.assertEqual(self.strip.last, {5: (0, 10, 200)})
        self.send(type="frame", leds=[])
        self.assertEqual(self.strip.last, {})

    def test_rifiuta_messaggi_sbagliati(self):
        for text in ("x", "[]", '{"type":"boh"}', '{"type":"frame"}', '{"type":"frame","leds":[[1,2,3]]}',
                     '{"type":"frame","leds":[[1,2,3,256]]}', '{"type":"config","count":0}', '{"type":"config","count":true}'):
            with self.subTest(text), self.assertRaises(p.ProtocolError):
                self.server.handle(text)

    def test_limita_il_consumo(self):
        self.send(type="frame", leds=[[i, 255, 255, 255] for i in range(144)])
        total = sum(sum(c) for c in self.strip.last.values()) / 255 * p.MA_PER_CHANNEL + 144
        self.assertLessEqual(total, 3000)
        self.assertGreater(total, 2800)

    def test_ridurre_i_led_spegne_gli_ultimi(self):
        self.send(type="frame", leds=[[2, 9, 9, 9], [100, 9, 9, 9]])
        self.assertEqual(self.send(type="config", count=50), {"type": "ready", "count": 50})
        self.assertEqual(self.strip.last, {2: (9, 9, 9)})


class Connection(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import websockets

        self.ws = websockets
        self.strip = Quiet(144)
        self.running = await websockets.serve(p.Server(self.strip, 3000).session, "127.0.0.1", 0)
        self.url = "ws://127.0.0.1:%d" % self.running.sockets[0].getsockname()[1]

    async def asyncTearDown(self):
        self.running.close()
        await self.running.wait_closed()

    async def until(self, expected):
        for _ in range(100):
            if self.strip.last == expected:
                return
            await asyncio.sleep(0.02)
        self.fail(f"attesi {expected}, ultimo stato {self.strip.last}")

    async def test_spegne_quando_l_app_si_scollega(self):
        async with self.ws.connect(self.url) as c:
            await c.send('{"type":"frame","leds":[[3,1,2,3]]}')
            await self.until({3: (1, 2, 3)})
        await self.until({})

    async def test_spegne_se_l_app_tace(self):
        with mock.patch.object(p, "SILENCE_SECONDS", 0.2):
            async with self.ws.connect(self.url) as c:
                await c.send('{"type":"frame","leds":[[3,1,2,3]]}')
                await self.until({3: (1, 2, 3)})
                await self.until({})

    async def test_errore_senza_cadere_e_comanda_l_ultima_scheda(self):
        async with self.ws.connect(self.url) as a, self.ws.connect(self.url) as b:
            await b.send("rotto")
            self.assertEqual(json.loads(await b.recv())["type"], "error")
            await a.send('{"type":"frame","leds":[[1,9,9,9]]}')
            await b.send('{"type":"frame","leds":[[2,9,9,9]]}')
            await self.until({2: (9, 9, 9)})
            await a.close()
            await asyncio.sleep(0.1)
            self.assertEqual(self.strip.last, {2: (9, 9, 9)})


class Access(unittest.IsolatedAsyncioTestCase):
    """Chi può comandare la striscia: codice condiviso e pagine autorizzate."""

    async def start(self, **kwargs):
        import websockets

        self.ws = websockets
        self.strip = Quiet(144)
        self.running = await websockets.serve(p.Server(self.strip, 3000, **kwargs).session, "127.0.0.1", 0)
        self.addAsyncCleanup(self.stop)
        return "ws://127.0.0.1:%d" % self.running.sockets[0].getsockname()[1]

    async def stop(self):
        self.running.close()
        await self.running.wait_closed()

    async def until(self, expected):
        for _ in range(100):
            if self.strip.last == expected:
                return
            await asyncio.sleep(0.02)
        self.fail(f"attesi {expected}, ultimo stato {self.strip.last}")

    def test_origini(self):
        self.assertTrue(p.origin_allowed(None))
        for ok in ("http://localhost:5173", "http://127.0.0.1:4173", "http://[::1]:5173", "https://pianpiano.localhost"):
            self.assertTrue(p.origin_allowed(ok), ok)
        for no in ("https://esempio.it", "http://localhost.esempio.it", "http://192.168.1.20:5173", "null", ""):
            self.assertFalse(p.origin_allowed(no), no)
        self.assertTrue(p.origin_allowed("http://192.168.1.20:5173", ["http://192.168.1.20:5173"]))
        online = p.origins_from(" https://nome.github.io/  altro ")
        self.assertEqual(online, ["https://nome.github.io"])
        self.assertTrue(p.origin_allowed("https://nome.github.io", online))
        self.assertFalse(p.origin_allowed("https://nome.github.io.esempio.it", online))

    async def test_una_pagina_estranea_viene_rifiutata(self):
        url = await self.start()
        async with self.ws.connect(url, origin="https://esempio.it") as c:
            self.assertEqual(json.loads(await c.recv())["reason"], "origin")
            await c.wait_closed()
        self.assertEqual(self.strip.last, {})

    async def test_la_pagina_di_casa_passa(self):
        url = await self.start()
        async with self.ws.connect(url, origin="http://localhost:5173") as c:
            await c.send('{"type":"frame","leds":[[3,1,2,3]]}')
            await self.until({3: (1, 2, 3)})

    async def test_senza_codice_non_si_accende_nulla(self):
        url = await self.start(code="4721")
        with mock.patch.object(p, "WRONG_CODE_DELAY", 0.01):
            async with self.ws.connect(url) as c:
                await c.send('{"type":"frame","leds":[[3,1,2,3]]}')
                self.assertEqual(json.loads(await c.recv())["reason"], "code")
                await c.wait_closed()
            async with self.ws.connect(url) as c:
                await c.send('{"type":"config","count":144,"code":"0000"}')
                self.assertEqual(json.loads(await c.recv())["reason"], "code")
                await c.wait_closed()
        self.assertEqual(self.strip.last, {})

    async def test_con_il_codice_giusto_funziona(self):
        url = await self.start(code="4721")
        async with self.ws.connect(url) as c:
            await c.send('{"type":"config","count":144,"code":"4721"}')
            self.assertEqual(json.loads(await c.recv()), {"type": "ready", "count": 144})
            await c.send('{"type":"frame","leds":[[3,1,2,3]]}')
            await self.until({3: (1, 2, 3)})

    async def test_chi_non_ha_il_codice_non_toglie_la_striscia_all_app(self):
        url = await self.start(code="4721")
        with mock.patch.object(p, "WRONG_CODE_DELAY", 0.01):
            async with self.ws.connect(url) as app:
                await app.send('{"type":"config","count":144,"code":"4721"}')
                await app.recv()
                async with self.ws.connect(url) as other:
                    await other.send('{"type":"frame","leds":[[9,9,9,9]]}')
                    await other.recv()
                await app.send('{"type":"frame","leds":[[3,1,2,3]]}')
                await self.until({3: (1, 2, 3)})


if __name__ == "__main__":
    unittest.main()
