"""Official Vimeo metadata and explicitly authorized, bounded media acquisition.

No watch-page HTML, player configuration, playback links or stream extraction.
Discovery records remain separate from the existing local audit manifest.
"""

from dataclasses import asdict
from datetime import datetime, timezone
import http.client
import json
import os
from pathlib import Path
import re
import socket
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

from .media import Limits, MediaError, decode_and_extract, discover_tools, probe_video
from .records import InventoryError, VideoMetadata, canonical_json, fingerprint, is_link, validate_video_metadata
from .workflow import (Config, VisualConfig, _atomic_write, _hash_source, _output_dir, _output_file,
                       _output_lock, run_audit, run_visual_review)

VERSION = "vimeo-acquisition-1"
SEARCH_TERMS = (
    "cinematic face serum commercial", "luxury skincare commercial",
    "premium serum product film", "skincare macro product cinematography",
    "liquid texture beauty commercial", "serum dropper product advertisement",
    "minimalist skincare product commercial", "luxury moisturizer commercial",
    "beauty product hero commercial",
)
ROLES = {"PRIMARY_STYLE_REFERENCE", "SUPPORTING_STYLE_REFERENCE", "SUPPORTING_TEXTURE_REFERENCE",
         "ADDITIONAL_SERUM_REFERENCE", "DISCOVERED_REFERENCE"}


class ProviderError(RuntimeError):
    def __init__(self, code: str, status: int | None = None):
        super().__init__(code)
        self.code, self.status = code, status


def vimeo_id(value: str) -> str:
    """Accept numeric IDs or public watch URLs; reject private tokens and other hosts."""
    if not isinstance(value, str):
        raise ValueError("Vimeo identity must be a string")
    if re.fullmatch(r"[1-9][0-9]{0,14}", value):
        return value
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or parsed.netloc not in {"vimeo.com", "www.vimeo.com"}
            or parsed.fragment or (parsed.query and not re.fullmatch(r"p=[A-Za-z0-9]+", parsed.query))):
        raise ValueError("expected a public HTTPS Vimeo watch URL")
    match = re.fullmatch(r"/([1-9][0-9]{0,14})/?", parsed.path)
    if not match:
        raise ValueError("expected a numeric public Vimeo watch URL")
    return match[1]


def watch_url(value: str) -> str:
    return "https://vimeo.com/" + vimeo_id(value)


def _read_json(path: Path) -> dict:
    if path.stat().st_size > 4 * 1024**2:
        raise ValueError("JSON input exceeds 4 MiB")
    def unique(pairs):
        row = {}
        for key, value in pairs:
            if key in row:
                raise ValueError("duplicate JSON key")
            row[key] = value
        return row
    document = json.loads(path.read_bytes(), object_pairs_hook=unique)
    if not isinstance(document, dict):
        raise ValueError("expected a JSON object")
    return document


def _permissions(row: dict) -> dict:
    result = {"rights_status": row.get("rights_status", "unknown"),
              "download_authorization_status": row.get("download_authorization_status", "unknown"),
              "rights_evidence_ref": row.get("rights_evidence_ref"),
              "reference_analysis_allowed": row.get("reference_analysis_allowed", False),
              "training_allowed": row.get("training_allowed", False),
              "redistribution_allowed": row.get("redistribution_allowed", False)}
    if result["rights_status"] not in {"unknown", "confirmed", "restricted", "denied"}:
        raise ValueError("invalid rights status")
    if result["download_authorization_status"] not in {"unknown", "authorized", "denied"}:
        raise ValueError("invalid download authorization")
    for key in ("reference_analysis_allowed", "training_allowed", "redistribution_allowed"):
        if type(result[key]) is not bool:
            raise ValueError("permissions must be boolean")
    evidence = result["rights_evidence_ref"]
    if evidence is not None and (not isinstance(evidence, str) or not evidence.strip() or len(evidence) > 2048):
        raise ValueError("invalid rights evidence reference")
    if (any(result[k] for k in ("reference_analysis_allowed", "training_allowed", "redistribution_allowed"))
            or result["download_authorization_status"] == "authorized"):
        if result["rights_status"] != "confirmed" or not evidence:
            raise ValueError("permissions require confirmed rights and explicit evidence")
    return result


