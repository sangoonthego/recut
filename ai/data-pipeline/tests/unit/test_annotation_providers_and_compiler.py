"""Unit tests for providers, API image policy, risk router, compiler, and Gold evaluation."""

from __future__ import annotations

import json
import os
from pathlib import Path

from PIL import Image
import pytest

from recut_dataset.annotation.contracts import (
    IdentityConsistency,
    ImageAnnotationPayload,
    ImageInputPolicyConfig,
    PairAnnotationPayload,
    PresenceStatus,
    ProductProfileAnnotationPayload,
    PromptCompilerConfig,
    ProviderConfig,
    ProviderErrorKind,
    RiskCategory,
    SemanticDecision,
    VisualAttributesPayload,
    load_annotation_config,
)
from recut_dataset.annotation.evaluation.gold_labels import (
    GoldLabelImportError,
    import_gold_labels_jsonl,
)
from recut_dataset.annotation.evaluation.metrics import (
    compute_classification_metrics,
    compute_count_mae,
    compute_multilabel_micro_f1,
    evaluate_predictions_against_gold,
)
from recut_dataset.annotation.prompt_compiler import TrainingInstructionCompiler
from recut_dataset.annotation.providers.base import (
    VLMProviderError,
    prepare_api_image_input,
)
from recut_dataset.annotation.providers.configured_provider import GeminiVLMProvider
from recut_dataset.annotation.risk_router import classify_pair_risk
from recut_dataset.core.hashing import hash_file_sha256
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.core.schemas import CreativeTheme, ProductCategory, SemanticRole

PACKAGE_ROOT = Path(__file__).resolve().parents[2]


def test_gemini_provider_missing_credentials_and_error_classification(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("TEST_MISSING_GEMINI_KEY", raising=False)
    cfg = ProviderConfig(
        api_key_env_var="TEST_MISSING_GEMINI_KEY",
        model_identifier="gemini-2.5-flash",
        cache_version="v1",
    )
    provider = GeminiVLMProvider(cfg)
    ok, reason = provider.is_configured()
    assert ok is False
    assert "TEST_MISSING_GEMINI_KEY" in reason
    assert provider.capabilities.supports_idempotency_key is False

    # Error classification
    class _FakeErr(Exception):
        def __init__(self, msg: str, code: int) -> None:
            super().__init__(msg)
            self.code = code

    assert GeminiVLMProvider._classify_exception(_FakeErr("rate", 429)).kind == ProviderErrorKind.RETRYABLE_RATE_LIMIT
    assert GeminiVLMProvider._classify_exception(_FakeErr("auth", 401)).kind == ProviderErrorKind.NON_RETRYABLE_AUTH
    assert GeminiVLMProvider._classify_exception(_FakeErr("gw timeout", 504)).kind == ProviderErrorKind.TIMEOUT_UNKNOWN_OUTCOME
    assert GeminiVLMProvider._classify_exception(_FakeErr("bad req", 400)).kind == ProviderErrorKind.NON_RETRYABLE_INVALID_REQUEST
    assert GeminiVLMProvider._classify_exception(TimeoutError("deadline exceeded")).has_unknown_outcome is True

    # Ensure secret values are never exposed
    assert "sk-" not in reason
    assert os.environ.get("TEST_MISSING_GEMINI_KEY") is None


def test_api_image_input_policy_preserves_aspect_ratio_and_original_file(tmp_path: Path) -> None:
    src = tmp_path / "bronze" / "tall.png"
    src.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (1200, 2400), (120, 180, 210)).save(src, format="PNG")
    orig_sha = hash_file_sha256(src)

    policy = ImageInputPolicyConfig(max_long_edge=1024, output_format="JPEG", jpeg_quality=90)
    downscaled = prepare_api_image_input(
        asset_id="a1",
        role="target",
        original_content_sha256=orig_sha,
        source_abs_path=src,
        source_rel_path="bronze/tall.png",
        policy=policy,
        escalate_full_res=False,
    )
    assert downscaled.input_record.original_width == 1200
    assert downscaled.input_record.original_height == 2400
    assert downscaled.input_record.submitted_width == 512
    assert downscaled.input_record.submitted_height == 1024
    assert downscaled.input_record.submitted_content_sha256 != orig_sha
    assert downscaled.input_record.escalated_full_res is False
    # Original file is completely untouched
    assert hash_file_sha256(src) == orig_sha

    # Escalated full-res keeps original dimensions and bytes
    full = prepare_api_image_input(
        asset_id="a1",
        role="target",
        original_content_sha256=orig_sha,
        source_abs_path=src,
        source_rel_path="bronze/tall.png",
        policy=policy,
        escalate_full_res=True,
    )
    assert full.input_record.submitted_width == 1200
    assert full.input_record.submitted_height == 2400
    assert full.input_record.submitted_content_sha256 == orig_sha
    assert full.input_record.escalated_full_res is True


