"""AI Toolkit FLUX.3 image editing file layout, verified against upstream loader source."""

from __future__ import annotations

import io
import json
import math
import os
from collections import Counter
from pathlib import Path, PurePosixPath
from typing import Literal

from PIL import Image, ImageOps, __version__ as PILLOW

from ..core.cache import atomic_write_bytes, atomic_write_json
from ..core.hashing import canonical_hash, hash_bytes_sha256, hash_file_sha256
from ..core.registry import ExecutionLock
from ..dataset.contracts import Contract, ImageBinding, Release, relative_path
from ..dataset.versioning import resolve_image

MODEL = "black-forest-labs/flux-3-image-klein-base"
FORMAT = "ai-toolkit/flux3-directory"
UPSTREAM = "https://github.com/ostris/ai-toolkit"
EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


class ResolutionPolicy(Contract):
    version: Literal["1.0.0", "1.1.0"] = "1.0.0"
    bucket_resolution: Literal[512, 768, 1024] = 512
    min_edge: int = 256
    maximum_pixels: int = 1024 * 1024
    resize_oversize: bool = False


def _local(root: Path, relative: str) -> Path:
    root = root.resolve()
    path = (root / relative_path(relative)).resolve()
    if not path.is_relative_to(root):
        raise ValueError(f"Package path escapes the package: {relative}")
    return path


def _image_bytes(root: Path, binding: ImageBinding, policy: ResolutionPolicy) -> tuple[bytes, str, tuple[int, int]]:
    source = resolve_image(root, binding)
    image_bytes = source.read_bytes()
    if hash_bytes_sha256(image_bytes) != binding.sha256:
        raise ValueError(f"Image changed while reading it: {binding.asset_id}")
    with Image.open(io.BytesIO(image_bytes)) as raw:
        raw.load()
        if raw.format.lower().replace("jpeg", "jpg") != EXTENSIONS[binding.media_type]:
            raise ValueError(f"Image media type disagrees with bytes: {binding.asset_id}")
        image = ImageOps.exif_transpose(raw)
        width, height = image.size
        if min(width, height) < policy.min_edge:
            raise ValueError(f"Image below minimum edge: {binding.asset_id}")
        if width * height <= policy.maximum_pixels:
            return image_bytes, EXTENSIONS[binding.media_type], image.size
        if not policy.resize_oversize:
            raise ValueError(f"Image exceeds pixel budget: {binding.asset_id}")
        ratio = math.sqrt(policy.maximum_pixels / (width * height))
        size = math.floor(width * ratio), math.floor(height * ratio)
        if min(size) < policy.min_edge:
            raise ValueError(f"Safe resize would fall below the minimum useful edge: {binding.asset_id}")
        image = image.resize(size, Image.Resampling.LANCZOS)
        # PNG preserves color and alpha from the decoded derivative.
        image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
        result = io.BytesIO()
        image.save(result, "PNG")
        return result.getvalue(), "png", size


def _write_object(path: Path, data: bytes, sha: str) -> bool:
    if path.exists():
        if not path.is_file() or hash_file_sha256(path) != sha:
            raise ValueError(f"Existing export object failed integrity: {path.name}")
        return False
    atomic_write_bytes(path, data)
    return True


def _bind_image(asset_root, export_root, binding, policy, *, object_cache: dict, metrics: Counter):
    key = canonical_hash({
        "content": binding.sha256, "pillow": PILLOW, "media_type": binding.media_type,
        "policy": policy.model_dump(exclude={"version", "bucket_resolution"}),
        "normalization": "exif-transpose, downscale-only, no crop",
    })
    if key not in object_cache:
        index = _local(export_root, f"transforms/{key}.json")
        if index.is_file():
            recorded = json.loads(index.read_bytes())
            existing = _local(export_root, recorded["path"])
            if (recorded["transform_fingerprint"] == key and recorded["original_sha256"] == binding.sha256
                    and existing.is_file() and existing.stat().st_size == recorded["size_bytes"]
                    and hash_file_sha256(existing) == recorded["sha256"]):
                resolve_image(asset_root, binding)
                object_cache[key] = recorded
                metrics["reused_transforms"] += 1
                metrics["reused_objects"] += 1
                return {"asset_id": binding.asset_id, **recorded}
        data, extension, size = _image_bytes(asset_root, binding, policy)
        sha = hash_bytes_sha256(data)
        relative = f"assets/{sha[:2]}/{sha}.{extension}"
        path = _local(export_root, relative)
        if _write_object(path, data, sha):
            metrics["new_image_bytes"] += len(data)
            metrics["new_objects"] += 1
        else:
            metrics["reused_objects"] += 1
        object_cache[key] = {
            "original_sha256": binding.sha256, "sha256": sha, "path": relative, "size_bytes": len(data),
            "width": size[0], "height": size[1], "transform_fingerprint": key,
        }
        atomic_write_json(index, object_cache[key])
    return {"asset_id": binding.asset_id, **object_cache[key]}


