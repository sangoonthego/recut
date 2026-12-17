"""Integration tests and synthetic benchmarks (Scenarios C, D, E) for Phase 3 preprocessing."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys
from typing import Any

import pytest

from recut_dataset.core.cache import ArtifactCache
from recut_dataset.core.config import PipelineConfig
from recut_dataset.core.fixtures import make_test_pipeline_config
from recut_dataset.core.registry import ConcurrentExecutionError, ProcessingRegistry
from recut_dataset.core.schemas import StageRunStatus
from recut_dataset.ingestion.adapters import ColabBundleAdapter
from recut_dataset.ingestion.service import IngestionService
from recut_dataset.ingestion.testing_fixtures import build_colab_bundle
from recut_dataset.preprocessing.contracts import PreprocessingConfig
from recut_dataset.preprocessing.service import PreprocessingService
from recut_dataset.storage.object_store import BronzeObjectStore

PACKAGE_DIR = Path(__file__).resolve().parents[2]


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "recut_dataset", *args],
        cwd=str(PACKAGE_DIR),
        capture_output=True,
        text=True,
    )


def _setup_store(storage_root: Path) -> tuple[PipelineConfig, ProcessingRegistry, ArtifactCache, IngestionService]:
    cfg = PipelineConfig.model_validate(make_test_pipeline_config(storage_root))
    reg = ProcessingRegistry(cfg.resolve_registry_path())
    cache = ArtifactCache(cfg.resolve_cache_dir(), reg)
    store = BronzeObjectStore(storage_root)
    ing = IngestionService(cfg, reg, store, min_free_disk_bytes=1024)
    return cfg, reg, cache, ing


def run_synthetic_preprocessing_benchmarks(work_dir: Path) -> dict[str, Any]:
    """Run Phase 3 Section 23 Scenarios C, D, and E on an isolated synthetic store."""
    storage_root = work_dir / "prep_bench_store"
    cfg, reg, cache, ing = _setup_store(storage_root)
    prep_cfg = PreprocessingConfig(
        resolution_policies={"reference_min_short_edge": 64, "target_min_short_edge": 64},
    )

    try:
        # Initial batch (3 unique images: 1 ref + 2 targets, 1 pair)
        b1_dir = build_colab_bundle(
            work_dir / "b1",
            batch_id="prep_batch_01",
            source_namespace="colab_p3_a",
            assets_spec=[
                {"asset_id": "a1", "filename": "r1.png", "seed": 101, "width": 80, "height": 80, "asset_type": "reference", "sku_id": "sku_0001"},
                {"asset_id": "a2", "filename": "t1.png", "seed": 102, "width": 80, "height": 80, "asset_type": "target", "sku_id": "sku_0001"},
            ],
        )
        assert ing.ingest(ColabBundleAdapter(b1_dir)).state.value == "COMPLETED"

        svc = PreprocessingService(cfg, reg, cache, prep_cfg)
        r_cold = svc.run(batch_ids=["prep_batch_01"], generate_contact_sheets=True)
        r_warm = svc.run(batch_ids=["prep_batch_01"], generate_contact_sheets=False)

        # Scenario C: New fixture batch with 1 new unique image + 1 duplicate of a1
        dup_bytes = (b1_dir / "images" / "r1.png").read_bytes()
        b2_dir = build_colab_bundle(
            work_dir / "b2",
            batch_id="prep_batch_02",
            source_namespace="colab_p3_b",
            assets_spec=[
                {"asset_id": "b1_dup", "filename": "dup_r1.png", "copy_bytes": dup_bytes, "width": 80, "height": 80, "asset_type": "reference", "sku_id": "sku_2"},
                {"asset_id": "b2_new", "filename": "new_t2.png", "seed": 109, "width": 96, "height": 80, "asset_type": "target", "sku_id": "sku_2"},
            ],
            products=[{"sku_id": "sku_2", "product_family_id": "fam2", "category": "serum", "brand": "Brand2", "product_name": "Serum2"}],
            pairs=[{"pair_id": "p2", "sku_id": "sku_2", "reference_asset_ids": ["b1_dup"], "target_asset_id": "b2_new"}],
        )
        assert ing.ingest(ColabBundleAdapter(b2_dir)).state.value == "COMPLETED"
        r_c = svc.run(batch_ids=["prep_batch_01", "prep_batch_02"], generate_contact_sheets=False)

        scenario_c = {
            "cold_executed": r_cold["execution_summary"]["executed_task_count"],
            "warm_executed": r_warm["execution_summary"]["executed_task_count"],
            "warm_cache_hit_rate": r_warm["execution_summary"]["cache_hit_rate"],
            "incremental_stage_summaries": r_c["execution_summary"]["stage_summaries"],
            "inspect_executed_only_new": r_c["execution_summary"]["stage_summaries"]["preprocess_inspect"]["executed"],
            "inspect_reused_existing": r_c["execution_summary"]["stage_summaries"]["preprocess_inspect"]["cache_hits"],
            "fingerprint_executed_only_new": r_c["execution_summary"]["stage_summaries"]["preprocess_fingerprint"]["executed"],
            "normalize_executed_only_new": r_c["execution_summary"]["stage_summaries"]["preprocess_normalize"]["executed"],
            "dedup_comparisons": r_c["silver_summary"]["duplicate_summary"]["comparisons_performed"],
            "integrity_ok": r_c["integrity"]["ok"],
        }

        # Scenario D1: Change duplicate threshold -> dedup & readiness recompute, ZERO hash/inspect/normalize recomputation!
        prep_cfg_d1 = prep_cfg.model_copy(
            update={
                "deduplication": prep_cfg.deduplication.model_copy(
                    update={"threshold_version": "1.1.0", "near_duplicate_max_distance": 12}
                )
            }
        )
        r_d1 = PreprocessingService(cfg, reg, cache, prep_cfg_d1).run(
            batch_ids=["prep_batch_01", "prep_batch_02"], generate_contact_sheets=False
        )

        # Scenario D2: Change normalization alpha_strategy -> ONLY normalize + dependent readiness recompute; inspect & fingerprint stay cached!
        prep_cfg_d2 = prep_cfg_d1.model_copy(
            update={
                "normalization": prep_cfg_d1.normalization.model_copy(
                    update={"alpha_strategy": "flatten_white", "reuse_compatible_original": False}
                )
            }
        )
        r_d2 = PreprocessingService(cfg, reg, cache, prep_cfg_d2).run(
            batch_ids=["prep_batch_01", "prep_batch_02"], generate_contact_sheets=False
        )

        scenario_d = {
            "threshold_change_stage_summaries": r_d1["execution_summary"]["stage_summaries"],
            "normalization_change_stage_summaries": r_d2["execution_summary"]["stage_summaries"],
            "integrity_ok": r_d2["integrity"]["ok"],
        }

        # Scenario E: Failure recovery (corrupt 1 cached fingerprint artifact + inject stale RUNNING stage_run)
        fp_row = reg.connect().execute(
            "SELECT artifact_path FROM artifacts WHERE stage_name = 'preprocess_fingerprint' AND is_valid = 1 LIMIT 1"
        ).fetchone()
        assert fp_row is not None
        cache.resolve_artifact_path(str(fp_row["artifact_path"])).write_bytes(b"CORRUPT_FP_ARTIFACT")
        reg.create_pipeline_run(
            run_id="run_prep_crashed",
            pipeline_version=cfg.pipeline_version,
            config_fingerprint="0" * 64,
            execution_mode=cfg.execution_mode,
        )
        reg.create_stage_run(
            stage_run_id="sr_prep_crashed",
            run_id="run_prep_crashed",
            stage_name="preprocess_fingerprint",
            stage_version="1.0.0",
            scope="per_asset",
            scope_entity_id="crashed_entity",
            input_fingerprint="f" * 64,
            status=StageRunStatus.RUNNING,
        )

        r_e = PreprocessingService(cfg, reg, cache, prep_cfg_d2).run(
            batch_ids=["prep_batch_01", "prep_batch_02"], generate_contact_sheets=False
        )
        scenario_e = {
            "status": r_e["status"],
            "recovery_info": r_e["execution_summary"]["recovery_info"],
            "rebuilt_fingerprint_tasks": r_e["execution_summary"]["stage_summaries"]["preprocess_fingerprint"]["executed"],
            "reused_fingerprint_tasks": r_e["execution_summary"]["stage_summaries"]["preprocess_fingerprint"]["cache_hits"],
            "reused_inspect_tasks": r_e["execution_summary"]["stage_summaries"]["preprocess_inspect"]["cache_hits"],
            "integrity_ok": r_e["integrity"]["ok"],
        }

        return {
            "measured_at_utc": datetime.now(timezone.utc).isoformat(),
            "note": "Isolated synthetic preprocessing benchmarks (Scenarios C, D, E).",
            "scenario_c_new_fixture_batch": scenario_c,
            "scenario_d_selective_invalidation": scenario_d,
            "scenario_e_failure_recovery": scenario_e,
            "status": "PASS",
        }
    finally:
        reg.close()


def test_phase3_synthetic_incremental_benchmarks(tmp_path: Path) -> None:
    res = run_synthetic_preprocessing_benchmarks(tmp_path)

    c = res["scenario_c_new_fixture_batch"]
    assert c["warm_executed"] == 0
    assert c["warm_cache_hit_rate"] == 1.0
    # Only 1 genuinely new image was added in batch 2 -> 1 executed, 2 cached!
    assert c["inspect_executed_only_new"] == 1
    assert c["inspect_reused_existing"] == 2
    assert c["fingerprint_executed_only_new"] == 1
    assert c["normalize_executed_only_new"] == 1
    assert c["integrity_ok"] is True

    d1 = res["scenario_d_selective_invalidation"]["threshold_change_stage_summaries"]
    assert d1["preprocess_inspect"]["executed"] == 0
    assert d1["preprocess_fingerprint"]["executed"] == 0
    assert d1["preprocess_normalize"]["executed"] == 0
    assert d1["preprocess_deduplicate"]["executed"] == 1

    d2 = res["scenario_d_selective_invalidation"]["normalization_change_stage_summaries"]
    assert d2["preprocess_inspect"]["executed"] == 0
    assert d2["preprocess_fingerprint"]["executed"] == 0
    assert d2["preprocess_deduplicate"]["executed"] == 0
    assert d2["preprocess_normalize"]["executed"] == 3

    e = res["scenario_e_failure_recovery"]
    assert e["status"] == "SUCCESS"
    assert "sr_prep_crashed" in e["recovery_info"]["recovered_stage_run_ids"]
    assert len(e["recovery_info"].get("invalidated_corrupt_or_missing_artifacts", [])) == 1
    assert e["rebuilt_fingerprint_tasks"] == 1
    assert e["reused_fingerprint_tasks"] == 2
    assert e["reused_inspect_tasks"] == 3
    assert e["integrity_ok"] is True


def test_preprocess_cli_help_dry_run_report_only_and_lock_protection(tmp_path: Path) -> None:
    help_proc = _run_cli("preprocess", "--help")
    assert help_proc.returncode == 0
    assert "--snapshot" in help_proc.stdout
    assert "--dry-run" in help_proc.stdout
    assert "--report-only" in help_proc.stdout

    storage_root = tmp_path / "cli_prep_store"
    cfg, reg, cache, ing = _setup_store(storage_root)
    b1 = build_colab_bundle(tmp_path / "cli_b1", batch_id="cli_prep_batch")
    try:
        assert ing.ingest(ColabBundleAdapter(b1)).state.value == "COMPLETED"
        reg.close()

        # 1. Dry-run is strictly read-only (no Silver files created, 0 stage_runs)
        dry = _run_cli("preprocess", "--batch-id", "cli_prep_batch", "--storage-root", str(storage_root), "--dry-run")
        assert dry.returncode == 0, dry.stderr
        dry_data = json.loads(dry.stdout)
        assert dry_data["mode"] == "dry_run"
        assert dry_data["summary"]["execute"] > 0
        assert not (storage_root / "silver" / "manifests" / "annotation_input_manifest.jsonl").exists()

        # 2. Full run creates Silver manifests & reports
        run_p = _run_cli("preprocess", "--batch-id", "cli_prep_batch", "--storage-root", str(storage_root))
        assert run_p.returncode == 0, run_p.stderr
        assert (storage_root / "silver" / "manifests" / "annotation_input_manifest.jsonl").is_file()

        # 3. --report-only succeeds purely from cache without running stages
        rep_p = _run_cli("preprocess", "--batch-id", "cli_prep_batch", "--storage-root", str(storage_root), "--report-only")
        assert rep_p.returncode == 0, rep_p.stderr
        rep_data = json.loads(rep_p.stdout)
        assert rep_data["mode"] == "report_only"
        assert rep_data["cached_tasks_verified"] > 0

        # 4. Concurrent ExecutionLock blocks preprocessing cleanly
        with reg.execution_lock(operation="other_writer"):
            svc = PreprocessingService(cfg, reg, cache)
            with pytest.raises(ConcurrentExecutionError):
                svc.run(batch_ids=["cli_prep_batch"])
    finally:
        reg.close()
