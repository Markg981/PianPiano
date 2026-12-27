#!/usr/bin/env python3
"""Servizio locale che trasforma l'audio in note per PianPiano. Si avvia con `npm run audio`.

Ascolta solo su questo computer (127.0.0.1) e risponde solo a pagine aperte da localhost.

    GET    /health            stato del servizio
    POST   /jobs?mode=piano   corpo = file audio; risponde {"id": …}
    GET    /jobs/<id>         {"state": running|done|error|cancelled, "step", "progress", "result", "message"}
    DELETE /jobs/<id>         annulla
"""
import json
import re
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = 8766
MAX_BYTES = 200 * 1024 * 1024
LOCAL_ORIGIN = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")
LOCAL_HOST = re.compile(r"^(localhost|127\.0\.0\.1)(:\d+)?$")


class Jobs:
    """Un'analisi alla volta: usa tutto il processore."""

    def __init__(self, analyse):
        self.analyse = analyse
        self.lock = threading.Lock()
        self.jobs = {}

    def start(self, data, mode):
        with self.lock:
            if any(j["state"] == "running" for j in self.jobs.values()):
                return None
            self.jobs.clear()  # basta l'ultimo risultato
            job_id = uuid.uuid4().hex
            self.jobs[job_id] = {"state": "running", "step": "Avvio", "progress": 0.0, "stop": False}
        threading.Thread(target=self._run, args=(job_id, data, mode), daemon=True).start()
        return job_id

    def _run(self, job_id, data, mode):
        from pipeline import AudioError, Cancelled

        job = self.jobs[job_id]

        def report(step, progress):
            if job["stop"]:
                raise Cancelled
            job.update(step=step, progress=round(float(progress), 3))

        try:
            result = self.analyse(data, mode, report)
            job.update(result=result, state="done")
        except Cancelled:
            job["state"] = "cancelled"
        except AudioError as err:
            job.update(message=str(err), state="error")
        except Exception as err:  # il servizio deve restare in piedi
            import traceback

            traceback.print_exc()
            job.update(message=f"Errore imprevisto durante l'analisi ({type(err).__name__}). I dettagli sono nella finestra del servizio.",
                       state="error")

    def view(self, job_id):
        job = self.jobs.get(job_id)
        return job and {k: v for k, v in job.items() if k != "stop"}

    def cancel(self, job_id):
        job = self.jobs.get(job_id)
        if job:
            job["stop"] = True
        return bool(job)


def make_handler(jobs):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *_):
            pass

        def allowed(self):
            """Blocca le richieste che un sito esterno potrebbe far partire dal browser."""
            origin = self.headers.get("Origin")
            return bool(LOCAL_HOST.match(self.headers.get("Host", ""))) and (origin is None or bool(LOCAL_ORIGIN.match(origin)))

        def reply(self, status, body=None):
            data = b"" if body is None else json.dumps(body).encode()
            self.send_response(status)
            origin = self.headers.get("Origin")
            if origin and LOCAL_ORIGIN.match(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def handle_any(self):
            url = urlparse(self.path)
            parts = [p for p in url.path.split("/") if p]
            if not self.allowed():
                self.close_connection = True
                return self.reply(403, {"message": "Richiesta non consentita."})
            if self.command == "OPTIONS":
                return self.reply(204)
            if self.command == "GET" and parts == ["health"]:
                return self.reply(200, {"service": "pianpiano-audio", "version": 1})
            if self.command == "POST" and parts == ["jobs"]:
                return self.create(parse_qs(url.query).get("mode", [""])[0])
            if len(parts) == 2 and parts[0] == "jobs":
                if self.command == "GET":
                    job = jobs.view(parts[1])
                    return self.reply(200, job) if job else self.reply(404, {"message": "Analisi non trovata."})
                if self.command == "DELETE":
                    return self.reply(200 if jobs.cancel(parts[1]) else 404, {})
            return self.reply(404, {"message": "Indirizzo sconosciuto."})

        def create(self, mode):
            length = self.headers.get("Content-Length", "")
            if mode not in ("piano", "song") or not length.isdigit() or int(length) == 0:
                self.close_connection = True
                return self.reply(400, {"message": "Richiesta non valida."})
            if int(length) > MAX_BYTES:
                self.close_connection = True
                return self.reply(413, {"message": f"Il file supera {MAX_BYTES // 1024 // 1024} MB."})
            data = self.rfile.read(int(length))
            job_id = jobs.start(data, mode)
            if job_id is None:
                return self.reply(409, {"message": "Sto già analizzando un altro file: aspetta che finisca o annullalo."})
            return self.reply(202, {"id": job_id})

        do_GET = do_POST = do_DELETE = do_OPTIONS = handle_any

    return Handler


def main():
    import pipeline

    server = ThreadingHTTPServer(("127.0.0.1", PORT), make_handler(Jobs(pipeline.analyse)))
    print(f"Servizio audio di PianPiano pronto su http://localhost:{PORT} — lascia aperta questa finestra (Ctrl+C per chiudere).", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
