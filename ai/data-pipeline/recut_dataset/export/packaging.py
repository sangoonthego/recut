"""Offline content-hash delta plan for a later operator-approved Drive transfer."""

from __future__ import annotations

from pathlib import Path

from ..core.hashing import hash_file_sha256
from ..dataset.contracts import Release
from .flux import validate_bundle


def drive_plan(
    root: Path, manifest_path: Path, previous_manifests: tuple[Path, ...] = (), *,
    release_path: Path | None = None,
) -> dict:
    current = validate_bundle(root, manifest_path)
    previous = {
        row["sha256"]
        for path in previous_manifests
        for row in validate_bundle(root, path)["objects"]
    }
    manifest_sha, size = hash_file_sha256(manifest_path), manifest_path.stat().st_size
    files = [
        {"local": row["path"], "remote": f"objects/{row['path'].removeprefix('assets/')}",
         "sha256": row["sha256"], "bytes": row["size_bytes"],
         "action": "VERIFY_REMOTE_AND_REUSE" if row["sha256"] in previous else "UPLOAD_IF_AUTHORIZED"}
        for row in current["objects"]
    ]
    files.append({
        "local": manifest_path.relative_to(root).as_posix(), "sha256": manifest_sha, "bytes": size,
        "remote": (f"releases/{current['dataset_version']}/manifests/{current['package_id']}.json"),
        "action": "UPLOAD_AFTER_OBJECTS_IF_AUTHORIZED",
    })
    if release_path is not None:
        release = Release.model_validate_json(release_path.read_bytes())
        if release.release_digest != current["release_digest"]:
            raise ValueError("Canonical release and trainer manifest disagree")
        files.append({
            "local": release_path.resolve().relative_to(root.parent.resolve()).as_posix(),
            "local_base": "package_parent", "sha256": hash_file_sha256(release_path),
            "bytes": release_path.stat().st_size,
            "remote": f"releases/{current['dataset_version']}/manifests/release.json",
            "action": "UPLOAD_AFTER_OBJECTS_IF_AUTHORIZED",
        })
    return {
        "remote_root": "Recut/creative_generation/datasets", "status": "LOCAL_PLAN_ONLY",
        "release_kind": current["release_kind"], "files": files,
        "local_package_bytes": sum(item["bytes"] for item in files),
        "estimated_upload_bytes": sum(item["bytes"] for item in files if item["action"] != "VERIFY_REMOTE_AND_REUSE"),
        "byte_estimate_excludes_trainer_views": True, "remote_verified": False, "uploaded_files": 0,
        "procedure": [
            "Use an authorized Drive session and inspect the expected shared content object paths.",
            "Reuse only objects whose downloaded bytes or trusted checksum match SHA-256.",
            "Transfer missing objects first. Verify bytes and SHA-256 before publishing the release manifest.",
            "Resume by rechecking objects and skip those already verified. Never delete remote files.",
        ],
    }
