"""Tests for agent-agnostic production annotation profiles, fingerprints, provenance, and cross-agent resume."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path

import pytest

from recut_dataset.annotation.agent_assisted import (
    PROFILE,
    SNAPSHOT,
    AgentAnnotation,
    plan_digest,
    read_jsonl,
    write_jsonl,
)
from recut_dataset.annotation.contracts import load_annotation_config
from recut_dataset.annotation.evaluation.sampling import select_stratified_pilot
from recut_dataset.annotation.profiles import (
    PROMPT_FINGERPRINT_POLICY_VERSION,
    ExecutionProvenance,
    ReleaseGateError,
    compute_canonical_prompt_fingerprint,
    merge_execution_provenance,
    resolve_annotation_profile,
    resolve_legacy_pilot_prompt_fingerprint,
)
from recut_dataset.annotation.service import AnnotationService
from recut_dataset.cli import main as cli_main
from recut_dataset.core.cache import ArtifactCache, atomic_write_json
from recut_dataset.core.config import load_pipeline_config
from recut_dataset.core.hashing import hash_bytes_sha256, hash_file_sha256
from recut_dataset.core.schemas import (
    AssetRecord,
    AssetType,
    BatchSourceType,
    PairType,
    ProductCategory,
    ProductRecord,
    ReferenceTargetPairRecord,
    SourceProvenance,
    TrainingRightsStatus,
)
from PIL import Image

from test_annotation_pipeline import PACKAGE_ROOT, _seed_isolated_dataset


def _seed_production_store(tmp_path: Path, *, prod_pair_count: int = 6):
    """Build an isolated store with a 1-pair frozen pilot and N production batch pairs."""
    store = tmp_path / "prod_store"
    batch_id = f"codex_snapshot_{SNAPSHOT}"
    _seed_isolated_dataset(store, batch_id=batch_id)

    cfg = load_pipeline_config(storage_root_override=store)
    service = AnnotationService(
        pipeline_config=cfg,
        annotation_config=load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml"),
        package_root=PACKAGE_ROOT,
        storage_root_override=store,
    )

    # Seed additional SKUs, assets, and pairs so pilot (2 pairs) and production batch (prod_pair_count) are disjoint.
    with service._open_registry() as registry:
        def _add_membership(entity_type: str, entity_id: str) -> None:
            with registry.transaction() as conn:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO batch_memberships (
                        batch_id, entity_type, entity_id, source_local_id, action, recorded_at
                    ) VALUES (?, ?, ?, ?, 'IMPORTED', ?)
                    """,
                    (batch_id, entity_type, entity_id, entity_id, datetime.now(timezone.utc).isoformat()),
                )

        extra_pairs: list[tuple[str, str, list[str], str]] = []
        for idx in range(1, prod_pair_count + 1):
            sku_id = f"codex_acquisition_v1:sku_prod_{idx:03d}"
            registry.register_product(
                ProductRecord(
                    sku_id=sku_id,
                    product_family_id=f"codex_acquisition_v1:fam_prod_{idx:03d}",
                    brand="TestLab",
                    product_name=f"Calming Serum {idx}",
                    category=ProductCategory.SERUM,
                    volume="30 ml",
                )
            )
            _add_membership("product", sku_id)
            ref_ids: list[str] = []
            for r_idx in (1, 2):
                rel = f"bronze/objects/test/prod_{idx:03d}_ref{r_idx}.png"
                img_path = store / rel
                img_path.parent.mkdir(parents=True, exist_ok=True)
                Image.new("RGB", (128, 128), color=(20 * idx % 250, 60 * r_idx % 250, 140)).save(img_path, format="PNG")
                sha = hash_file_sha256(img_path)
                aid = f"codex_acquisition_v1:prod_asset_{idx:03d}_ref{r_idx}"
                registry.register_asset(
                    AssetRecord(
                        asset_id=aid,
                        content_sha256=sha,
                        storage_path=rel,
                        source_batch_id=batch_id,
                        asset_type=AssetType.REFERENCE,
                        media_type="image/png",
                        width=128,
                        height=128,
                        file_size_bytes=img_path.stat().st_size,
                        source_provenance=SourceProvenance(source_type=BatchSourceType.FIXTURE_TEST),
                        training_rights_status=TrainingRightsStatus.UNVERIFIED,
                        training_approved=False,
                    )
                )
                with registry.transaction() as conn:
                    conn.execute(
                        "UPDATE content_objects SET canonical_storage_path = ? WHERE content_sha256 = ?",
                        (rel, sha),
                    )
                _add_membership("asset", aid)
                registry.upsert_readiness_decision(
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
                ref_ids.append(aid)

            tgt_rel = f"bronze/objects/test/prod_{idx:03d}_tgt.png"
            tgt_path = store / tgt_rel
            tgt_path.parent.mkdir(parents=True, exist_ok=True)
            Image.new("RGB", (128, 128), color=(90, 40 * idx % 250, 200)).save(tgt_path, format="PNG")
            tgt_sha = hash_file_sha256(tgt_path)
            tgt_aid = f"codex_acquisition_v1:prod_asset_{idx:03d}_tgt"
            registry.register_asset(
                AssetRecord(
                    asset_id=tgt_aid,
                    content_sha256=tgt_sha,
                    storage_path=tgt_rel,
                    source_batch_id=batch_id,
                    asset_type=AssetType.TARGET,
                    media_type="image/png",
                    width=128,
                    height=128,
                    file_size_bytes=tgt_path.stat().st_size,
                    source_provenance=SourceProvenance(source_type=BatchSourceType.FIXTURE_TEST),
                    training_rights_status=TrainingRightsStatus.UNVERIFIED,
                    training_approved=False,
                )
            )
            with registry.transaction() as conn:
                conn.execute(
                    "UPDATE content_objects SET canonical_storage_path = ? WHERE content_sha256 = ?",
                    (tgt_rel, tgt_sha),
                )
            _add_membership("asset", tgt_aid)
            registry.upsert_readiness_decision(
                decision_id=f"rd_{tgt_aid}",
                batch_id=batch_id,
                entity_type="asset",
                entity_id=tgt_aid,
                decision="READY_FOR_ANNOTATION",
                reason_codes=[],
                supporting_artifacts={},
                relevant_config_hash="0" * 64,
                unresolved_checks=["training_rights_verification"],
            )
            pair_id = f"codex_acquisition_v1:prod_pair_{idx:03d}"
            registry.register_pair(
                ReferenceTargetPairRecord(
                    pair_id=pair_id,
                    sku_id=sku_id,
                    target_asset_id=tgt_aid,
                    reference_asset_ids=ref_ids,
                    pair_type=PairType.MULTI_REFERENCE_TARGET,
                )
            )
            _add_membership("pair", pair_id)
            registry.upsert_readiness_decision(
                decision_id=f"rd_{pair_id}",
                batch_id=batch_id,
                entity_type="pair",
                entity_id=pair_id,
                decision="READY_FOR_ANNOTATION",
                reason_codes=[],
                supporting_artifacts={},
                relevant_config_hash="0" * 64,
                unresolved_checks=["training_rights_verification"],
            )
            extra_pairs.append((pair_id, sku_id, ref_ids, tgt_aid))

        population = service._load_population(registry, [batch_id])

    reports = store / service.config.storage.reports_dir
    reports.mkdir(parents=True, exist_ok=True)
    routes = {r.pair_id: r for r in population["routing_records"]}
    prod_pair_ids = [p[0] for p in extra_pairs]
    pilot_routes = [r for r in population["routing_records"] if r.pair_id not in set(prod_pair_ids)]

    pilot_samples, _ = select_stratified_pilot(pilot_routes, config=service.config.pilot_sampling)
    pilot_path = reports / "phase_04_pilot_manifest.jsonl"
    write_jsonl(pilot_path, [p.model_dump(mode="json") for p in pilot_samples])

    phase3_path = reports / "phase_03_annotation_input_manifest.jsonl"
    write_jsonl(
        phase3_path,
        [
            {
                "pair_id": route.pair_id,
                "references": [population["asset_info"][aid] for aid in route.reference_asset_ids],
                "target": population["asset_info"][route.target_asset_id],
            }
            for route in population["routing_records"]
        ],
    )

    prompt_v2_path = service.prompts_dir / "agent_annotation_v2.md"
    prompt_v2_fp = compute_canonical_prompt_fingerprint(prompt_v2_path)
    phase3_sha = hash_file_sha256(phase3_path)
    pilot_sha = hash_file_sha256(pilot_path)

    planned_pairs = []
    for pair_id in prod_pair_ids:
        route = routes[pair_id]
        bindings = [
            {
                "asset_id": aid,
                "content_sha256": population["asset_info"][aid]["content_sha256"],
                "image_path": population["asset_info"][aid]["image_path"],
            }
            for aid in [*route.reference_asset_ids, route.target_asset_id]
        ]
        meta_digest = plan_digest(population["product_meta_by_sku"][route.sku_id])
        pair_spec = {
            "category": "serum",
            "image_bindings": bindings,
            "pair_id": pair_id,
            "phase3_decision": "READY_FOR_ANNOTATION",
            "producer_metadata_digest": meta_digest,
            "reference_asset_ids": route.reference_asset_ids,
            "risk_category": route.risk_category.value,
            "sku_id": route.sku_id,
            "target_asset_id": route.target_asset_id,
            "target_role": "hero",
            "target_theme": "clinical_science",
            "targeted_semantic_checks": route.targeted_semantic_checks,
        }
        pair_spec["planned_input_digest"] = plan_digest(
            {
                "snapshot": SNAPSHOT,
                "input": pair_spec,
                "prompt_sha256": prompt_v2_fp.canonical_sha256,
                "phase3_manifest_sha256": phase3_sha,
            }
        )
        planned_pairs.append(pair_spec)

    plan_doc = {
        "schema_version": "1.0.0",
        "snapshot_id": SNAPSHOT,
        "status": "CONDITIONAL_GO",
        "execution_status": "NOT_STARTED",
        "calibration_prompt": {
            "path": "prompts/annotation/agent_annotation_v2.md",
            "version": "2.0.0",
            "sha256": prompt_v2_fp.canonical_sha256,
        },
        "instruction_template_version": "3.0.0",
        "phase3_manifest_sha256": phase3_sha,
        "pilot_manifest_sha256": pilot_sha,
        "excluded_completed_pilot_pairs": [p.pair_id for p in pilot_samples],
        "batches": [
            {
                "batch_id": "04d-batch-01",
                "execution_status": "NOT_STARTED",
                "pair_count": len(planned_pairs),
                "pairs": planned_pairs,
            }
        ],
    }
    atomic_write_json(reports / "phase_04c_production_annotation_plan.json", plan_doc, pretty=True)
    return store, service


def _make_submission(
    task: dict,
    *,
    caption: str = "Clear serum bottle with white dropper cap on a clean studio backdrop.",
    inspected: list[str] | None = None,
    execution_provenance: dict | None = None,
    supersedes: str | None = None,
) -> dict:
    refs = task["reference_asset_ids"]
    target = task["target_asset_id"]
    pair_id = task["pair_id"]
    sku_id = task["sku_id"]
    image = {
        "overlay_presence": "absent",
        "watermark_presence": "absent",
        "domain_validity": "valid",
        "product_count": 1,
        "box_count": 1,
        "applicator_count": 1,
        "product_state": "sealed_closed",
        "camera_angle": "eye_level",
        "evidence_notes": ["Visual inspection verified bottle, carton, closure, and label."],
    }
    doc = {
        "pair_id": pair_id,
        "task_fingerprint": task["task_fingerprint"],
        "inspected_images": inspected or (["manifest_image"] * (len(refs) + 1)),
        "observation": {
            "product_profile": {
                "sku_id": sku_id,
                "category": "serum",
                "container_type": "dropper_bottle",
                "evidence_asset_ids": refs,
                "identity_evidence": ["Matches cylindrical dropper bottle and label layout."],
            },
            "reference_annotations": [dict(image, asset_id=r) for r in refs],
            "target_annotation": dict(
                image,
                asset_id=target,
                primary_role="hero",
                primary_theme="clinical_science",
                visual_attributes={"background": ["studio_neutral"], "lighting": ["soft_diffused_studio"]},
            ),
            "pair_annotation": {
                "pair_id": pair_id,
                "target_asset_id": target,
                "sku_id": sku_id,
                "reference_asset_ids": refs,
                "identity_consistency": "exact_sku_match",
                "semantic_decision": "PASS",
                "object_relationships": ["upright_bottle_next_to_carton"],
                "product_state_transitions": ["remains_closed_with_closure_on"],
                "target_caption": caption,
                "supporting_identity_evidence": ["Matched bottle silhouette and printed label across refs and target."],
            },
        },
    }
    if execution_provenance is not None:
        doc["execution_provenance"] = execution_provenance
    if supersedes is not None:
        doc["supersedes_observation_fingerprint"] = supersedes
    return doc


def test_cross_platform_prompt_fingerprint_normalization_and_invalidation(tmp_path):
    lf_path = tmp_path / "prompt_lf.md"
    crlf_path = tmp_path / "prompt_crlf.md"
    bom_crlf_path = tmp_path / "prompt_bom_crlf.md"
    edited_path = tmp_path / "prompt_edited.md"

    text = "# Prompt v2\n\nLine one.\nLine two.\n"
    lf_path.write_bytes(text.encode("utf-8"))
    crlf_path.write_bytes(text.replace("\n", "\r\n").encode("utf-8"))
    bom_crlf_path.write_bytes(b"\xef\xbb\xbf" + text.replace("\n", "\r\n").encode("utf-8"))
    edited_path.write_bytes((text + "Extra rule.\n").encode("utf-8"))

    fp_lf = compute_canonical_prompt_fingerprint(lf_path)
    fp_crlf = compute_canonical_prompt_fingerprint(crlf_path)
    fp_bom = compute_canonical_prompt_fingerprint(bom_crlf_path)
    fp_edited = compute_canonical_prompt_fingerprint(edited_path)

    assert fp_lf.policy_version == PROMPT_FINGERPRINT_POLICY_VERSION
    assert fp_lf.canonical_sha256 == fp_crlf.canonical_sha256 == fp_bom.canonical_sha256
    assert fp_lf.raw_sha256 != fp_crlf.raw_sha256
    assert fp_bom.bom_stripped is True
    assert fp_edited.canonical_sha256 != fp_lf.canonical_sha256


def test_legacy_pilot_prompt_fingerprint_compat_and_content_invalidation(tmp_path):
    prompt = tmp_path / "agent_annotation_v1.md"
    lf_bytes = b"# Pilot v1\n\nParagraph 1.\nParagraph 2.\n"
    historical_eof_crlf = lf_bytes[:-1] + b"\r\n"
    historical_hash = hash_bytes_sha256(historical_eof_crlf)

    # Simulate Windows Git checkout converting all LF -> CRLF.
    prompt.write_bytes(lf_bytes.replace(b"\n", b"\r\n"))
    resolved = resolve_legacy_pilot_prompt_fingerprint(prompt, {historical_hash})
    assert resolved.resolved_sha256 == historical_hash
    assert resolved.match_mode == "legacy_lf_with_eof_crlf_compat"

    # Meaningful content change MUST NOT match the historical hash.
    prompt.write_bytes((lf_bytes + b"Changed instruction.\n").replace(b"\n", b"\r\n"))
    changed = resolve_legacy_pilot_prompt_fingerprint(prompt, {historical_hash})
    assert changed.resolved_sha256 != historical_hash
    assert changed.match_mode == "unmatched_content_changed"


def test_configurable_provenance_validation_and_unknown_defaults():
    # Profile validation: production_v2 requires explicit batch_id; legacy rejects unknown batch.
    with pytest.raises(ValueError, match="requires an explicit batch_id"):
        resolve_annotation_profile("production_v2")
    with pytest.raises(ValueError, match="Unsupported annotation profile_id"):
        resolve_annotation_profile("unknown_profile")
    prod_profile = resolve_annotation_profile("production_v2", batch_id="04d-batch-01")
    assert prod_profile.compiler_template_version == "3.0.0"
    assert prod_profile.workspace_rel_dir == "production/04d-batch-01"

    # Production requires explicit non-unknown agent ID to avoid accidental historical attribution.
    with pytest.raises(ValueError, match="explicit non-unknown execution_agent_id"):
        merge_execution_provenance(None, None, default_agent_id=None, require_explicit_agent=True)

    # Unavailable provider/model/revision stay 'unknown' and are never inferred from agent ID.
    resolved = merge_execution_provenance(
        ExecutionProvenance(execution_agent_id="worker-alpha"),
        None,
        default_agent_id=None,
        require_explicit_agent=True,
    )
    assert resolved.execution_agent_id == "worker-alpha"
    assert resolved.execution_provider == "unknown"
    assert resolved.model_identifier == "unknown"
    assert resolved.model_revision == "unknown"

    # Runtime vs submission disagreement is rejected.
    with pytest.raises(ValueError, match="Provenance mismatch"):
        merge_execution_provenance(
            ExecutionProvenance(execution_agent_id="worker-alpha", model_identifier="model-a"),
            ExecutionProvenance(execution_agent_id="worker-beta", model_identifier="model-a"),
            default_agent_id=None,
            require_explicit_agent=True,
        )


def test_production_export_release_gate_and_cross_agent_continuation(tmp_path):
    store, service = _seed_production_store(tmp_path, prod_pair_count=6)

    # 1. Export Batch 01 succeeds in PENDING_RELEASE_GATE mode without creating annotations.
    prep = AgentAnnotation.for_profile(service, "production_v2", batch_id="04d-batch-01")
    readiness = prep.readiness()
    assert readiness["task_profile_status"] == "PASS"
    assert readiness["production_release"] == "PENDING_RELEASE_GATE"
    assert readiness["batch_pairs"] == 6
    assert readiness["gold_registry_rows"] == 0

    exported = prep.run("export")
    assert exported["total"] == 6
    assert exported["completed"] == 0
    assert exported["pending"] == 6
    assert exported["compiler_version"] == "3.0.0"
    assert exported["prompt_version"] == "2.0.0"
    assert exported["prompt_fingerprint_policy"] == PROMPT_FINGERPRINT_POLICY_VERSION
    assert len(exported["contact_sheets"]) == 2  # 5 pairs + 1 pair
    assert Path(exported["execution_bundle"]).is_file()
    assert (prep.root / "tasks" / "submission_schema.json").is_file()
    assert (prep.root / "checkpoints" / "progress.json").is_file()

    tasks = read_jsonl(prep.root / "tasks" / "task_manifest.jsonl")
    assert len(tasks) == 6
    assert "contact_sheet" in tasks[0]["inputs"][0]["representations"]

    # 2. Release gate blocks import when gold_labels == 0 and allow_provisional=False.
    agent_a_dir = tmp_path / "agent_a_batch"
    agent_a_dir.mkdir()
    for t in tasks[:2]:
        atomic_write_json(agent_a_dir / f"{t['batch_rank']:02d}.json", _make_submission(t))

    blocked_importer = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        execution_provenance=ExecutionProvenance(execution_agent_id="agent-alpha"),
        allow_provisional=False,
    )
    with pytest.raises(ReleaseGateError, match="PENDING_RELEASE_GATE"):
        blocked_importer.run("import", path=agent_a_dir)

    # 3. Missing explicit agent ID is rejected even with provisional authorization.
    no_agent_importer = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        allow_provisional=True,
    )
    missing_agent_res = no_agent_importer.run("import", path=agent_a_dir)
    assert missing_agent_res["completed"] == 0
    assert len(missing_agent_res["errors"]) == 2

    # 4. Agent A completes tasks 1-2 with explicit provenance (including contact_sheet inspection).
    agent_a = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        execution_provenance=ExecutionProvenance(
            execution_agent_id="agent-alpha",
            execution_provider="provider-one",
            model_identifier="vision-model-alpha",
            model_revision="2026-12-r1",
        ),
        allow_provisional=True,
    )
    atomic_write_json(
        agent_a_dir / "01.json",
        _make_submission(tasks[0], inspected=["contact_sheet", "manifest_image", "manifest_image"]),
    )
    res_a = agent_a.run("import", path=agent_a_dir)
    assert res_a["import_activity"] == {"imported": 2}
    assert res_a["completed"] == 2
    assert res_a["pending"] == 4
    assert res_a["errors"] == []

    # Re-importing identical Agent A submissions hits cache without duplicates.
    replay_a = agent_a.run("import", path=agent_a_dir)
    assert replay_a["import_activity"] == {"cache_hit": 2}

    # 5. Agent B resumes the same batch and sees ONLY tasks 3-6 as pending.
    agent_b = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        execution_provenance=ExecutionProvenance(
            execution_agent_id="agent-beta",
            execution_provider="unknown",
            model_identifier="unknown",
            model_revision="unknown",
        ),
        allow_provisional=True,
    )
    resumed_b = agent_b.run("resume")
    assert resumed_b["completed"] == 2
    assert resumed_b["pending"] == 4
    assert resumed_b["pending_pair_ids"] == [t["pair_id"] for t in tasks[2:]]
    pending_manifest = read_jsonl(agent_b.root / "tasks" / "pending.jsonl")
    assert [t["pair_id"] for t in pending_manifest] == [t["pair_id"] for t in tasks[2:]]

    # Agent B completes tasks 3-6.
    agent_b_dir = tmp_path / "agent_b_batch"
    agent_b_dir.mkdir()
    for t in tasks[2:]:
        atomic_write_json(agent_b_dir / f"{t['batch_rank']:02d}.json", _make_submission(t))

    res_b = agent_b.run("import", path=agent_b_dir)
    assert res_b["import_activity"] == {"imported": 4}
    assert res_b["completed"] == 6
    assert res_b["pending"] == 0
    assert res_b["conflicting_pair_ids"] == []

    # 6. Verify Agent A provenance is untouched on tasks 1-2 and Agent B provenance recorded on tasks 3-6.
    cp = json.loads((agent_b.root / "checkpoints" / "progress.json").read_text(encoding="utf-8"))
    for t in tasks[:2]:
        prov_entry = cp["active_provenance_by_pair"][t["pair_id"]][0]
        assert prov_entry["execution_agent_id"] == "agent-alpha"
        assert prov_entry["execution_provider"] == "provider-one"
        assert prov_entry["model_identifier"] == "vision-model-alpha"
        assert prov_entry["model_revision"] == "2026-12-r1"
    for t in tasks[2:]:
        prov_entry = cp["active_provenance_by_pair"][t["pair_id"]][0]
        assert prov_entry["execution_agent_id"] == "agent-beta"
        assert prov_entry["execution_provider"] == "unknown"
        assert prov_entry["model_identifier"] == "unknown"
        assert prov_entry["model_revision"] == "unknown"

    # 7. Verify Compiler V3.0.0 instruction output and zero training approvals.
    instructions = read_jsonl(agent_b.root / "instructions" / "instructions.jsonl")
    assert len(instructions) == 6
    for inst in instructions:
        assert inst["template_version"] == "3.0.0"
        assert inst["training_approved"] is False
        assert "with its closure on" in inst["instruction_text"]
        assert "1 product unit, 1 retail carton, and 1 visible applicator" in inst["instruction_text"]
        assert "upright bottle next to carton" in inst["instruction_text"]
        assert "Keep the original printed text and layout wherever they are visible." in inst["instruction_text"]
        assert "Do not add external promotional text overlays or watermarks." in inst["instruction_text"]
        assert "compiler_config" in inst["upstream_annotation_fingerprints"]

    # 8. Compiler-only invalidation: switching compiler version regenerates instructions without re-annotating.
    orig_inst_hashes = {i["pair_id"]: i["instruction_sha256"] for i in instructions}
    recompiled = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        compiler_version="2.0.0",
        allow_provisional=True,
    )
    recompiled_status = recompiled.run("resume")
    assert recompiled_status["completed"] == 6
    assert recompiled_status["pending"] == 0
    v2_instructions = read_jsonl(recompiled.root / "instructions" / "instructions.jsonl")
    assert all(i["template_version"] == "2.0.0" for i in v2_instructions)
    assert {i["pair_id"]: i["instruction_sha256"] for i in v2_instructions} != orig_inst_hashes

    # Restore V3.0.0 before conflict/supersession check.
    agent_b.run("resume")

    # 9. Cross-agent conflict detection & explicit supersession.
    conflict_file = tmp_path / "conflict.json"
    atomic_write_json(conflict_file, _make_submission(tasks[0], caption="Alternative Agent B caption."))
    conflict_res = agent_b.run("import", path=conflict_file)
    assert conflict_res["conflicting_pair_ids"] == [tasks[0]["pair_id"]]
    # Conflicting pair must not produce a compiled instruction and must be REVIEW.
    decisions = read_jsonl(agent_b.reports / f"{agent_b.report_prefix}_semantic_decisions.jsonl")
    d0 = next(d for d in decisions if d["entity_id"] == tasks[0]["pair_id"])
    assert d0["decision"] == "REVIEW"
    assert "CONFLICTING_AGENT_OBSERVATIONS" in d0["reason_codes"]
    assert d0["training_approved"] is False

    # Pilot workspace must remain untouched and completely isolated.
    pilot_root = store / service.config.storage.annotations_dir / "agent_assisted" / "pilot_v001"
    assert not pilot_root.exists()
    assert not (agent_b.reports / "phase_04b_agent_pilot_report.json").exists()

    # Registry check: zero paid requests, zero training approvals, all provisional.
    with agent_b.open(write=False) as registry:
        assert not registry.list_annotation_requests(provider=PROFILE)
        assert not registry.list_gold_labels()
        rows = registry.list_annotations(provider=PROFILE)
        assert all(r["verification_status"] == "provisional" for r in rows)
        approved = registry.connect().execute("SELECT COUNT(*) FROM semantic_decisions WHERE training_approved = 1").fetchone()[0]
        assert approved == 0


