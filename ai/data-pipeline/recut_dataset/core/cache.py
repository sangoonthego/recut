"""Persistent content-addressed artifact cache with Windows-safe atomic publication."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import errno
import json
import os
from pathlib import Path
import time
from typing import Any
import uuid

from .hashing import canonical_serialize, hash_bytes_sha256, hash_file_sha256
from .registry import ProcessingRegistry
from .schemas import ProcessingArtifactRecord

_TEMP_PREFIX = ".tmp."
_TRANSIENT_WINERRORS = frozenset({5, 32, 33})  # ACCESS_DENIED, SHARING_VIOLATION, LOCK_VIOLATION


class CacheIntegrityError(RuntimeError):
    """Raised when an artifact fails integrity validation or path safety checks."""


def _is_transient_os_error(exc: OSError) -> bool:
    winerr = getattr(exc, "winerror", None)
    if winerr in _TRANSIENT_WINERRORS:
        return True
    if isinstance(exc, PermissionError):
        return True
    if exc.errno in {errno.EACCES, errno.EBUSY, errno.EAGAIN}:
        return True
    return False


def atomic_write_bytes(
    target_path: Path,
    data: bytes,
    *,
    max_retries: int = 5,
    backoff_ms: int = 40,
) -> None:
    """Write bytes atomically with fsync and bounded Windows file-lock retry on replace."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    if target_path.is_symlink():
        raise CacheIntegrityError(f"Refusing to write through symlink: {target_path}")

    tmp_name = f"{_TEMP_PREFIX}{os.getpid()}.{uuid.uuid4().hex}"
    tmp_path = target_path.parent / tmp_name
    try:
        with tmp_path.open("wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())

        attempt = 0
        while True:
            try:
                os.replace(tmp_path, target_path)
                break
            except OSError as exc:
                if not _is_transient_os_error(exc) or attempt >= max_retries:
                    raise
                time.sleep((backoff_ms / 1000.0) * (2**attempt))
                attempt += 1
    finally:
        if tmp_path.exists():
            try:
                tmp_path.unlink(missing_ok=True)
            except OSError:
                pass


def atomic_write_json(
    target_path: Path,
    document: Any,
    *,
    pretty: bool = False,
    max_retries: int = 5,
    backoff_ms: int = 40,
) -> None:
    if pretty:
        payload = (json.dumps(document, indent=2, sort_keys=True, ensure_ascii=True) + "\n").encode("utf-8")
    else:
        payload = (canonical_serialize(document) + "\n").encode("utf-8")
    atomic_write_bytes(target_path, payload, max_retries=max_retries, backoff_ms=backoff_ms)


def cleanup_orphaned_temp_files(root_dir: Path) -> list[str]:
    """Remove orphaned `.tmp.*` files left behind by interrupted atomic writes."""
    if not root_dir.is_dir():
        return []
    removed: list[str] = []
    for path in root_dir.rglob(f"{_TEMP_PREFIX}*"):
        if path.is_file() and not path.is_symlink():
            try:
                path.unlink()
                removed.append(path.relative_to(root_dir).as_posix())
            except OSError:
                continue
    return sorted(removed)


@dataclass(frozen=True)
class CacheLookupResult:
    hit: bool
    reason: str
    stage_run_id: str | None = None
    artifacts: tuple[ProcessingArtifactRecord, ...] = ()
    invalidated_artifact_ids: tuple[str, ...] = field(default_factory=tuple)


class ArtifactCache:
    """Local file + SQLite-backed immutable artifact cache."""

    def __init__(
        self,
        cache_root: Path | str,
        registry: ProcessingRegistry,
        *,
        file_replace_max_retries: int = 5,
        file_replace_backoff_ms: int = 40,
    ) -> None:
        self.cache_root = Path(cache_root).resolve()
        self.registry = registry
        self.file_replace_max_retries = file_replace_max_retries
        self.file_replace_backoff_ms = file_replace_backoff_ms

    def ensure_initialized(self) -> None:
        self.cache_root.mkdir(parents=True, exist_ok=True)

    def resolve_artifact_path(self, relative_path: str) -> Path:
        candidate = (self.cache_root / relative_path).resolve()
        if not candidate.is_relative_to(self.cache_root):
            raise CacheIntegrityError(f"Artifact path escapes cache root: {relative_path!r}")
        if candidate.is_symlink():
            raise CacheIntegrityError(f"Artifact path is a symlink: {relative_path!r}")
        return candidate

    def build_relative_artifact_path(
        self,
        *,
        stage_name: str,
        stage_version: str,
        input_fingerprint: str,
        artifact_type: str,
        artifact_checksum: str,
        extension: str,
    ) -> str:
        ext = extension.lstrip(".")
        suffix = f".{ext}" if ext else ""
        # Content-addressed immutable path so historical artifacts are never overwritten.
        return (
            f"{stage_name}/{stage_version}/{input_fingerprint[:2]}/"
            f"{input_fingerprint}/{artifact_type}_{artifact_checksum[:12]}{suffix}"
        )

    def publish_artifact(
        self,
        *,
        stage_name: str,
        stage_version: str,
        stage_run_id: str,
        input_fingerprint: str,
        artifact_type: str,
        data: bytes,
        extension: str = "json",
        metadata: dict[str, Any] | None = None,
    ) -> ProcessingArtifactRecord:
        """Write, verify checksum on disk, and register an immutable artifact."""
        self.ensure_initialized()
        expected_checksum = hash_bytes_sha256(data)
        rel_path = self.build_relative_artifact_path(
            stage_name=stage_name,
            stage_version=stage_version,
            input_fingerprint=input_fingerprint,
            artifact_type=artifact_type,
            artifact_checksum=expected_checksum,
            extension=extension,
        )
        full_path = self.resolve_artifact_path(rel_path)

        if full_path.exists():
            # Immutable artifact check: reuse if bytes on disk match expected checksum.
            # If the content-addressed file on disk was corrupted (checksum mismatch),
            # safely replace it atomically as long as no valid artifact with a different
            # checksum references this path.
            existing_sha = hash_file_sha256(full_path)
            if existing_sha != expected_checksum:
                atomic_write_bytes(
                    full_path,
                    data,
                    max_retries=self.file_replace_max_retries,
                    backoff_ms=self.file_replace_backoff_ms,
                )
        else:
            atomic_write_bytes(
                full_path,
                data,
                max_retries=self.file_replace_max_retries,
                backoff_ms=self.file_replace_backoff_ms,
            )

        # Verify persisted bytes on disk BEFORE registering in SQLite.
        verified_checksum = hash_file_sha256(full_path)
        if verified_checksum != expected_checksum:
            raise CacheIntegrityError(
                f"Post-write verification failed for {rel_path}: "
                f"expected {expected_checksum}, got {verified_checksum}"
            )

        artifact_id = f"art_{hash_bytes_sha256(f'{stage_name}:{input_fingerprint}:{artifact_type}:{expected_checksum}'.encode('utf-8'))[:20]}"
        record = ProcessingArtifactRecord(
            artifact_id=artifact_id,
            stage_name=stage_name,
            stage_version=stage_version,
            input_fingerprint=input_fingerprint,
            artifact_checksum=verified_checksum,
            artifact_path=rel_path,
            artifact_type=artifact_type,
            byte_size=full_path.stat().st_size,
            metadata=metadata or {},
            created_at=datetime.now(timezone.utc),
        )
        self.registry.register_artifact(record, stage_run_id=stage_run_id)
        return record

    def validate_artifact_record(self, record: ProcessingArtifactRecord) -> tuple[bool, str]:
        """Verify that a registered artifact exists on disk and matches its SHA-256 checksum."""
        try:
            full_path = self.resolve_artifact_path(record.artifact_path)
        except CacheIntegrityError:
            return False, "unsafe_path"
        if not full_path.is_file():
            return False, "missing_file"
        try:
            actual_sha = hash_file_sha256(full_path)
        except OSError:
            return False, "unreadable_file"
        if actual_sha != record.artifact_checksum:
            return False, "checksum_mismatch"
        return True, "valid"

    def lookup(
        self,
        *,
        stage_name: str,
        input_fingerprint: str,
        stage_version: str | None = None,
        record_invalidation: bool = True,
    ) -> CacheLookupResult:
        """Check whether a valid, checksum-verified cached result exists for a fingerprint.

        A cache hit is valid ONLY when:
          1. A matching successful stage_run exists.
          2. At least one valid registered artifact exists for that fingerprint.
          3. Every artifact file exists on disk and passes SHA-256 verification.
        """
        stage_run = self.registry.find_successful_stage_run(
            stage_name, input_fingerprint, stage_version=stage_version
        )
        if stage_run is None:
            return CacheLookupResult(hit=False, reason="no_successful_stage_run")

        rows = self.registry.list_valid_artifacts_for_fingerprint(
            stage_name, input_fingerprint, stage_version=stage_version
        )
        if not rows:
            return CacheLookupResult(
                hit=False,
                reason="no_valid_artifacts_registered",
                stage_run_id=str(stage_run["stage_run_id"]),
            )

        records: list[ProcessingArtifactRecord] = []
        invalidated: list[str] = []
        first_failure_reason: str | None = None

        for row in rows:
            rec = ProcessingArtifactRecord(
                artifact_id=str(row["artifact_id"]),
                stage_name=str(row["stage_name"]),
                stage_version=str(row["stage_version"]),
                input_fingerprint=str(row["input_fingerprint"]),
                artifact_checksum=str(row["artifact_checksum"]),
                artifact_path=str(row["artifact_path"]),
                artifact_type=str(row["artifact_type"]),
                byte_size=int(row["byte_size"]),
                metadata=json.loads(row["metadata_json"]) if row["metadata_json"] else {},
                created_at=datetime.fromisoformat(str(row["created_at"])),
            )
            ok, reason = self.validate_artifact_record(rec)
            if not ok:
                if first_failure_reason is None:
                    first_failure_reason = reason
                invalidated.append(rec.artifact_id)
                if record_invalidation:
                    self.registry.invalidate_artifacts(
                        artifact_id=rec.artifact_id,
                        reason=f"integrity_check_{reason}",
                    )
            else:
                records.append(rec)

        if invalidated:
            return CacheLookupResult(
                hit=False,
                reason=f"artifact_invalid:{first_failure_reason}",
                stage_run_id=str(stage_run["stage_run_id"]),
                invalidated_artifact_ids=tuple(invalidated),
            )

        return CacheLookupResult(
            hit=True,
            reason="cache_hit",
            stage_run_id=str(stage_run["stage_run_id"]),
            artifacts=tuple(records),
        )

    def invalidate(
        self,
        *,
        stage_name: str | None = None,
        input_fingerprint: str | None = None,
        artifact_id: str | None = None,
        reason: str = "manual_invalidation",
    ) -> int:
        """Explicitly invalidate matching cache entries without deleting historical files."""
        return self.registry.invalidate_artifacts(
            stage_name=stage_name,
            input_fingerprint=input_fingerprint,
            artifact_id=artifact_id,
            reason=reason,
        )

    def cleanup_orphaned_temps(self) -> list[str]:
        return cleanup_orphaned_temp_files(self.cache_root)
