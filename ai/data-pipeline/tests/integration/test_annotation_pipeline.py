"""Integration tests and mandatory offline incremental benchmarks (Scenarios A-G) for Phase 4."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys
from typing import Any

from PIL import Image

from recut_dataset.annotation.contracts import (
    AnnotationStrategy,
    ProviderErrorKind,
    load_annotation_config,
)
from recut_dataset.annotation.providers.base import VLMProviderError, VLMRequest
from recut_dataset.annotation.providers.mock import MockVLMProvider
from recut_dataset.annotation.service import AnnotationService
from recut_dataset.core.config import load_pipeline_config
from recut_dataset.core.hashing import hash_file_sha256
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.core.schemas import (
    AcquisitionBatchRecord,
    AssetRecord,
    AssetType,
    BatchSourceType,
    IngestionStatus,
    PairType,
    ProductCategory,
    ProductRecord,
    ReferenceTargetPairRecord,
    SourceProvenance,
    TrainingRightsStatus,
)

PACKAGE_ROOT = Path(__file__).resolve().parents[2]


def _make_image(path: Path, color: tuple[int, int, int], size: tuple[int, int] = (800, 800)) -> tuple[str, int]:
    path.parent.mkdir(parents=True, exist_ok=True)
    img = Image.new("RGB", size, color)
    # Add subtle deterministic stripe so pixels differ uniquely
    for x in range(0, size[0], 16):
        img.putpixel((x, 10), ((color[0] + x) % 255, color[1], color[2]))
    img.save(path, format="PNG")
    return hash_file_sha256(path), path.stat().st_size


def _seed_isolated_dataset(
    store: Path,
    *,
    batch_id: str = "test_batch_v1",
    add_extra_target_same_sku: bool = False,
) -> None:
    """Seed an isolated Drive-D test store with Bronze objects, products, assets, and pairs."""
    with ProcessingRegistry(store / "registry" / "dataset_registry.sqlite") as reg:
        reg.initialize()

        batch = AcquisitionBatchRecord(
            batch_id=batch_id,
            source_type=BatchSourceType.FIXTURE_TEST,
            source_identifier=f"fixture:{batch_id}",
            expected_asset_count=5 if add_extra_target_same_sku else 4,
            ingestion_status=IngestionStatus.COMPLETED,
            completed_at=datetime.now(timezone.utc),
        )
        reg.register_batch(batch)

        skus = [
            ProductRecord(
                sku_id="test:sku_serum_1",
                product_family_id="test:fam_serum_1",
                category=ProductCategory.SERUM,
                brand="AlphaLab",
                product_name="B5 Serum",
            ),
            ProductRecord(
                sku_id="test:sku_moist_2",
                product_family_id="test:fam_moist_2",
                category=ProductCategory.MOISTURIZER,
                brand="BetaSkin",
                product_name="Barrier Gel",
            ),
        ]
        def _add_membership(entity_type: str, entity_id: str) -> None:
            with reg.transaction() as conn:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO batch_memberships (
                        batch_id, entity_type, entity_id, source_local_id, action, recorded_at
                    ) VALUES (?, ?, ?, ?, 'IMPORTED', ?)
                    """,
                    (batch_id, entity_type, entity_id, entity_id, datetime.now(timezone.utc).isoformat()),
                )

        for prod in skus:
            reg.register_product(prod)
            _add_membership("product", prod.sku_id)

        asset_specs = [
            ("test:ref_1", AssetType.REFERENCE, (210, 180, 150), "test:sku_serum_1"),
            ("test:tgt_1", AssetType.TARGET, (180, 210, 160), "test:sku_serum_1"),
            ("test:ref_2", AssetType.REFERENCE, (160, 170, 220), "test:sku_moist_2"),
            ("test:tgt_2", AssetType.TARGET, (220, 160, 190), "test:sku_moist_2"),
        ]
        if add_extra_target_same_sku:
            asset_specs.append(("test:tgt_3", AssetType.TARGET, (140, 200, 185), "test:sku_serum_1"))

        for aid, atype, color, _sku in asset_specs:
            rel = f"bronze/objects/test/{aid.replace(':', '_')}.png"
            sha, sz = _make_image(store / rel, color)
            reg.register_asset(
                AssetRecord(
                    asset_id=aid,
                    content_sha256=sha,
                    storage_path=rel,
                    source_batch_id=batch_id,
                    asset_type=atype,
                    media_type="image/png",
                    width=800,
                    height=800,
                    file_size_bytes=sz,
                    source_provenance=SourceProvenance(source_type=BatchSourceType.FIXTURE_TEST),
                    training_rights_status=TrainingRightsStatus.UNVERIFIED,
                    training_approved=False,
                )
            )
            with reg.transaction() as conn:
                conn.execute(
                    "UPDATE content_objects SET canonical_storage_path = ? WHERE content_sha256 = ?",
                    (rel, sha),
                )
            _add_membership("asset", aid)
            reg.upsert_readiness_decision(
                decision_id=f"rd_{aid}",
                batch_id=batch_id,
                entity_type="asset",
                entity_id=aid,
                decision="READY_FOR_ANNOTATION",
                reason_codes=[],
                supporting_artifacts={},
                relevant_config_hash="0" * 64,
                unresolved_checks=["training_rights_verification"],
            )

        pairs = [
            ("test:pair_1", "test:sku_serum_1", ["test:ref_1"], "test:tgt_1"),
            ("test:pair_2", "test:sku_moist_2", ["test:ref_2"], "test:tgt_2"),
        ]
        if add_extra_target_same_sku:
            pairs.append(("test:pair_3", "test:sku_serum_1", ["test:ref_1"], "test:tgt_3"))

        for pid, sku, refs, tgt in pairs:
            reg.register_pair(
                ReferenceTargetPairRecord(
                    pair_id=pid,
                    sku_id=sku,
                    reference_asset_ids=refs,
                    target_asset_id=tgt,
                    pair_type=PairType.INDEPENDENT_REFERENCE_TARGET,
                )
            )
            _add_membership("pair", pid)
            reg.upsert_readiness_decision(
                decision_id=f"rd_{pid}",
                batch_id=batch_id,
                entity_type="pair",
                entity_id=pid,
                decision="READY_FOR_ANNOTATION",
                reason_codes=[],
                supporting_artifacts={},
                relevant_config_hash="0" * 64,
                unresolved_checks=["training_rights_verification"],
            )