def test_cross_agent_explicit_supersession_and_interruption_recovery(tmp_path, monkeypatch):
    store, service = _seed_production_store(tmp_path, prod_pair_count=2)
    prep = AgentAnnotation.for_profile(service, "production_v2", batch_id="04d-batch-01")
    prep.run("export")
    tasks = read_jsonl(prep.root / "tasks" / "task_manifest.jsonl")

    agent_a = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        execution_provenance=ExecutionProvenance(execution_agent_id="worker-one"),
        allow_provisional=True,
    )
    sub_path = tmp_path / "task1.json"
    atomic_write_json(sub_path, _make_submission(tasks[0]))

    # Simulate interruption before cache publish, then verify clean recovery.
    orig_publish = ArtifactCache.publish_artifact

    def fail_once(*args, **kwargs):
        raise OSError("simulated interruption")

    monkeypatch.setattr(ArtifactCache, "publish_artifact", fail_once)
    failed = agent_a.run("import", path=sub_path)
    assert failed["completed"] == 0 and len(failed["errors"]) == 1

    monkeypatch.setattr(ArtifactCache, "publish_artifact", orig_publish)
    recovered = agent_a.run("import", path=sub_path)
    assert recovered["completed"] == 1 and recovered["import_activity"] == {"imported": 1}

    cp = json.loads((agent_a.root / "checkpoints" / "progress.json").read_text(encoding="utf-8"))
    orig_fp = cp["observation_fingerprints"][tasks[0]["pair_id"]][0]

    # Agent B explicitly supersedes Agent A's observation while preserving original receipt.
    agent_b = AgentAnnotation.for_profile(
        service,
        "production_v2",
        batch_id="04d-batch-01",
        execution_provenance=ExecutionProvenance(execution_agent_id="worker-two", model_identifier="vision-b"),
        allow_provisional=True,
    )
    rev_path = tmp_path / "task1_rev.json"
    atomic_write_json(
        rev_path,
        _make_submission(tasks[0], caption="Refined caption by worker-two.", supersedes=orig_fp),
    )
    rev_res = agent_b.run("import", path=rev_path)
    assert rev_res["completed"] == 1
    assert rev_res["conflicting_pair_ids"] == []
    assert len(list((agent_b.root / "results").glob("*.json"))) == 2
    cp2 = json.loads((agent_b.root / "checkpoints" / "progress.json").read_text(encoding="utf-8"))
    active = cp2["active_provenance_by_pair"][tasks[0]["pair_id"]][0]
    assert active["execution_agent_id"] == "worker-two"
    assert active["model_identifier"] == "vision-b"


