"""Content-addressed Bronze raw object store with atomic publication and integrity checks."""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
import shutil
import time
import uuid

from ..core.cache import _is_transient_os_error, cleanup_orphaned_temp_files
from ..core.hashing import DEFAULT_CHUNK_SIZE, hash_file_sha256
from ..core.schemas import validate_sha256

_TEMP_PREFIX = ".tmp."


class ObjectIntegrityError(RuntimeError):
    """Raised when an object fails checksum verification, corruption check, or path safety."""


class InsufficientDiskSpaceError(OSError):
    """Raised when disk-space preflight fails before copying objects into Bronze storage."""


@dataclass(frozen=True)
class StagedObjectResult:
    """Result of publishing or reusing a content-addressed object in Bronze storage."""

    content_sha256: str
    relative_object_path: str
    byte_size: int
    reused: bool
    repaired_corrupt: bool = False


class BronzeObjectStore:
    """Immutable content-addressed raw object store under `bronze/objects/sha256/<prefix>/<sha256>`."""

    def __init__(
        self,
        storage_root: Path | str,
        *,
        objects_rel_dir: str = "bronze/objects/sha256",
        file_replace_max_retries: int = 5,
        file_replace_backoff_ms: int = 40,
    ) -> None:
        self.storage_root = Path(storage_root).resolve()
        self.objects_rel_dir = objects_rel_dir.strip("/").replace("\\", "/")
        self.objects_root = (self.storage_root / self.objects_rel_dir).resolve()
        if not self.objects_root.is_relative_to(self.storage_root):
            raise ObjectIntegrityError(f"objects_rel_dir escapes storage_root: {objects_rel_dir!r}")
        self.file_replace_max_retries = file_replace_max_retries
        self.file_replace_backoff_ms = file_replace_backoff_ms

    def ensure_initialized(self) -> None:
        self.objects_root.mkdir(parents=True, exist_ok=True)

    def relative_path_for(self, content_sha256: str) -> str:
        digest = validate_sha256(content_sha256, "content_sha256")
        return f"{self.objects_rel_dir}/{digest[:2]}/{digest}"

    def resolve_path(self, content_sha256: str) -> Path:
        rel = self.relative_path_for(content_sha256)
        candidate = (self.storage_root / rel).resolve()
        if not candidate.is_relative_to(self.objects_root):
            raise ObjectIntegrityError(f"Resolved object path escapes Bronze objects root: {candidate}")
        if candidate.is_symlink():
            raise ObjectIntegrityError(f"Bronze object path is a symlink: {candidate}")
        return candidate

    def preflight_disk_space(
        self,
        required_bytes: int,
        *,
        safety_margin_bytes: int = 512 * 1024 * 1024,
    ) -> dict[str, int]:
        """Verify sufficient free disk space on the target filesystem before staging objects."""
        self.storage_root.mkdir(parents=True, exist_ok=True)
        usage = shutil.disk_usage(self.storage_root)
        needed = max(0, int(required_bytes)) + max(0, int(safety_margin_bytes))
        if usage.free < needed:
            raise InsufficientDiskSpaceError(
                f"Insufficient disk space at {self.storage_root}: "
                f"free={usage.free} bytes, required={required_bytes} + safety={safety_margin_bytes} "
                f"({needed} bytes total)"
            )
        return {
            "free_bytes": int(usage.free),
            "required_bytes": int(required_bytes),
            "safety_margin_bytes": int(safety_margin_bytes),
            "total_needed_bytes": int(needed),
        }

    def verify_object(self, content_sha256: str) -> tuple[bool, str]:
        """Check whether the canonical Bronze object exists and matches its SHA-256 digest."""
        try:
            target = self.resolve_path(content_sha256)
        except (ValueError, ObjectIntegrityError):
            return False, "unsafe_path"
        if not target.is_file():
            return False, "missing_file"
        try:
            actual = hash_file_sha256(target)
        except OSError:
            return False, "unreadable_file"
        if actual != content_sha256:
            return False, "checksum_mismatch"
        return True, "valid"

    def stage_file(
        self,
        source_path: Path | str,
        *,
        expected_sha256: str | None = None,
        chunk_size: int = DEFAULT_CHUNK_SIZE,
    ) -> StagedObjectResult:
        """Stream-verify and atomically publish raw bytes into the Bronze content-addressed store.

        Original bytes are copied unmodified (no resizing, cropping, or re-encoding).
        If an identical verified object already exists, no file copy is performed.
        If an existing canonical object on disk is corrupted, it is atomically repaired
        from verified source bytes and reported via `repaired_corrupt=True`.
        """
        src = Path(source_path)
        if src.is_symlink() or src.is_junction():
            raise ObjectIntegrityError(f"Refusing to stage symlink or junction: {src}")
        if not src.is_file():
            raise FileNotFoundError(f"Source file missing for staging: {src}")

        actual_sha = hash_file_sha256(src, chunk_size=chunk_size)
        if expected_sha256 is not None:
            expected_norm = validate_sha256(expected_sha256, "expected_sha256")
            if actual_sha != expected_norm:
                raise ObjectIntegrityError(
                    f"Source file SHA-256 mismatch for {src}: expected {expected_norm}, actual {actual_sha}"
                )

        self.ensure_initialized()
        rel_path = self.relative_path_for(actual_sha)
        target = self.resolve_path(actual_sha)
        repaired_corrupt = False

        if target.exists():
            ok, reason = self.verify_object(actual_sha)
            if ok:
                return StagedObjectResult(
                    content_sha256=actual_sha,
                    relative_object_path=rel_path,
                    byte_size=target.stat().st_size,
                    reused=True,
                    repaired_corrupt=False,
                )
            if reason == "checksum_mismatch":
                repaired_corrupt = True
            else:
                raise ObjectIntegrityError(f"Cannot safely reuse existing path {target}: {reason}")

        target.parent.mkdir(parents=True, exist_ok=True)
        tmp_path = target.parent / f"{_TEMP_PREFIX}{os.getpid()}.{uuid.uuid4().hex}"
        copied_bytes = 0
        try:
            with src.open("rb") as r_handle, tmp_path.open("wb") as w_handle:
                while True:
                    chunk = r_handle.read(chunk_size)
                    if not chunk:
                        break
                    w_handle.write(chunk)
                    copied_bytes += len(chunk)
                w_handle.flush()
                os.fsync(w_handle.fileno())

            # Verify staged temporary copy before atomic publish
            staged_sha = hash_file_sha256(tmp_path, chunk_size=chunk_size)
            if staged_sha != actual_sha:
                raise ObjectIntegrityError(
                    f"Staged temporary object checksum mismatch for {actual_sha}: got {staged_sha}"
                )

            attempt = 0
            while True:
                try:
                    os.replace(tmp_path, target)
                    break
                except OSError as exc:
                    if not _is_transient_os_error(exc) or attempt >= self.file_replace_max_retries:
                        raise
                    time.sleep((self.file_replace_backoff_ms / 1000.0) * (2**attempt))
                    attempt += 1
        finally:
            if tmp_path.exists():
                try:
                    tmp_path.unlink(missing_ok=True)
                except OSError:
                    pass

        # Post-publish verification on the final canonical object path
        final_ok, final_reason = self.verify_object(actual_sha)
        if not final_ok:
            raise ObjectIntegrityError(
                f"Post-publish verification failed for Bronze object {actual_sha}: {final_reason}"
            )

        return StagedObjectResult(
            content_sha256=actual_sha,
            relative_object_path=rel_path,
            byte_size=copied_bytes,
            reused=False,
            repaired_corrupt=repaired_corrupt,
        )

    def list_stored_hashes(self) -> set[str]:
        """Return all valid 64-hex content object names currently present in Bronze storage."""
        if not self.objects_root.is_dir():
            return set()
        found: set[str] = set()
        for path in self.objects_root.rglob("*"):
            if path.is_file() and not path.name.startswith(_TEMP_PREFIX) and len(path.name) == 64:
                found.add(path.name)
        return found

    def cleanup_orphaned_temps(self) -> list[str]:
        """Clean up orphaned `.tmp.*` files under the Bronze objects root."""
        return cleanup_orphaned_temp_files(self.objects_root)

