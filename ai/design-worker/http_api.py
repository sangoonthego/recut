"""Loopback HTTP facade for design-worker.v1. Point an authorized tunnel only at this socket."""

import hmac
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import BoundedSemaphore

from protocol import IMAGE_LIMIT, JSON_LIMIT, Fault, parse_json, rfc8785, validate

ID_PATH = r"([A-Za-z0-9_-]{1,100})"
STAGE = re.compile(r"/worker/v1/staging/" + ID_PATH + r"/([12])")
JOB = re.compile(r"/worker/v1/jobs/" + ID_PATH + r"(?:(/cancel)|/outputs/" + ID_PATH + r")?")


class Listener(ThreadingHTTPServer):
    daemon_threads = False
    block_on_close = True

    def __init__(self, port, worker, token):
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9._~-]{24,512}", token):
            raise ValueError("WORKER_TOKEN_INVALID")
        self.worker = worker
        self.authorization = ("Bearer " + token).encode("ascii")
        self.slots = BoundedSemaphore(16)
        super().__init__(("127.0.0.1", port), RequestHandler)

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def handle_error(self, _request, _address):
        pass  # Avoid printing HTTP inputs or tracebacks at the tunnel boundary.


class RequestHandler(BaseHTTPRequestHandler):
    def setup(self):
        self.request.settimeout(10)
        super().setup()

    def log_message(self, *_):
        pass

    def _one(self, name, default=None):
        values = self.headers.get_all(name, [])
        if len(values) > 1:
            raise Fault(400, "WORKER_INVALID_INPUT")
        return values[0] if values else default

    def _body(self, limit):
        length = self._one("Content-Length")
        if self._one("Transfer-Encoding") or length is None or not re.fullmatch(r"[0-9]{1,10}", length):
            raise Fault(400, "WORKER_INVALID_INPUT")
        size = int(length)
        if not 0 < size <= limit:
            raise Fault(413, "WORKER_LIMIT")
        data = self.rfile.read(size)
        if len(data) != size:
            raise Fault(400, "WORKER_INVALID_INPUT")
        return data

    def _respond(self, status, data, mime="application/json", checksum=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if checksum is not None:
            self.send_header("X-Content-SHA256", checksum)
        self.end_headers()
        self.wfile.write(data)

    def _json(self, code, value, schema):
        self._respond(code, rfc8785.dumps(validate(schema, value)))

    def _route(self):
        token = self._one("Authorization", "").encode("latin1")
        if not hmac.compare_digest(token, self.server.authorization):
            raise Fault(401, "WORKER_AUTH_REQUIRED")
        worker = self.server.worker
        if self.command == "GET" and self.path == "/worker/v1/health":
            if not worker.ready:
                raise Fault(503, "WORKER_UNAVAILABLE", True)
            return self._json(200, worker.health(), "Health")
        if self.command == "GET" and self.path == "/worker/v1/capabilities":
            return self._json(200 if worker.ready else 503, worker.capabilities(), "Capabilities")
        match = STAGE.fullmatch(self.path)
        if self.command == "PUT" and match:
            if not worker.ready:
                raise Fault(503, "WORKER_UNAVAILABLE", True)
            worker.match_epoch(self._one("X-Worker-Epoch"))
            attempt, slot = match.groups()
            created, receipt = worker.stage(attempt, int(slot), self._one("X-Content-SHA256"),
                self._one("Content-Type", "").split(";", 1)[0].strip().lower(),
                self._body(min(IMAGE_LIMIT, worker.profile.capabilities["maxReferenceBytes"])))
            return self._json(201 if created else 200, receipt, "StageReceipt")
        match = JOB.fullmatch(self.path)
        if not match:
            raise Fault(404, "WORKER_NOT_FOUND")
        worker.match_epoch(self._one("X-Worker-Epoch"))
        attempt, cancel, output = match.groups()
        if self.command == "PUT" and not cancel and not output:
            if self._one("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
                raise Fault(415, "WORKER_MEDIA_TYPE")
            request = parse_json(self._body(JSON_LIMIT))
            return self._json(202, worker.submit(attempt, request), "Receipt")
        if self.command == "GET" and output:
            meta, data = worker.output(attempt, output)
            return self._respond(200, data, "image/png", meta["sha256"])
        if self.command == "GET" and not cancel:
            return self._json(200, worker.status(attempt), "Status")
        if self.command == "POST" and cancel:
            return self._json(200, worker.cancel(attempt), "Status")
        raise Fault(404, "WORKER_NOT_FOUND")

    def _handle(self):
        try:
            self._route()
        except (BrokenPipeError, ConnectionResetError):
            return
        except Fault as error:
            self._json(error.status, error.wire(), "Error")
        except (ValueError, TimeoutError, RecursionError):
            self._json(400, Fault(400, "WORKER_INVALID_INPUT").wire(), "Error")
        except Exception:
            self._json(500, Fault(500, "WORKER_UNAVAILABLE", True).wire(), "Error")

    do_GET = do_POST = do_PUT = _handle