def test_ordered_reference_rejection_and_cli_integration(tmp_path, capsys):
    store, service = _seed_production_store(tmp_path, prod_pair_count=2)

    # CLI readiness and export for production_v2.
    rc = cli_main(
        [
            "agent-annotation",
            "--storage-root",
            str(store),
            "--profile",
            "production_v2",
            "--batch",
            "04d-batch-01",
            "readiness",
        ]
    )
    assert rc == 0
    readiness_out = json.loads(capsys.readouterr().out)
    assert readiness_out["production_release"] == "PENDING_RELEASE_GATE"
    assert readiness_out["batch_pairs"] == 2

    rc = cli_main(
        [
            "agent-annotation",
            "--storage-root",
            str(store),
            "--profile",
            "production_v2",
            "--batch",
            "04d-batch-01",
            "export",
        ]
    )
    assert rc == 0
    export_out = json.loads(capsys.readouterr().out)
    assert export_out["total"] == 2 and export_out["pending"] == 2

    tasks = read_jsonl(store / "silver/annotations/agent_assisted/production/04d-batch-01/tasks/task_manifest.jsonl")
    # Reversed reference_asset_ids must be rejected.
    bad_sub = _make_submission(tasks[0])
    bad_sub["observation"]["pair_annotation"]["reference_asset_ids"] = list(reversed(tasks[0]["reference_asset_ids"]))
    bad_path = tmp_path / "bad_order.json"
    atomic_write_json(bad_path, bad_sub)

    rc = cli_main(
        [
            "agent-annotation",
            "--storage-root",
            str(store),
            "--profile",
            "production_v2",
            "--batch",
            "04d-batch-01",
            "--agent",
            "cli-worker",
            "--allow-provisional-execution",
            "import",
            "--path",
            str(bad_path),
        ]
    )
    assert rc == 2
    bad_out = json.loads(capsys.readouterr().out)
    assert bad_out["errors"] and bad_out["completed"] == 0

    # CLI import without --allow-provisional-execution hits PENDING_RELEASE_GATE exit code 2.
    good_path = tmp_path / "good.json"
    atomic_write_json(good_path, _make_submission(tasks[0]))
    rc = cli_main(
        [
            "agent-annotation",
            "--storage-root",
            str(store),
            "--profile",
            "production_v2",
            "--batch",
            "04d-batch-01",
            "--agent",
            "cli-worker",
            "import",
            "--path",
            str(good_path),
        ]
    )
    assert rc == 2
    err = json.loads(capsys.readouterr().err)
    assert err["status"] == "PENDING_RELEASE_GATE"