def test_training_instruction_compiler_deterministic_and_template_versioned() -> None:
    prod = ProductProfileAnnotationPayload(
        sku_id="s1",
        category=ProductCategory.SERUM,
        container_type="dropper_bottle",
    )
    tgt = ImageAnnotationPayload(
        asset_id="t1",
        primary_role=SemanticRole.ARTISTIC,
        primary_theme=CreativeTheme.BOTANICAL_EDITORIAL,
        product_state="sealed_closed",
        visual_attributes=VisualAttributesPayload(
            background=["stone_pedestal"],
            props=["botanical_leaves"],
            lighting=["hard_directional_sunlight"],
        ),
        overlay_presence=PresenceStatus.ABSENT,
        watermark_presence=PresenceStatus.ABSENT,
    )
    pair = PairAnnotationPayload(
        pair_id="p1",
        sku_id="s1",
        reference_asset_ids=["r1"],
        target_asset_id="t1",
        identity_consistency=IdentityConsistency.EXACT_SKU_MATCH,
        identity_constraints=["preserve_original_bottle_geometry", "preserve_printed_label"],
        target_caption="Serum bottle on stone with leaves.",
        semantic_decision=SemanticDecision.PASS,
    )
    c1 = TrainingInstructionCompiler(PromptCompilerConfig(template_version="1.0.0"))
    out_a = c1.compile(product_profile=prod, target_annotation=tgt, pair_annotation=pair, upstream_fingerprints={"k": "v"})
    out_b = c1.compile(product_profile=prod, target_annotation=tgt, pair_annotation=pair, upstream_fingerprints={"k": "v"})
    assert out_a.instruction_text == out_b.instruction_text
    assert out_a.instruction_sha256 == out_b.instruction_sha256
    assert "botanical editorial" in out_a.instruction_text
    assert "serum dropper bottle" in out_a.instruction_text
    assert out_a.instruction_text != out_a.target_caption
    assert out_a.excluded_overlay_claims is True
    assert out_a.training_approved is False

    c2 = TrainingInstructionCompiler(PromptCompilerConfig(template_version="2.0.0"))
    out_v2 = c2.compile(product_profile=prod, target_annotation=tgt, pair_annotation=pair, upstream_fingerprints={"k": "v"})
    assert out_v2.instruction_sha256 != out_a.instruction_sha256
    assert out_v2.template_version == "2.0.0"

    c3 = TrainingInstructionCompiler(PromptCompilerConfig(template_version="3.0.0"))
    observed_target = tgt.model_copy(update={"product_count": 2, "box_count": 1})
    observed_pair = pair.model_copy(update={
        "object_relationships": ["closed_bottle_above_open_bottle"],
    })
    inputs = {
        "product_profile": prod,
        "target_annotation": observed_target,
        "pair_annotation": observed_pair,
        "upstream_fingerprints": {"k": "v"},
    }
    out_v3 = c3.compile(**inputs)
    assert out_v3 == c3.compile(**inputs)
    assert out_v3.instruction_sha256 != out_a.instruction_sha256
    assert out_v3.upstream_annotation_fingerprints == out_a.upstream_annotation_fingerprints
    assert out_v3.target_caption == out_a.target_caption
    assert "2 product units and 1 retail carton" in out_v3.instruction_text
    assert "closed bottle above open bottle" in out_v3.instruction_text
    assert "with its closure on" in out_v3.instruction_text
    assert "upright" not in out_v3.instruction_text
    assert "printed product label" in out_v3.preservation_constraints
    assert not out_v3.training_approved