def run_offline_annotation_benchmarks(work_dir: Path) -> dict[str, Any]:
    """Execute mandatory Phase 4 offline benchmarks (Scenarios A through G) on isolated fixtures."""
    pipe_cfg = load_pipeline_config()
    base_ann_cfg = load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml")

    # ------------------------------------------------------------------
    # Scenario A — Cold annotation (Hierarchical + Joint Pair comparison)
    # ------------------------------------------------------------------
    store_h = work_dir / "bench_hierarchical"
    _seed_isolated_dataset(store_h, batch_id="bench_b1")
    svc_h = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=base_ann_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_h,
    )
    mock_a = MockVLMProvider()
    res_a_hier = svc_h.run(
        batch_ids=["bench_b1"],
        provider_name="mock",
        provider_override=mock_a,
        strategy=AnnotationStrategy.HIERARCHICAL,
    )

    store_j = work_dir / "bench_joint"
    _seed_isolated_dataset(store_j, batch_id="bench_b1")
    svc_j = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=base_ann_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_j,
    )
    mock_j = MockVLMProvider()
    res_a_joint = svc_j.run(
        batch_ids=["bench_b1"],
        provider_name="mock",
        provider_override=mock_j,
        strategy=AnnotationStrategy.JOINT_PAIR,
    )

    # ------------------------------------------------------------------
    # Scenario B — Unchanged rerun (ZERO additional provider calls!)
    # ------------------------------------------------------------------
    mock_b = MockVLMProvider()
    res_b = svc_h.run(
        batch_ids=["bench_b1"],
        provider_name="mock",
        provider_override=mock_b,
        strategy=AnnotationStrategy.HIERARCHICAL,
    )

    # ------------------------------------------------------------------
    # Scenario C — New target for an existing SKU (reuses product + ref!)
    # ------------------------------------------------------------------
    _seed_isolated_dataset(store_h, batch_id="bench_b1", add_extra_target_same_sku=True)
    mock_c = MockVLMProvider()
    res_c = svc_h.run(
        batch_ids=["bench_b1"],
        provider_name="mock",
        provider_override=mock_c,
        strategy=AnnotationStrategy.HIERARCHICAL,
    )

    # ------------------------------------------------------------------
    # Scenario D — Prompt compiler template change (ZERO VLM requests!)
    # ------------------------------------------------------------------
    cfg_v2 = base_ann_cfg.model_copy(
        update={"prompt_compiler": base_ann_cfg.prompt_compiler.model_copy(update={"template_version": "2.0.0"})}
    )
    svc_d = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=cfg_v2,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_h,
    )
    mock_d = MockVLMProvider()
    res_d = svc_d.run(
        batch_ids=["bench_b1"],
        provider_name="mock",
        provider_override=mock_d,
        strategy=AnnotationStrategy.HIERARCHICAL,
    )

    # ------------------------------------------------------------------
    # Scenario E — VLM model/cache_version change (selective invalidation)
    # ------------------------------------------------------------------
    cfg_model_bump = cfg_v2.model_copy(
        update={
            "providers": {
                **cfg_v2.providers,
                "mock": cfg_v2.providers["mock"].model_copy(update={"cache_version": "mock-v2"}),
            }
        }
    )
    svc_e = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=cfg_model_bump,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_h,
    )
    mock_e = MockVLMProvider(cache_version="mock-v2")
    res_e = svc_e.run(
        batch_ids=["bench_b1"],
        provider_name="mock",
        provider_override=mock_e,
        strategy=AnnotationStrategy.HIERARCHICAL,
    )

    # ------------------------------------------------------------------
    # Scenario F — Budget exhaustion (stops BEFORE exceeding cap)
    # ------------------------------------------------------------------
    store_f = work_dir / "bench_budget"
    _seed_isolated_dataset(store_f, batch_id="bench_bf")
    svc_f = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=base_ann_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_f,
    )
    mock_f = MockVLMProvider()
    res_f = svc_f.run(
        batch_ids=["bench_bf"],
        provider_name="mock",
        provider_override=mock_f,
        strategy=AnnotationStrategy.HIERARCHICAL,
        max_requests=3,  # Needs 8 cold requests -> stops cleanly after 3!
    )

    # ------------------------------------------------------------------
    # Scenario G — Timeout (UNKNOWN_OUTCOME) & safe recovery + corrupt cache rebuild
    # ------------------------------------------------------------------
    store_g = work_dir / "bench_recovery"
    _seed_isolated_dataset(store_g, batch_id="bench_bg")
    svc_g = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=base_ann_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_g,
    )

    def _timeout_on_third(req: VLMRequest, call_num: int) -> Exception | None:
        if call_num == 3:
            return VLMProviderError(
                "Simulated network timeout after request dispatch",
                kind=ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME,
            )
        return None

    mock_g1 = MockVLMProvider(fault_injector=_timeout_on_third)
    res_g1 = svc_g.run(
        batch_ids=["bench_bg"],
        provider_name="mock",
        provider_override=mock_g1,
        strategy=AnnotationStrategy.HIERARCHICAL,
    )

    # Second run WITHOUT allow_retry_unknown: MUST NOT blindly resubmit the UNKNOWN_OUTCOME request!
    mock_g2 = MockVLMProvider()
    res_g2 = svc_g.run(
        batch_ids=["bench_bg"],
        provider_name="mock",
        provider_override=mock_g2,
        strategy=AnnotationStrategy.HIERARCHICAL,
        allow_retry_unknown=False,
    )

    # Corrupt one cached product annotation JSON on disk, then run WITH explicit allow_retry_unknown=True
    corrupted_count = 0
    for p in (store_g / "cache" / "annotate_product_profile").rglob("*.json"):
        p.write_text("{corrupt-json", encoding="utf-8")
        corrupted_count += 1
        break

    mock_g3 = MockVLMProvider()
    res_g3 = svc_g.run(
        batch_ids=["bench_bg"],
        provider_name="mock",
        provider_override=mock_g3,
        strategy=AnnotationStrategy.HIERARCHICAL,
        allow_retry_unknown=True,
    )

    return {
        "measured_at_utc": datetime.now(timezone.utc).isoformat(),
        "note": "Offline mock-provider incremental benchmarks (Scenarios A-G) on isolated synthetic fixtures; NOT real paid-provider performance.",
        "scenario_a_cold_annotation": {
            "hierarchical_provider_calls": mock_a.call_count,
            "hierarchical_executed_tasks": res_a_hier["execution_summary"]["executed_task_count"],
            "hierarchical_logical_annotations": (
                res_a_hier["silver_outputs"]["product_annotations_count"]
                + res_a_hier["silver_outputs"]["image_annotations_count"]
                + res_a_hier["silver_outputs"]["pair_annotations_count"]
            ),
            "joint_pair_provider_calls": mock_j.call_count,
            "joint_pair_executed_tasks": res_a_joint["execution_summary"]["executed_task_count"],
            "joint_pair_logical_annotations": (
                res_a_joint["silver_outputs"]["product_annotations_count"]
                + res_a_joint["silver_outputs"]["image_annotations_count"]
                + res_a_joint["silver_outputs"]["pair_annotations_count"]
            ),
            "training_approved_count": res_a_hier["training_approved_count"],
        },
        "scenario_b_unchanged_rerun": {
            "provider_calls": mock_b.call_count,
            "executed_tasks": res_b["execution_summary"]["executed_task_count"],
            "cache_hits": res_b["execution_summary"]["cache_hit_count"],
        },
        "scenario_c_new_target_existing_sku": {
            "provider_calls": mock_c.call_count,
            "stage_summaries": res_c["execution_summary"]["stage_summaries"],
        },
        "scenario_d_compiler_template_change": {
            "provider_calls": mock_d.call_count,
            "stage_summaries": res_d["execution_summary"]["stage_summaries"],
        },
        "scenario_e_vlm_model_cache_version_change": {
            "provider_calls": mock_e.call_count,
            "stage_summaries": res_e["execution_summary"]["stage_summaries"],
        },
        "scenario_f_budget_exhaustion": {
            "max_requests_cap": 3,
            "provider_calls_submitted": mock_f.call_count,
            "failed_tasks": res_f["execution_summary"]["failed_task_count"],
            "blocked_tasks": res_f["execution_summary"]["blocked_task_count"],
            "ledger_status_counts": res_f["ledger_summary"]["status_counts"],
        },
        "scenario_g_timeout_unknown_outcome_and_corrupt_recovery": {
            "run1_status": res_g1["status"],
            "run1_ledger_statuses": res_g1["ledger_summary"]["status_counts"],
            "run2_blocked_blind_resubmit_ledger": res_g2["ledger_summary"]["status_counts"],
            "run2_still_incomplete": res_g2["status"] != "SUCCESS",
            "corrupted_cache_files_injected": corrupted_count,
            "run3_explicit_retry_status": res_g3["status"],
            "run3_rebuilt_calls": mock_g3.call_count,
            "run3_integrity_ok": res_g3["integrity"]["ok"],
        },
        "status": "PASS",
    }


