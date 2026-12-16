"""Deterministic fixture bundle builders for Codex, Colab, and Manual ingestion tests."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from recut_dataset.core.fixtures import create_fixture_png
from recut_dataset.core.hashing import hash_file_sha256


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, sort_keys=True) + "\n")


def build_colab_bundle(
    bundle_dir: Path,
    *,
    batch_id: str = "colab_batch_01",
    source_namespace: str = "colab_r1",
    assets_spec: list[dict[str, Any]] | None = None,
    products: list[dict[str, Any]] | None = None,
    pairs: list[dict[str, Any]] | None = None,
    include_success_marker: bool = True,
    completion_status: str = "completed",
) -> Path:
    """Create a valid portable Colab acquisition bundle under `bundle_dir`."""
    bundle_dir.mkdir(parents=True, exist_ok=True)
    images_dir = bundle_dir / "images"
    images_dir.mkdir(parents=True, exist_ok=True)

    if assets_spec is None:
        assets_spec = [
            {"asset_id": "col_a1", "filename": "ref_01.png", "seed": 11, "width": 64, "height": 64, "asset_type": "reference", "sku_id": "sku_0001"},
            {"asset_id": "col_a2", "filename": "tgt_01.png", "seed": 12, "width": 80, "height": 64, "asset_type": "target", "sku_id": "sku_0001", "semantic_role": "hero", "primary_theme": "clinical_science"},
        ]
    if products is None:
        products = [
            {
                "sku_id": "sku_0001",
                "product_family_id": "brandx-serum-c",
                "category": "serum",
                "brand": "BrandX",
                "product_name": "Vitamin C Glow Serum",
                "volume": "30 mL",
            }
        ]
    if pairs is None and len(assets_spec) >= 2 and products:
        pairs = [
            {
                "pair_id": "col_p1",
                "sku_id": products[0]["sku_id"],
                "reference_asset_ids": [assets_spec[0]["asset_id"]],
                "target_asset_id": assets_spec[1]["asset_id"],
            }
        ]
    elif pairs is None:
        pairs = []

    asset_rows: list[dict[str, Any]] = []
    checksum_lines: list[str] = []

    for spec in assets_spec:
        rel_path = f"images/{spec['filename']}"
        full_path = bundle_dir / rel_path
        if "copy_bytes" in spec:
            full_path.parent.mkdir(parents=True, exist_ok=True)
            full_path.write_bytes(spec["copy_bytes"])
        elif not full_path.exists():
            create_fixture_png(
                full_path,
                width=int(spec.get("width", 64)),
                height=int(spec.get("height", 64)),
                seed_index=int(spec.get("seed", 1)),
            )
        sha = hash_file_sha256(full_path)
        size = full_path.stat().st_size
        checksum_lines.append(f"{sha}  {rel_path}")
        row: dict[str, Any] = {
            "asset_id": spec["asset_id"],
            "relative_path": rel_path,
            "content_sha256": spec.get("override_sha256", sha),
            "file_size_bytes": spec.get("override_size", size),
            "width": spec.get("override_width", int(spec.get("width", 64))),
            "height": spec.get("override_height", int(spec.get("height", 64))),
            "media_type": spec.get("media_type", "image/png"),
            "asset_type": spec.get("asset_type", "unpaired_target"),
            "sku_id": spec.get("sku_id"),
            "quality_status": spec.get("quality_status", "pending"),
            "training_rights_status": spec.get("training_rights_status", "unverified"),
            "training_approved": spec.get("training_approved", False),
            "acquired_at": datetime.now(timezone.utc).isoformat(),
            "source_provenance": {
                "provider": spec.get("provider", "colab_crawler"),
                "acquisition_agent": "colab_notebook_v1",
            },
        }
        if spec.get("semantic_role"):
            row["semantic_role"] = spec["semantic_role"]
        if spec.get("primary_theme"):
            row["primary_theme"] = spec["primary_theme"]
        asset_rows.append(row)

    _write_jsonl(bundle_dir / "assets.jsonl", asset_rows)
    _write_jsonl(bundle_dir / "products.jsonl", products)
    _write_jsonl(bundle_dir / "candidate_pairs.jsonl", pairs)
    (bundle_dir / "checksums.sha256").write_text("\n".join(checksum_lines) + "\n", encoding="utf-8")

    manifest_checksums = {
        fname: hash_file_sha256(bundle_dir / fname)
        for fname in ("assets.jsonl", "products.jsonl", "candidate_pairs.jsonl", "checksums.sha256")
    }
    manifest = {
        "batch_id": batch_id,
        "source_type": "colab_acquisition",
        "source_namespace": source_namespace,
        "source_identifier": f"colab_bundle:{batch_id}",
        "schema_version": "1.0.0",
        "created_at": datetime.now(timezone.utc).isoformat(),
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "expected_counts": {
            "assets": len(asset_rows),
            "products": len(products),
            "pairs": len(pairs),
        },
        "manifest_checksums": manifest_checksums,
        "provenance": {"notebook": "recut_colab_acquisition_v1.ipynb"},
        "completion_status": completion_status,
    }
    (bundle_dir / "batch_manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True), encoding="utf-8")
    if include_success_marker:
        (bundle_dir / "_SUCCESS").write_text(
            json.dumps({"batch_id": batch_id, "completed_at": manifest["completed_at"]}) + "\n",
            encoding="utf-8",
        )
    return bundle_dir


def build_manual_bundle(
    bundle_dir: Path,
    *,
    batch_id: str = "manual_batch_01",
    source_namespace: str = "manual_curated_01",
    assets_spec: list[dict[str, Any]] | None = None,
    products: list[dict[str, Any]] | None = None,
    pairs: list[dict[str, Any]] | None = None,
) -> Path:
    """Create a manually prepared dataset directory with explicit metadata."""
    bundle_dir.mkdir(parents=True, exist_ok=True)
    if assets_spec is None:
        assets_spec = [
            {"asset_id": "man_001", "filename": "sku_0001_front_looking_name.png", "seed": 21, "width": 64, "height": 64, "asset_type": "unpaired_target", "sku_id": None},
            {"asset_id": "man_002", "filename": "sku_0001_other_shot.png", "seed": 22, "width": 64, "height": 80, "asset_type": "unpaired_target", "sku_id": None},
        ]
    products = products or []
    pairs = pairs or []

    asset_rows: list[dict[str, Any]] = []
    for spec in assets_spec:
        rel_path = f"images/{spec['filename']}"
        full_path = bundle_dir / rel_path
        if "copy_bytes" in spec:
            full_path.parent.mkdir(parents=True, exist_ok=True)
            full_path.write_bytes(spec["copy_bytes"])
        elif not full_path.exists():
            create_fixture_png(
                full_path,
                width=int(spec.get("width", 64)),
                height=int(spec.get("height", 64)),
                seed_index=int(spec.get("seed", 21)),
            )
        sha = hash_file_sha256(full_path)
        asset_rows.append(
            {
                "asset_id": spec["asset_id"],
                "relative_path": rel_path,
                "content_sha256": spec.get("override_sha256", sha),
                "file_size_bytes": full_path.stat().st_size,
                "width": int(spec.get("width", 64)),
                "height": int(spec.get("height", 64)),
                "media_type": "image/png",
                "asset_type": spec.get("asset_type", "unpaired_target"),
                "sku_id": spec.get("sku_id"),
                "provider": spec.get("provider", "manual_editor"),
            }
        )

    _write_jsonl(bundle_dir / "assets.jsonl", asset_rows)
    if products:
        _write_jsonl(bundle_dir / "products.jsonl", products)
    if pairs:
        _write_jsonl(bundle_dir / "candidate_pairs.jsonl", pairs)

    manifest = {
        "batch_id": batch_id,
        "source_type": "manual_collection",
        "source_namespace": source_namespace,
        "source_identifier": f"manual:{batch_id}",
        "schema_version": "1.0.0",
        "expected_counts": {
            "assets": len(asset_rows),
            "products": len(products),
            "pairs": len(pairs),
        },
        "manifest_checksums": {"assets.jsonl": hash_file_sha256(bundle_dir / "assets.jsonl")},
        "completion_status": "completed",
    }
    (bundle_dir / "batch_manifest.json").write_text(json.dumps(manifest, indent=2, sort_keys=True), encoding="utf-8")
    return bundle_dir


def build_mini_codex_dataset(
    codex_root: Path,
    *,
    snapshot_id: str = "mini_snap_v1",
) -> Path:
    """Create a realistic mini Codex acquisition directory with extra live-only SKUs."""
    snap_dir = codex_root / "reports" / "snapshots" / snapshot_id
    snap_dir.mkdir(parents=True, exist_ok=True)
    (codex_root / "manifests").mkdir(parents=True, exist_ok=True)

    # Create 2 snapshot SKUs + 1 live-only extra SKU (must NOT be imported by snapshot!)
    sku_specs = [
        ("sku_0001", "Glow Recipe", "Dew Drops", "serum", "40 mL"),
        ("sku_0002", "CeraVe", "Hydrating Serum", "serum", "30 mL"),
        ("sku_0003", "Extra Live Brand", "Live Only Product", "moisturizer", "50 mL"),
    ]
    for sku_id, brand, name, cat, vol in sku_specs:
        pdir = codex_root / "products" / sku_id
        (pdir / "references").mkdir(parents=True, exist_ok=True)
        (pdir / "targets").mkdir(parents=True, exist_ok=True)
        (pdir / "product_metadata.json").write_text(
            json.dumps(
                {
                    "sku_id": sku_id,
                    "product_family_id": f"{brand.lower().replace(' ', '-')}-{sku_id}",
                    "category": cat,
                    "product_subtype": None,
                    "brand": brand,
                    "product_name": name,
                    "formulation": "gel",
                    "volume": vol,
                    "packaging_version": "v1",
                    "verification_status": "verified",
                    "identity_evidence": ["producer check"],
                },
                indent=2,
            ),
            encoding="utf-8",
        )

    # 2 references + 1 target for sku_0001 (multi-ref pair!), 1 ref + 1 target for sku_0002
    img_specs = [
        ("d2_asset_r1", "sku_0001", "reference", "products/sku_0001/references/d2_asset_r1.png", 31, "front", None, None),
        ("d2_asset_r2", "sku_0001", "reference", "products/sku_0001/references/d2_asset_r2.png", 32, "angled", None, None),
        ("d2_asset_t1", "sku_0001", "target", "products/sku_0001/targets/d2_asset_t1.png", 33, None, "hero", "botanical_editorial"),
        ("d2_asset_r3", "sku_0002", "reference", "products/sku_0002/references/d2_asset_r3.png", 34, "front", None, None),
        ("d2_asset_t2", "sku_0002", "target", "products/sku_0002/targets/d2_asset_t2.png", 35, None, "texture", "clinical_science"),
    ]

    snap_assets: list[dict[str, Any]] = []
    file_checksums: list[dict[str, Any]] = []
    for aid, sku, atype, rel, seed, ref_view, role, theme in img_specs:
        fpath = codex_root / rel
        create_fixture_png(fpath, width=64, height=64, seed_index=seed)
        sha = hash_file_sha256(fpath)
        sz = fpath.stat().st_size
        snap_assets.append(
            {
                "asset_id": aid,
                "sku_id": sku,
                "asset_type": atype,
                "local_path": rel,
                "sha256": sha,
                "file_size_bytes": sz,
                "width": 64,
                "height": 64,
                "image_format": "PNG",
                "provider": "MiniBrand",
                "retrieved_at": datetime.now(timezone.utc).isoformat(),
                "acquisition_agent": "codex",
                "acquisition_batch_id": "m2_mini",
                "quality_status": "visually_eligible",
                "training_rights_status": "unverified",
                "training_approved": False,
                "reference_type": ref_view,
                "reference_view": ref_view,
                "semantic_role": role,
                "creative_theme": theme,
                "primary_theme": theme,
                "secondary_themes": [],
                "review_status": "pending",
                "producer_review_status": "screened",
                "dataset_snapshot_id": snapshot_id,
            }
        )
        file_checksums.append({"asset_id": aid, "local_path": rel, "sha256": sha, "file_size_bytes": sz})

    snap_pairs = [
        {
            "candidate_id": "d2_pair_01",
            "sku_id": "sku_0001",
            "reference_asset_ids": ["d2_asset_r2", "d2_asset_r1"],  # Non-alphabetical order MUST be preserved!
            "target_asset_id": "d2_asset_t1",
            "pair_type": "independent_reference_target",
            "semantic_role": "hero",
            "primary_theme": "botanical_editorial",
            "creative_theme": "botanical_editorial",
            "review_status": "pending",
            "identity_verification_status": "verified",
            "training_approved": False,
        },
        {
            "candidate_id": "d2_pair_02",
            "sku_id": "sku_0002",
            "reference_asset_ids": ["d2_asset_r3"],
            "target_asset_id": "d2_asset_t2",
            "pair_type": "independent_reference_target",
            "semantic_role": "texture",
            "primary_theme": "clinical_science",
            "creative_theme": "clinical_science",
            "review_status": "pending",
            "identity_verification_status": "verified",
            "training_approved": False,
        },
    ]

    _write_jsonl(snap_dir / "assets.jsonl", snap_assets)
    _write_jsonl(snap_dir / "candidate_pairs.jsonl", snap_pairs)
    _write_jsonl(snap_dir / "file_checksums.jsonl", file_checksums)

    artifact_sha = {
        fname: hash_file_sha256(snap_dir / fname)
        for fname in ("assets.jsonl", "candidate_pairs.jsonl", "file_checksums.jsonl")
    }
    (snap_dir / "snapshot_metadata.json").write_text(
        json.dumps(
            {
                "snapshot_id": snapshot_id,
                "exported_at": datetime.now(timezone.utc).isoformat(),
                "producer": "sol",
                "validation_status": "PASS",
                "artifact_sha256": artifact_sha,
            },
            indent=2,
            sort_keys=True,
        ),
        encoding="utf-8",
    )

    # Also write live manifests with 1 extra asset for sku_0003 so delta can be tested
    live_extra_rel = "products/sku_0003/targets/d2_asset_live_extra.png"
    create_fixture_png(codex_root / live_extra_rel, width=64, height=64, seed_index=39)
    live_extra = {
        **snap_assets[0],
        "asset_id": "d2_asset_live_extra",
        "sku_id": "sku_0003",
        "asset_type": "target",
        "local_path": live_extra_rel,
        "sha256": hash_file_sha256(codex_root / live_extra_rel),
        "file_size_bytes": (codex_root / live_extra_rel).stat().st_size,
        "dataset_snapshot_id": None,
    }
    _write_jsonl(codex_root / "manifests" / "assets.jsonl", [*snap_assets, live_extra])
    _write_jsonl(codex_root / "manifests" / "candidate_pairs.jsonl", snap_pairs)
    return codex_root

