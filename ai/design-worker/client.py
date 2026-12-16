"""Standalone AI test client. No ReCut backend, provider API, or tunnel setup is required."""

import argparse
from dataclasses import dataclass
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlsplit

from protocol import (PROTOCOL, IMAGE_LIMIT, JSON_LIMIT, REPOSITORY, Fault, HttpTransport, decoded_size, iso,
                      parse_json, private_path, rfc8785, safe_id, sha, timestamp, unsigned, validate)

PREFIX = "/worker/v1"
DEFAULT_URL = "http://127.0.0.1:8189"
DOTENV_PATH = REPOSITORY / ".env"
DOTENV_LIMIT = 1024 * 1024
ENV_TOKEN = "RECUT_DESIGN_WORKER_TOKEN"
ENV_URL = "RECUT_DESIGN_WORKER_URL"
ENV_HOST = "RECUT_DESIGN_WORKER_HOST"
APPROVED_ENV_KEYS = frozenset((ENV_TOKEN, ENV_URL, ENV_HOST))
LOOPBACK_HOSTS = frozenset(("127.0.0.1", "localhost", "::1"))
TOKEN_RE = re.compile(r"[A-Za-z0-9._~-]{24,512}")
HOST_RE = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?")
SAFE_CODE_RE = re.compile(r"(?:DESIGN|LOCAL|WORKER)_[A-Z0-9_]+")
SHELL_EXPANSION_RE = re.compile(r"(?:\$\{|\$\(|`)")

CLIENT_ERROR_MESSAGES = {
    "WORKER_TOKEN_MISSING": "RECUT_DESIGN_WORKER_TOKEN is missing or empty. Set it in process environment or repository .env.",
    "WORKER_TOKEN_INVALID": "RECUT_DESIGN_WORKER_TOKEN must be 24-512 characters using only letters, digits, '.', '_', '~', or '-'.",
    "WORKER_HOST_MISSING": "RECUT_DESIGN_WORKER_HOST is required for remote HTTPS Worker URLs.",
    "WORKER_HOST_MISMATCH": "Worker URL hostname does not match RECUT_DESIGN_WORKER_HOST.",
    "WORKER_ORIGIN_INVALID": "Worker URL is invalid. Remote destinations require an HTTPS origin without path, query, fragment, or credentials.",
    "WORKER_CONFIGURATION_INVALID": "Design Worker client configuration is malformed or ambiguous.",
    "WORKER_CONNECTION_FAILED": "Could not connect to the Design Worker or the transfer timed out.",
    "WORKER_RESPONSE_INVALID": "Design Worker returned an invalid, oversized, or non-conforming response.",
    "LOCAL_INPUT_INVALID": "Local prepared specification, slot selection, or reference file is missing or invalid.",
    "LOCAL_OUTPUT_INVALID": "Local output path already exists, is inside the repository, or cannot be written safely.",
    "WORKER_CLIENT_FAILED": "Unexpected local Design Worker client failure.",
}


class ClientError(ValueError):
    """Actionable, credential-safe local CLI error."""
    def __init__(self, code, message=None):
        super().__init__(code)
        self.code = code
        self.message = message or CLIENT_ERROR_MESSAGES.get(code, CLIENT_ERROR_MESSAGES["WORKER_CLIENT_FAILED"])

    def wire(self):
        return {"code": self.code, "message": self.message}


class ClientConfigError(ClientError):
    """Configuration loading or validation failure."""


class ClientResponseError(ClientError):
    """Worker returned a malformed, oversized, or schema-invalid response."""


@dataclass(frozen=True)
class ClientConfig:
    url: str
    token: str
    expected_host: str | None
    is_loopback: bool