def load_sources(seeds: Path, candidates: Path | None = None) -> tuple[list[dict], int]:
    document = _read_json(seeds)
    if type(document.get("schema_version")) is not int or document["schema_version"] != 1 or document.get("provider") != "vimeo":
        raise ValueError("expected version 1 Vimeo seed configuration")
    rows = document.get("sources")
    if not isinstance(rows, list) or not rows:
        raise ValueError("nonempty sources required")
    inputs = [(row, True) for row in rows]
    if candidates:
        extra = _read_json(candidates)
        if type(extra.get("schema_version")) is not int or extra["schema_version"] != 1 or not isinstance(extra.get("sources"), list):
            raise ValueError("expected version 1 discovered sources")
        inputs.extend((row, False) for row in extra["sources"])
    if len(inputs) > 500:
        raise ValueError("at most 500 input references per run")
    merged = {}
    for row, seed in inputs:
        if not isinstance(row, dict):
            raise ValueError("source must be an object")
        identity = vimeo_id(row["watch_url"])
        if seed and row.get("provider_video_id") != identity:
            raise ValueError("seed provider ID and URL disagree")
        if seed and (row.get("source_role") not in ROLES or not row.get("category")
                     or not isinstance(row.get("search_tags"), list) or not row.get("source_attribution")):
            raise ValueError("seed role, category, tags and attribution required")
        if row.get("source_role", "DISCOVERED_REFERENCE") not in ROLES:
            raise ValueError("invalid source role")
        provenance = {"original_url": row["watch_url"], "method": "explicit_seed" if seed else "web_search",
                      "keyword": None if seed else row.get("discovery_keyword"),
                      "evidence_ref": "user-approved task seeds" if seed else row.get("evidence_ref")}
        if not seed and (not provenance["keyword"] or not provenance["evidence_ref"]):
            raise ValueError("discovered URLs require a keyword and evidence reference")
        source = {"provider_video_id": identity, "watch_url": watch_url(identity), "is_seed": seed,
                  "source_role": row.get("source_role", "DISCOVERED_REFERENCE"),
                  "category": row.get("category", "beauty/skincare candidate"),
                  "search_tags": row.get("search_tags", []),
                  "source_attribution": row.get("source_attribution"),
                  "provenance": [provenance], **_permissions(row)}
        if identity in merged:
            # First seed retains its declared role and permissions; all discovery evidence survives.
            merged[identity]["provenance"].append(provenance)
        else:
            merged[identity] = source
    return [merged[key] for key in sorted(merged)], len(inputs) - len(merged)


def _url_allowed(url: str, media: bool, allow_local: bool) -> None:
    parsed = urlsplit(url)
    if allow_local and parsed.scheme == "http" and parsed.hostname == "127.0.0.1":
        return
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise ProviderError("UNSAFE_PROVIDER_URL")
    if not media:
        if parsed.hostname not in {"api.vimeo.com", "vimeo.com"}:
            raise ProviderError("UNSAFE_PROVIDER_URL")
    else:
        import ipaddress
        try:
            addresses = socket.getaddrinfo(parsed.hostname, 443, type=socket.SOCK_STREAM)
            if not addresses or any(not ipaddress.ip_address(address[4][0]).is_global for address in addresses):
                raise ProviderError("UNSAFE_MEDIA_HOST")
        except OSError as error:
            raise ProviderError("NETWORK_ERROR") from error


class _Redirects(HTTPRedirectHandler):
    def __init__(self, media: bool, local: bool):
        self.media, self.local = media, local

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _url_allowed(newurl, self.media, self.local)
        if req.has_header("Authorization") and urlsplit(newurl).hostname != "api.vimeo.com":
            raise ProviderError("AUTH_REDIRECT_BLOCKED")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