def test_campaign_queue_index_m15000_s08_batch_support(tmp_path: Path, capsys) -> None:
    """Verify backward-compatible M15000/S08 campaign queue_index.json batch loading via CLI."""
    store, service = _seed_production_store(tmp_path, prod_pair_count=2)
    with service._open_registry() as registry:
        batch_ids = service._resolve_batch_ids(registry, snapshot_id=SNAPSHOT)
        population = service._load_population(registry, batch_ids)

    routes = [r for r in population["routing_records"] if r.pair_id.startswith("codex_acquisition_v1:prod_pair_")][:2]
    queue_root = store / "silver/annotations/agent_assisted/production/m15000/s07_optimization/s08_queue"
    manifest_rel = "silver/annotations/agent_assisted/production/m15000/s07_optimization/s08_queue/batches/s08-b001/tasks/task_manifest.jsonl"
    manifest_rows = []
    for route in routes:
        refs = [population["asset_info"][aid] for aid in route.reference_asset_ids]
        tgt = population["asset_info"][route.target_asset_id]
        manifest_rows.append(
            {
                "pair_id": route.pair_id,
                "canonical_sku_id": route.sku_id,
                "sku_id": route.sku_id,
                "reference_asset_ids": route.reference_asset_ids,
                "target_asset_id": route.target_asset_id,
                "reference_content_sha256s": [x["content_sha256"] for x in refs],
                "target_content_sha256": tgt["content_sha256"],
                "reference_silver_paths": [x["image_path"] for x in refs],
                "target_silver_path": tgt["image_path"],
                "category": "serum",
                "provisional_role": "hero",
                "risk_category": "STANDARD",
                "technical_status": "VALID_READY",
                "review_flags": [],
                "targeted_semantic_checks": ["verify_reference_target_product_identity"],
            }
        )
    write_jsonl(store / manifest_rel, manifest_rows)
    atomic_write_json(
        queue_root / "queue_index.json",
        {
            "campaign": "m15000_s08_optimized",
            "batches": [
                {
                    "batch_id": "s08-b001",
                    "manifest_path": manifest_rel,
                    "pair_count": len(manifest_rows),
                }
            ],
        },
    )

    rc = cli_main(
        [
            "agent-annotation",
            "--storage-root",
            str(store),
            "--profile",
            "production_v2",
            "--batch",
            "s08-b001",
            "status",
        ]
    )
    assert rc == 0
    out = json.loads(capsys.readouterr().out)
    assert out["batch_identifier"] == "s08-b001"
    assert out["total"] == 2
    assert out["pending"] == 2
    assert out["completed"] == 0

