"""Unit tests for the Bronze content-addressed object store."""

from __future__ import annotations

from pathlib import Path
import pytest

from recut_dataset.core.fixtures import create_fixture_png
from recut_dataset.core.hashing import hash_file_sha256
from recut_dataset.storage.object_store import (
    BronzeObjectStore,
    InsufficientDiskSpaceError,
    ObjectIntegrityError,
)


def test_object_store_stage_deduplicate_and_verify(tmp_path: Path) -> None:
    store = BronzeObjectStore(tmp_path / "dataset_store")
    src = create_fixture_png(tmp_path / "raw" / "img_1.png", width=64, height=64, seed_index=7)
    expected_sha = hash_file_sha256(src)

    # First stage copies exact unmodified bytes
    res1 = store.stage_file(src, expected_sha256=expected_sha)
    assert res1.reused is False
    assert res1.repaired_corrupt is False
    assert res1.content_sha256 == expected_sha
    assert res1.relative_object_path == f"bronze/objects/sha256/{expected_sha[:2]}/{expected_sha}"
    target = store.resolve_path(expected_sha)
    assert target.read_bytes() == src.read_bytes()

    # Exact duplicate copy at a different filename reuses existing verified object (zero copy!)
    dup = tmp_path / "raw" / "renamed_identical.png"
    dup.write_bytes(src.read_bytes())
    res2 = store.stage_file(dup, expected_sha256=expected_sha)
    assert res2.reused is True
    assert res2.content_sha256 == expected_sha
    assert store.verify_object(expected_sha) == (True, "valid")


def test_object_store_detects_checksum_mismatch_corruption_and_repairs(tmp_path: Path) -> None:
    store = BronzeObjectStore(tmp_path / "dataset_store")
    src = create_fixture_png(tmp_path / "raw" / "img.png", width=64, height=64, seed_index=8)
    real_sha = hash_file_sha256(src)

    # Producer-reported SHA mismatch rejected before writing
    with pytest.raises(ObjectIntegrityError, match="SHA-256 mismatch"):
        store.stage_file(src, expected_sha256="0" * 64)
    assert store.verify_object(real_sha) == (False, "missing_file")

    # Stage validly, then corrupt canonical object on disk
    store.stage_file(src, expected_sha256=real_sha)
    target = store.resolve_path(real_sha)
    target.write_bytes(b"CORRUPTED_OBJECT_DATA")
    assert store.verify_object(real_sha) == (False, "checksum_mismatch")

    # Re-staging from verified source atomically repairs the corrupted object
    repaired = store.stage_file(src, expected_sha256=real_sha)
    assert repaired.reused is False
    assert repaired.repaired_corrupt is True
    assert store.verify_object(real_sha) == (True, "valid")
    assert target.read_bytes() == src.read_bytes()


def test_object_store_disk_preflight_and_orphan_temp_cleanup(tmp_path: Path) -> None:
    store = BronzeObjectStore(tmp_path / "dataset_store")
    # Reasonable preflight passes
    info = store.preflight_disk_space(1024, safety_margin_bytes=1024)
    assert info["free_bytes"] > 2048

    # Impossible disk requirement fails cleanly
    with pytest.raises(InsufficientDiskSpaceError):
        store.preflight_disk_space(10**18, safety_margin_bytes=1024)

    # Orphaned .tmp.* files cleaned without touching valid objects
    store.ensure_initialized()
    orphan = store.objects_root / "aa" / ".tmp.1234.aborted"
    orphan.parent.mkdir(parents=True, exist_ok=True)
    orphan.write_bytes(b"partial")
    cleaned = store.cleanup_orphaned_temps()
    assert cleaned == ["aa/.tmp.1234.aborted"]
    assert not orphan.exists()