class Vimeo:
    """Small synchronous official-interface client. Test loopback is an explicit injection."""
    def __init__(self, token: str | None = None, *, timeout: int = 20, attempts: int = 3,
                 allow_local: bool = False, sleep=time.sleep):
        if not 1 <= timeout <= 60 or not 1 <= attempts <= 3:
            raise ValueError("timeout 1–60 seconds; attempts 1–3")
        self.token, self.timeout, self.attempts = token, timeout, attempts
        self.allow_local, self.sleep = allow_local, sleep
        self.events = []
        self.rate_limited = False

    def open(self, url: str, *, media: bool = False):
        _url_allowed(url, media, self.allow_local)
        if self.rate_limited:
            raise ProviderError("RATE_LIMITED_RUN_STOPPED", 429)
        headers = {"User-Agent": "ReCut-reference-discovery/1", "Accept": "video/mp4" if media else "application/json"}
        if self.token and not media and urlsplit(url).hostname == "api.vimeo.com":
            headers["Authorization"] = "Bearer " + self.token
        for attempt in range(1, self.attempts + 1):
            try:
                handlers = [_Redirects(media, self.allow_local)]
                if self.allow_local:
                    handlers.append(ProxyHandler({}))
                response = build_opener(*handlers).open(Request(url, headers=headers), timeout=self.timeout)
                self.events.append({"interface": "media" if media else urlsplit(url).path,
                                    "status": response.status, "attempt": attempt})
                return response
            except HTTPError as error:
                status = error.code
                self.events.append({"interface": "media" if media else urlsplit(url).path,
                                    "status": status, "attempt": attempt})
                error.close()
                if status == 429:
                    # Stop the complete provider run. Never retry before a ban expires.
                    self.rate_limited = True
                    raise ProviderError("RATE_LIMITED", status) from None
                if status >= 500 and attempt < self.attempts:
                    self.sleep(attempt)
                    continue
                raise ProviderError({401: "UNAUTHENTICATED", 403: "FORBIDDEN", 404: "NOT_FOUND"}.get(status, "HTTP_ERROR"), status) from None
            except (URLError, OSError, TimeoutError):
                if attempt < self.attempts:
                    self.sleep(attempt)
                    continue
                raise ProviderError("NETWORK_ERROR") from None
        raise ProviderError("NETWORK_ERROR")

    def json(self, url: str) -> dict:
        try:
            with self.open(url) as response:
                if response.headers.get_content_type() != "application/json":
                    raise ProviderError("INVALID_JSON_CONTENT_TYPE")
                started = time.monotonic()
                chunks, size = [], 0
                while block := response.read1(65536):
                    size += len(block)
                    if size > 2 * 1024**2:
                        raise ProviderError("METADATA_SIZE_LIMIT")
                    if time.monotonic() - started > self.timeout:
                        raise ProviderError("METADATA_RESPONSE_TIMEOUT")
                    chunks.append(block)
                data = b"".join(chunks)
            document = json.loads(data)
            if not isinstance(document, dict):
                raise ValueError()
            return document
        except (ValueError, http.client.HTTPException, OSError):
            raise ProviderError("INVALID_METADATA_RESPONSE") from None

    def oembed(self, identity: str) -> dict:
        return self.json("https://vimeo.com/api/oembed.json?" + urlencode({"url": watch_url(identity)}))

    def video(self, identity: str) -> dict:
        if not self.token:
            raise ProviderError("TOKEN_NOT_CONFIGURED")
        return self.json("https://api.vimeo.com/videos/" + vimeo_id(identity))

    def search(self, keyword: str) -> list[dict]:
        if not self.token:
            raise ProviderError("TOKEN_NOT_CONFIGURED")
        result = self.json("https://api.vimeo.com/videos?" + urlencode({"query": keyword, "per_page": 50, "page": 1}))
        if not isinstance(result.get("data"), list):
            raise ProviderError("INVALID_SEARCH_RESPONSE")
        return result["data"]


