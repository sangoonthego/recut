"""Single-instance private Worker journal. SQLite holds transport receipts, never ReCut business state."""

import sqlite3
import time
from copy import deepcopy
from threading import RLock
from uuid import uuid4

from comfy import ComfyRejected
from protocol import (IMAGE_LIMIT, MEDIA, PROTOCOL, SHA, Fault, decoded_size, digest, iso,
                      parse_json, private_path, rfc8785, safe_id, sha, timestamp, unsigned, validate)

EXTENSIONS = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}


class Worker:
    def __init__(self, database, profile, engine, definitions=None, clock=time.time):
        location = private_path(database)
        if not location.parent.is_dir():
            raise ValueError("WORKER_STATE_DIRECTORY_MISSING")
        guard = private_path(location.with_name(location.name + ".owner"))
        self.owner = sqlite3.connect(guard, timeout=0, check_same_thread=False)
        try:
            self.owner.execute("BEGIN EXCLUSIVE")
            self.db = sqlite3.connect(location, check_same_thread=False)
            self.db.row_factory = sqlite3.Row
            self.db.execute("PRAGMA secure_delete=ON")
            self.lock = RLock()
            self.db.executescript("""
                CREATE TABLE IF NOT EXISTS worker (epoch TEXT PRIMARY KEY, profile TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS stages (
                    attempt TEXT NOT NULL, slot INTEGER NOT NULL, receipt BLOB NOT NULL,
                    expires REAL NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(attempt, slot)
                );
                CREATE TABLE IF NOT EXISTS jobs (
                    attempt TEXT PRIMARY KEY, request BLOB NOT NULL, status BLOB NOT NULL,
                    phase TEXT NOT NULL, started REAL, expires REAL NOT NULL,
                    output_expires REAL, output BLOB
                );
            """)
            with self.db:
                row = self.db.execute("SELECT epoch, profile FROM worker").fetchone()
                profile_identity = digest(profile.document)
                if row and row["profile"] != profile_identity:
                    raise ValueError("WORKER_JOURNAL_PROFILE_MISMATCH")
                self.epoch = row["epoch"] if row else uuid4().hex
                if not row:
                    self.db.execute("INSERT INTO worker VALUES (?, ?)", (self.epoch, profile_identity))
        except Exception:
            if hasattr(self, "db"):
                self.db.close()
            self.owner.close()
            raise
        self.profile, self.engine, self.definitions, self.clock = profile, engine, definitions, clock
        self.ready = True

    def close(self):
        self.db.close()
        self.owner.close()

    def health(self):
        return {"protocol": PROTOCOL, "ready": self.ready, "workerEpoch": self.epoch}

    def capabilities(self):
        return {**self.health(), "minimumReceiptRetentionSec": 86400,
                "profiles": [deepcopy(self.profile.capabilities)] if self.ready else []}

    def match_epoch(self, epoch):
        if epoch != self.epoch:
            raise Fault(409, "WORKER_EPOCH_MISMATCH")

    def _job(self, attempt):
        return self.db.execute("SELECT * FROM jobs WHERE attempt=?", (attempt,)).fetchone()

    def _stage(self, attempt, slot):
        return self.db.execute("SELECT * FROM stages WHERE attempt=? AND slot=?",
                               (attempt, slot)).fetchone()

    def _prune(self, now):
        self.db.execute("""DELETE FROM stages WHERE expires<=? AND attempt NOT IN
            (SELECT attempt FROM jobs WHERE phase IN ('queued','preparing','submitted'))""", (now,))
        self.db.execute("UPDATE jobs SET output=NULL WHERE output_expires<=? AND output IS NOT NULL", (now,))
        self.db.execute("DELETE FROM jobs WHERE expires<=? AND phase='terminal'", (now - 6 * 86400,))

    def stage(self, attempt, slot, expected_hash, mime, data):
        if not safe_id(attempt) or type(slot) is not int or slot not in (1, 2) or not SHA.fullmatch(expected_hash or ""):
            raise Fault(400, "WORKER_INVALID_INPUT")
        caps = self.profile.capabilities
        if slot > caps["maxReferences"] or not 0 < len(data) <= min(IMAGE_LIMIT, caps["maxReferenceBytes"]):
            raise Fault(413, "WORKER_LIMIT")
        if mime not in MEDIA:
            raise Fault(415, "WORKER_MEDIA_TYPE")
        if sha(data) != expected_hash:
            raise Fault(422, "WORKER_INTEGRITY_FAILED")
        now = self.clock()
        with self.lock, self.db:
            self._prune(now)
            previous = self._stage(attempt, slot)
            if previous:
                receipt = parse_json(previous["receipt"])
                if receipt["staged"]["sha256"] != expected_hash or receipt["staged"]["mime"] != mime:
                    raise Fault(409, "WORKER_CONFLICT")
                return False, receipt
            if self._job(attempt):
                raise Fault(409, "WORKER_CONFLICT")
            size = self.db.execute("SELECT coalesce(sum(length(bytes)), 0) FROM stages WHERE attempt=?",
                                   (attempt,)).fetchone()[0]
            staged_count = self.db.execute("SELECT count(*) FROM stages").fetchone()[0]
            if size + len(data) > caps["maxTotalReferenceBytes"]:
                raise Fault(413, "WORKER_LIMIT")
            if staged_count >= 64:
                raise Fault(429, "WORKER_THROTTLED", True)
            decoded_size(data, mime)
            staged = {"slot": slot, "stageId": uuid4().hex, "sha256": expected_hash,
                      "sizeBytes": len(data), "mime": mime}
            receipt = {"protocol": PROTOCOL, "attemptId": attempt, "workerEpoch": self.epoch,
                       "staged": staged, "stageExpiresAt": iso(now + 3600)}
            self.db.execute("INSERT INTO stages VALUES (?, ?, ?, ?, ?)",
                            (attempt, slot, rfc8785.dumps(receipt), now + 3600, data))
            return True, validate("StageReceipt", receipt)

    def submit(self, attempt, request):
        validate("Request", request)
        self.match_epoch(request["expectedWorkerEpoch"])
        if request["attemptId"] != attempt or unsigned(request, "requestDigest") != request["requestDigest"]:
            raise Fault(422, "WORKER_INTEGRITY_FAILED")
        now = self.clock()
        with self.lock, self.db:
            previous = self._job(attempt)
            if previous:
                receipt = parse_json(previous["status"])["receipt"]
                if receipt["requestDigest"] != request["requestDigest"]:
                    raise Fault(409, "WORKER_CONFLICT")
                if now >= previous["expires"]:
                    raise Fault(409, "WORKER_OUTCOME_UNKNOWN")
                return receipt
            if not self.ready:
                raise Fault(503, "WORKER_UNAVAILABLE", True)
            try:
                self.profile.verify_request(request)
                within_deadline = now < timestamp(request["deadlineAt"]) <= now + 1800
            except (TypeError, ValueError) as error:
                raise Fault(422, "WORKER_INVALID_INPUT") from error
            if not within_deadline:
                raise Fault(422, "WORKER_INVALID_INPUT")
            refs = request["references"]
            if ([ref["slot"] for ref in refs] != list(range(1, len(refs) + 1))
                    or len({ref["sha256"] for ref in refs}) != len(refs)):
                raise Fault(422, "WORKER_INVALID_INPUT")
            for ref in refs:
                row = self._stage(attempt, ref["slot"])
                if not row or row["expires"] <= now or parse_json(row["receipt"])["staged"] != ref:
                    raise Fault(409, "WORKER_CONFLICT")
            self._prune(now)
            occupied = self.db.execute("SELECT count(*) FROM jobs WHERE phase!='terminal' OR output IS NOT NULL").fetchone()[0]
            records = self.db.execute("SELECT count(*) FROM jobs").fetchone()[0]
            if occupied >= 24 or records >= 4096:
                raise Fault(429, "WORKER_THROTTLED", True)
            receipt = {"protocol": PROTOCOL, "attemptId": attempt, "specDigest": request["specDigest"],
                       "requestDigest": request["requestDigest"], "workerEpoch": self.epoch,
                       "remoteId": str(uuid4()), "acceptedAt": iso(now), "receiptExpiresAt": iso(now + 86400)}
            status = {"receipt": receipt, "state": "QUEUED"}
            self.db.execute("INSERT INTO jobs(attempt,request,status,phase,expires) VALUES (?,?,?,?,?)",
                            (attempt, rfc8785.dumps(request), rfc8785.dumps(status), "queued", now + 86400))
            return validate("Receipt", receipt)

    def status(self, attempt):
        with self.lock:
            row = self._job(attempt)
            if not row or row["expires"] <= self.clock():
                raise Fault(404, "WORKER_NOT_FOUND")
            return validate("Status", parse_json(row["status"]))

    def _finish(self, attempt, status, artifact=None, output_expires=None):
        self.db.execute("UPDATE jobs SET phase='terminal', request=x'7b7d', status=?, output=?, output_expires=? WHERE attempt=?",
                        (rfc8785.dumps(validate("Status", status)), artifact, output_expires, attempt))
        self.db.execute("DELETE FROM stages WHERE attempt=?", (attempt,))

    def cancel(self, attempt):
        with self.lock, self.db:
            status = self.status(attempt)
            if status["state"] == "CANCELLED":
                return status
            if status["state"] != "QUEUED":
                raise Fault(409, "WORKER_NOT_CANCELLABLE")
            status["state"] = "CANCELLED"
            self._finish(attempt, status)
            return status

    def output(self, attempt, output_id):
        with self.lock:
            status = self.status(attempt)
            meta = status.get("output")
            row = self._job(attempt)
            if not meta or meta["id"] != output_id or not row["output"] or row["output_expires"] <= self.clock():
                raise Fault(404, "WORKER_NOT_FOUND")
            if sha(row["output"]) != meta["sha256"] or len(row["output"]) != meta["sizeBytes"]:
                raise Fault(500, "WORKER_INTEGRITY_FAILED")
            return meta, row["output"]

    def _failed(self, attempt, receipt, code, retryable=False):
        with self.lock, self.db:
            self._finish(attempt, {"receipt": receipt, "state": "FAILED",
                                   "error": {"code": code, "retryable": retryable}})

    def work_once(self):
        """Called by one executor. Commit submission intent before sending any prompt."""
        now = self.clock()
        with self.lock, self.db:
            self._prune(now)
            row = self.db.execute("""SELECT * FROM jobs WHERE phase!='terminal' ORDER BY
                CASE phase WHEN 'submitted' THEN 0 WHEN 'preparing' THEN 1 ELSE 2 END, rowid LIMIT 1""").fetchone()
            if not row:
                return
            attempt, phase = row["attempt"], row["phase"]
            request, status = parse_json(row["request"]), parse_json(row["status"])
            receipt = status["receipt"]
            if phase == "queued":
                self.db.execute("UPDATE jobs SET phase='preparing', started=?, status=? WHERE attempt=?",
                                (now, rfc8785.dumps({**status, "state": "RUNNING"}), attempt))
        remote_id = receipt["remoteId"]
        prefix = "recut_" + remote_id.replace("-", "")
        if now >= timestamp(request["deadlineAt"]):
            code = "WORKER_OUTCOME_UNKNOWN" if phase == "submitted" else "WORKER_UNAVAILABLE"
            self._failed(attempt, receipt, code, phase != "submitted")
            return
        if phase != "submitted":
            self._prepare(attempt, receipt, request, prefix)
            return
        output_node = self.profile.templates[str(len(request["references"]))]["output"]
        try:
            state, image = self.engine.observe(remote_id, output_node, prefix, self.profile.capabilities["maxOutputBytes"])
            if state == "FAILED":
                self._failed(attempt, receipt, "WORKER_INFERENCE_FAILED")
            if state == "SUCCEEDED":
                self._publish(attempt, receipt, request, image, row["started"])
        except OSError:
            return  # Keep the same durable Comfy identity and poll through the deadline.
        except (KeyError, TypeError, ValueError, Fault):
            self._failed(attempt, receipt, "WORKER_INTEGRITY_FAILED")

    def _prepare(self, attempt, receipt, request, prefix):
        filenames = []
        try:
            for ref in request["references"]:
                with self.lock:
                    row = self._stage(attempt, ref["slot"])
                data = row["bytes"]
                if len(data) != ref["sizeBytes"] or sha(data) != ref["sha256"]:
                    raise Fault(500, "WORKER_INTEGRITY_FAILED")
                name = f'{prefix}_{ref["slot"]}.{EXTENSIONS[ref["mime"]]}'
                filenames.append(self.engine.stage(data, name, ref["mime"]))
            graph, _ = self.profile.compile(request, filenames, prefix, self.definitions)
        except OSError:
            self._failed(attempt, receipt, "WORKER_UNAVAILABLE", True)
            return
        except (KeyError, TypeError, ValueError, Fault):
            self._failed(attempt, receipt, "WORKER_INTEGRITY_FAILED")
            return
        if self.clock() >= timestamp(request["deadlineAt"]):
            self._failed(attempt, receipt, "WORKER_UNAVAILABLE", True)
            return
        with self.lock, self.db:
            self.db.execute("UPDATE jobs SET phase='submitted', started=? WHERE attempt=?",
                            (self.clock(), attempt))
        try:
            self.engine.submit(receipt["remoteId"], graph)
        except ComfyRejected:
            self._failed(attempt, receipt, "WORKER_INFERENCE_FAILED")
        except (OSError, TypeError, ValueError):
            pass  # Ambiguous delivery. A later tick only observes, and never submits this attempt again.

    def _publish(self, attempt, receipt, request, image, started):
        if not isinstance(image, bytes) or not 0 < len(image) <= self.profile.capabilities["maxOutputBytes"]:
            raise ValueError("WORKER_IMAGE_LIMIT")
        width, height = decoded_size(image, "image/png")
        if (width, height) != (request["inference"]["width"], request["inference"]["height"]):
            raise ValueError("WORKER_IMAGE_DIMENSIONS")
        now = self.clock()
        expires = now + 7200
        output = {"id": uuid4().hex, "mime": "image/png", "sizeBytes": len(image), "sha256": sha(image),
                  "width": width, "height": height, "downloadExpiresAt": iso(expires),
                  "inferenceMs": int(max(0, now - started) * 1000)}
        with self.lock, self.db:
            self._finish(attempt, {"receipt": receipt, "state": "SUCCEEDED", "output": output}, image, expires)
