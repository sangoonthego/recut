"""Immutable release construction and portable publication."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Iterable, Sequence

from pydantic import TypeAdapter

from ..core.cache import atomic_write_json
from ..core.hashing import canonical_hash, hash_file_sha256
from ..core.registry import ExecutionLock
from .contracts import ImageBinding, Release, Sample, SplitPolicy
from .splitting import GroupLink, grouped_split


def build_release(
    samples: Sequence[Sample], *, version: str, source_snapshot: str, registry_snapshot: str,
    created_at: datetime, kind: str, policy: SplitPolicy = SplitPolicy(), parent: Release | None = None,
    links: Iterable[GroupLink] = (),
) -> tuple[Release, tuple[GroupLink, ...]]:
    if parent:
        parent = Release.model_validate(parent.model_dump(mode="json"))
        if parent.kind != kind:
            raise ValueError("Parent release and child must use the same release mode")
    for sample in samples:
        Sample.model_validate(sample.model_dump(mode="json"))
    groups, unresolved = grouped_split(samples, policy, links, parent.groups if parent else ())
    split_by_pair = {pair_id: group.split for group in groups for pair_id in group.pair_ids}
    rows = [
        sample.model_copy(update={
            "split": split_by_pair[sample.pair_id], "dataset_version": version,
            "training_approved": sample.training_approved if kind != "preview" else False,
        }).model_dump(mode="json")
        for sample in sorted(samples, key=lambda item: item.pair_id)
    ]
    data = {
        "created_at": TypeAdapter(datetime).dump_python(created_at, mode="json"),
        "registry_snapshot_id": registry_snapshot, "schema_version": "1.0.0",
        "kind": kind, "dataset_version": version,
        "parent_version": parent.dataset_version if parent else None,
        "parent_digest": parent.release_digest if parent else None,
        "source_snapshot_id": source_snapshot, "eligibility_policy_version": "1.0.0",
        "split_policy": policy.model_dump(mode="json"), "samples": rows,
        "groups": [group.model_dump(mode="json") for group in groups],
    }
    return Release.model_validate({**data, "release_digest": canonical_hash(data)}), unresolved


def publish_release(path: Path, release: Release) -> bool:
    """Publish an immutable file once; identical replays are read-only."""
    data = release.model_dump(mode="json")
    Release.model_validate(data)
    path.parent.mkdir(parents=True, exist_ok=True)
    with ExecutionLock(path.with_name(f".{path.name}.lock"), operation="dataset_release"):
        if path.exists():
            previous = Release.model_validate_json(path.read_bytes())
            if previous.release_digest != release.release_digest:
                raise ValueError("Dataset version already published with a different digest")
            return False
        atomic_write_json(path, data)
        return True


def resolve_image(root: Path, image: ImageBinding, *, verify: bool = True) -> Path:
    root = root.resolve()
    path = (root / image.path).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise ValueError(f"Missing or out-of-root image: {image.asset_id}")
    if path.stat().st_size != image.byte_size or (verify and hash_file_sha256(path) != image.sha256):
        raise ValueError(f"Invalid image bytes: {image.asset_id}")
    return path
