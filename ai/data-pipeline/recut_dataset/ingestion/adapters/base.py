"""Source adapter base contract and shared path/MIME normalization utilities."""

from __future__ import annotations

from abc import ABC, abstractmethod
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from ...core.schemas import BatchSourceType, validate_portable_relative_path
from ..contracts import DiscoveredBatch

_FORMAT_TO_MIME = {
    "JPEG": "image/jpeg",
    "JPG": "image/jpeg",
    "PNG": "image/png",
    "WEBP": "image/webp",
    "BMP": "image/bmp",
    "TIFF": "image/tiff",
    "TIF": "image/tiff",
}

_EXT_TO_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".bmp": "image/bmp",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
}


class AdapterError(ValueError):
    """Raised when a source adapter cannot discover or parse an acquisition source."""


def resolve_safe_relative_file(root: Path, relative_path: str) -> Path:
    """Resolve a portable relative path inside `root`, rejecting traversal and symlinks/junctions."""
    normalized = validate_portable_relative_path(relative_path)
    root_resolved = root.resolve()
    current = root_resolved
    for part in normalized.split("/"):
        current = current / part
        if current.is_symlink() or current.is_junction():
            raise AdapterError(f"Unsafe symlink or junction in source path: {relative_path!r}")
    resolved = current.resolve()
    if not resolved.is_relative_to(root_resolved):
        raise AdapterError(f"Source path escapes acquisition root: {relative_path!r}")
    return resolved


def normalize_media_type(value: str | None, relative_path: str | None = None) -> str:
    """Normalize format tokens (`JPEG`, `PNG`, `WEBP`) or extensions to canonical MIME types."""
    if value:
        stripped = value.strip()
        if "/" in stripped:
            return stripped.lower()
        mapped = _FORMAT_TO_MIME.get(stripped.upper())
        if mapped:
            return mapped
    if relative_path:
        ext = Path(relative_path).suffix.lower()
        if ext in _EXT_TO_MIME:
            return _EXT_TO_MIME[ext]
    return "application/octet-stream"


def parse_utc_timestamp(value: str | None) -> datetime:
    if not value:
        return datetime.now(timezone.utc)
    dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def read_jsonl_file(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, start=1):
            stripped = line.strip()
            if not stripped:
                continue
            try:
                item = json.loads(stripped)
            except json.JSONDecodeError as exc:
                raise AdapterError(f"Malformed JSONL in {path.name} at line {line_no}: {exc}") from exc
            if not isinstance(item, dict):
                raise AdapterError(f"Expected JSON object in {path.name} at line {line_no}")
            rows.append(item)
    return rows


class SourceAdapter(ABC):
    """Abstract interface translating a source-specific dataset into a canonical DiscoveredBatch.

    Adapters are strictly read-only and MUST NEVER mutate the SQLite registry or Bronze object store.
    """

    source_type: BatchSourceType
    adapter_name: str

    @abstractmethod
    def discover(self) -> dict[str, Any]:
        """Inspect the source location and report basic availability metadata."""

    @abstractmethod
    def describe(self) -> dict[str, Any]:
        """Return structured metadata describing this configured source adapter."""

    @abstractmethod
    def load(self) -> DiscoveredBatch:
        """Parse manifests, resolve safe paths, and emit canonical staged inputs."""
