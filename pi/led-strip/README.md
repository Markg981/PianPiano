# Striscia LED per PianPiano

Il computer con PianPiano legge la tastiera; il Raspberry accende solo le luci.

```
Tastiera ──USB──► computer con PianPiano ──Wi-Fi──► Raspberry Pi ──► striscia WS2812B
```

> **Stato:** provato solo in simulazione. Nessuna prova con un Raspberry o una striscia veri.

## Materiale

- Raspberry Pi Zero 2 WH con microSD e il suo alimentatore
- WS2812B 5 V, 144 LED/m, 1 m, IP30
- Alimentatore 5 V da 4 A o più, solo per la striscia
- Traslatore di livello 74AHCT125, resistenza da 330–470 Ω, condensatore da 1000 µF (almeno 6,3 V)

## Collegamenti

**Tutto scollegato dalla corrente. Controlla due volte + e −: invertirli brucia i LED.**

| Da | A |
| --- | --- |
| Alimentatore +5 V | striscia 5V e 74AHCT125 piedino 14 |
| Alimentatore GND | striscia GND, 74AHCT125 piedino 7 e Raspberry pin 6 |
| Raspberry pin 12 (GPIO18) | 74AHCT125 piedino 2 (1A) |
| 74AHCT125 piedino 1 (1OE) | GND |
| 74AHCT125 piedino 3 (1Y) | resistenza, poi DIN della striscia |
| Condensatore | tra +5 V e GND vicino alla striscia, rispettando la polarità |

- Collega il lato **DIN**, quello da cui partono le frecce.
- **Non** collegare il +5 V dell'alimentatore al Raspberry, che ha il suo.
- Isola i fili liberi e chiudi tutto in una scatola, soprattutto se la usano bambini.
- Il servizio limita la striscia a circa 3 A. Con un alimentatore più piccolo abbassa `--max-ma`.

## Installazione

1. Con Raspberry Pi Imager scrivi **Raspberry Pi OS Lite (64-bit)**. Nelle opzioni imposta nome `pianpiano`,
   utente, Wi-Fi e SSH. Lo Zero 2 usa solo reti a 2,4 GHz.
2. Dal computer, nella cartella `pi`: `scp -r led-strip UTENTE@pianpiano.local:`
3. `ssh UTENTE@pianpiano.local`, poi `cd led-strip && sudo bash install.sh` e, se richiesto, `sudo reboot`
4. Prova le luci:
   ```
   sudo systemctl stop pianpiano-leds
   sudo /opt/pianpiano-leds/venv/bin/python /opt/pianpiano-leds/pianpiano_leds.py --test
   sudo systemctl start pianpiano-leds
   ```
5. In PianPiano: Impostazioni → Striscia LED → «Usa la striscia LED», scrivi l'indirizzo e il **codice** che
   l'installazione ha mostrato alla fine, «Collega», poi allinea i due tasti estremi.

## Se qualcosa non va

- **«Non collegata»**: prova l'indirizzo IP al posto di `pianpiano.local`. Registro: `journalctl -u pianpiano-leds -f`
- **Luci casuali o tremolanti**: manca la massa in comune, oppure l'audio interno è attivo (riavvia dopo l'installazione).
- **Colori scambiati**: la striscia non è GRB; cambia `WS2811_STRIP_GRB` in `pianpiano_leds.py`.
- **Si accende il lato sbagliato**: usa «La striscia parte da destra: inverti» in PianPiano.
- **«Il Raspberry non accetta il codice»**: rileggilo con `sudo cat /etc/pianpiano-leds.env`.

## Chi può comandare la striscia

- **Il codice.** L'installazione crea un codice di sei cifre in `/etc/pianpiano-leds.env` e lo mostra alla fine.
  L'app lo presenta a ogni collegamento; chi non lo conosce viene scollegato e non può nemmeno togliere la
  striscia all'app. Per cambiarlo: `sudo nano /etc/pianpiano-leds.env`, poi `sudo systemctl restart pianpiano-leds`.
  A mano si passa con `--code` o con la variabile `PIANPIANO_LEDS_CODE`.
- **Le pagine web.** Si collegano solo le pagine aperte da `localhost`, cioè l'app sul computer di casa: un sito
  qualunque aperto nel browser non può accendere i LED. Per usare la versione online dell'app autorizza il suo
  sito: `sudo bash install.sh https://nome.github.io` (oppure `--allow-origin URL` a mano). Il codice serve comunque.
- Il traffico non è cifrato e il codice protegge solo delle luci: resta un servizio da rete di casa, da non
  esporre su internet.

## Prova senza Raspberry

```
pip install websockets
python pianpiano_leds.py --simulate
```

In PianPiano scrivi `localhost` come indirizzo e lascia vuoto il codice. Test: `python -m unittest`.
