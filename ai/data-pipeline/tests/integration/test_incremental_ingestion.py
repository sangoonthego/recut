"""Incremental ingestion benchmark scenarios (Scenarios C, D, E) on isolated fixture stores."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

from recut_dataset.core.config import PipelineConfig
from recut_dataset.core.fixtures import make_test_pipeline_config
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.ingestion.adapters import CodexSnapshotAdapter, ColabBundleAdapter, ManualDatasetAdapter
from recut_dataset.ingestion.service import IngestionService
from recut_dataset.ingestion.testing_fixtures import (
    build_colab_bundle,
    build_manual_bundle,
    build_mini_codex_dataset,
)
from recut_dataset.storage.object_store import BronzeObjectStore


def run_synthetic_incremental_benchmarks(work_dir: Path) -> dict[str, Any]:
    """Run Phase 2 Section 22 Scenarios C, D, and E on an isolated store."""
    storage_root = work_dir / "synthetic_store"
    cfg = PipelineConfig.model_validate(make_test_pipeline_config(storage_root))
    reg = ProcessingRegistry(cfg.resolve_registry_path())
    store = BronzeObjectStore(storage_root)
    svc = IngestionService(cfg, reg, store, min_free_disk_bytes=1024)

    try:
        # ------------------------------------------------------------------
        # Scenario C — Synthetic future batch evolution
        # ------------------------------------------------------------------
        # C1: Initial Codex-style fixture batch (5 unique images, 2 products, 2 pairs)
        codex_root = build_mini_codex_dataset(work_dir / "mini_codex", snapshot_id="mini_snap_v1")
        res_c1 = svc.ingest(CodexSnapshotAdapter(codex_root, "mini_snap_v1"), dry_run=False)
        existing_r1_bytes = (codex_root / "products/sku_0001/references/d2_asset_r1.png").read_bytes()
        original_pair_refs = json.loads(
            str(reg.get_pair("codex_acquisition_v1:d2_pair_01")["reference_asset_ids_json"])  # type: ignore[index]
        )

        # C2: Future Colab batch containing:
        #   - 1 exact duplicate image of codex r1 under a NEW source namespace (reuses Bronze object, preserves provenance!)
        #   - 2 genuinely new unique images
        #   - A sku_0001 in colab_r2 sharing brand+name ("Glow Recipe" / "Dew Drops") -> kept separate + RECONCILIATION_CANDIDATE
        #   - A brand new product sku_0100 + new candidate pair
        colab_future = build_colab_bundle(
            work_dir / "colab_future_batch",
            batch_id="colab_future_01",
            source_namespace="colab_r2",
            assets_spec=[
                {"asset_id": "dup_of_codex_r1", "filename": "re_crawled_r1.png", "copy_bytes": existing_r1_bytes, "width": 64, "height": 64, "asset_type": "reference", "sku_id": "sku_0001"},
                {"asset_id": "new_ref_100", "filename": "serum_new_ref.png", "seed": 71, "width": 64, "height": 64, "asset_type": "reference", "sku_id": "sku_0100"},
                {"asset_id": "new_tgt_100", "filename": "serum_new_tgt.png", "seed": 72, "width": 80, "height": 64, "asset_type": "target", "sku_id": "sku_0100"},
            ],
            products=[
                {
                    "sku_id": "sku_0001",
                    "product_family_id": "glow-recipe-colab",
                    "category": "serum",
                    "brand": "Glow Recipe",
                    "product_name": "Dew Drops",
                    "volume": "40 mL",
                },
                {
                    "sku_id": "sku_0100",
                    "product_family_id": "ordinary-niacinamide",
                    "category": "serum",
                    "brand": "The Ordinary",
                    "product_name": "Niacinamide 10% + Zinc 1%",
                    "volume": "30 mL",
                },
            ],
            pairs=[
                {
                    "pair_id": "colab_pair_100",
                    "sku_id": "sku_0100",
                    "reference_asset_ids": ["new_ref_100"],
                    "target_asset_id": "new_tgt_100",
                }
            ],
        )
        res_c2 = svc.ingest(ColabBundleAdapter(colab_future), dry_run=False)

        # C3: Additional reference for EXISTING product codex_acquisition_v1:sku_0001 via manual batch in same namespace
        #     Verifies adding a new reference does NOT rewrite existing pair d2_pair_01!
        extra_ref_batch = build_manual_bundle(
            work_dir / "extra_ref_for_existing_sku",
            batch_id="codex_extra_ref_batch",
            source_namespace="codex_acquisition_v1",
            assets_spec=[
                {"asset_id": "d2_asset_r_extra", "filename": "extra_side_view.png", "seed": 73, "width": 64, "height": 64, "asset_type": "reference", "sku_id": "sku_0001"}
            ],
            products=[],
            pairs=[],
        )
        res_c3 = svc.ingest(ManualDatasetAdapter(extra_ref_batch), dry_run=False)
        pair_refs_after = json.loads(
            str(reg.get_pair("codex_acquisition_v1:d2_pair_01")["reference_asset_ids_json"])  # type: ignore[index]
        )

        scenario_c = {
            "initial_batch_state": res_c1.state.value,
            "future_colab_state": res_c2.state.value,
            "future_colab_counts": res_c2.counts,
            "future_colab_reconciliation_candidates": sum(
                1 for c in res_c2.conflicts if c.conflict_type == "RECONCILIATION_CANDIDATE"
            ),
            "extra_ref_batch_state": res_c3.state.value,
            "existing_pair_unchanged": original_pair_refs == pair_refs_after,
            "total_logical_assets": len(reg.list_assets()),
            "total_unique_content_objects": len(reg.list_content_objects()),
            "integrity": reg.verify_integrity(),
        }

        # ------------------------------------------------------------------
        # Scenario D — Interrupted ingestion between object staging and DB commit
        # ------------------------------------------------------------------
        crash_bundle = build_colab_bundle(
            work_dir / "colab_crash_bundle",
            batch_id="colab_crash_01",
            source_namespace="colab_r3",
            assets_spec=[
                {"asset_id": "cr_1", "filename": "cr_1.png", "seed": 81, "asset_type": "unpaired_target", "sku_id": None},
                {"asset_id": "cr_2", "filename": "cr_2.png", "seed": 82, "asset_type": "unpaired_target", "sku_id": None},
            ],
            products=[],
            pairs=[],
        )

        def _inject_crash(_batch: Any, _staged: Any) -> None:
            raise RuntimeError("SIMULATED_CRASH_BEFORE_REGISTRY_COMMIT")

        res_d_fail = svc.ingest(ColabBundleAdapter(crash_bundle), dry_run=False, post_stage_hook=_inject_crash)
        batch_after_crash = reg.get_batch("colab_crash_01")
        assets_before_retry = len(reg.list_assets())

        # Retry cleanly -> reuses already-staged Bronze objects (0 bytes re-copied!) and completes atomically!
        res_d_retry = svc.ingest(ColabBundleAdapter(crash_bundle), dry_run=False)
        scenario_d = {
            "crash_state": res_d_fail.state.value,
            "crash_error": res_d_fail.error_message,
            "batch_status_after_crash": batch_after_crash["ingestion_status"] if batch_after_crash else None,
            "assets_committed_on_crash": assets_before_retry - scenario_c["total_logical_assets"],
            "objects_staged_before_crash": res_d_fail.counts["new_content_objects"],
            "retry_state": res_d_retry.state.value,
            "retry_reused_objects": res_d_retry.counts["reused_content_objects"],
            "retry_bytes_copied": res_d_retry.counts["bytes_copied"],
            "retry_new_assets": res_d_retry.counts["new_assets"],
            "integrity": reg.verify_integrity(),
        }

        # ------------------------------------------------------------------
        # Scenario E — Source identity conflict (product + asset content conflicts)
        # ------------------------------------------------------------------
        # E1: Conflicting product volume for existing codex_acquisition_v1:sku_0001
        conflict_prod_dir = build_manual_bundle(
            work_dir / "conflict_product",
            batch_id="codex_conflict_prod_01",
            source_namespace="codex_acquisition_v1",
            assets_spec=[
                {"asset_id": "d2_asset_r1", "filename": "different_bytes.png", "seed": 95, "asset_type": "reference", "sku_id": "sku_0001"}
            ],
            products=[
                {
                    "sku_id": "sku_0001",
                    "product_family_id": "glow-recipe-sku_0001",
                    "category": "serum",
                    "brand": "Glow Recipe",
                    "product_name": "Dew Drops",
                    "formulation": "gel",
                    "volume": "999 mL CONFLICT",
                    "packaging_version": "v1",
                }
            ],
            pairs=[],
        )
        res_e = svc.ingest(ManualDatasetAdapter(conflict_prod_dir), dry_run=False)
        preserved_sku = reg.get_product("codex_acquisition_v1:sku_0001")
        preserved_asset = reg.get_asset("codex_acquisition_v1:d2_asset_r1")
        conflict_types = sorted({c.conflict_type for c in res_e.conflicts})
        persisted_conflicts = reg.list_ingestion_conflicts(batch_id="codex_conflict_prod_01")

        scenario_e = {
            "state": res_e.state.value,
            "conflict_types_detected": conflict_types,
            "persisted_conflict_rows": len(persisted_conflicts),
            "existing_product_volume_preserved": preserved_sku["volume"] if preserved_sku else None,
            "existing_asset_sha_unchanged": (
                preserved_asset["content_sha256"] == res_c1.validation.asset_metrics["d2_asset_r1"].actual_sha256
                if preserved_asset
                else False
            ),
            "integrity": reg.verify_integrity(),
        }

        return {
            "measured_at_utc": datetime.now(timezone.utc).isoformat(),
            "note": "Isolated synthetic fixture benchmarks (not presented as production-scale performance).",
            "scenario_c_synthetic_future_batch": scenario_c,
            "scenario_d_interrupted_ingestion": scenario_d,
            "scenario_e_source_identity_conflict": scenario_e,
            "status": "PASS",
        }
    finally:
        reg.close()


def test_phase2_synthetic_incremental_benchmarks(tmp_path: Path) -> None:
    result = run_synthetic_incremental_benchmarks(tmp_path)

    # Scenario C assertions
    c = result["scenario_c_synthetic_future_batch"]
    assert c["initial_batch_state"] == "COMPLETED"
    assert c["future_colab_state"] == "COMPLETED"
    assert c["future_colab_counts"]["new_content_objects"] == 2  # Only the 2 genuinely new images!
    assert c["future_colab_counts"]["reused_content_objects"] == 1  # Exact duplicate reused!
    assert c["future_colab_counts"]["new_assets"] == 3  # All 3 logical assets preserved with provenance!
    assert c["future_colab_reconciliation_candidates"] == 1  # Brand+name match flagged, NOT auto-merged!
    assert c["extra_ref_batch_state"] == "COMPLETED"
    assert c["existing_pair_unchanged"] is True
    assert c["total_logical_assets"] == 9  # 5 codex + 3 colab + 1 extra ref
    assert c["total_unique_content_objects"] == 8  # 1 exact duplicate deduplicated!
    assert c["integrity"]["ok"] is True

    # Scenario D assertions
    d = result["scenario_d_interrupted_ingestion"]
    assert d["crash_state"] == "FAILED"
    assert d["batch_status_after_crash"] == "failed"
    assert d["assets_committed_on_crash"] == 0
    assert d["objects_staged_before_crash"] == 2
    assert d["retry_state"] == "COMPLETED"
    assert d["retry_reused_objects"] == 2  # Both staged objects reused!
    assert d["retry_bytes_copied"] == 0  # Zero re-copies!
    assert d["retry_new_assets"] == 2
    assert d["integrity"]["ok"] is True

    # Scenario E assertions
    e = result["scenario_e_source_identity_conflict"]
    assert e["state"] == "BLOCKED"
    assert "PRODUCT_CONFLICT" in e["conflict_types_detected"]
    assert "ASSET_CONTENT_CONFLICT" in e["conflict_types_detected"]
    assert e["persisted_conflict_rows"] == 2
    assert e["existing_product_volume_preserved"] == "40 mL"
    assert e["existing_asset_sha_unchanged"] is True
    assert e["integrity"]["ok"] is True