def parse_metadata(document: dict, identity: str, *, api: bool = False) -> dict:
    if api:
        if document.get("uri") != "/videos/" + identity:
            raise ProviderError("METADATA_ID_MISMATCH")
        title, creator = document.get("name"), document.get("user", {}).get("name")
        thumbnail = (document.get("pictures") or {}).get("base_link")
    else:
        if str(document.get("video_id")) != identity:
            raise ProviderError("METADATA_ID_MISMATCH")
        title, creator = document.get("title"), document.get("author_name")
        thumbnail = document.get("thumbnail_url")
    if not isinstance(title, str) or not title.strip() or not isinstance(creator, str) or not creator.strip():
        raise ProviderError("INCOMPLETE_METADATA")
    if document.get("description") is not None and not isinstance(document["description"], str):
        raise ProviderError("INVALID_METADATA_RESPONSE")
    return {"title": title, "creator": creator, "description": document.get("description"),
            "thumbnail_url": thumbnail, "duration_seconds": document.get("duration"),
            "metadata_interface": "vimeo_api" if api else "vimeo_oembed"}


def classify(metadata: dict) -> tuple[str, list[dict]]:
    """Categorical text evidence only, never a measured visual-similarity score."""
    evidence = []
    for field in ("title", "description"):
        text = metadata.get(field)
        if not isinstance(text, str):
            continue
        terms = [term for term in ("serum", "skincare", "skin care", "cream", "beauty", "oil", "water", "macro",
                 "texture", "cinematic", "luxury", "premium", "minimal", "product", "commercial", "application") if term in text.casefold()]
        if terms:
            evidence.append({"field": field, "matched_terms": terms})
    text = " ".join(str(metadata.get(k) or "") for k in ("title", "description")).casefold()
    if not metadata.get("title"):
        return "UNVERIFIED", evidence
    beauty = any(term in text for term in ("serum", "skincare", "skin care", "cream", "beauty"))
    style = any(term in text for term in ("macro", "texture", "cinematic", "luxury", "premium", "minimal"))
    if beauty and style and any(term in text for term in ("commercial", "product", "film")):
        return "STRONG_MATCH", evidence
    if beauty or ("oil" in text and "water" in text and "texture" in text):
        return "POSSIBLE_MATCH", evidence
    return "WEAK_MATCH", evidence


def _prepare_root(output: Path, inputs: list[Path]) -> Path:
    # Reject links before resolving them, including any existing parent component.
    output = output.absolute()
    if any(is_link(path) for path in (output, *output.parents)) or ".recut-data" in {p.casefold() for p in output.parts}:
        raise ValueError("unsafe discovery output root")
    output = output.resolve()
    reserved = {output / name for name in ("candidates.json", "discovery-report.json", "authorized-inventory.json")}
    if any(path.resolve() in reserved or any(path.resolve().is_relative_to(output / name)
            for name in ("checkpoints", "authorized-media", "staging", "reference-corpus", "cpu-preprocessing")) for path in inputs):
        raise ValueError("discovery input overlaps managed publication paths")
    output.mkdir(parents=True, exist_ok=True)
    for name in ("checkpoints", "authorized-media", "staging"):
        _output_dir(output / name)
    return output