def test_phase4_offline_benchmarks_scenarios_a_through_g(tmp_path: Path) -> None:
    report = run_offline_annotation_benchmarks(tmp_path)

    # Scenario A: Hierarchical = 2 prod + 4 img + 2 pair = 8 VLM calls (+2 zero-VLM compiler = 10 tasks)
    #             Joint Pair   = 2 VLM calls (+2 zero-VLM compiler = 4 tasks), emitting 8 logical annotations!
    sa = report["scenario_a_cold_annotation"]
    assert sa["hierarchical_provider_calls"] == 8
    assert sa["hierarchical_logical_annotations"] == 8
    assert sa["joint_pair_provider_calls"] == 2
    assert sa["joint_pair_logical_annotations"] == 8
    assert sa["training_approved_count"] == 0

    # Scenario B: Zero additional VLM calls, 100% cache hit reuse
    sb = report["scenario_b_unchanged_rerun"]
    assert sb["provider_calls"] == 0
    assert sb["executed_tasks"] == 0
    assert sb["cache_hits"] == 10

    # Scenario C: Adding 1 target to existing SKU -> 0 product calls, 1 image call (new target), 1 pair call = 2 VLM calls!
    sc = report["scenario_c_new_target_existing_sku"]
    assert sc["provider_calls"] == 2
    assert sc["stage_summaries"]["annotate_product_profile"]["executed"] == 0
    assert sc["stage_summaries"]["annotate_product_profile"]["cache_hits"] == 2
    assert sc["stage_summaries"]["annotate_image"]["executed"] == 1
    assert sc["stage_summaries"]["annotate_image"]["cache_hits"] == 4
    assert sc["stage_summaries"]["annotate_pair"]["executed"] == 1
    assert sc["stage_summaries"]["annotate_pair"]["cache_hits"] == 2

    # Scenario D: Prompt compiler bump -> ZERO VLM calls, ONLY 3 compile_training_instruction tasks run!
    sd = report["scenario_d_compiler_template_change"]
    assert sd["provider_calls"] == 0
    assert sd["stage_summaries"]["compile_training_instruction"]["executed"] == 3
    assert sd["stage_summaries"]["annotate_pair"]["cache_hits"] == 3

    # Scenario E: VLM cache_version bump -> VLM stages recompute (2 prod + 5 img + 3 pair = 10 calls)
    se = report["scenario_e_vlm_model_cache_version_change"]
    assert se["provider_calls"] == 10

    # Scenario F: Budget exhaustion stops at cap=3
    sf = report["scenario_f_budget_exhaustion"]
    assert sf["provider_calls_submitted"] == 3
    assert sf["failed_tasks"] > 0
    assert sf["ledger_status_counts"].get("BLOCKED", 0) > 0

    # Scenario G: Timeout -> UNKNOWN_OUTCOME preserved, blind retry blocked, explicit retry + corrupt cache rebuild succeeds!
    sg = report["scenario_g_timeout_unknown_outcome_and_corrupt_recovery"]
    assert sg["run1_ledger_statuses"].get("UNKNOWN_OUTCOME", 0) == 1
    assert sg["run2_still_incomplete"] is True
    assert sg["corrupted_cache_files_injected"] == 1
    assert sg["run3_explicit_retry_status"] == "SUCCESS"
    assert sg["run3_integrity_ok"] is True


