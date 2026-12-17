"""Risk-aware annotation routing for Phase 3 readiness and duplicate candidate signals."""

from __future__ import annotations

from collections import Counter
from typing import Any, Sequence

from .contracts import RiskCategory, RiskRoutingRecord

_REASON_TO_SEMANTIC_CHECK: dict[str, str] = {
    "CROSS_SKU_DUPLICATE_CONFLICT": "verify_product_identity_and_label_against_cross_sku_candidates",
    "PERCEPTUAL_NEAR_DUPLICATE_CANDIDATE": "distinguish_studio_packshot_similarity_from_true_duplicate",
    "POSSIBLE_BLUR_OR_SHALLOW_DOF_REVIEW": "verify_label_readability_vs_intentional_shallow_dof",
    "HIGH_BRIGHT_OR_OVEREXPOSURE_REVIEW": "verify_highlight_clipping_does_not_erase_product_label",
    "HIGH_DARK_OR_UNDEREXPOSURE_REVIEW": "verify_low_key_lighting_preserves_product_visibility",
    "DARK_EXPOSURE_REVIEW": "verify_dark_scene_preserves_product_identity",
    "LOW_CONTRAST_REVIEW": "verify_subtle_contrast_preserves_product_edges_and_label",
    "UNIFORM_BORDER_OR_PADDING_REVIEW": "check_for_screenshot_borders_or_promotional_framing",
}


def classify_pair_risk(
    *,
    pair_readiness: dict[str, Any],
    asset_readiness_by_id: dict[str, dict[str, Any]],
    duplicate_edges_by_hash: dict[str, list[dict[str, Any]]],
    content_hash_by_asset: dict[str, str],
    producer_category: str = "unknown",
    producer_target_role: str = "unknown",
    producer_target_theme: str = "unknown",
) -> RiskRoutingRecord:
    """Classify a single registered candidate pair into RiskCategory and pilot stratum.

    Perceptual similarity (dHash) NEVER auto-rejects or merges products; cross-SKU
    conflict signals route pairs into `IDENTITY_CONFLICT` with targeted visual checks
    while preserving Phase 3 evidence intact.
    """
    pair_id = str(pair_readiness["entity_id"])
    sku_id = str(pair_readiness["sku_id"])
    ref_ids = [str(r) for r in pair_readiness.get("reference_asset_ids", [])]
    target_id = str(pair_readiness["target_asset_id"])
    decision = str(pair_readiness.get("decision", "REVIEW"))
    pair_reasons = [str(c) for c in pair_readiness.get("reason_codes", [])]

    has_ref_review = any(c.startswith("REFERENCE_FLAGGED_FOR_REVIEW") for c in pair_reasons)
    has_tgt_review = any(c.startswith("TARGET_FLAGGED_FOR_REVIEW") for c in pair_reasons)

    ref_reason_codes: set[str] = set()
    for rid in ref_ids:
        ref_reason_codes.update(
            str(c) for c in asset_readiness_by_id.get(rid, {}).get("reason_codes", [])
        )
    tgt_reason_codes: set[str] = set(
        str(c) for c in asset_readiness_by_id.get(target_id, {}).get("reason_codes", [])
    )

    all_asset_reasons = ref_reason_codes | tgt_reason_codes
    has_cross_sku = "CROSS_SKU_DUPLICATE_CONFLICT" in all_asset_reasons

    # Count distinct duplicate candidate edges touching any asset in this pair (evidence only)
    edge_ids: set[str] = set()
    for aid in [*ref_ids, target_id]:
        ch = content_hash_by_asset.get(aid)
        if ch:
            for edge in duplicate_edges_by_hash.get(ch, []):
                edge_ids.add(str(edge.get("candidate_id", "")))

    # 4-stratum pilot bucket (exact mutually exclusive partition of non-blocked pairs)
    if decision in {"REJECT", "BLOCKED"}:
        pilot_stratum = "BLOCKED"
    elif decision == "READY_FOR_ANNOTATION":
        pilot_stratum = "READY"
    elif has_ref_review and has_tgt_review:
        pilot_stratum = "MULTI_RISK"
    elif has_ref_review:
        pilot_stratum = "REFERENCE_ONLY_REVIEW"
    elif has_tgt_review:
        pilot_stratum = "TARGET_ONLY_REVIEW"
    else:
        pilot_stratum = "MULTI_RISK"

    # 6-category risk router (priority: BLOCKED > IDENTITY_CONFLICT > MULTI_RISK > REF/TGT > STANDARD)
    if decision in {"REJECT", "BLOCKED"}:
        risk_category = RiskCategory.BLOCKED
    elif has_cross_sku:
        risk_category = RiskCategory.IDENTITY_CONFLICT
    elif has_ref_review and has_tgt_review:
        risk_category = RiskCategory.MULTI_RISK
    elif has_ref_review:
        risk_category = RiskCategory.REFERENCE_REVIEW
    elif has_tgt_review:
        risk_category = RiskCategory.TARGET_REVIEW
    else:
        risk_category = RiskCategory.STANDARD

    checks: list[str] = [
        "verify_promotional_overlay_and_external_watermark",
        "verify_semantic_role_and_creative_theme",
        "verify_reference_target_product_identity",
    ]
    for code in sorted(all_asset_reasons):
        mapped = _REASON_TO_SEMANTIC_CHECK.get(code)
        if mapped and mapped not in checks:
            checks.append(mapped)

    return RiskRoutingRecord(
        pair_id=pair_id,
        sku_id=sku_id,
        reference_asset_ids=ref_ids,
        target_asset_id=target_id,
        phase3_pair_decision=decision,
        pilot_stratum=pilot_stratum,
        risk_category=risk_category,
        phase3_pair_reason_codes=sorted(pair_reasons),
        phase3_reference_reason_codes=sorted(ref_reason_codes),
        phase3_target_reason_codes=sorted(tgt_reason_codes),
        targeted_semantic_checks=checks,
        has_cross_sku_conflict=has_cross_sku,
        duplicate_candidate_edge_count=len(edge_ids),
        producer_category=producer_category,
        producer_target_role=producer_target_role,
        producer_target_theme=producer_target_theme,
    )


