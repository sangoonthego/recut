"""Standalone AI test client. No ReCut backend, provider API, or tunnel setup is required."""

import argparse
import json
import os
import sys
import time
from pathlib import Path

from protocol import (PROTOCOL, IMAGE_LIMIT, JSON_LIMIT, Fault, HttpTransport, decoded_size, iso, parse_json,
                      private_path, rfc8785, safe_id, sha, timestamp, unsigned, validate)

PREFIX = "/worker/v1"


class ExecutionError(Exception):
    def __init__(self, code, receipt):
        super().__init__(code)
        self.receipt = receipt


class Client:
    def __init__(self, transport, token, clock=time.time, sleep=time.sleep):
        if not isinstance(token, str) or len(token) < 24 or any(c.isspace() for c in token):
            raise ValueError("WORKER_TOKEN_INVALID")
        self.transport = transport
        self.credentials = {"Authorization": "Bearer " + token}
        self.clock, self.sleep = clock, sleep

    def _send(self, method, path, *, headers=None, data=None, limit=JSON_LIMIT):
        return self.transport.send(method, PREFIX + path, data=data,
                                   headers=self.credentials | (headers or {}), limit=limit)

    def _json(self, method, path, schema, codes, *, headers=None, data=None):
        status, _, body = self._send(method, path, headers=headers, data=data)
        raw = parse_json(body)
        if status not in codes:
            error = validate("Error", raw)
            raise Fault(status, error["code"], error["retryable"])
        return validate(schema, raw)

    def capabilities(self):
        health = self._json("GET", "/health", "Health", (200,))
        caps = self._json("GET", "/capabilities", "Capabilities", (200, 503))
        if health["workerEpoch"] != caps["workerEpoch"] or not health["ready"] or not caps["ready"]:
            raise Fault(503, "WORKER_UNAVAILABLE", True)
        return caps

    def _job(self, method, attempt, epoch, suffix=""):
        if not safe_id(attempt) or not safe_id(epoch):
            raise ValueError("WORKER_ID_INVALID")
        value = self._json(method, "/jobs/" + attempt + suffix, "Status", (200,),
                           headers={"X-Worker-Epoch": epoch})
        if value["receipt"]["attemptId"] != attempt or value["receipt"]["workerEpoch"] != epoch:
            raise ValueError("WORKER_RECEIPT_IDENTITY")
        return value

    def status(self, attempt, epoch):
        return self._job("GET", attempt, epoch)

    def cancel(self, attempt, epoch):
        return self._job("POST", attempt, epoch, "/cancel")

    def execute(self, spec, references, attempt, timeout=120, interval=1):
        validate("ImageGenerationSpec", spec, "ai")
        if (unsigned(spec, "specDigest") != spec["specDigest"] or
                sha(spec["prompt"]["text"].encode("utf-8")) != spec["prompt"]["textDigest"]):
            raise ValueError("DESIGN_SPEC_DIGEST_MISMATCH")
        if not safe_id(attempt) or not 0 < timeout <= 1800 or not 0 < interval <= 30:
            raise ValueError("WORKER_SETTINGS_INVALID")
        caps = self.capabilities()
        profiles = [p for p in caps["profiles"] if p["id"] == spec["modelProfileId"]
                    and p["modelDigest"] == spec["modelDigest"] and p["workflowDigest"] == spec["workflowDigest"]]
        if len(profiles) != 1:
            raise ValueError("WORKER_PROFILE_MISMATCH")
        profile = profiles[0]
        if (len(spec["bindings"]) != len(references) or len(references) > profile["maxReferences"]
                or [binding["slot"] for binding in spec["bindings"]] != list(range(1, len(references) + 1))
                or sum(len(data) for _, data in references) > profile["maxTotalReferenceBytes"]
                or len(spec["prompt"]["text"].encode("utf-8")) > profile["maxPromptBytes"]
                or {k: spec["inference"][k] for k in ("width", "height")} not in profile["sizes"]):
            raise ValueError("WORKER_LIMIT")
        epoch = caps["workerEpoch"]
        headers = {"X-Worker-Epoch": epoch}
        staged = []
        for binding, (mime, data) in zip(spec["bindings"], references, strict=True):
            if sha(data) != binding["sha256"] or not 0 < len(data) <= profile["maxReferenceBytes"]:
                raise ValueError("WORKER_REFERENCE_INTEGRITY")
            stage = self._json("PUT", f'/staging/{attempt}/{binding["slot"]}', "StageReceipt", (200, 201),
                headers=headers | {"Content-Type": mime, "X-Content-SHA256": binding["sha256"]}, data=data)
            ref = stage["staged"]
            if ((stage["workerEpoch"], stage["attemptId"], ref["slot"], ref["sha256"], ref["mime"], ref["sizeBytes"])
                    != (epoch, attempt, binding["slot"], binding["sha256"], mime, len(data))
                    or timestamp(stage["stageExpiresAt"]) <= self.clock()):
                raise ValueError("WORKER_STAGE_IDENTITY")
            staged.append(ref)
        started = self.clock()
        deadline = started + timeout
        request = {"protocol": PROTOCOL, "attemptId": attempt, "generationId": spec["generationId"],
                   "slotId": spec["slotId"], "effectiveRole": spec["effectiveRole"], "specDigest": spec["specDigest"],
                   "expectedWorkerEpoch": epoch, "profileId": profile["id"], "modelDigest": profile["modelDigest"],
                   "workflowDigest": profile["workflowDigest"], "prompt": spec["prompt"]["text"],
                   "inference": spec["inference"], "references": staged, "deadlineAt": iso(deadline)}
        request["requestDigest"] = unsigned(request, "requestDigest")
        wire = rfc8785.dumps(validate("Request", request))
        expected = {k: request[k] for k in ("attemptId", "specDigest", "requestDigest")}
        expected["workerEpoch"] = epoch
        receipt = None
        try:
            receipt = self._json("PUT", "/jobs/" + attempt, "Receipt", (202,),
                                 headers=headers | {"Content-Type": "application/json"}, data=wire)
        except Fault as error:
            if error.status < 500:
                raise
        except (OSError, ValueError):
            pass  # May have been accepted. Poll this identity and never allocate another attempt here.
        result, image = self._await(request, expected, receipt, profile, deadline, interval)
        return {**result, "generationId": spec["generationId"], "slotId": spec["slotId"],
                "modelProfileId": profile["id"], "workflowDigest": profile["workflowDigest"],
                "modelDigest": profile["modelDigest"], "inference": spec["inference"],
                "referenceHashes": [ref["sha256"] for ref in request["references"]],
                "promptDigest": spec["prompt"]["textDigest"]}, image

    def _await(self, request, expected, receipt, profile, deadline, interval):
        attempt, epoch = expected["attemptId"], expected["workerEpoch"]

        def verify(candidate):
            if (any(candidate.get(key) != value for key, value in expected.items())
                    or timestamp(candidate["receiptExpiresAt"]) <= self.clock()
                    or receipt is not None and candidate != receipt):
                raise ExecutionError("WORKER_RECEIPT_IDENTITY", expected)

        if receipt is not None:
            verify(receipt)
        while self.clock() < deadline:
            try:
                status = self.status(attempt, epoch)
            except Fault as error:
                if error.code == "WORKER_EPOCH_MISMATCH":
                    raise ExecutionError("WORKER_OUTCOME_UNKNOWN", receipt or expected) from error
                if error.status not in (404, 500, 502, 503, 504):
                    raise
            except (OSError, ValueError):
                pass
            else:
                verify(status["receipt"])
                receipt = status["receipt"]
                if status["state"] in ("FAILED", "CANCELLED"):
                    raise ExecutionError(status.get("error", {}).get("code", "WORKER_CANCELLED"), receipt)
                if status["state"] == "SUCCEEDED":
                    meta = status["output"]
                    if timestamp(meta["downloadExpiresAt"]) <= self.clock():
                        raise ExecutionError("WORKER_OUTPUT_EXPIRED", receipt)
                    try:
                        response_code, headers, data = self._send("GET", f'/jobs/{attempt}/outputs/{meta["id"]}',
                            headers={"X-Worker-Epoch": epoch}, limit=profile["maxOutputBytes"])
                    except (OSError, ValueError):
                        self.sleep(min(interval, max(0, deadline - self.clock())))
                        continue
                    if response_code == 200:
                        if (headers.get("X-Content-SHA256") != meta["sha256"]
                                or headers.get("Content-Length") != str(meta["sizeBytes"])
                                or headers.get("Content-Type") != "image/png"
                                or sha(data) != meta["sha256"] or len(data) != meta["sizeBytes"]
                                or decoded_size(data, "image/png") != (meta["width"], meta["height"])
                                or any(meta[key] != request["inference"][key] for key in ("width", "height"))):
                            raise ExecutionError("WORKER_INTEGRITY_FAILED", receipt)
                        return {"receipt": receipt, "output": meta, "runtimeRevision": profile["runtimeRevision"]}, data
                    if response_code < 500:
                        raise ExecutionError("WORKER_OUTPUT_UNAVAILABLE", receipt)
            self.sleep(min(interval, max(0, deadline - self.clock())))
        raise ExecutionError("WORKER_TIMEOUT" if receipt else "WORKER_OUTCOME_UNKNOWN", receipt or expected)


