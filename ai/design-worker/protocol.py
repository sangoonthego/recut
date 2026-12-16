"""Shared Design r1 schemas and bounded, credential-safe HTTP transport."""

import hashlib
import json
import re
import time
from datetime import datetime, timezone
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

import rfc8785
from jsonschema import Draft202012Validator, FormatChecker
from PIL import Image
from referencing import Registry, Resource

PROTOCOL = "design-worker.v1"
JSON_LIMIT = 65536
ID = re.compile(r"[A-Za-z0-9_-]{1,100}")
SHA = re.compile(r"[a-f0-9]{64}")
IMAGE_LIMIT = 2 * 1024 * 1024
OUTPUT_LIMIT = 16 * 1024 * 1024
MEDIA = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
REPOSITORY = Path(__file__).resolve().parents[2]
SCHEMAS = REPOSITORY / "contracts" / "schemas"
SCHEMA_ORIGIN = "https://schemas.recut.invalid/"


class Fault(Exception):
    def __init__(self, status, code, retryable=False):
        super().__init__(code)
        self.status = status
        self.code = code
        self.retryable = retryable

    def wire(self):
        return {"code": self.code, "retryable": self.retryable}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def digest(value):
    return sha(rfc8785.dumps(value))


def unsigned(value, key):
    return digest({name: data for name, data in value.items() if name != key})


def safe_id(value):
    return isinstance(value, str) and ID.fullmatch(value) is not None


def private_path(value):
    path = Path(value).absolute()
    if (".." in path.parts or path.resolve().is_relative_to(REPOSITORY) or any(
            p.name.lower() == ".recut-data" or p.is_symlink() or getattr(p, "is_junction", lambda: False)()
            for p in (path, *path.parents))):
        raise ValueError("DESIGN_PRIVATE_PATH_INVALID")
    return path


def parse_json(data):
    def unique(pairs):
        result = dict(pairs)
        if len(result) != len(pairs):
            raise ValueError("duplicate member")
        return result

    def not_json(_):
        raise ValueError("non-JSON number")

    return json.loads(data.decode("utf-8"), object_pairs_hook=unique, parse_constant=not_json)


@lru_cache
def registry():
    files = ("foundation.json", "design-generation-v1.json", "design-generation-ai-v1.json",
             "design-generation-worker-v1.json")
    return Registry().with_resources(
        (SCHEMA_ORIGIN + name, Resource.from_contents(parse_json((SCHEMAS / name).read_bytes())))
        for name in files
    )


@lru_cache
def validator(name, surface):
    uri = f"{SCHEMA_ORIGIN}design-generation-{surface}-v1.json#/$defs/{name}"
    return Draft202012Validator({"$ref": uri}, registry=registry(), format_checker=FormatChecker())


def validate(name, value, surface="worker"):
    if not validator(name, surface).is_valid(value):
        raise Fault(422, "WORKER_INVALID_INPUT")
    return value


def iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def timestamp(value):
    instant = datetime.fromisoformat(value)
    if instant.tzinfo is None:
        raise ValueError("timezone required")
    return instant.timestamp()


def decoded_size(data, mime):
    if mime not in MEDIA:
        raise Fault(415, "WORKER_MEDIA_TYPE")
    try:
        with Image.open(BytesIO(data), formats=[MEDIA[mime]]) as image:
            width, height = image.size
            if not (1 <= width <= 4096 and 1 <= height <= 4096) or getattr(image, "is_animated", False):
                raise ValueError("image bounds")
            image.verify()
        with Image.open(BytesIO(data), formats=[MEDIA[mime]]) as image:
            image.load()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
        raise Fault(422, "WORKER_INTEGRITY_FAILED") from error
    return width, height


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class HttpTransport:
    def __init__(self, origin, *, expected_host=None, loopback_only=False, timeout=10):
        parsed = urlsplit(origin)
        loopback = parsed.hostname in ("127.0.0.1", "localhost", "::1")
        if (not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment
                or parsed.path not in ("", "/")
                or (loopback_only and not loopback)
                or (parsed.scheme != "https" and not (parsed.scheme == "http" and loopback))
                or (not loopback and parsed.hostname != expected_host)):
            raise ValueError("WORKER_ORIGIN_INVALID")
        if not 0 < timeout <= 60:
            raise ValueError("WORKER_TIMEOUT_INVALID")
        self.origin = origin.rstrip("/")
        self.timeout = timeout
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def send(self, method, path, *, data=None, headers=None, limit=JSON_LIMIT):
        if not path.startswith("/") or path.startswith("//"):
            raise ValueError("WORKER_PATH_INVALID")
        request = Request(self.origin + path, data=data, headers=headers or {}, method=method)
        deadline = time.monotonic() + self.timeout
        try:
            stream = self.opener.open(request, timeout=self.timeout)
        except HTTPError as response:
            stream = response
        with stream:
            body = bytearray()
            while True:
                if time.monotonic() >= deadline:
                    raise TimeoutError("WORKER_TRANSFER_TIMEOUT")
                chunk = stream.read1(min(65536, limit + 1 - len(body)))
                if not chunk:
                    break
                body.extend(chunk)
                if len(body) > limit:
                    raise ValueError("WORKER_RESPONSE_LIMIT")
            return stream.code, stream.headers, bytes(body)