def summarize_risk_distribution(records: Sequence[RiskRoutingRecord]) -> dict[str, Any]:
    """Compute machine-readable risk and stratum distribution report across all pairs."""
    risk_counts = Counter(r.risk_category.value for r in records)
    stratum_counts = Counter(r.pilot_stratum for r in records)
    ref_count_dist = Counter(str(len(r.reference_asset_ids)) for r in records)
    category_dist = Counter(r.producer_category for r in records)
    role_dist = Counter(r.producer_target_role for r in records)
    theme_dist = Counter(r.producer_target_theme for r in records)
    ref_reason_dist = Counter(c for r in records for c in r.phase3_reference_reason_codes)
    tgt_reason_dist = Counter(c for r in records for c in r.phase3_target_reason_codes)

    return {
        "total_pairs": len(records),
        "risk_category_counts": {cat.value: risk_counts.get(cat.value, 0) for cat in RiskCategory},
        "pilot_stratum_counts": dict(sorted(stratum_counts.items())),
        "pairs_with_cross_sku_conflict": sum(1 for r in records if r.has_cross_sku_conflict),
        "pairs_touching_any_duplicate_edge": sum(1 for r in records if r.duplicate_candidate_edge_count > 0),
        "reference_count_distribution": dict(sorted(ref_count_dist.items())),
        "producer_category_distribution": dict(sorted(category_dist.items())),
        "producer_target_role_distribution": dict(sorted(role_dist.items())),
        "producer_target_theme_distribution": dict(sorted(theme_dist.items())),
        "phase3_reference_reason_counts": dict(sorted(ref_reason_dist.items())),
        "phase3_target_reason_counts": dict(sorted(tgt_reason_dist.items())),
        "duplicate_resolution_policy": (
            "Perceptual dHash candidates are NOT resolved with separate paid API calls by default "
            "(max_duplicate_edge_api_escalations=0). Shared asset/product observations and targeted "
            "pair identity verification run first; unresolved conflicts remain REVIEW."
        ),
    }