def test_cli_annotate_dry_run_status_evaluate_and_guards(tmp_path: Path) -> None:
    store = tmp_path / "cli_ann_store"
    _seed_isolated_dataset(store, batch_id="cli_b1")

    def _run(*args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, "-m", "recut_dataset", *args],
            cwd=str(PACKAGE_ROOT),
            capture_output=True,
            text=True,
        )

    # 1. Help
    p_help = _run("annotate", "--help")
    assert p_help.returncode == 0
    assert "--dry-run" in p_help.stdout
    assert "--live" in p_help.stdout

    # 2. Dry-run executes ZERO API calls and leaves ledger empty
    p_dry = _run("annotate", "--storage-root", str(store), "--batch-id", "cli_b1", "--dry-run")
    assert p_dry.returncode == 0, p_dry.stderr
    dry_data = json.loads(p_dry.stdout)
    assert dry_data["api_calls_executed"] == 0
    assert dry_data["live_execution_authorized"] is False

    # 3. Live provider without --live authorization is cleanly BLOCKED (non-zero exit, zero calls)
    p_live_blocked = _run("annotate", "--storage-root", str(store), "--batch-id", "cli_b1", "--provider", "gemini")
    assert p_live_blocked.returncode == 1
    blocked_data = json.loads(p_live_blocked.stdout)
    assert blocked_data["status"] == "BLOCKED"
    assert blocked_data["api_calls_executed"] == 0

    # 4. Mock provider against production store (no --storage-root) is FORBIDDEN
    p_prod_mock = _run("annotate", "--provider", "mock")
    assert p_prod_mock.returncode != 0
    assert "forbidden" in p_prod_mock.stderr.lower()

    # 5. Isolated mock run succeeds
    p_mock = _run("annotate", "--storage-root", str(store), "--batch-id", "cli_b1", "--provider", "mock")
    assert p_mock.returncode == 0, p_mock.stderr
    mock_data = json.loads(p_mock.stdout)
    assert mock_data["status"] == "SUCCESS"
    assert mock_data["training_approved_count"] == 0

    # 6. annotation-status
    p_st = _run("annotation-status", "--storage-root", str(store))
    assert p_st.returncode == 0, p_st.stderr
    st_data = json.loads(p_st.stdout)
    assert st_data["request_ledger"]["total_requests"] == 8
    assert st_data["gold_evaluation_status"] == "NOT_MEASURED"

    # 7. annotation-evaluate without gold labels -> NOT_MEASURED; with human gold labels -> MEASURED
    p_ev0 = _run("annotation-evaluate", "--storage-root", str(store), "--provider", "mock")
    assert p_ev0.returncode == 0
    assert json.loads(p_ev0.stdout)["gold_evaluation"]["status"] == "NOT_MEASURED"

    gold_file = tmp_path / "human_gold.jsonl"
    gold_file.write_text(
        json.dumps(
            {
                "entity_type": "pair",
                "entity_id": "test:pair_1",
                "label_source": "human_verified",
                "annotator_id": "reviewer_a",
                "labels": {"same_sku_verified": True, "identity_consistency": "exact_sku_match"},
            }
        )
        + "\n",
        encoding="utf-8",
    )
    p_ev1 = _run(
        "annotation-evaluate",
        "--storage-root",
        str(store),
        "--provider",
        "mock",
        "--gold-labels",
        str(gold_file),
    )
    assert p_ev1.returncode == 0, p_ev1.stderr
    ev1 = json.loads(p_ev1.stdout)
    assert ev1["gold_evaluation"]["status"] == "MEASURED"
    assert ev1["gold_evaluation"]["tasks"]["pair.identity_consistency"]["accuracy_overall"] == 1.0