def export_bundle(
    release: Release, asset_root: Path, export_root: Path, policy: ResolutionPolicy = ResolutionPolicy(),
    *, approved_release_digest: str | None = None,
) -> tuple[dict, dict]:
    release = Release.model_validate(release.model_dump(mode="json"))
    if release.kind == "preview" or (release.kind == "approved" and release.release_digest != approved_release_digest):
        raise ValueError("Trainer export requires a fixture or explicitly authorized approved release digest")
    if not release.samples:
        raise ValueError("Cannot export an empty trainer dataset")
    if min(policy.min_edge, policy.maximum_pixels) <= 0:
        raise ValueError("Export resolution constraints must be positive")
    package = {
        "format": FORMAT, "schema_version": policy.version, "model_repository": MODEL,
        "trainer_source": UPSTREAM, "release_digest": release.release_digest,
        "dataset_version": release.dataset_version, "release_kind": release.kind,
        "resolution_policy": policy.model_dump(mode="json"), "pillow_version": PILLOW,
    }
    package_id = canonical_hash(package)
    manifest_path = _local(export_root, f"manifests/{package_id}.json")
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    with ExecutionLock(export_root / ".export.lock", operation="trainer_export"):
        if manifest_path.is_file():
            cached = validate_bundle(export_root, manifest_path, release=release)
            return cached, {"new_objects": 0, "new_image_bytes": 0, "reused_objects": len(cached["objects"]),
                            "cached_manifest": True}

        object_cache: dict = {}
        metrics: Counter = Counter(new_objects=0, new_image_bytes=0, reused_objects=0)
        rows = []
        for sample in release.samples:
            if not 1 <= len(sample.ordered_reference_images) <= 10:
                raise ValueError(f"FLUX.3 reference count is out of range: {sample.sample_id}")
            refs = [
                _bind_image(asset_root, export_root, image, policy, object_cache=object_cache, metrics=metrics)
                for image in sample.ordered_reference_images
            ]
            target = _bind_image(asset_root, export_root, sample.target_image, policy,
                                 object_cache=object_cache, metrics=metrics)
            rows.append({
                "sample_id": sample.sample_id, "pair_id": sample.pair_id, "split": sample.split,
                "target": target, "references": refs, "caption": sample.training_instruction,
                "target_caption": sample.target_caption,
            })
        records = {value["sha256"]: {k: value[k] for k in ("sha256", "size_bytes", "path")}
                   for value in object_cache.values()}
        manifest = {**package, "package_id": package_id, "rows": rows,
                    "objects": [records[key] for key in sorted(records)]}
        manifest["manifest_digest"] = canonical_hash(manifest)
        _validate_manifest(export_root, manifest, release=release)
        atomic_write_json(manifest_path, manifest)
        return manifest, {**dict(metrics), "cached_manifest": False}


def validate_bundle(export_root: Path, path: Path, *, release: Release | None = None) -> dict:
    bundle = json.loads(path.read_bytes())
    _validate_manifest(export_root, bundle, release=release)
    return bundle