def _parse_dotenv_value(raw):
    value = raw.lstrip(" \t")
    if not value or value.startswith("#"):
        return ""
    if value[0] in ('"', "'"):
        quote = value[0]
        chars = []
        escaped = False
        closed = False
        rest = ""
        for index in range(1, len(value)):
            ch = value[index]
            if quote == '"' and escaped:
                if ch in ('"', "\\"):
                    chars.append(ch)
                else:
                    raise ClientConfigError(
                        "WORKER_CONFIGURATION_INVALID",
                        "Unsupported escape sequence in repository .env for Design Worker setting.",
                    )
                escaped = False
            elif quote == '"' and ch == "\\":
                escaped = True
            elif ch == quote:
                closed = True
                rest = value[index + 1:]
                break
            else:
                chars.append(ch)
        if not closed or escaped:
            raise ClientConfigError(
                "WORKER_CONFIGURATION_INVALID",
                "Unterminated quoted value in repository .env for Design Worker setting.",
            )
        trailing = rest.strip(" \t")
        if trailing and not trailing.startswith("#"):
            raise ClientConfigError(
                "WORKER_CONFIGURATION_INVALID",
                "Unexpected trailing characters after quoted value in repository .env.",
            )
        parsed = "".join(chars)
    else:
        comment_index = None
        for index, ch in enumerate(value):
            if ch == "#" and index > 0 and value[index - 1] in (" ", "\t"):
                comment_index = index
                break
        parsed = (value[:comment_index] if comment_index is not None else value).rstrip(" \t")
        if any(ch in parsed for ch in ('"', "'", " ", "\t")):
            raise ClientConfigError(
                "WORKER_CONFIGURATION_INVALID",
                "Malformed unquoted value in repository .env for Design Worker setting.",
            )
    if SHELL_EXPANSION_RE.search(parsed):
        raise ClientConfigError(
            "WORKER_CONFIGURATION_INVALID",
            "Shell expansion syntax is not supported in repository .env for Design Worker settings.",
        )
    return parsed


def load_dotenv_approved(path=DOTENV_PATH):
    """Read only the three approved Design Worker keys from the repository-root .env."""
    if path is None:
        return {}
    dotenv = Path(path)
    if not dotenv.exists():
        return {}
    if not dotenv.is_file():
        raise ClientConfigError("WORKER_CONFIGURATION_INVALID", "Repository .env path is not a regular file.")
    try:
        with dotenv.open("rb") as stream:
            raw_bytes = stream.read(DOTENV_LIMIT + 1)
    except OSError as error:
        raise ClientConfigError("WORKER_CONFIGURATION_INVALID", "Could not read repository .env.") from error
    if len(raw_bytes) > DOTENV_LIMIT:
        raise ClientConfigError("WORKER_CONFIGURATION_INVALID", "Repository .env exceeds maximum supported size.")
    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as error:
        raise ClientConfigError("WORKER_CONFIGURATION_INVALID", "Repository .env is not valid UTF-8.") from error

    values = {}
    for line in text.splitlines():
        stripped = line.strip(" \t")
        if not stripped or stripped.startswith("#"):
            continue
        if "=" not in stripped:
            head = stripped.split()[0] if stripped.split() else ""
            if head in APPROVED_ENV_KEYS or (head == "export" and len(stripped.split()) > 1
                                             and stripped.split()[1] in APPROVED_ENV_KEYS):
                raise ClientConfigError(
                    "WORKER_CONFIGURATION_INVALID",
                    "Malformed Design Worker assignment in repository .env.",
                )
            continue
        raw_key, raw_value = stripped.split("=", 1)
        key = raw_key.strip(" \t")
        if key.startswith("export ") and key[7:].strip(" \t") in APPROVED_ENV_KEYS:
            raise ClientConfigError(
                "WORKER_CONFIGURATION_INVALID",
                "Shell 'export' syntax is not supported in repository .env; use KEY=VALUE.",
            )
        if key not in APPROVED_ENV_KEYS:
            continue
        if key in values:
            raise ClientConfigError(
                "WORKER_CONFIGURATION_INVALID",
                "Duplicate Design Worker configuration key found in repository .env.",
            )
        values[key] = _parse_dotenv_value(raw_value)
    return values


def _pick_setting(key, env, dotenv):
    if key in env:
        return env[key], "env"
    if key in dotenv:
        return dotenv[key], "dotenv"
    return None, None


def _validate_host_format(host):
    if (not isinstance(host, str) or not host or host != host.strip()
            or any(c.isspace() for c in host) or "://" in host or "/" in host
            or (":" in host and host != "::1") or (host != "::1" and not HOST_RE.fullmatch(host))):
        raise ClientConfigError(
            "WORKER_CONFIGURATION_INVALID",
            "RECUT_DESIGN_WORKER_HOST must be a bare hostname without scheme, port, or path.",
        )