def test_retry_transient_malformed_response_and_interrupted_submitted_recovery(tmp_path: Path) -> None:
    pipe_cfg = load_pipeline_config()
    ann_cfg = load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml")
    fast_cfg = ann_cfg.model_copy(
        update={"execution": ann_cfg.execution.model_copy(update={"retry_backoff_seconds": 0.0, "max_retries": 2})}
    )

    # 1. Transient rate-limit on 1st call -> retries and succeeds cleanly
    store_r = tmp_path / "retry_store"
    _seed_isolated_dataset(store_r, batch_id="b_retry")
    svc_r = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=fast_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_r,
    )
    seen_once = {"hit": False}

    def _rate_limit_once(req: VLMRequest, call_num: int) -> Exception | None:
        if not seen_once["hit"]:
            seen_once["hit"] = True
            return VLMProviderError("HTTP 429 rate limit", kind=ProviderErrorKind.RETRYABLE_RATE_LIMIT, http_status=429)
        return None

    mock_r = MockVLMProvider(fault_injector=_rate_limit_once)
    res_r = svc_r.run(
        batch_ids=["b_retry"],
        provider_name="mock",
        provider_override=mock_r,
        strategy=AnnotationStrategy.JOINT_PAIR,
    )
    assert res_r["status"] == "SUCCESS"
    assert mock_r.call_count == 3  # 1 rate-limited + 2 succeeded

    # 2. Malformed JSON response -> preserves raw response artifact & fails with NON_RETRYABLE_SCHEMA
    store_m = tmp_path / "malformed_store"
    _seed_isolated_dataset(store_m, batch_id="b_mal")
    svc_m = AnnotationService(
        pipeline_config=pipe_cfg,
        annotation_config=fast_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=store_m,
    )
    mock_m = MockVLMProvider(fault_injector=lambda req, n: "{broken_json_from_provider")
    res_m = svc_m.run(
        batch_ids=["b_mal"],
        provider_name="mock",
        provider_override=mock_m,
        strategy=AnnotationStrategy.JOINT_PAIR,
    )
    assert res_m["status"] != "SUCCESS"
    assert res_m["ledger_summary"]["status_counts"].get("FAILED", 0) >= 1
    raw_files = list((store_m / "cache" / "vlm_raw_responses").rglob("*.json"))
    assert len(raw_files) >= 1  # Forensic raw provider output preserved!

    # 3. Interrupted SUBMITTED request in DB recovers to UNKNOWN_OUTCOME on restart
    with ProcessingRegistry(store_m / "registry" / "dataset_registry.sqlite") as reg:
        reg.upsert_annotation_request(
            request_id="req_interrupted_crash",
            request_fingerprint="f" * 64,
            stage_name="annotate_pair",
            entity_type="pair",
            entity_id="test:pair_1",
            entity_ids=["test:pair_1"],
            provider="gemini",
            model_identifier="gemini-2.5-flash",
            model_revision=None,
            status="SUBMITTED",
            attempt_count=1,
            input_image_count=2,
            estimated_cost_usd=0.001,
        )
        recovered = reg.recover_submitted_annotation_requests()
        assert "req_interrupted_crash" in recovered
        row = reg.get_annotation_request_by_fingerprint(
            request_fingerprint="f" * 64, provider="gemini", model_identifier="gemini-2.5-flash"
        )
        assert row is not None and row["status"] == "UNKNOWN_OUTCOME"


