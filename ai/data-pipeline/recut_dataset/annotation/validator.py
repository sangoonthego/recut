"""Structured-output validation, taxonomy checks, and conservative semantic gating."""

from __future__ import annotations

import json
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError

from ..core.schemas import (
    ANNOTATION_SCHEMA_VERSION,
    AnnotationEntityType,
    AnnotationLevel,
    AnnotationRecord,
    AnnotationTaxonomy,
    TaxonomyValidationError,
    VerificationStatus,
)
from .contracts import (
    IdentityConsistency,
    ImageAnnotationPayload,
    JointPairAnnotationPayload,
    PairAnnotationPayload,
    PresenceStatus,
    ProductProfileAnnotationPayload,
    RiskCategory,
    RiskRoutingRecord,
    SemanticDecision,
    SemanticDecisionRecord,
)

TModel = TypeVar("TModel", bound=BaseModel)

UNRESOLVED_RIGHTS_CHECKS = (
    "training_rights_verification",
    "human_final_approval_gate",
)


class AnnotationValidationError(ValueError):
    """Raised when a raw VLM output fails schema, entity-alignment, or taxonomy validation."""


def parse_and_validate_response(
    raw_text: str,
    model_cls: type[TModel],
    *,
    expected_entity_ids: dict[str, Any] | None = None,
) -> TModel:
    """Parse raw JSON text from a VLM provider and validate against Pydantic contract + entity IDs."""
    text = (raw_text or "").strip()
    if text.startswith("```"):
        # Strip optional markdown code fences while still requiring valid JSON inside
        lines = text.splitlines()
        if len(lines) >= 2 and lines[-1].strip() == "```":
            text = "\n".join(lines[1:-1]).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError as exc:
        raise AnnotationValidationError(f"Malformed JSON from VLM provider: {exc}") from exc
    if not isinstance(data, dict):
        raise AnnotationValidationError("VLM response root must be a JSON object")

    try:
        parsed = model_cls.model_validate(data)
    except ValidationError as exc:
        raise AnnotationValidationError(f"Structured output validation failed: {exc}") from exc

    if expected_entity_ids:
        _verify_entity_alignment(parsed, expected_entity_ids)
    return parsed


def _verify_entity_alignment(parsed: BaseModel, expected: dict[str, Any]) -> None:
    if isinstance(parsed, ProductProfileAnnotationPayload):
        if "sku_id" in expected and parsed.sku_id != expected["sku_id"]:
            raise AnnotationValidationError(
                f"Product sku_id mismatch: expected {expected['sku_id']!r}, got {parsed.sku_id!r}"
            )
    elif isinstance(parsed, ImageAnnotationPayload):
        if "asset_id" in expected and parsed.asset_id != expected["asset_id"]:
            raise AnnotationValidationError(
                f"Image asset_id mismatch: expected {expected['asset_id']!r}, got {parsed.asset_id!r}"
            )
    elif isinstance(parsed, PairAnnotationPayload):
        if "pair_id" in expected and parsed.pair_id != expected["pair_id"]:
            raise AnnotationValidationError(
                f"Pair pair_id mismatch: expected {expected['pair_id']!r}, got {parsed.pair_id!r}"
            )
        if "sku_id" in expected and parsed.sku_id != expected["sku_id"]:
            raise AnnotationValidationError(
                f"Pair sku_id mismatch: expected {expected['sku_id']!r}, got {parsed.sku_id!r}"
            )
        if "target_asset_id" in expected and parsed.target_asset_id != expected["target_asset_id"]:
            raise AnnotationValidationError(
                f"Pair target_asset_id mismatch: expected {expected['target_asset_id']!r}, got {parsed.target_asset_id!r}"
            )
        if "reference_asset_ids" in expected and list(parsed.reference_asset_ids) != list(expected["reference_asset_ids"]):
            raise AnnotationValidationError(
                f"Pair reference_asset_ids order/membership mismatch: expected {expected['reference_asset_ids']!r}, "
                f"got {parsed.reference_asset_ids!r}"
            )
    elif isinstance(parsed, JointPairAnnotationPayload):
        _verify_entity_alignment(parsed.product_profile, expected)
        _verify_entity_alignment(parsed.pair_annotation, expected)
        if "target_asset_id" in expected and parsed.target_annotation.asset_id != expected["target_asset_id"]:
            raise AnnotationValidationError(
                f"Joint target_annotation asset_id mismatch: expected {expected['target_asset_id']!r}, "
                f"got {parsed.target_annotation.asset_id!r}"
            )
        if "reference_asset_ids" in expected:
            got_refs = [r.asset_id for r in parsed.reference_annotations]
            if got_refs != list(expected["reference_asset_ids"]):
                raise AnnotationValidationError(
                    f"Joint reference_annotations order/membership mismatch: expected {expected['reference_asset_ids']!r}, "
                    f"got {got_refs!r}"
                )