def resolve_config(*, cli_url=None, env=None, dotenv_path=DOTENV_PATH):
    """Resolve and validate Design Worker client configuration with strict precedence."""
    process_env = os.environ if env is None else env
    dotenv = load_dotenv_approved(dotenv_path)

    if cli_url is not None:
        raw_url, url_source = cli_url, "cli"
    else:
        raw_url, url_source = _pick_setting(ENV_URL, process_env, dotenv)

    raw_host, host_source = _pick_setting(ENV_HOST, process_env, dotenv)
    raw_token, token_source = _pick_setting(ENV_TOKEN, process_env, dotenv)

    if url_source is None:
        if host_source is not None:
            if not isinstance(raw_host, str) or not raw_host.strip():
                raise ClientConfigError(
                    "WORKER_CONFIGURATION_INVALID",
                    "RECUT_DESIGN_WORKER_HOST is empty without a Worker URL.",
                )
            if raw_host.strip().lower() not in LOOPBACK_HOSTS:
                raise ClientConfigError(
                    "WORKER_CONFIGURATION_INVALID",
                    "RECUT_DESIGN_WORKER_HOST is configured without RECUT_DESIGN_WORKER_URL or --url.",
                )
        raw_url = DEFAULT_URL
        url_source = "default"

    if not isinstance(raw_url, str) or not raw_url or raw_url != raw_url.strip() or any(c.isspace() for c in raw_url):
        raise ClientConfigError("WORKER_ORIGIN_INVALID", "Worker URL is empty or contains whitespace.")
    if "?" in raw_url or "#" in raw_url:
        raise ClientConfigError("WORKER_ORIGIN_INVALID", "Worker URL must not include a query string or fragment.")
    try:
        parsed = urlsplit(raw_url)
        _ = parsed.port
    except ValueError as error:
        raise ClientConfigError("WORKER_ORIGIN_INVALID", "Worker URL syntax or port is invalid.") from error

    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ClientConfigError("WORKER_ORIGIN_INVALID", "Worker URL must use an http (loopback) or https origin.")
    if parsed.username is not None or parsed.password is not None or parsed.path not in ("", "/"):
        raise ClientConfigError(
            "WORKER_ORIGIN_INVALID",
            "Worker URL must be an origin without credentials or path segments.",
        )

    loopback = parsed.hostname in LOOPBACK_HOSTS
    if not loopback:
        if parsed.scheme != "https":
            raise ClientConfigError("WORKER_ORIGIN_INVALID", "Remote Worker destinations require an https:// URL.")
        if host_source is None or not isinstance(raw_host, str) or raw_host == "":
            raise ClientConfigError("WORKER_HOST_MISSING")
        _validate_host_format(raw_host)
        if parsed.hostname != raw_host:
            raise ClientConfigError("WORKER_HOST_MISMATCH")
        effective_host = raw_host
    else:
        if host_source == "env" and (not isinstance(raw_host, str) or raw_host == ""):
            raise ClientConfigError(
                "WORKER_CONFIGURATION_INVALID",
                "RECUT_DESIGN_WORKER_HOST is explicitly set to an empty value.",
            )
        effective_host = None

    if token_source is None or not isinstance(raw_token, str) or raw_token == "":
        raise ClientConfigError("WORKER_TOKEN_MISSING")
    if not TOKEN_RE.fullmatch(raw_token):
        raise ClientConfigError("WORKER_TOKEN_INVALID")

    return ClientConfig(url=raw_url.rstrip("/"), token=raw_token, expected_host=effective_host, is_loopback=loopback)


class ExecutionError(Exception):
    def __init__(self, code, receipt):
        super().__init__(code)
        self.receipt = receipt


class Client:
    def __init__(self, transport, token, clock=time.time, sleep=time.sleep):
        if not isinstance(token, str) or not TOKEN_RE.fullmatch(token):
            raise ClientError("WORKER_TOKEN_INVALID")
        self.transport = transport
        self.credentials = {"Authorization": "Bearer " + token}
        self.clock, self.sleep = clock, sleep

    def _send(self, method, path, *, headers=None, data=None, limit=JSON_LIMIT):
        try:
            return self.transport.send(method, PREFIX + path, data=data,
                                       headers=self.credentials | (headers or {}), limit=limit)
        except ValueError as error:
            if str(error) == "WORKER_RESPONSE_LIMIT":
                raise ClientResponseError("WORKER_RESPONSE_INVALID") from error
            raise

    def _json(self, method, path, schema, codes, *, headers=None, data=None):
        status, _, body = self._send(method, path, headers=headers, data=data)
        try:
            raw = parse_json(body)
        except (UnicodeDecodeError, ValueError) as error:
            raise ClientResponseError("WORKER_RESPONSE_INVALID") from error
        if status not in codes:
            try:
                error = validate("Error", raw)
            except Fault as schema_error:
                raise ClientResponseError("WORKER_RESPONSE_INVALID") from schema_error
            raise Fault(status, error["code"], error["retryable"])
        try:
            return validate(schema, raw)
        except Fault as schema_error:
            raise ClientResponseError("WORKER_RESPONSE_INVALID") from schema_error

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
        raise ClientError("LOCAL_INPUT_INVALID", "Local input file exceeds the supported size limit.")
    return data


