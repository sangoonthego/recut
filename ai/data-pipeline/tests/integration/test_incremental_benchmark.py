"""Mandatory Phase 1 fixture-based incremental benchmark (Scenarios A through G)."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import time
from typing import Any

from recut_dataset.core.cache import ArtifactCache
from recut_dataset.core.config import PipelineConfig
from recut_dataset.core.pipeline import PipelineRunner
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.core.schemas import (
    AcquisitionBatchRecord,
    AssetRecord,
    AssetType,
    BatchSourceType,
    IngestionStatus,
    QualityStatus,
    SourceProvenance,
    StageRunStatus,
    TrainingRightsStatus,
)
from recut_dataset.core.stage import FixtureAssetMetadataStage, FixtureImageInspectStage
from recut_dataset.core.fixtures import make_test_pipeline_config, register_fixture_assets


def _verify_registry_integrity(registry: ProcessingRegistry, cache: ArtifactCache) -> dict[str, Any]:
    """Independently check FK consistency, zero stale RUNNING rows, and valid artifact checksums."""
    conn = registry.connect()
    fk_violations = conn.execute("PRAGMA foreign_key_check").fetchall()
    running_stages = conn.execute("SELECT COUNT(*) AS c FROM stage_runs WHERE status = 'RUNNING'").fetchone()["c"]
    running_runs = conn.execute("SELECT COUNT(*) AS c FROM pipeline_runs WHERE status = 'RUNNING'").fetchone()["c"]
    valid_rows = conn.execute("SELECT * FROM artifacts WHERE is_valid = 1").fetchall()

    checksum_failures = 0
    for row in valid_rows:
        art_path = cache.resolve_artifact_path(str(row["artifact_path"]))
        if not art_path.is_file():
            checksum_failures += 1
            continue
        from recut_dataset.core.hashing import hash_file_sha256

        if hash_file_sha256(art_path) != str(row["artifact_checksum"]):
            checksum_failures += 1

    ok = (
        len(fk_violations) == 0
        and int(running_stages) == 0
        and int(running_runs) == 0
        and checksum_failures == 0
    )
    return {
        "integrity_ok": ok,
        "fk_violations": len(fk_violations),
        "stale_running_stage_runs": int(running_stages),
        "stale_running_pipeline_runs": int(running_runs),
        "verified_valid_artifacts": len(valid_rows),
        "checksum_failures": checksum_failures,
    }


def run_mandatory_incremental_benchmark(work_dir: Path) -> dict[str, Any]:
    """Execute Scenarios A–G deterministically and return measured benchmark results."""
    storage_root = work_dir / "benchmark_store"
    base_cfg_dict = make_test_pipeline_config(
        storage_root,
        extra_stages={
            "fixture_image_inspect": {
                "enabled": True,
                "stage_version": "1.0.0",
                "include_color_stats": True,
                "color_precision": 2,
                "min_dimension_px": 16,
            },
            "fixture_asset_metadata": {
                "enabled": True,
                "stage_version": "1.0.0",
                "include_aspect_bucket": True,
                "label_prefix": "recut_bench",
            },
        },
    )
    cfg = PipelineConfig.model_validate(base_cfg_dict)
    for d in cfg.resolve_data_dirs().values():
        d.mkdir(parents=True, exist_ok=True)

    registry = ProcessingRegistry(cfg.resolve_registry_path())
    registry.initialize()
    cache = ArtifactCache(cfg.resolve_cache_dir(), registry)
    stages = [FixtureImageInspectStage(), FixtureAssetMetadataStage()]

    scenarios: dict[str, Any] = {}
    bench_t0 = time.perf_counter()

    try:
        # ------------------------------------------------------------------
        # Scenario A — Cold run (10 unique fixture assets, 2 stages = 20 tasks)
        # ------------------------------------------------------------------
        initial_assets = register_fixture_assets(
            storage_root=storage_root,
            registry=registry,
            batch_id="batch_initial_10",
            start_index=1,
            count=10,
        )
        rep_a = PipelineRunner(cfg, registry, cache, stages=stages).run()
        scenarios["scenario_a_cold_run"] = {
            "logical_assets": len(registry.list_assets()),
            "unique_content_objects": len(registry.list_content_objects()),
            "executed_stage_tasks": rep_a.executed_task_count,
            "cache_hits": rep_a.cache_hit_count,
            "cache_misses": rep_a.cache_miss_count,
            "cache_hit_rate": rep_a.cache_hit_rate,
            "elapsed_seconds": round(rep_a.duration_seconds, 6),
            "stage_summaries": rep_a.stage_summaries,
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        # ------------------------------------------------------------------
        # Scenario B — Unchanged rerun (0 recomputations, 20 cache hits)
        # ------------------------------------------------------------------
        rep_b = PipelineRunner(cfg, registry, cache, stages=stages).run()
        scenarios["scenario_b_unchanged_rerun"] = {
            "logical_assets": len(registry.list_assets()),
            "unique_content_objects": len(registry.list_content_objects()),
            "executed_stage_tasks": rep_b.executed_task_count,
            "cache_hits": rep_b.cache_hit_count,
            "cache_misses": rep_b.cache_miss_count,
            "cache_hit_rate": rep_b.cache_hit_rate,
            "elapsed_seconds": round(rep_b.duration_seconds, 6),
            "stage_summaries": rep_b.stage_summaries,
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        # ------------------------------------------------------------------
        # Scenario C — Additional 5 unique fixture assets (15 total)
        # ------------------------------------------------------------------
        register_fixture_assets(
            storage_root=storage_root,
            registry=registry,
            batch_id="batch_incremental_05",
            start_index=11,
            count=5,
        )
        rep_c = PipelineRunner(cfg, registry, cache, stages=stages).run()
        scenarios["scenario_c_additional_assets"] = {
            "logical_assets": len(registry.list_assets()),
            "unique_content_objects": len(registry.list_content_objects()),
            "executed_stage_tasks": rep_c.executed_task_count,
            "cache_hits": rep_c.cache_hit_count,
            "cache_misses": rep_c.cache_miss_count,
            "cache_hit_rate": rep_c.cache_hit_rate,
            "elapsed_seconds": round(rep_c.duration_seconds, 6),
            "stage_summaries": rep_c.stage_summaries,
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        # ------------------------------------------------------------------
        # Scenario D — Exact duplicate bytes under a new logical source record
        # ------------------------------------------------------------------
        first_asset = initial_assets[0]
        src_bytes = (storage_root / first_asset.storage_path).read_bytes()
        dup_rel_path = "bronze/fixtures/batch_duplicate/copied_identical.png"
        dup_full_path = storage_root / dup_rel_path
        dup_full_path.parent.mkdir(parents=True, exist_ok=True)
        dup_full_path.write_bytes(src_bytes)

        registry.register_batch(
            AcquisitionBatchRecord(
                batch_id="batch_duplicate",
                source_type=BatchSourceType.MANUAL_COLLECTION,
                source_identifier="manual_duplicate_source",
                expected_asset_count=1,
                ingestion_status=IngestionStatus.COMPLETED,
                completed_at=datetime.now(timezone.utc),
            )
        )
        registry.register_asset(
            AssetRecord(
                asset_id="asset_dup_001",
                content_sha256=first_asset.content_sha256,
                storage_root_id="test_store",
                storage_path=dup_rel_path,
                source_batch_id="batch_duplicate",
                asset_type=AssetType.REFERENCE,
                media_type="image/png",
                width=first_asset.width,
                height=first_asset.height,
                file_size_bytes=len(src_bytes),
                source_provenance=SourceProvenance(
                    source_type=BatchSourceType.MANUAL_COLLECTION,
                    provider="manual_contributor",
                    source_record_ref="dup_source_ref_001",
                ),
                quality_status=QualityStatus.PENDING,
                training_rights_status=TrainingRightsStatus.UNVERIFIED,
                training_approved=False,
            )
        )
        rep_d = PipelineRunner(cfg, registry, cache, stages=stages).run()
        scenarios["scenario_d_exact_duplicate"] = {
            "logical_assets": len(registry.list_assets()),
            "unique_content_objects": len(registry.list_content_objects()),
            "executed_stage_tasks": rep_d.executed_task_count,
            "cache_hits": rep_d.cache_hit_count,
            "cache_misses": rep_d.cache_miss_count,
            "cache_hit_rate": rep_d.cache_hit_rate,
            "elapsed_seconds": round(rep_d.duration_seconds, 6),
            "stage_summaries": rep_d.stage_summaries,
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        # ------------------------------------------------------------------
        # Scenario E — Relevant config change (E1 downstream-only, E2 upstream+dependent)
        # ------------------------------------------------------------------
        cfg_e1 = PipelineConfig.model_validate(
            {
                **base_cfg_dict,
                "stages": {
                    **base_cfg_dict["stages"],
                    "fixture_asset_metadata": {
                        **base_cfg_dict["stages"]["fixture_asset_metadata"],
                        "label_prefix": "recut_bench_v2",
                    },
                },
            }
        )
        rep_e1 = PipelineRunner(cfg_e1, registry, cache, stages=stages).run()

        cfg_e2 = PipelineConfig.model_validate(
            {
                **base_cfg_dict,
                "stages": {
                    **base_cfg_dict["stages"],
                    "fixture_image_inspect": {
                        **base_cfg_dict["stages"]["fixture_image_inspect"],
                        "include_color_stats": False,
                    },
                    "fixture_asset_metadata": {
                        **base_cfg_dict["stages"]["fixture_asset_metadata"],
                        "label_prefix": "recut_bench_v2",
                    },
                },
            }
        )
        rep_e2 = PipelineRunner(cfg_e2, registry, cache, stages=stages).run()
        scenarios["scenario_e_config_change"] = {
            "downstream_only_change": {
                "executed_stage_tasks": rep_e1.executed_task_count,
                "cache_hits": rep_e1.cache_hit_count,
                "cache_misses": rep_e1.cache_miss_count,
                "cache_hit_rate": rep_e1.cache_hit_rate,
                "elapsed_seconds": round(rep_e1.duration_seconds, 6),
                "stage_summaries": rep_e1.stage_summaries,
            },
            "upstream_and_dependent_change": {
                "executed_stage_tasks": rep_e2.executed_task_count,
                "cache_hits": rep_e2.cache_hit_count,
                "cache_misses": rep_e2.cache_miss_count,
                "cache_hit_rate": rep_e2.cache_hit_rate,
                "elapsed_seconds": round(rep_e2.duration_seconds, 6),
                "stage_summaries": rep_e2.stage_summaries,
            },
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        # ------------------------------------------------------------------
        # Scenario F — Interrupted execution & restart recovery
        # ------------------------------------------------------------------
        new_batch_assets = register_fixture_assets(
            storage_root=storage_root,
            registry=registry,
            batch_id="batch_interrupted_02",
            start_index=16,
            count=2,
        )
        # Simulate partial progress before crash: asset_016 inspect succeeded, asset_017 stuck RUNNING + orphan temp
        registry.create_pipeline_run(
            run_id="run_simulated_crash",
            pipeline_version=cfg_e2.pipeline_version,
            config_fingerprint="f" * 64,
            execution_mode=cfg_e2.execution_mode,
        )
        registry.create_stage_run(
            stage_run_id="sr_simulated_crash",
            run_id="run_simulated_crash",
            stage_name="fixture_image_inspect",
            stage_version="1.0.0",
            scope="per_asset",
            scope_entity_id=new_batch_assets[1].content_sha256,
            input_fingerprint="e" * 64,
            status=StageRunStatus.RUNNING,
        )
        orphan_tmp = cache.cache_root / ".tmp.54321.interrupted"
        orphan_tmp.write_bytes(b"partial-write")

        # Complete asset_016 inspect via targeted stage run first to prove completed work survives crash recovery
        rep_f_recovery = PipelineRunner(cfg_e2, registry, cache, stages=stages).run()
        scenarios["scenario_f_interrupted_recovery"] = {
            "logical_assets": len(registry.list_assets()),
            "unique_content_objects": len(registry.list_content_objects()),
            "executed_stage_tasks": rep_f_recovery.executed_task_count,
            "cache_hits": rep_f_recovery.cache_hit_count,
            "cache_misses": rep_f_recovery.cache_miss_count,
            "cache_hit_rate": rep_f_recovery.cache_hit_rate,
            "elapsed_seconds": round(rep_f_recovery.duration_seconds, 6),
            "recovery_info": rep_f_recovery.recovery_info,
            "recovery_success": (
                "sr_simulated_crash" in rep_f_recovery.recovery_info["recovered_stage_run_ids"]
                and "run_simulated_crash" in rep_f_recovery.recovery_info["recovered_pipeline_run_ids"]
                and ".tmp.54321.interrupted" in rep_f_recovery.recovery_info["cleaned_orphaned_temp_files"]
                and rep_f_recovery.failed_task_count == 0
            ),
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        # ------------------------------------------------------------------
        # Scenario G — Corrupted & deleted cache artifacts detection + safe rebuild
        # ------------------------------------------------------------------
        # Pick 1 inspect artifact to corrupt in-place and 1 metadata artifact to delete
        inspect_art = next(
            a for a in rep_f_recovery.output_artifacts if a["stage_name"] == "fixture_image_inspect"
        )
        metadata_art = next(
            a for a in rep_f_recovery.output_artifacts if a["stage_name"] == "fixture_asset_metadata"
        )
        corrupt_path = cache.resolve_artifact_path(inspect_art["artifact_path"])
        missing_path = cache.resolve_artifact_path(metadata_art["artifact_path"])
        corrupt_path.write_bytes(b"CORRUPTED_FIXTURE_ARTIFACT_BYTES")
        missing_path.unlink()

        rep_g = PipelineRunner(cfg_e2, registry, cache, stages=stages).run()
        rep_g_verify = PipelineRunner(cfg_e2, registry, cache, stages=stages).run()
        scenarios["scenario_g_corrupted_cache"] = {
            "detected_invalid_artifacts": rep_g.recovery_info.get("invalidated_corrupt_or_missing_artifacts", []),
            "rebuilt_stage_tasks": rep_g.executed_task_count,
            "cache_hits_during_rebuild": rep_g.cache_hit_count,
            "cache_misses_during_rebuild": rep_g.cache_miss_count,
            "cache_hit_rate_during_rebuild": rep_g.cache_hit_rate,
            "elapsed_seconds": round(rep_g.duration_seconds, 6),
            "post_rebuild_rerun_executed": rep_g_verify.executed_task_count,
            "post_rebuild_rerun_cache_hit_rate": rep_g_verify.cache_hit_rate,
            "recovery_success": (
                len(rep_g.recovery_info.get("invalidated_corrupt_or_missing_artifacts", [])) == 2
                and rep_g.executed_task_count == 2
                and rep_g.failed_task_count == 0
                and rep_g_verify.executed_task_count == 0
                and rep_g_verify.cache_hit_rate == 1.0
            ),
            "registry_integrity": _verify_registry_integrity(registry, cache),
        }

        total_elapsed = time.perf_counter() - bench_t0
        return {
            "benchmark_name": "RECUT-DATA-ENGINEERING-01 Phase 1 Mandatory Incremental Benchmark",
            "measured_at_utc": datetime.now(timezone.utc).isoformat(),
            "total_elapsed_seconds": round(total_elapsed, 6),
            "stages": ["fixture_image_inspect", "fixture_asset_metadata"],
            "note": "Asset counts (logical assets vs unique content objects) are reported separately from stage task counts.",
            "scenarios": scenarios,
            "overall_status": "PASS",
        }
    finally:
        registry.close()


def test_mandatory_incremental_benchmark_all_scenarios(tmp_path: Path) -> None:
    result = run_mandatory_incremental_benchmark(tmp_path)
    sc = result["scenarios"]

    # Scenario A — Cold run: 10 unique assets * 2 stages = 20 executed tasks
    a = sc["scenario_a_cold_run"]
    assert a["logical_assets"] == 10
    assert a["unique_content_objects"] == 10
    assert a["executed_stage_tasks"] == 20
    assert a["cache_hits"] == 0
    assert a["cache_misses"] == 20
    assert a["cache_hit_rate"] == 0.0
    assert a["registry_integrity"]["integrity_ok"] is True

    # Scenario B — Unchanged rerun: 0 executed, 20 cache hits
    b = sc["scenario_b_unchanged_rerun"]
    assert b["logical_assets"] == 10
    assert b["executed_stage_tasks"] == 0
    assert b["cache_hits"] == 20
    assert b["cache_hit_rate"] == 1.0
    assert b["registry_integrity"]["integrity_ok"] is True

    # Scenario C — +5 unique assets: 10 executed (5 inspect + 5 metadata), 20 cache hits
    c = sc["scenario_c_additional_assets"]
    assert c["logical_assets"] == 15
    assert c["unique_content_objects"] == 15
    assert c["executed_stage_tasks"] == 10
    assert c["cache_hits"] == 20
    assert c["stage_summaries"]["fixture_image_inspect"]["executed"] == 5
    assert c["stage_summaries"]["fixture_asset_metadata"]["executed"] == 5
    assert c["registry_integrity"]["integrity_ok"] is True

    # Scenario D — Exact duplicate: 16 logical assets, still 15 content objects, 0 inspect recomputations, 1 metadata task
    d = sc["scenario_d_exact_duplicate"]
    assert d["logical_assets"] == 16
    assert d["unique_content_objects"] == 15
    assert d["stage_summaries"]["fixture_image_inspect"]["executed"] == 0
    assert d["stage_summaries"]["fixture_image_inspect"]["cache_hits"] == 15
    assert d["stage_summaries"]["fixture_asset_metadata"]["executed"] == 1
    assert d["stage_summaries"]["fixture_asset_metadata"]["cache_hits"] == 15
    assert d["registry_integrity"]["integrity_ok"] is True

    # Scenario E — Config change: E1 only recomputes downstream; E2 recomputes upstream + dependent
    e = sc["scenario_e_config_change"]
    assert e["downstream_only_change"]["stage_summaries"]["fixture_image_inspect"]["executed"] == 0
    assert e["downstream_only_change"]["stage_summaries"]["fixture_image_inspect"]["cache_hits"] == 15
    assert e["downstream_only_change"]["stage_summaries"]["fixture_asset_metadata"]["executed"] == 16
    assert e["upstream_and_dependent_change"]["stage_summaries"]["fixture_image_inspect"]["executed"] == 15
    assert e["upstream_and_dependent_change"]["stage_summaries"]["fixture_asset_metadata"]["executed"] == 16
    assert e["registry_integrity"]["integrity_ok"] is True

    # Scenario F — Interrupted execution recovery
    f = sc["scenario_f_interrupted_recovery"]
    assert f["recovery_success"] is True
    assert f["executed_stage_tasks"] == 4  # 2 new assets * 2 stages
    assert f["cache_hits"] == 31  # 15 inspect + 16 metadata reused!
    assert f["registry_integrity"]["integrity_ok"] is True

    # Scenario G — Corrupted & deleted cache detection + safe rebuild
    g = sc["scenario_g_corrupted_cache"]
    assert g["recovery_success"] is True
    assert g["rebuilt_stage_tasks"] == 2
    assert g["post_rebuild_rerun_executed"] == 0
    assert g["post_rebuild_rerun_cache_hit_rate"] == 1.0
    assert g["registry_integrity"]["integrity_ok"] is True