def build_validated_annotation_record(
    *,
    annotation_id: str,
    entity_type: AnnotationEntityType,
    entity_id: str,
    annotation_level: AnnotationLevel,
    taxonomy_payload: dict[str, Any],
    provider: str,
    model_identifier: str,
    model_revision: str | None,
    prompt_version: str,
    evidence: list[str],
    input_fingerprint: str,
    taxonomy: AnnotationTaxonomy,
) -> AnnotationRecord:
    """Create and validate a canonical AnnotationRecord against Annotation Taxonomy V1.

    VLM predictions are ALWAYS stored with VerificationStatus.PROVISIONAL (never VERIFIED).
    """
    record = AnnotationRecord(
        annotation_id=annotation_id,
        entity_type=entity_type,
        entity_id=entity_id,
        annotation_level=annotation_level,
        annotation_payload=taxonomy_payload,
        annotation_schema_version=ANNOTATION_SCHEMA_VERSION,
        provider=provider,
        model_identifier=model_identifier,
        model_revision=model_revision,
        prompt_version=prompt_version,
        evidence=evidence,
        verification_status=VerificationStatus.PROVISIONAL,
        input_fingerprint=input_fingerprint,
    )
    try:
        taxonomy.validate_annotation(record)
    except TaxonomyValidationError as exc:
        raise AnnotationValidationError(f"Taxonomy V1 validation failed: {exc}") from exc
    return record