def _validate_manifest(export_root: Path, bundle: dict, *, release: Release | None) -> None:
    fields = {k: v for k, v in bundle.items() if k != "manifest_digest"}
    if bundle["format"] != FORMAT or bundle["model_repository"] != MODEL or canonical_hash(fields) != bundle["manifest_digest"]:
        raise ValueError("Trainer export manifest digest or architecture is invalid")
    package = {k: v for k, v in fields.items() if k not in {"package_id", "rows", "objects"}}
    if canonical_hash(package) != bundle["package_id"]:
        raise ValueError("Trainer export package identity is invalid")
    image_records = {obj["sha256"]: obj for obj in bundle["objects"]}
    if len(image_records) != len(bundle["objects"]):
        raise ValueError("Duplicate content object in export")
    used = set()
    sample_ids = set()
    object_splits: dict[str, str] = {}
    for row in bundle["rows"]:
        identity = row["sample_id"]
        if (len(identity) != 64 or any(char not in "0123456789abcdef" for char in identity)
                or identity in sample_ids or row["split"] not in {"train", "validation", "test"}
                or not row["caption"].strip() or row["caption"] == row["target_caption"]
                or not 1 <= len(row["references"]) <= 10):
            raise ValueError("Invalid trainer sample")
        sample_ids.add(identity)
        for ref in [row["target"], *row["references"]]:
            stored = image_records.get(ref["sha256"])
            if stored is None or stored != {k: ref[k] for k in ("path", "sha256", "size_bytes")}:
                raise ValueError("Trainer sample refers to missing content")
            if object_splits.setdefault(ref["sha256"], row["split"]) != row["split"]:
                raise ValueError("Identical exported image bytes occur in multiple splits")
            used.add(ref["sha256"])
    if used != image_records.keys():
        raise ValueError("Unreferenced objects in trainer package")
    if release is not None:
        release = Release.model_validate(release.model_dump(mode="json"))
        if bundle["release_digest"] != release.release_digest or len(bundle["rows"]) != len(release.samples):
            raise ValueError("Trainer export differs from its source release")
        for row, sample in zip(bundle["rows"], release.samples, strict=True):
            actual = (row["sample_id"], row["pair_id"], row["split"], row["caption"], row["target_caption"],
                      row["target"]["asset_id"], row["target"]["original_sha256"],
                      [(ref["asset_id"], ref["original_sha256"]) for ref in row["references"]])
            expected = (sample.sample_id, sample.pair_id, sample.split, sample.training_instruction,
                        sample.target_caption, sample.target_image.asset_id, sample.target_image.sha256,
                        [(ref.asset_id, ref.sha256) for ref in sample.ordered_reference_images])
            if actual != expected:
                raise ValueError("Trainer contract lost a reference, caption or split binding")
    for record in image_records.values():
        obj = _local(export_root, record["path"])
        if (not obj.is_file() or obj.stat().st_size != record["size_bytes"]
                or hash_file_sha256(obj) != record["sha256"]):
            raise ValueError(f"Missing or damaged trainer content: {record['path']}")


def materialize(export_root: Path, manifest_path: Path, *, release: Release) -> dict:
    """Create the same-stem target, text and ordered control folders the trainer reads."""
    bundle = validate_bundle(export_root, manifest_path, release=release)
    if release.kind != "fixture":
        raise ValueError("Local materialization is enabled for fixtures only in this preparation phase")
    metrics = Counter()
    view_root = export_root / "views" / bundle["package_id"]
    view_root.mkdir(parents=True, exist_ok=True)
    with ExecutionLock(view_root / ".view.lock", operation="trainer_view"):
        datasets = {}
        for row in bundle["rows"]:
            split, sample_id = row["split"], row["sample_id"]
            target_dir = f"{split}/targets"
            reference_dirs = [f"{split}/reference_{i:02d}" for i in range(1, len(row["references"]) + 1)]
            dataset = datasets.setdefault(split, {"folder_path": target_dir, "control_path": [],
                                                  "caption_ext": "txt", "caption_dropout_rate": 0.0,
                                                  "resolution": bundle["resolution_policy"]["bucket_resolution"]})
            if len(reference_dirs) > len(dataset["control_path"]):
                dataset["control_path"] = reference_dirs
            for folder, obj in zip([target_dir, *reference_dirs], [row["target"], *row["references"]], strict=True):
                extension = PurePosixPath(obj["path"]).suffix
                dst = _local(view_root, f"{folder}/{sample_id}{extension}")
                if dst.exists():
                    if hash_file_sha256(dst) != obj["sha256"]:
                        raise ValueError(f"Existing trainer view is corrupt: {dst.name}")
                    metrics["reused_view_images"] += 1
                    continue
                src = _local(export_root, obj["path"])
                dst.parent.mkdir(parents=True, exist_ok=True)
                try:
                    os.link(src, dst)
                    metrics["hardlinked_images"] += 1
                except OSError:
                    atomic_write_bytes(dst, src.read_bytes())
                    metrics["copied_images"] += 1
            caption = row["caption"].encode() + b"\n"
            _write_object(_local(view_root, f"{target_dir}/{sample_id}.txt"), caption, hash_bytes_sha256(caption))
        atomic_write_json(view_root / "dataset_folders.json", datasets)
    return {"views": datasets, "view_path": view_root.relative_to(export_root).as_posix(), **metrics}