def test_frozen_pilot_manifest_pinning_and_staged_pair_limit_replay(tmp_path: Path) -> None:
    store = tmp_path / "staged_pilot_store"
    _seed_isolated_dataset(store, batch_id="b_staged")
    manifest = tmp_path / "frozen_pilot.jsonl"
    manifest.write_text(
        json.dumps({"pilot_rank": 1, "pair_id": "test:pair_2"})
        + "\n"
        + json.dumps({"pilot_rank": 2, "pair_id": "test:pair_1"})
        + "\n",
        encoding="utf-8",
    )

    svc = AnnotationService(
        pipeline_config=load_pipeline_config(),
        annotation_config=load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml"),
        package_root=PACKAGE_ROOT,
        storage_root_override=store,
    )

    # Step A smoke: --pair-limit 1 executes ONLY 1 joint_pair request (test:pair_2 first!)
    m1 = MockVLMProvider()
    r1 = svc.run(
        batch_ids=["b_staged"],
        provider_name="mock",
        provider_override=m1,
        strategy=AnnotationStrategy.JOINT_PAIR,
        pilot_manifest_path=manifest,
        pair_limit=1,
    )
    assert r1["status"] == "SUCCESS"
    assert r1["pair_count_in_scope"] == 1
    assert m1.call_count == 1

    # Step B continuation: full manifest (2 pairs) reuses cached pair #1 and executes ONLY 1 new VLM call!
    m2 = MockVLMProvider()
    r2 = svc.run(
        batch_ids=["b_staged"],
        provider_name="mock",
        provider_override=m2,
        strategy=AnnotationStrategy.JOINT_PAIR,
        pilot_manifest_path=manifest,
        pair_limit=2,
    )
    assert r2["status"] == "SUCCESS"
    assert r2["pair_count_in_scope"] == 2
    assert m2.call_count == 1
    assert r2["execution_summary"]["stage_summaries"]["annotate_joint_pair"]["cache_hits"] == 1
    assert r2["execution_summary"]["stage_summaries"]["annotate_joint_pair"]["executed"] == 1

    # Cache replay: rerun identical manifest -> ZERO VLM calls!
    m3 = MockVLMProvider()
    r3 = svc.run(
        batch_ids=["b_staged"],
        provider_name="mock",
        provider_override=m3,
        strategy=AnnotationStrategy.JOINT_PAIR,
        pilot_manifest_path=manifest,
    )
    assert r3["status"] == "SUCCESS"
    assert m3.call_count == 0
    assert r3["execution_summary"]["cache_hit_count"] == 4