def evaluate_pair_semantic_decision(
    *,
    decision_id: str,
    batch_id: str,
    routing: RiskRoutingRecord,
    target_annotation: ImageAnnotationPayload,
    reference_annotations: list[ImageAnnotationPayload],
    pair_annotation: PairAnnotationPayload,
    supporting_annotation_ids: list[str],
    provider: str,
    model_identifier: str,
    input_fingerprint: str,
    training_rights_status: str = "unverified",
) -> SemanticDecisionRecord:
    """Compute a conservative semantic gate decision separate from legal training rights.

    - Semantic PASS never grants `training_approved=True` while rights remain unverified.
    - Identity mismatch, invalid domain, present overlay, or present watermark -> REJECT.
    - Cross-SKU conflict with unresolved identity, uncertain overlay/watermark, or
      uncertain identity -> REVIEW (or UNKNOWN if no evidence).
    """
    reasons: list[str] = []
    unresolved: list[str] = list(UNRESOLVED_RIGHTS_CHECKS)

    if routing.risk_category == RiskCategory.BLOCKED:
        reasons.append("PHASE3_PAIR_BLOCKED")
        return SemanticDecisionRecord(
            decision_id=decision_id,
            entity_type="pair",
            entity_id=routing.pair_id,
            batch_id=batch_id,
            decision=SemanticDecision.REJECT,
            risk_category=routing.risk_category,
            reason_codes=reasons,
            unresolved_checks=unresolved,
            supporting_annotation_ids=supporting_annotation_ids,
            training_approved=False,
            training_rights_status=training_rights_status,
            provider=provider,
            model_identifier=model_identifier,
            input_fingerprint=input_fingerprint,
        )

    hard_reject = False
    needs_review = False

    if pair_annotation.identity_consistency == IdentityConsistency.MISMATCH:
        hard_reject = True
        reasons.append("IDENTITY_MISMATCH")
    elif pair_annotation.identity_consistency in {
        IdentityConsistency.UNCERTAIN,
        IdentityConsistency.UNKNOWN,
        IdentityConsistency.SAME_FAMILY_MINOR_VARIANT,
    }:
        needs_review = True
        reasons.append(f"IDENTITY_{pair_annotation.identity_consistency.value.upper()}")
        unresolved.append("product_identity_visual_verification")
    elif pair_annotation.identity_consistency == IdentityConsistency.EXACT_SKU_MATCH:
        if target_annotation.product_visibility == "texture_only":
            reasons.append("TEXTURE_ONLY_TARGET_IDENTITY_UNVERIFIABLE")
            needs_review = True
        if reference_annotations and all(ref.product_visibility == "texture_only" for ref in reference_annotations):
            reasons.append("TEXTURE_ONLY_REFERENCES_IDENTITY_UNVERIFIABLE")
            needs_review = True
        if needs_review:
            unresolved.append("product_identity_visual_verification")

    if target_annotation.domain_validity == "invalid":
        hard_reject = True
        reasons.append("TARGET_DOMAIN_INVALID")
    elif target_annotation.domain_validity in {"borderline", "unknown"}:
        needs_review = True
        reasons.append("TARGET_DOMAIN_UNCERTAIN")

    if target_annotation.overlay_presence == PresenceStatus.PRESENT:
        hard_reject = True
        reasons.append("TARGET_PROMOTIONAL_OVERLAY_PRESENT")
    elif target_annotation.overlay_presence == PresenceStatus.UNCERTAIN:
        needs_review = True
        reasons.append("TARGET_PROMOTIONAL_OVERLAY_UNCERTAIN")
        unresolved.append("promotional_overlay_semantic_check")

    if target_annotation.watermark_presence == PresenceStatus.PRESENT:
        hard_reject = True
        reasons.append("TARGET_EXTERNAL_WATERMARK_PRESENT")
    elif target_annotation.watermark_presence == PresenceStatus.UNCERTAIN:
        needs_review = True
        reasons.append("TARGET_EXTERNAL_WATERMARK_UNCERTAIN")
        unresolved.append("watermark_semantic_check")

    for ref_ann in reference_annotations:
        if ref_ann.watermark_presence == PresenceStatus.PRESENT:
            needs_review = True
            reasons.append(f"REFERENCE_WATERMARK_PRESENT:{ref_ann.asset_id}")
        if ref_ann.overlay_presence == PresenceStatus.PRESENT:
            needs_review = True
            reasons.append(f"REFERENCE_OVERLAY_PRESENT:{ref_ann.asset_id}")

    if routing.has_cross_sku_conflict and pair_annotation.identity_consistency != IdentityConsistency.EXACT_SKU_MATCH:
        needs_review = True
        reasons.append("CROSS_SKU_CONFLICT_UNRESOLVED")
        if "product_identity_visual_verification" not in unresolved:
            unresolved.append("product_identity_visual_verification")

    if pair_annotation.unresolved_uncertainties:
        needs_review = True
        reasons.append("PAIR_UNRESOLVED_UNCERTAINTIES")

    if pair_annotation.semantic_decision == SemanticDecision.REJECT:
        hard_reject = True
        reasons.append("MODEL_SEMANTIC_REJECT")
    elif pair_annotation.semantic_decision == SemanticDecision.REVIEW:
        needs_review = True
        reasons.append("MODEL_SEMANTIC_REVIEW")

    if hard_reject:
        final_decision = SemanticDecision.REJECT
    elif pair_annotation.semantic_decision == SemanticDecision.UNKNOWN and not reasons:
        final_decision = SemanticDecision.UNKNOWN
    elif needs_review:
        final_decision = SemanticDecision.REVIEW
    else:
        final_decision = SemanticDecision.PASS

    return SemanticDecisionRecord(
        decision_id=decision_id,
        entity_type="pair",
        entity_id=routing.pair_id,
        batch_id=batch_id,
        decision=final_decision,
        risk_category=routing.risk_category,
        reason_codes=sorted(set(reasons)),
        unresolved_checks=sorted(set(unresolved)),
        supporting_annotation_ids=list(supporting_annotation_ids),
        training_approved=False,  # Never auto-approved by VLM annotation
        training_rights_status=training_rights_status,
        provider=provider,
        model_identifier=model_identifier,
        input_fingerprint=input_fingerprint,
    )