def resolve_reference_path(value):
    if not isinstance(value, str) or not value:
        raise ClientError("LOCAL_INPUT_INVALID", "Reference entry path is missing or invalid.")
    candidate = Path(value)
    if candidate.is_absolute() or candidate.exists():
        return candidate
    repo_candidate = REPOSITORY / candidate
    if repo_candidate.exists():
        return repo_candidate
    return candidate


def _load_run_inputs(prepared_path, slot_id):
    try:
        prepared = parse_json(read_bounded(prepared_path, 65536))
        slot = next(item for item in prepared["slots"] if item["spec"]["slotId"] == slot_id)
        references = [
            (entry["mime"], read_bounded(resolve_reference_path(entry["path"]), IMAGE_LIMIT))
            for entry in slot["references"]
        ]
        return slot["spec"], references
    except ClientError:
        raise
    except (KeyError, OSError, StopIteration, TypeError, UnicodeDecodeError, ValueError) as error:
        raise ClientError("LOCAL_INPUT_INVALID") from error


def main(argv=None, *, env=None, dotenv_path=DOTENV_PATH, transport_factory=HttpTransport):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=None)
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
    args = parser.parse_args(argv)
    try:
        config = resolve_config(cli_url=args.url, env=env, dotenv_path=dotenv_path)
        transport = transport_factory(config.url, expected_host=config.expected_host)
        client = Client(transport, config.token)
        if args.command == "capabilities":
            try:
                result = client.capabilities()
            except OSError as error:
                raise ClientError("WORKER_CONNECTION_FAILED") from error
        elif args.command in ("cancel", "status"):
            try:
                result = getattr(client, args.command)(args.attempt, args.epoch)
            except OSError as error:
                raise ClientError("WORKER_CONNECTION_FAILED") from error
        else:
            spec, references = _load_run_inputs(args.prepared, args.slot)
            try:
                path = private_path(args.output)
            except ValueError as error:
                raise ClientError("LOCAL_OUTPUT_INVALID") from error
            if path.exists():
                raise ClientError("LOCAL_OUTPUT_INVALID")
            try:
                result, data = client.execute(spec, references, args.attempt, args.timeout)
            except OSError as error:
                raise ClientError("WORKER_CONNECTION_FAILED") from error
            opened = False
            try:
                with path.open("xb") as output:
                    opened = True
                    output.write(data)
            except OSError as error:
                if opened:
                    path.unlink(missing_ok=True)
                raise ClientError("LOCAL_OUTPUT_INVALID") from error
            result["mode"] = "SIMULATED" if result["runtimeRevision"].startswith("mock-") else "REMOTE"
        print(json.dumps(result))
        return 0
    except ExecutionError as error:
        print(json.dumps({"code": str(error), "receipt": error.receipt}), file=sys.stderr)
    except Fault as error:
        print(json.dumps(error.wire()), file=sys.stderr)
    except ClientError as error:
        print(json.dumps(error.wire()), file=sys.stderr)
    except ValueError as error:
        code = str(error)
        if SAFE_CODE_RE.fullmatch(code):
            message = CLIENT_ERROR_MESSAGES.get(code, "Design Worker client validation failed.")
            print(json.dumps({"code": code, "message": message}), file=sys.stderr)
        else:
            print(json.dumps({"code": "WORKER_CLIENT_FAILED",
                              "message": CLIENT_ERROR_MESSAGES["WORKER_CLIENT_FAILED"]}), file=sys.stderr)
    except (KeyError, OSError, TypeError, StopIteration):
        print(json.dumps({"code": "WORKER_CLIENT_FAILED",
                          "message": CLIENT_ERROR_MESSAGES["WORKER_CLIENT_FAILED"]}), file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