def test_risk_router_classifies_all_categories_without_merging_cross_sku() -> None:
    asset_rd = {
        "r_ok": {"reason_codes": []},
        "r_xsku": {"reason_codes": ["CROSS_SKU_DUPLICATE_CONFLICT", "PERCEPTUAL_NEAR_DUPLICATE_CANDIDATE"]},
        "t_blur": {"reason_codes": ["POSSIBLE_BLUR_OR_SHALLOW_DOF_REVIEW"]},
    }
    ch = {"r_ok": "1" * 64, "r_xsku": "2" * 64, "t_blur": "3" * 64}
    edges = {"2" * 64: [{"candidate_id": "dup_1"}]}

    std = classify_pair_risk(
        pair_readiness={"entity_id": "p_std", "sku_id": "s1", "reference_asset_ids": ["r_ok"], "target_asset_id": "r_ok", "decision": "READY_FOR_ANNOTATION", "reason_codes": []},
        asset_readiness_by_id=asset_rd,
        duplicate_edges_by_hash=edges,
        content_hash_by_asset=ch,
    )
    assert std.risk_category == RiskCategory.STANDARD
    assert std.pilot_stratum == "READY"

    xsku = classify_pair_risk(
        pair_readiness={"entity_id": "p_x", "sku_id": "s1", "reference_asset_ids": ["r_xsku"], "target_asset_id": "t_blur", "decision": "REVIEW", "reason_codes": ["REFERENCE_FLAGGED_FOR_REVIEW:r_xsku", "TARGET_FLAGGED_FOR_REVIEW"]},
        asset_readiness_by_id=asset_rd,
        duplicate_edges_by_hash=edges,
        content_hash_by_asset=ch,
    )
    assert xsku.risk_category == RiskCategory.IDENTITY_CONFLICT
    assert xsku.pilot_stratum == "MULTI_RISK"
    assert xsku.has_cross_sku_conflict is True
    assert xsku.duplicate_candidate_edge_count == 1
    assert "verify_product_identity_and_label_against_cross_sku_candidates" in xsku.targeted_semantic_checks


def test_gold_label_import_rejects_vlm_generated_and_computes_metrics(tmp_path: Path) -> None:
    reg = ProcessingRegistry(tmp_path / "registry.sqlite")
    reg.initialize()

    # Reject VLM-generated "gold" labels
    bad_file = tmp_path / "bad_gold.jsonl"
    bad_file.write_text(
        json.dumps({"entity_type": "asset", "entity_id": "a1", "label_source": "gemini", "labels": {"semantic_role": "hero"}}) + "\n",
        encoding="utf-8",
    )
    with pytest.raises(GoldLabelImportError, match="rejected"):
        import_gold_labels_jsonl(path=bad_file, registry=reg)

    # Empty gold labels -> NOT_MEASURED
    empty_eval = evaluate_predictions_against_gold(gold_rows=[], predictions_by_entity={}, provider="mock")
    assert empty_eval["status"] == "NOT_MEASURED"

    # Valid human labels -> exact metrics
    good_file = tmp_path / "gold.jsonl"
    rows = [
        {"entity_type": "asset", "entity_id": "a1", "label_source": "human_verified", "annotator_id": "h1", "labels": {"semantic_role": "hero", "product_count": 1}},
        {"entity_type": "asset", "entity_id": "a2", "label_source": "human_verified", "annotator_id": "h1", "labels": {"semantic_role": "artistic", "product_count": 2}},
        {"entity_type": "asset", "entity_id": "a3", "label_source": "human_verified", "annotator_id": "h1", "labels": {"semantic_role": "hero", "product_count": 1}},
    ]
    good_file.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    imp = import_gold_labels_jsonl(path=good_file, registry=reg)
    assert imp["imported_count"] == 3

    cls = compute_classification_metrics(
        gold_values=["hero", "artistic", "hero"],
        pred_values=["hero", "artistic", "unknown"],  # 1 abstention
    )
    assert cls["status"] == "MEASURED"
    assert cls["support_total"] == 3
    assert cls["answered_count"] == 2
    assert cls["abstained_count"] == 1
    assert cls["accuracy_on_answered"] == 1.0
    assert cls["coverage"] == pytest.approx(0.6667, abs=1e-3)

    ml = compute_multilabel_micro_f1(
        gold_sets=[{"a", "b"}, {"b"}],
        pred_sets=[{"a", "c"}, {"b"}],
    )
    assert ml["tp"] == 2 and ml["fp"] == 1 and ml["fn"] == 1 and ml["micro_f1"] == pytest.approx(0.6667, abs=1e-3)

    mae = compute_count_mae(gold_counts=[1, 2, 1], pred_counts=[1, 3, 1])
    assert mae["mae"] == pytest.approx(0.3333, abs=1e-3)

    # Config loads cleanly with live disabled by default
    ann_cfg = load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml")
    assert ann_cfg.execution.live_execution_enabled is False
    assert ann_cfg.budget.max_cost_usd == 0.0
    reg.close()