def _get_metadata(source: dict, root: Path, client: Vimeo, resume: bool) -> tuple[dict, bool, dict | None, list[dict]]:
    identity = source["provider_video_id"]
    checkpoint = root / "checkpoints" / (identity + ".metadata.json")
    _output_file(checkpoint)
    key = fingerprint([VERSION, identity, bool(client.token)])
    if resume and checkpoint.exists():
        try:
            cached = _read_json(checkpoint)
            if cached["key"] == key and cached["digest"] == fingerprint(cached["metadata"]):
                return cached["metadata"], True, None, cached.get("diagnostics", [])
        except (KeyError, ValueError, OSError):
            pass
    diagnostics, api_document = [], None
    if client.token:
        try:
            api_document = client.video(identity)
            metadata = parse_metadata(api_document, identity, api=True)
        except (ProviderError, TypeError, AttributeError) as error:
            diagnostics.append({"stage": "api_metadata", "code": getattr(error, "code", "INVALID_METADATA_RESPONSE")})
            api_document = None
    if api_document is None:
        metadata = parse_metadata(client.oembed(identity), identity)
    _atomic_write(checkpoint, canonical_json({"key": key, "metadata": metadata,
                                            "diagnostics": diagnostics, "digest": fingerprint(metadata)}))
    return metadata, False, api_document, diagnostics


def _authorized(row: dict) -> bool:
    return (row["rights_status"] == "confirmed" and bool(row["rights_evidence_ref"])
            and row["reference_analysis_allowed"] is True and row["download_authorization_status"] == "authorized")


def acquire(row: dict, root: Path, client: Vimeo, tools, limits: Limits, *, resume: bool = True,
            api_document: dict | None = None) -> bool:
    """Validate a download before content-addressed publication. Return checkpoint reuse."""
    if not _authorized(row):
        row["download_status"] = "BLOCKED_NOT_AUTHORIZED"
        return False
    identity = row["provider_video_id"]
    checkpoint = root / "checkpoints" / (identity + ".media.json")
    _output_file(checkpoint)
    key = fingerprint([VERSION, identity, tools.versions, asdict(limits),
                       {k: row[k] for k in _permissions(row)}])
    if resume and checkpoint.exists():
        try:
            previous = _read_json(checkpoint)
            digest = previous["content_sha256"]
            if not re.fullmatch(r"[0-9a-f]{64}", digest):
                raise ValueError()
            path = root / "authorized-media" / (digest + ".mp4")
            _output_file(path)
            certificate = {"content_sha256": digest, "media_metadata": previous["media_metadata"]}
            if (previous["key"] == key and previous["certificate_digest"] == fingerprint(certificate)
                    and _hash_source(path, path.stat(), limits.max_file_bytes) == digest):
                row.update(content_sha256=digest, local_media_path=path.relative_to(root).as_posix(),
                           download_status="VALIDATED", media_metadata=previous["media_metadata"],
                           authorized_download_method="official_api_download", account_access="AVAILABLE")
                return True
        except (KeyError, ValueError, OSError):
            pass
    document = api_document if api_document is not None else client.video(identity)
    if document.get("uri") != "/videos/" + identity:
        raise ProviderError("METADATA_ID_MISMATCH")
    choices = [item for item in (document.get("download") or [])
               if isinstance(item, dict) and item.get("type") == "video/mp4" and isinstance(item.get("link"), str)]
    if not choices:
        row["download_status"] = "BLOCKED_NO_OFFICIAL_DOWNLOAD"
        return False
    choice = min(choices, key=lambda item: (item.get("size") or limits.max_file_bytes, item.get("quality") or ""))
    if type(choice.get("size")) is int and choice["size"] > limits.max_file_bytes:
        raise ProviderError("DOWNLOAD_SIZE_LIMIT")
    row.update(authorized_download_method="official_api_download", account_access="AVAILABLE")
    # A named temporary file is never treated as a resumable, validated media artifact.
    temporary = root / "staging" / (identity + ".part")
    _output_file(temporary)
    temporary.unlink(missing_ok=True)
    try:
        started = time.monotonic()
        with client.open(choice["link"], media=True) as response, temporary.open("xb") as handle:
            if response.headers.get_content_type() != "video/mp4":
                raise ProviderError("INVALID_MEDIA_CONTENT_TYPE")
            declared = response.headers.get("Content-Length")
            expected = int(declared) if declared else None
            if expected is not None and not 0 < expected <= limits.max_file_bytes:
                raise ProviderError("DOWNLOAD_SIZE_LIMIT")
            size = 0
            while block := response.read1(65536):
                size += len(block)
                if size > limits.max_file_bytes:
                    raise ProviderError("DOWNLOAD_SIZE_LIMIT")
                if time.monotonic() - started > limits.timeout_seconds:
                    raise ProviderError("DOWNLOAD_TIMEOUT")
                handle.write(block)
            if not size or (expected is not None and size != expected):
                raise ProviderError("DOWNLOAD_TRUNCATED")
            handle.flush()
            os.fsync(handle.fileno())
        digest = _hash_source(temporary, temporary.stat(), limits.max_file_bytes)
        destination = root / "authorized-media" / (digest + ".mp4")
        _output_file(destination)
        decode_key = fingerprint([VERSION, digest, tools.versions, asdict(limits)])
        decode_checkpoint = root / "checkpoints" / (digest + ".decode.json")
        _output_file(decode_checkpoint)
        metadata = None
        if destination.exists():
            if _hash_source(destination, destination.stat(), limits.max_file_bytes) != digest:
                raise ProviderError("EXISTING_CONTENT_HASH_MISMATCH")
            if resume and decode_checkpoint.exists():
                try:
                    previous = _read_json(decode_checkpoint)
                    if (previous["key"] == decode_key
                            and previous["digest"] == fingerprint(previous["media_metadata"])):
                        validate_video_metadata(VideoMetadata(**previous["media_metadata"]))
                        metadata = previous["media_metadata"]
                except (KeyError, TypeError, ValueError, OSError):
                    pass
        if metadata is None:
            probe = probe_video(temporary, tools, limits)
            decode_and_extract(temporary, probe, (), root / "staging", tools, limits)
            metadata = asdict(probe.metadata)
        if not destination.exists():
            os.replace(temporary, destination)
        _atomic_write(decode_checkpoint, canonical_json({"key": decode_key, "media_metadata": metadata,
                                                       "digest": fingerprint(metadata)}))
        certificate = {"content_sha256": digest, "media_metadata": metadata}
        _atomic_write(checkpoint, canonical_json({"key": key, **certificate, "certificate_digest": fingerprint(certificate)}))
        row.update(download_status="VALIDATED", content_sha256=digest,
                   local_media_path=destination.relative_to(root).as_posix(), media_metadata=metadata)
        return False
    except (http.client.HTTPException, OSError) as error:
        raise ProviderError("DOWNLOAD_INTERRUPTED") from error
    finally:
        temporary.unlink(missing_ok=True)


