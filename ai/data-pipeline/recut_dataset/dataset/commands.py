"""Offline preparation commands for the IDEP CLI."""

from __future__ import annotations

import importlib.util
import platform
import shutil
from dataclasses import asdict
from datetime import datetime, timezone
from pathlib import Path

from ..core.registry import ProcessingRegistry
from ..export.flux import FORMAT, MODEL, validate_bundle
from .contracts import Release, SplitPolicy
from .eligibility import inventory
from .splitting import distribution
from .versioning import build_release, resolve_image

PREP_COMMANDS = {
    "dataset-eligibility", "dataset-release", "dataset-split", "trainer-export",
    "incremental-benchmark", "training-preflight",
}


def register(subparsers, add_common):
    for name, actions in (
        ("dataset-eligibility", ()),
        ("dataset-release", ("preview", "validate", "schema")),
        ("dataset-split", ("preview",)),
        ("trainer-export", ("preview", "validate", "fixture-view")),
        ("incremental-benchmark", ()),
        ("training-preflight", ()),
    ):
        command = subparsers.add_parser(name, help=f"Offline {name.replace('-', ' ')} preparation")
        add_common(command)
        if name.startswith("dataset-"):
            command.add_argument("--annotation-config", type=Path)
        if actions:
            subs = command.add_subparsers(dest="prep_action", required=True)
            for action in actions:
                sub = subs.add_parser(action)
                if name == "dataset-release" and action == "validate":
                    sub.add_argument("--release", type=Path, required=True)
                    sub.add_argument("--asset-root", type=Path)
                elif name.startswith("dataset-") and action == "preview":
                    sub.add_argument("--version", default="preview_v001")
                    sub.add_argument("--parent", type=Path)
                    sub.add_argument("--seed", type=int, default=42)
                elif name == "trainer-export":
                    sub.add_argument("--release", type=Path, required=True)
                    if action in {"validate", "fixture-view"}:
                        sub.add_argument("--package-root", type=Path, required=True)
                        sub.add_argument("--manifest", type=Path, required=True)
        if name == "incremental-benchmark":
            command.add_argument("--work-dir", type=Path, required=True)


def execute(cfg, args, annotation_service):
    name = args.command
    action = getattr(args, "prep_action", None)
    if name == "incremental-benchmark":
        from .benchmark import run_benchmark

        return 0, run_benchmark(args.work_dir)
    if name == "training-preflight":
        return 0, {
            "status": "CPU_PREFLIGHT_ONLY", "model": MODEL, "trainer_contract": FORMAT,
            "python": platform.python_version(), "system": platform.platform(),
            "disk_free_bytes": shutil.disk_usage(cfg.resolve_storage_root().anchor).free,
            "torch_discoverable": importlib.util.find_spec("torch") is not None,
            "nvidia_smi_discoverable": shutil.which("nvidia-smi") is not None,
            "gpu_training_executed": False, "measured_vram": "NOT_MEASURED",
        }
    if action == "schema":
        from .contracts import Sample

        return 0, {"release": Release.model_json_schema(), "sample": Sample.model_json_schema()}
    if action == "validate" and name == "dataset-release":
        release = Release.model_validate_json(args.release.read_bytes())
        seen = set()
        if args.asset_root:
            for sample in release.samples:
                for image in [*sample.ordered_reference_images, sample.target_image]:
                    if image.path not in seen:
                        resolve_image(args.asset_root, image)
                        seen.add(image.path)
        return 0, {"status": "PASS", "kind": release.kind, "release_digest": release.release_digest,
                   "sample_count": len(release.samples), "image_paths_verified": len(seen)}
    if name == "trainer-export":
        release = Release.model_validate_json(args.release.read_bytes())
        if release.kind == "preview":
            return 2, {"status": "BLOCKED", "reason": "UNAPPROVED_PREVIEW_RELEASE"}
        if action == "validate":
            bundle = validate_bundle(args.package_root, args.manifest, release=release)
            return 0, {"status": "PASS", "manifest_digest": bundle["manifest_digest"], "sample_count": len(bundle["rows"])}
        if action == "fixture-view":
            from ..export.flux import materialize

            return 0, materialize(args.package_root, args.manifest, release=release)
        return 0, {"status": "MANIFEST_ONLY", "format": FORMAT, "release_digest": release.release_digest,
                   "distribution": distribution(release.samples), "max_references": 10,
                   "sample_count": len(release.samples), "production_assets_written": 0}

    service = annotation_service(cfg, args)
    with ProcessingRegistry.read_snapshot(service.registry_path) as registry:
        evidence = inventory(service, registry)
    samples = evidence.pop("samples")
    links = evidence.pop("grouping_links")
    if name == "dataset-eligibility":
        return 0, evidence
    parent = Release.model_validate_json(args.parent.read_bytes()) if args.parent else None
    release, unresolved = build_release(
        samples, version=args.version, source_snapshot=evidence["source_snapshot_id"],
        registry_snapshot=evidence["registry_snapshot_id"], created_at=datetime.now(timezone.utc),
        kind="preview", policy=SplitPolicy(seed=args.seed), parent=parent, links=links,
    )
    payload = {
        "status": "PREVIEW_ONLY", "distribution": distribution(release.samples),
        "unresolved_grouping": [asdict(edge) for edge in unresolved],
        "exclusion_count": evidence["candidate_count"] - evidence["approved_export_count"],
    }
    if name == "dataset-release":
        payload["release"] = release.model_dump(mode="json")
    else:
        payload["group_assignments"] = [group.model_dump(mode="json") for group in release.groups]
    return 0, payload
