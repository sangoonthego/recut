"""Streaming SHA-256 content hashing, canonical serialization, and stage fingerprint engine."""

from __future__ import annotations

from dataclasses import asdict, is_dataclass
from datetime import datetime, timezone
from enum import Enum
import hashlib
import json
import math
from pathlib import Path, PurePath
from typing import Any, Mapping, Sequence

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .schemas import validate_semver, validate_sha256

FINGERPRINT_SCHEMA_VERSION = "1"
DEFAULT_CHUNK_SIZE = 1024 * 1024  # 1 MiB streaming buffer


def hash_bytes_sha256(data: bytes) -> str:
    """Compute lowercase hex SHA-256 digest of in-memory bytes."""
    return hashlib.sha256(data).hexdigest()


def hash_file_sha256(path: Path | str, chunk_size: int = DEFAULT_CHUNK_SIZE) -> str:
    """Compute SHA-256 digest of a file using bounded streaming reads.

    Raises explicit FileNotFoundError / IsADirectoryError / ValueError on invalid inputs.
    """
    if chunk_size <= 0:
        raise ValueError("chunk_size must be positive")
    file_path = Path(path)
    if not file_path.exists():
        raise FileNotFoundError(f"Cannot hash missing file: {file_path}")
    if file_path.is_dir():
        raise IsADirectoryError(f"Cannot hash directory instead of file: {file_path}")

    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        while True:
            chunk = handle.read(chunk_size)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _normalize_value(value: Any) -> Any:
    """Recursively normalize structured data into deterministic JSON-compatible objects.

    - Dict keys are sorted lexicographically.
    - Lists and tuples preserve element ordering (semantically meaningful).
    - Unordered sets are rejected to avoid silent nondeterminism.
    - Non-finite floats (NaN, Inf) are rejected.
    """
    if value is None or isinstance(value, (bool, int, str)):
        return value
    if isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError(f"Non-finite float cannot be canonically serialized: {value!r}")
        return value
    if isinstance(value, Enum):
        return _normalize_value(value.value)
    if isinstance(value, datetime):
        dt = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)
        return dt.isoformat()
    if isinstance(value, PurePath):
        return value.as_posix()
    if isinstance(value, BaseModel):
        return _normalize_value(value.model_dump(mode="json"))
    if is_dataclass(value) and not isinstance(value, type):
        return _normalize_value(asdict(value))
    if isinstance(value, Mapping):
        normalized: dict[str, Any] = {}
        for key in sorted(value.keys(), key=lambda k: str(k)):
            if not isinstance(key, str):
                raise TypeError(f"Canonical mapping keys must be strings, got {type(key).__name__}")
            normalized[key] = _normalize_value(value[key])
        return normalized
    if isinstance(value, (list, tuple)):
        return [_normalize_value(item) for item in value]
    if isinstance(value, (set, frozenset)):
        raise TypeError("Unordered sets are not permitted in canonical serialization; use an ordered list")
    raise TypeError(f"Unsupported type for canonical serialization: {type(value).__name__}")


def canonical_serialize(document: Any) -> str:
    """Return deterministic compact UTF-8 JSON representation of structured data."""
    normalized = _normalize_value(document)
    return json.dumps(
        normalized,
        sort_keys=True,
        ensure_ascii=True,
        allow_nan=False,
        separators=(",", ":"),
    )


def canonical_hash(document: Any) -> str:
    """Compute SHA-256 digest of canonically serialized structured data."""
    return hash_bytes_sha256(canonical_serialize(document).encode("utf-8"))


class AnnotationFingerprintContext(BaseModel):
    """Deterministic fingerprint inputs for future VLM/LLM annotation stages."""

    model_config = ConfigDict(extra="forbid")

    ordered_reference_hashes: list[str] = Field(default_factory=list)
    target_image_hash: str | None = None
    provider: str
    model_identifier: str
    model_revision: str | None = None
    prompt_template_hash: str
    response_schema_version: str
    generation_config: dict[str, Any] = Field(default_factory=dict)

    @field_validator("ordered_reference_hashes")
    @classmethod
    def _check_refs(cls, refs: list[str]) -> list[str]:
        return [validate_sha256(item, "ordered_reference_hashes[]") for item in refs]

    @field_validator("target_image_hash")
    @classmethod
    def _check_target(cls, v: str | None) -> str | None:
        return None if v is None else validate_sha256(v, "target_image_hash")

    @field_validator("prompt_template_hash")
    @classmethod
    def _check_prompt_hash(cls, v: str) -> str:
        return validate_sha256(v, "prompt_template_hash")

    @field_validator("response_schema_version")
    @classmethod
    def _check_schema_ver(cls, v: str) -> str:
        return validate_semver(v, "response_schema_version")


def compute_stage_fingerprint(
    *,
    stage_name: str,
    stage_version: str,
    output_schema_version: str,
    input_content_hashes: Sequence[str] | Mapping[str, str],
    upstream_artifact_hashes: Mapping[str, Any] | Sequence[str] | None = None,
    metadata: Mapping[str, Any] | None = None,
    stage_config: Mapping[str, Any] | None = None,
    annotation_context: AnnotationFingerprintContext | None = None,
) -> str:
    """Compute a deterministic, collision-resistant SHA-256 cache key for a stage task.

    Callers should pass ONLY the relevant config keys declared by the stage so
    unrelated global or sibling-stage configuration changes never invalidate
    unaffected cached artifacts. Volatile timestamps and absolute filesystem paths
    must not be included unless explicitly required by stage semantics.
    """
    if not isinstance(stage_name, str) or not stage_name.strip():
        raise ValueError("stage_name must be a non-empty string")
    validate_semver(stage_version, "stage_version")
    validate_semver(output_schema_version, "output_schema_version")

    if isinstance(input_content_hashes, Mapping):
        validated_inputs: Any = {
            str(k): validate_sha256(v, f"input_content_hashes[{k}]")
            for k, v in input_content_hashes.items()
        }
    else:
        validated_inputs = [
            validate_sha256(h, "input_content_hashes[]") for h in input_content_hashes
        ]

    payload: dict[str, Any] = {
        "fingerprint_version": FINGERPRINT_SCHEMA_VERSION,
        "stage_name": stage_name.strip(),
        "stage_version": stage_version,
        "output_schema_version": output_schema_version,
        "input_content_hashes": validated_inputs,
        "upstream_artifact_hashes": upstream_artifact_hashes if upstream_artifact_hashes is not None else {},
        "metadata_fingerprint": canonical_hash(metadata) if metadata else None,
        "stage_config": dict(stage_config) if stage_config is not None else {},
    }
    if annotation_context is not None:
        payload["annotation_context"] = annotation_context.model_dump(mode="json")

    return canonical_hash(payload)