def run_discovery(seeds: Path, output_root: Path, *, candidate_urls: Path | None = None,
                  token: str | None = None, acquire_media: bool = False, resume: bool = True,
                  search: bool = True, ffprobe: str = "ffprobe", ffmpeg: str = "ffmpeg",
                  limits: Limits = Limits(), client: Vimeo | None = None,
                  cpu_preprocess: bool = False, font_file: Path | None = None) -> dict:
    if cpu_preprocess and (not acquire_media or font_file is None or not font_file.is_file()):
        raise ValueError("CPU preprocessing requires acquisition and an explicit existing font file")
    sources, duplicates = load_sources(seeds, candidate_urls)
    configuration_digest = fingerprint({"seeds": _read_json(seeds),
        "candidate_urls": _read_json(candidate_urls) if candidate_urls else None})
    root = _prepare_root(output_root, [seeds] + ([candidate_urls] if candidate_urls else []))
    client = client or Vimeo(token)
    started = datetime.now(timezone.utc).isoformat()
    search_status = "NOT_CONFIGURED" if not client.token else "NOT_RUN"
    search_diagnostics = []
    with _output_lock(root):
        if search and client.token:
            search_status = "AVAILABLE"
            indexed = {row["provider_video_id"]: row for row in sources}
            for keyword in SEARCH_TERMS:
                try:
                    for item in client.search(keyword):
                        try:
                            identity = vimeo_id(item.get("link", ""))
                        except (AttributeError, ValueError):
                            search_diagnostics.append({"code": "INVALID_SEARCH_ID", "keyword": keyword})
                            continue
                        provenance = {"original_url": item["link"], "method": "vimeo_api_search", "keyword": keyword,
                                      "evidence_ref": "https://api.vimeo.com/videos"}
                        if identity in indexed:
                            indexed[identity]["provenance"].append(provenance)
                            duplicates += 1
                        elif len(indexed) < 50:
                            indexed[identity] = {"provider_video_id": identity, "watch_url": watch_url(identity),
                                "is_seed": False, "source_role": "DISCOVERED_REFERENCE", "category": "beauty/skincare candidate",
                                "source_attribution": None, "search_tags": [], "provenance": [provenance], **_permissions({})}
                except (ProviderError, ValueError) as error:
                    search_status = "BLOCKED"
                    search_diagnostics.append({"code": getattr(error, "code", "INVALID_SEARCH_ID"), "keyword": keyword})
                    break
            sources = list(indexed.values())
        tools = discover_tools(ffprobe, ffmpeg) if acquire_media and any(_authorized(row) for row in sources) else None
        records, reused_metadata, reused_media = [], 0, 0
        for source in sorted(sources, key=lambda item: item["provider_video_id"]):
            identity = source["provider_video_id"]
            row = {**source, "schema_version": 1, "processing_version": VERSION,
                   "candidate_id": "vimeo-" + identity, "provider": "vimeo",
                   "discovery_method": source["provenance"][0]["method"],
                   "discovery_keyword": source["provenance"][0]["keyword"],
                   "title": None, "creator": None, "description": None,
                   "metadata_status": "UNAVAILABLE", "public_viewable": "UNKNOWN",
                   "account_access": "NOT_CONFIGURED" if not client.token else "UNKNOWN",
                   "authorized_download_method": None, "download_status": "BLOCKED_NOT_AUTHORIZED",
                   "content_sha256": None, "local_media_path": None, "diagnostics": []}
            api_document = None
            try:
                metadata, reused, api_document, diagnostics = _get_metadata(source, root, client, resume)
                reused_metadata += int(reused)
                row.update(metadata, metadata_status="AVAILABLE")
                # oEmbed resolves embeddable metadata, not a playback test or rights grant.
                row["public_viewable"] = "NOT_PLAYBACK_TESTED"
                row["diagnostics"].extend(diagnostics)
                if metadata["metadata_interface"] == "vimeo_api":
                    row["account_access"] = "AVAILABLE"
                elif any(d["code"] in {"UNAUTHENTICATED", "FORBIDDEN"} for d in diagnostics):
                    row["account_access"] = "DENIED"
            except (ProviderError, TypeError, ValueError, AttributeError) as error:
                row["diagnostics"].append({"stage": "metadata", "code": getattr(error, "code", "INVALID_METADATA_RESPONSE")})
            row["relevance_class"], row["relevance_evidence"] = classify(row)
            if _authorized(row):
                row["download_status"] = "NOT_REQUESTED" if not acquire_media else "PENDING"
                if row["relevance_class"] not in {"STRONG_MATCH", "POSSIBLE_MATCH"}:
                    row["download_status"] = "BLOCKED_RELEVANCE_UNVERIFIED"
                elif acquire_media:
                    try:
                        reused_media += int(acquire(row, root, client, tools, limits, resume=resume, api_document=api_document))
                    except (ProviderError, MediaError, ValueError) as error:
                        code = getattr(error, "code", getattr(getattr(error, "diagnostic", None), "code", "INVALID_MEDIA_RESPONSE"))
                        row["download_status"] = "BLOCKED_API_ACCESS" if code in {"TOKEN_NOT_CONFIGURED", "UNAUTHENTICATED", "FORBIDDEN"} else "FAILED"
                        row["diagnostics"].append({"stage": "acquisition", "code": code})
            records.append(row)
        order = {name: index for index, name in enumerate(("STRONG_MATCH", "POSSIBLE_MATCH", "WEAK_MATCH", "UNVERIFIED"))}
        records.sort(key=lambda row: (order[row["relevance_class"]], row["candidate_id"]))
        _atomic_write(root / "candidates.json", canonical_json({"schema_version": 1, "processing_version": VERSION, "candidates": records}))
        valid = [row for row in records if row["download_status"] == "VALIDATED"]
        audit_status = "NOT_RUN"
        audit_reused = 0
        cpu = {"status": "NOT_RUN", "processed": 0, "reused": 0, "failures": 0, "manifest": None,
               "diagnostics": []}
        if valid:
            inventory = {"schema_version": 1, "sources": [{"source_id": row["candidate_id"],
                "relative_path": Path(row["local_media_path"]).name, "source_type": "other", "source_ref": row["watch_url"],
                **{key: row[key] for key in ("rights_status", "reference_analysis_allowed", "training_allowed", "rights_evidence_ref")}}
                for row in sorted(valid, key=lambda row: row["candidate_id"])]}
            _atomic_write(root / "authorized-inventory.json", canonical_json(inventory))
            result = run_audit(Config(root / "authorized-media", root / "authorized-inventory.json", root / "reference-corpus",
                                      ffprobe, ffmpeg, 5, resume, limits, content_cache=cpu_preprocess))
            audit_status = result.manifest.validation_status
            audit_reused = result.reused_videos
            if cpu_preprocess:
                try:
                    visual = run_visual_review(VisualConfig(Config(
                        root / "authorized-media", root / "authorized-inventory.json", root / "cpu-preprocessing",
                        ffprobe, ffmpeg, 5, resume, limits, content_cache=True), font_file=font_file))
                    cpu.update(status=visual["validation_status"], processed=visual["report"]["processed"],
                               reused=visual["reused"], manifest=visual["manifest"],
                               failures=len(visual["report"]["unavailable_videos"]) + len(visual["report"]["source_failures"]))
                except (InventoryError, MediaError, OSError, ValueError) as error:
                    diagnostic = getattr(error, "diagnostic", None)
                    cpu.update(status="partial", failures=len({r["content_sha256"] for r in valid}),
                               diagnostics=[{"stage": "cpu_preprocessing", "code": diagnostic.code if diagnostic else "CPU_STAGE_FAILED"}])
        report = {"schema_version": 1, "processing_version": VERSION, "started_at": started,
                  "configuration_fingerprint": configuration_digest, "simulated": client.allow_local,
                  "search_status": search_status, "search_diagnostics": search_diagnostics,
                  "official_api_access": "NOT_CONFIGURED" if not client.token else ("AVAILABLE" if any(r.get("metadata_interface") == "vimeo_api" for r in records) else "BLOCKED"),
                  "unique_candidates": len(records), "seed_candidates": sum(r["is_seed"] for r in records),
                  "new_candidates": sum(not r["is_seed"] for r in records), "duplicates_suppressed": duplicates,
                  "metadata_available": sum(r["metadata_status"] == "AVAILABLE" for r in records),
                  "metadata_reused": reused_metadata, "media_reused": reused_media,
                  "authorized_downloads_requested": acquire_media,
                  "rights_authorized_candidates": sum(_authorized(r) for r in records),
                  "download_status_counts": {status: sum(r["download_status"] == status for r in records)
                      for status in sorted({r["download_status"] for r in records})},
                  "training_eligible_videos": sum(r["training_allowed"] and r["download_status"] == "VALIDATED" for r in records),
                  "validated_media_records": len(valid), "unique_media_files": len({r["content_sha256"] for r in valid}),
                  "download_failures": sum(r["download_status"] == "FAILED" for r in records),
                  "reference_corpus_status": audit_status, "reference_corpus_reused": audit_reused,
                  "cpu_preprocessing": cpu, "provider_events": client.events}
        _atomic_write(root / "discovery-report.json", canonical_json(report))
    return report
