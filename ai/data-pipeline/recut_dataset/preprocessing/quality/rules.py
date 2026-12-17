"""Configurable hard technical gates and soft review rules for asset readiness."""

from __future__ import annotations

from typing import Any

from ..contracts import (
    QualitySignalsConfig,
    ReadinessDecision,
    ResolutionPoliciesConfig,
    TechnicalStatus,
    UNRESOLVED_SEMANTIC_CHECKS,
)


def evaluate_asset_readiness(
    *,
    asset_id: str,
    asset_type: str,
    inspection: dict[str, Any],
    quality_signals: dict[str, Any] | None,
    duplicate_flags: list[dict[str, Any]],
    resolution_cfg: ResolutionPoliciesConfig,
    quality_cfg: QualitySignalsConfig,
) -> dict[str, Any]:
    """Evaluate deterministic technical readiness without conflating semantic or training approval.

    Hard technical failures -> REJECT (or BLOCKED if missing source/artifact).
    Soft review signals (blur, exposure, near-duplicate, cross-SKU conflict, borders) -> REVIEW.
    Otherwise -> READY_FOR_ANNOTATION (explicitly `training_approved=False`).
    """
    hard_reasons: list[str] = []
    soft_reasons: list[str] = []
    blocked_reasons: list[str] = []

    tech_status = str(inspection.get("technical_status", TechnicalStatus.INVALID.value))
    insp_errors = list(inspection.get("errors") or [])
    meta = inspection.get("image_metadata") or {}

    if "MISSING_SOURCE_FILE" in insp_errors:
        blocked_reasons.append("MISSING_SOURCE_FILE")
    elif tech_status == TechnicalStatus.INVALID.value or insp_errors:
        hard_reasons.extend(insp_errors or ["TECHNICAL_INSPECTION_INVALID"])

    short_edge = int(meta.get("short_edge", 0)) if meta.get("short_edge") is not None else 0
    aspect_ratio = float(meta.get("aspect_ratio", 0.0)) if meta.get("aspect_ratio") is not None else 0.0

    if not hard_reasons and not blocked_reasons:
        if asset_type == "reference" and short_edge < resolution_cfg.reference_min_short_edge:
            hard_reasons.append(
                f"REFERENCE_SHORT_EDGE_BELOW_MIN:{short_edge}<{resolution_cfg.reference_min_short_edge}"
            )
        elif asset_type in {"target", "unpaired_target"} and short_edge < resolution_cfg.target_min_short_edge:
            hard_reasons.append(
                f"TARGET_SHORT_EDGE_BELOW_MIN:{short_edge}<{resolution_cfg.target_min_short_edge}"
            )
        if aspect_ratio > resolution_cfg.max_aspect_ratio or (
            aspect_ratio > 0 and (1.0 / aspect_ratio) > resolution_cfg.max_aspect_ratio
        ):
            soft_reasons.append(f"EXTREME_ASPECT_RATIO_REVIEW:{aspect_ratio:.2f}")

    # Soft review signals from deterministic quality statistics (never auto-reject artistic photos!)
    if quality_signals and not hard_reasons and not blocked_reasons:
        sharp = float(quality_signals.get("sharpness_laplacian_var", 999.0))
        bright = float(quality_signals.get("brightness_mean", 128.0))
        contrast = float(quality_signals.get("brightness_std", 50.0))
        overexp = float(quality_signals.get("overexposure_fraction", 0.0))
        underexp = float(quality_signals.get("underexposure_fraction", 0.0))
        border_frac = float(quality_signals.get("uniform_border_fraction", 0.0))

        if sharp < quality_cfg.low_sharpness_review_threshold:
            soft_reasons.append("POSSIBLE_BLUR_OR_SHALLOW_DOF_REVIEW")
        if bright < quality_cfg.dark_brightness_review_threshold:
            soft_reasons.append("DARK_EXPOSURE_REVIEW")
        if contrast < quality_cfg.low_contrast_review_threshold:
            soft_reasons.append("LOW_CONTRAST_REVIEW")
        if overexp > quality_cfg.overexposure_fraction_review_threshold and asset_type != "reference":
            # White-background packshot references naturally have bright backgrounds; flag only targets
            soft_reasons.append("HIGH_BRIGHT_OR_OVEREXPOSURE_REVIEW")
        if underexp > quality_cfg.underexposure_fraction_review_threshold:
            soft_reasons.append("HIGH_DARK_OR_UNDEREXPOSURE_REVIEW")
        if border_frac > quality_cfg.uniform_border_fraction_review_threshold and asset_type != "reference":
            soft_reasons.append("UNIFORM_BORDER_OR_PADDING_REVIEW")

    # Duplicate & cross-SKU soft review flags
    for dup in duplicate_flags:
        ctype = str(dup.get("candidate_type", ""))
        if ctype == "CROSS_SKU_CONFLICT":
            soft_reasons.append("CROSS_SKU_DUPLICATE_CONFLICT")
        elif ctype == "EXACT_DECODED_PIXEL":
            soft_reasons.append("EXACT_DECODED_PIXEL_DUPLICATE")
        elif ctype == "EXACT_FILE":
            soft_reasons.append("EXACT_FILE_DUPLICATE")
        else:
            soft_reasons.append("PERCEPTUAL_NEAR_DUPLICATE_CANDIDATE")

    # Deduplicate reasons deterministically
    blocked_reasons = sorted(set(blocked_reasons))
    hard_reasons = sorted(set(hard_reasons))
    soft_reasons = sorted(set(soft_reasons))

    if blocked_reasons:
        decision = ReadinessDecision.BLOCKED
        reasons = blocked_reasons + hard_reasons
    elif hard_reasons:
        decision = ReadinessDecision.REJECT
        reasons = hard_reasons + soft_reasons
    elif soft_reasons:
        decision = ReadinessDecision.REVIEW
        reasons = soft_reasons
    else:
        decision = ReadinessDecision.READY_FOR_ANNOTATION
        reasons = []

    return {
        "entity_id": asset_id,
        "entity_type": "asset",
        "asset_type": asset_type,
        "decision": decision.value,
        "reason_codes": reasons,
        "hard_gate_passed": len(blocked_reasons) == 0 and len(hard_reasons) == 0,
        "unresolved_checks": list(UNRESOLVED_SEMANTIC_CHECKS),
        "training_approved": False,
    }