def read_bounded(path, limit):
    with Path(path).open("rb") as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError("LOCAL_INPUT_LIMIT")
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=os.getenv("RECUT_DESIGN_WORKER_URL", "http://127.0.0.1:8189"))
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("capabilities")
    for command in ("status", "cancel"):
        action = commands.add_parser(command)
        action.add_argument("--attempt", required=True)
        action.add_argument("--epoch", required=True)
    run = commands.add_parser("run")
    run.add_argument("--prepared", required=True)
    run.add_argument("--slot", required=True)
    run.add_argument("--attempt", required=True)
    run.add_argument("--output", required=True)
    run.add_argument("--timeout", type=int, default=120)
    args = parser.parse_args()
    try:
        client = Client(HttpTransport(args.url, expected_host=os.getenv("RECUT_DESIGN_WORKER_HOST")),
                        os.getenv("RECUT_DESIGN_WORKER_TOKEN"))
        if args.command == "capabilities":
            result = client.capabilities()
        elif args.command in ("cancel", "status"):
            result = getattr(client, args.command)(args.attempt, args.epoch)
        else:
            prepared = parse_json(read_bounded(args.prepared, 65536))
            slot = next(item for item in prepared["slots"] if item["spec"]["slotId"] == args.slot)
            references = [(entry["mime"], read_bounded(entry["path"], IMAGE_LIMIT)) for entry in slot["references"]]
            path = private_path(args.output)
            if path.exists():
                raise ValueError("LOCAL_OUTPUT_INVALID")
            result, data = client.execute(slot["spec"], references, args.attempt, args.timeout)
            opened = False
            try:
                with path.open("xb") as output:
                    opened = True
                    output.write(data)
            except OSError:
                if opened:
                    path.unlink(missing_ok=True)
                raise
            result["mode"] = "SIMULATED" if result["runtimeRevision"].startswith("mock-") else "REMOTE"
        print(json.dumps(result))
        return 0
    except ExecutionError as error:
        print(json.dumps({"code": str(error), "receipt": error.receipt}), file=sys.stderr)
    except Fault as error:
        print(json.dumps(error.wire()), file=sys.stderr)
    except (KeyError, OSError, TypeError, ValueError, StopIteration):
        print(json.dumps({"code": "WORKER_CLIENT_FAILED"}), file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
