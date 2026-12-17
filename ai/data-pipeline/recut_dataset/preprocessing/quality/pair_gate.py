"""Reference-target pair readiness evaluation and non-destructive dependency propagation."""

from __future__ import annotations

from typing import Any

from ..contracts import ReadinessDecision, UNRESOLVED_SEMANTIC_CHECKS


def evaluate_pair_readiness(
    *,
    pair_id: str,
    sku_id: str,
    reference_asset_ids: list[str],
    target_asset_id: str,
    asset_readiness_by_id: dict[str, dict[str, Any]],
    asset_content_by_id: dict[str, str],
    pixel_hash_by_content: dict[str, str],
    asset_sku_by_id: dict[str, str | None],
    sku_ready_reference_ids: list[str],
) -> dict[str, Any]:
    """Propagate asset readiness and structural invariants onto a candidate pair.

    Never deletes references or rewrites pair membership. If a reference fails while
    another READY reference exists for the same SKU, emits a separate provisional
    `provisional_alternative_reference_ids` recommendation without modifying the pair.
    """
    reasons: list[str] = []
    blocking = False
    hard_reject = False
    review_needed = False

    if not reference_asset_ids:
        blocking = True
        reasons.append("PAIR_HAS_NO_REFERENCES")
    if target_asset_id in reference_asset_ids:
        hard_reject = True
        reasons.append("TARGET_INCLUDED_IN_REFERENCES")
    if len(set(reference_asset_ids)) != len(reference_asset_ids):
        hard_reject = True
        reasons.append("DUPLICATE_REFERENCE_IDS_IN_PAIR")

    target_state = asset_readiness_by_id.get(target_asset_id)
    if target_state is None:
        blocking = True
        reasons.append("TARGET_READINESS_MISSING")
    else:
        t_dec = str(target_state["decision"])
        if t_dec == ReadinessDecision.BLOCKED.value:
            blocking = True
            reasons.append("TARGET_BLOCKED")
        elif t_dec == ReadinessDecision.REJECT.value:
            hard_reject = True
            reasons.append("TARGET_FAILED_HARD_GATE")
        elif t_dec == ReadinessDecision.REVIEW.value:
            review_needed = True
            reasons.append("TARGET_FLAGGED_FOR_REVIEW")

    t_sku = asset_sku_by_id.get(target_asset_id)
    if t_sku is not None and t_sku != sku_id:
        review_needed = True
        reasons.append("TARGET_SKU_MISMATCH")

    failed_refs: list[str] = []
    review_refs: list[str] = []
    target_sha = asset_content_by_id.get(target_asset_id)
    target_px = pixel_hash_by_content.get(target_sha, "") if target_sha else ""

    for ref_id in reference_asset_ids:
        r_state = asset_readiness_by_id.get(ref_id)
        if r_state is None:
            blocking = True
            failed_refs.append(ref_id)
            reasons.append(f"REFERENCE_READINESS_MISSING:{ref_id}")
            continue
        r_dec = str(r_state["decision"])
        if r_dec == ReadinessDecision.BLOCKED.value:
            blocking = True
            failed_refs.append(ref_id)
            reasons.append(f"REFERENCE_BLOCKED:{ref_id}")
        elif r_dec == ReadinessDecision.REJECT.value:
            failed_refs.append(ref_id)
            reasons.append(f"REFERENCE_FAILED_HARD_GATE:{ref_id}")
        elif r_dec == ReadinessDecision.REVIEW.value:
            review_refs.append(ref_id)
            reasons.append(f"REFERENCE_FLAGGED_FOR_REVIEW:{ref_id}")

        r_sku = asset_sku_by_id.get(ref_id)
        if r_sku is not None and r_sku != sku_id:
            review_needed = True
            reasons.append(f"REFERENCE_SKU_MISMATCH:{ref_id}")

        # Flag exact-content or exact-decoded-pixel ref==target match as potentially uninformative!
        r_sha = asset_content_by_id.get(ref_id)
        r_px = pixel_hash_by_content.get(r_sha, "") if r_sha else ""
        if (target_sha and r_sha and target_sha == r_sha) or (target_px and r_px and target_px == r_px):
            review_needed = True
            reasons.append(f"REFERENCE_TARGET_EXACT_MATCH:{ref_id}")

    # Non-destructive reference failure handling
    provisional_alternative_refs: list[str] = []
    if failed_refs:
        if len(failed_refs) == len(reference_asset_ids):
            hard_reject = True
        else:
            review_needed = True
        # Suggest (do NOT mutate!) ready alternatives from the same SKU if any exist
        alternatives = [r for r in sku_ready_reference_ids if r not in failed_refs and r != target_asset_id]
        if alternatives:
            provisional_alternative_refs = alternatives

    if review_refs:
        review_needed = True

    if blocking:
        decision = ReadinessDecision.BLOCKED
    elif hard_reject:
        decision = ReadinessDecision.REJECT
    elif review_needed:
        decision = ReadinessDecision.REVIEW
    else:
        decision = ReadinessDecision.READY_FOR_ANNOTATION

    return {
        "entity_id": pair_id,
        "entity_type": "pair",
        "sku_id": sku_id,
        "reference_asset_ids": list(reference_asset_ids),
        "target_asset_id": target_asset_id,
        "decision": decision.value,
        "reason_codes": sorted(set(reasons)),
        "failed_reference_ids": failed_refs,
        "provisional_alternative_reference_ids": provisional_alternative_refs,
        "structural_same_sku_verified": (
            (t_sku in {None, sku_id}) and all(asset_sku_by_id.get(r) in {None, sku_id} for r in reference_asset_ids)
        ),
        "visual_identity_verified": False,
        "unresolved_checks": list(UNRESOLVED_SEMANTIC_CHECKS),
        "training_approved": False,
    }

