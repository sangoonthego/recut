"""Unit tests for Codex, Colab, and Manual source adapters."""

from __future__ import annotations

import json
from pathlib import Path

from recut_dataset.core.schemas import IdentityStatus, TrainingEligibility, VerificationStatus
from recut_dataset.ingestion.adapters import (
    CodexSnapshotAdapter,
    ColabBundleAdapter,
    ManualDatasetAdapter,
    compute_codex_live_vs_snapshot_delta,
)
from recut_dataset.ingestion.testing_fixtures import (
    build_colab_bundle,
    build_manual_bundle,
    build_mini_codex_dataset,
)


def test_codex_adapter_imports_snapshot_only_and_preserves_order_and_provisional(tmp_path: Path) -> None:
    codex_root = build_mini_codex_dataset(tmp_path / "codex", snapshot_id="mini_snap_v1")
    adapter = CodexSnapshotAdapter(codex_root, "mini_snap_v1")

    disc = adapter.discover()
    assert disc["exists"] is True
    assert disc["has_snapshot_metadata"] is True

    batch = adapter.load()
    assert batch.source_issues == ()
    assert len(batch.assets) == 5
    # Must import ONLY the 2 snapshot SKUs, NOT the 3rd live-only SKU (sku_0003)!
    assert [p.sku_local_id for p in batch.products] == ["sku_0001", "sku_0002"]
    assert all(p.verification_status == VerificationStatus.PROVISIONAL for p in batch.products)

    # Multi-reference pair ordering preserved exactly (r2 before r1!)
    pair1 = next(p for p in batch.pairs if p.pair_local_id == "d2_pair_01")
    assert pair1.reference_local_ids == ("d2_asset_r2", "d2_asset_r1")
    assert pair1.identity_status == IdentityStatus.PROVISIONAL
    assert pair1.training_eligibility == TrainingEligibility.PENDING_REVIEW

    # Producer roles/themes retained as provisional annotations
    assert len(batch.provisional_annotations) == 5
    assert all(a.verification_status == VerificationStatus.PROVISIONAL for a in batch.provisional_annotations)
    assert all(a.training_approved is False for a in batch.assets)

    # Live delta detects the 1 extra live asset and 1 extra live SKU without modifying anything
    delta = compute_codex_live_vs_snapshot_delta(codex_root, "mini_snap_v1")
    assert delta["summary_counts"]["new_non_quarantine_content_hashes"] == 1
    assert delta["new_sku_group_ids"] == ["sku_0003"]


def test_codex_adapter_detects_tampered_snapshot_manifest(tmp_path: Path) -> None:
    codex_root = build_mini_codex_dataset(tmp_path / "codex_tamper", snapshot_id="mini_snap_v1")
    snap_assets = codex_root / "reports" / "snapshots" / "mini_snap_v1" / "assets.jsonl"
    snap_assets.write_text(snap_assets.read_text(encoding="utf-8") + "\n", encoding="utf-8")

    batch = CodexSnapshotAdapter(codex_root, "mini_snap_v1").load()
    codes = {issue.code for issue in batch.source_issues}
    assert "SNAPSHOT_ARTIFACT_CHECKSUM_MISMATCH" in codes


def test_colab_adapter_valid_incomplete_missing_marker_and_unpaired(tmp_path: Path) -> None:
    # 1. Valid complete bundle
    ok_dir = build_colab_bundle(tmp_path / "colab_ok")
    batch_ok = ColabBundleAdapter(ok_dir).load()
    assert batch_ok.source_issues == ()
    assert len(batch_ok.assets) == 2
    assert len(batch_ok.products) == 1
    assert len(batch_ok.pairs) == 1

    # 2. Missing _SUCCESS marker rejected
    no_marker = build_colab_bundle(tmp_path / "colab_no_marker", include_success_marker=False)
    batch_no_marker = ColabBundleAdapter(no_marker).load()
    assert any(i.code == "MISSING_SUCCESS_MARKER" for i in batch_no_marker.source_issues)

    # 3. Incomplete completion_status rejected
    incomplete = build_colab_bundle(tmp_path / "colab_incomplete", completion_status="in_progress")
    batch_inc = ColabBundleAdapter(incomplete).load()
    assert any(i.code == "INCOMPLETE_BUNDLE_STATUS" for i in batch_inc.source_issues)

    # 4. Empty products/pairs + unpaired images supported without fabricating products or pairs
    unpaired_dir = build_colab_bundle(
        tmp_path / "colab_unpaired",
        batch_id="colab_unpaired_01",
        assets_spec=[
            {"asset_id": "u1", "filename": "solo_01.png", "seed": 41, "asset_type": "unpaired_target", "sku_id": None}
        ],
        products=[],
        pairs=[],
    )
    batch_unpaired = ColabBundleAdapter(unpaired_dir).load()
    assert batch_unpaired.source_issues == ()
    assert len(batch_unpaired.assets) == 1
    assert batch_unpaired.products == ()
    assert batch_unpaired.pairs == ()
    assert batch_unpaired.assets[0].sku_local_id is None


def test_manual_adapter_never_infers_sku_from_filename_and_allows_unpaired(tmp_path: Path) -> None:
    man_dir = build_manual_bundle(tmp_path / "manual_01")
    batch = ManualDatasetAdapter(man_dir).load()
    assert batch.source_issues == ()
    assert len(batch.assets) == 2
    # Filenames contain "sku_0001", yet sku_local_id MUST remain None (never inferred!)
    assert all(a.sku_local_id is None for a in batch.assets)
    assert batch.products == ()
    assert batch.pairs == ()

    # Tampered assets.jsonl detected via manifest_checksums
    manifest_p = man_dir / "assets.jsonl"
    raw = json.loads(manifest_p.read_text(encoding="utf-8").splitlines()[0])
    raw["provider"] = "tampered"
    manifest_p.write_text(json.dumps(raw) + "\n", encoding="utf-8")
    batch_bad = ManualDatasetAdapter(man_dir).load()
    assert any(i.code == "MANIFEST_CHECKSUM_MISMATCH" for i in batch_bad.source_issues)

