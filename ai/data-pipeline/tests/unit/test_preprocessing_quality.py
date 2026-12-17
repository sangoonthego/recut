"""Unit tests for Phase 3 asset quality rules, pair readiness propagation, and OCR probe."""

from __future__ import annotations

from recut_dataset.preprocessing.contracts import (
    QualitySignalsConfig,
    ReadinessDecision,
    ResolutionPoliciesConfig,
    TechnicalStatus,
)
from recut_dataset.preprocessing.image.statistics import probe_local_ocr
from recut_dataset.preprocessing.quality.pair_gate import evaluate_pair_readiness
from recut_dataset.preprocessing.quality.rules import evaluate_asset_readiness


def test_hard_vs_soft_asset_quality_decisions_and_ocr_status() -> None:
    res_cfg = ResolutionPoliciesConfig(reference_min_short_edge=512, target_min_short_edge=768)
    q_cfg = QualitySignalsConfig(low_sharpness_review_threshold=20.0, dark_brightness_review_threshold=25.0)

    # 1. Resolution gate boundary: reference 511px -> REJECT, 512px -> READY
    ref_511 = evaluate_asset_readiness(
        asset_id="r511",
        asset_type="reference",
        inspection={"technical_status": TechnicalStatus.VALID.value, "errors": [], "image_metadata": {"short_edge": 511, "aspect_ratio": 1.0}},
        quality_signals={"sharpness_laplacian_var": 80.0, "brightness_mean": 120.0, "brightness_std": 40.0},
        duplicate_flags=[],
        resolution_cfg=res_cfg,
        quality_cfg=q_cfg,
    )
    assert ref_511["decision"] == ReadinessDecision.REJECT.value
    assert ref_511["training_approved"] is False

    ref_512 = evaluate_asset_readiness(
        asset_id="r512",
        asset_type="reference",
        inspection={"technical_status": TechnicalStatus.VALID.value, "errors": [], "image_metadata": {"short_edge": 512, "aspect_ratio": 1.0}},
        quality_signals={"sharpness_laplacian_var": 80.0, "brightness_mean": 120.0, "brightness_std": 40.0},
        duplicate_flags=[],
        resolution_cfg=res_cfg,
        quality_cfg=q_cfg,
    )
    assert ref_512["decision"] == ReadinessDecision.READY_FOR_ANNOTATION.value
    assert ref_512["training_approved"] is False

    # 2. Target 767px -> REJECT; 768px with artistic dark/shallow-DOF -> REVIEW (NOT REJECT!)
    tgt_767 = evaluate_asset_readiness(
        asset_id="t767",
        asset_type="target",
        inspection={"technical_status": TechnicalStatus.VALID.value, "errors": [], "image_metadata": {"short_edge": 767, "aspect_ratio": 1.0}},
        quality_signals={"sharpness_laplacian_var": 80.0, "brightness_mean": 120.0, "brightness_std": 40.0},
        duplicate_flags=[],
        resolution_cfg=res_cfg,
        quality_cfg=q_cfg,
    )
    assert tgt_767["decision"] == ReadinessDecision.REJECT.value

    tgt_artistic = evaluate_asset_readiness(
        asset_id="t_dark_bokeh",
        asset_type="target",
        inspection={"technical_status": TechnicalStatus.VALID.value, "errors": [], "image_metadata": {"short_edge": 768, "aspect_ratio": 1.0}},
        quality_signals={"sharpness_laplacian_var": 8.0, "brightness_mean": 15.0, "brightness_std": 35.0},
        duplicate_flags=[],
        resolution_cfg=res_cfg,
        quality_cfg=q_cfg,
    )
    assert tgt_artistic["decision"] == ReadinessDecision.REVIEW.value
    assert "POSSIBLE_BLUR_OR_SHALLOW_DOF_REVIEW" in tgt_artistic["reason_codes"]
    assert "DARK_EXPOSURE_REVIEW" in tgt_artistic["reason_codes"]

    ocr = probe_local_ocr()
    assert ocr["status"] in {"OCR_NOT_AVAILABLE", "AVAILABLE"}


def test_pair_readiness_preserves_original_refs_and_flags_exact_ref_target_match() -> None:
    asset_readiness = {
        "ref_bad": {"decision": ReadinessDecision.REJECT.value},
        "ref_ok": {"decision": ReadinessDecision.READY_FOR_ANNOTATION.value},
        "tgt_ok": {"decision": ReadinessDecision.READY_FOR_ANNOTATION.value},
        "tgt_same_px": {"decision": ReadinessDecision.READY_FOR_ANNOTATION.value},
    }
    content_map = {"ref_bad": "1" * 64, "ref_ok": "2" * 64, "tgt_ok": "3" * 64, "tgt_same_px": "4" * 64}
    pixel_map = {"1" * 64: "a" * 64, "2" * 64: "b" * 64, "3" * 64: "c" * 64, "4" * 64: "b" * 64}  # tgt_same_px == ref_ok pixels!
    sku_map = {"ref_bad": "sku_1", "ref_ok": "sku_1", "tgt_ok": "sku_1", "tgt_same_px": "sku_1"}

    # 1. One failed reference in a 2-ref pair -> REVIEW, preserves original ordered refs, suggests provisional alternative
    p1 = evaluate_pair_readiness(
        pair_id="pair_1",
        sku_id="sku_1",
        reference_asset_ids=["ref_bad", "ref_ok"],
        target_asset_id="tgt_ok",
        asset_readiness_by_id=asset_readiness,
        asset_content_by_id=content_map,
        pixel_hash_by_content=pixel_map,
        asset_sku_by_id=sku_map,
        sku_ready_reference_ids=["ref_ok"],
    )
    assert p1["decision"] == ReadinessDecision.REVIEW.value
    assert p1["reference_asset_ids"] == ["ref_bad", "ref_ok"]  # Original pair NOT rewritten!
    assert p1["failed_reference_ids"] == ["ref_bad"]
    assert p1["provisional_alternative_reference_ids"] == ["ref_ok"]
    assert p1["visual_identity_verified"] is False
    assert p1["training_approved"] is False

    # 2. Exact decoded-pixel reference==target match flagged explicitly
    p2 = evaluate_pair_readiness(
        pair_id="pair_exact",
        sku_id="sku_1",
        reference_asset_ids=["ref_ok"],
        target_asset_id="tgt_same_px",
        asset_readiness_by_id=asset_readiness,
        asset_content_by_id=content_map,
        pixel_hash_by_content=pixel_map,
        asset_sku_by_id=sku_map,
        sku_ready_reference_ids=["ref_ok"],
    )
    assert p2["decision"] == ReadinessDecision.REVIEW.value
    assert "REFERENCE_TARGET_EXACT_MATCH:ref_ok" in p2["reason_codes"]