def test_annotation_config_blocks_unlisted_provider() -> None:
    from recut_dataset.annotation.providers.configured_provider import build_provider

    ann_cfg = load_annotation_config(PACKAGE_ROOT / "configs" / "annotation.yaml")
    with pytest.raises(VLMProviderError) as exc_info:
        build_provider("unlisted_vendor", ann_cfg)
    assert exc_info.value.kind == ProviderErrorKind.NOT_AUTHORIZED


def test_thinking_tokens_billed_at_output_rate_and_blind_gold_template(tmp_path: Path) -> None:
    from recut_dataset.annotation.contracts import BudgetConfig, ProviderPricingConfig
    from recut_dataset.annotation.evaluation import (
        export_pilot_gold_review_template_jsonl,
        render_blind_gold_review_sheets,
    )
    from recut_dataset.annotation.request_ledger import BudgetEnforcer

    pcfg = ProviderConfig(
        model_identifier="gemini-2.5-flash",
        pricing=ProviderPricingConfig(
            input_per_1m_tokens_usd=0.30,
            output_per_1m_tokens_usd=2.50,
            tokens_per_image_estimate=258,
            avg_prompt_text_tokens=500,
            avg_output_tokens=400,
        ),
    )
    enforcer = BudgetEnforcer(
        budget=BudgetConfig(max_cost_usd=1.0, max_requests=30),
        provider_cfg=pcfg,
        provider_name="gemini",
        live_authorized=True,
    )
    reserved = enforcer.reserve_for_request(image_count=2)
    # 1,000 input ($0.0003) + (400 output + 1,600 thinking = 2,000 billable output -> $0.0050) = $0.0053
    settled = enforcer.settle_request(
        reserved_usd=reserved,
        actual_input_tokens=1000,
        actual_output_tokens=400,
        actual_thinking_tokens=1600,
    )
    assert settled == pytest.approx(0.0053, abs=1e-6)
    assert enforcer.output_tokens_used == 2000

    # Blind Gold review template & blind contact sheet expose zero VLM/producer predictions
    img_path = tmp_path / "img.png"
    Image.new("RGB", (300, 300), (180, 190, 200)).save(img_path, format="PNG")
    pilot_rows = [
        {
            "pilot_rank": 1,
            "pair_id": "src:pair_1",
            "sku_id": "src:sku_1",
            "reference_asset_ids": ["src:ref_1"],
            "target_asset_id": "src:tgt_1",
            "producer_target_role": "artistic",
            "producer_target_theme": "botanical_editorial",
        }
    ]
    out_jsonl = tmp_path / "phase_04b_gold_review_template.jsonl"
    exported = export_pilot_gold_review_template_jsonl(pilot_rows=pilot_rows, output_path=out_jsonl)
    assert len(exported) == 1
    row = json.loads(out_jsonl.read_text(encoding="utf-8").splitlines()[0])
    assert row["blind_review"] is True
    assert "producer_target_role" not in row
    assert "producer_target_theme" not in row
    assert all(v is None for v in row["human_labels"].values())
    assert "instruction_correctness" in row["human_labels"]

    sheets = render_blind_gold_review_sheets(
        pilot_rows=pilot_rows,
        image_path_by_asset={"src:ref_1": img_path, "src:tgt_1": img_path},
        output_dir=tmp_path / "blind_sheets",
        storage_root=tmp_path,
    )
    assert len(sheets) == 1
    assert (tmp_path / sheets[0]).is_file()
