"""python -m unittest nella cartella audio (con l'ambiente creato da `npm run audio`)."""
import io
import json
import threading
import time
import unittest
import urllib.error
import urllib.request
import wave
from http.server import ThreadingHTTPServer

import numpy as np

import pipeline as p
import server as s


def wav(y, rate=22050):
    out = io.BytesIO()
    with wave.open(out, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(rate)
        f.writeframes((np.clip(y, -1, 1) * 32000).astype("<i2").tobytes())
    return out.getvalue()


class Decode(unittest.TestCase):
    def test_legge_e_converte(self):
        y = p.decode(wav(np.sin(np.arange(44100) * 0.05) * 0.2))
        self.assertEqual(y.shape[1], 2)
        self.assertAlmostEqual(len(y) / p.RATE, 2, delta=0.05)
        self.assertAlmostEqual(float(np.abs(y).max()), 0.95, delta=0.01)

    def test_errori_leggibili(self):
        for data in (b"non sono audio", wav(np.zeros(44100)), wav(np.ones(100))):
            with self.assertRaises(p.AudioError):
                p.decode(data)


class Pieces(unittest.TestCase):
    def test_finestre_senza_buchi(self):
        for n in (10, 100, 101, 105, 1234):
            w = list(p.chunks(n, 50, 5))
            self.assertEqual(w[0][2], 0)
            self.assertEqual(w[-1][3], n)
            for a, b in zip(w, w[1:]):
                self.assertEqual(a[3], b[2])

    def test_metro(self):
        self.assertEqual(p.meter([1, 0, 0] * 8)[:2], (3, 0))
        self.assertEqual(p.meter([0, 0, 1, 0] * 8)[:2], (4, 2))

    def test_battiti_coprono_il_brano(self):
        env = np.zeros(2000)
        env[60::50] = 1
        b = p.track_beats(env, 100, 20)
        self.assertLessEqual(b[0], 0.05)
        self.assertGreaterEqual(b[-1], 20)
        self.assertAlmostEqual(float(np.median(np.diff(b))) % 0.5, 0, delta=0.02)

    def test_una_nota_per_volta(self):
        line = p.single_line([[0, 1, 60, 0.9], [0, 1, 72, 0.3], [1, 2, 62, 0.8]])
        self.assertEqual([n[2] for n in line], [60, 62])


class Service(unittest.TestCase):
    def setUp(self):
        self.gate = threading.Event()

        def fake(data, mode, report):
            report("Metà", 0.5)
            self.gate.wait(5)
            report("Fine", 1)
            if data == b"rotto":
                raise p.AudioError("messaggio chiaro")
            return {"mode": mode, "size": len(data)}

        self.http = ThreadingHTTPServer(("127.0.0.1", 0), s.make_handler(s.Jobs(fake)))
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.http.server_port}"

    def tearDown(self):
        self.gate.set()
        self.http.shutdown()
        self.http.server_close()

    def call(self, method, path, data=None, **headers):
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read() or b"null")
        except urllib.error.HTTPError as err:
            with err:
                return err.code, json.loads(err.read() or b"null")

    def finish(self, job):
        self.gate.set()
        for _ in range(100):
            _, view = self.call("GET", f"/jobs/{job}")
            if view["state"] != "running":
                return view
            time.sleep(0.02)
        self.fail("mai finito")

    def test_analisi_completa_e_una_alla_volta(self):
        status, body = self.call("POST", "/jobs?mode=song", b"123")
        self.assertEqual(status, 202)
        self.assertEqual(self.call("POST", "/jobs?mode=song", b"123")[0], 409)
        self.assertEqual(self.finish(body["id"])["result"], {"mode": "song", "size": 3})

    def test_errore_e_annullamento(self):
        _, body = self.call("POST", "/jobs?mode=piano", b"rotto")
        self.assertEqual(self.finish(body["id"])["message"], "messaggio chiaro")
        self.gate.clear()
        _, body = self.call("POST", "/jobs?mode=piano", b"ok")
        self.call("DELETE", f"/jobs/{body['id']}")
        self.assertEqual(self.finish(body["id"])["state"], "cancelled")

    def test_rifiuta_siti_esterni_e_richieste_sbagliate(self):
        self.assertEqual(self.call("GET", "/health", Origin="https://esempio.it")[0], 403)
        self.assertEqual(self.call("GET", "/health", Host="esempio.it")[0], 403)
        self.assertEqual(self.call("GET", "/health", Origin="http://localhost:5173")[0], 200)
        self.assertEqual(self.call("POST", "/jobs?mode=altro", b"1")[0], 400)


if __name__ == "__main__":
    unittest.main()
