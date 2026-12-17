"""Unit tests for Phase 4 annotation schemas, taxonomy validation, and semantic gating."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from recut_dataset.annotation.contracts import (
    IdentityConsistency,
    ImageAnnotationPayload,
    PairAnnotationPayload,
    PresenceStatus,
    ProductProfileAnnotationPayload,
    RiskCategory,
    RiskRoutingRecord,
    SemanticDecision,
    SemanticDecisionRecord,
    VisualAttributesPayload,
)
from recut_dataset.annotation.validator import (
    AnnotationValidationError,
    build_validated_annotation_record,
    evaluate_pair_semantic_decision,
    parse_and_validate_response,
)
from recut_dataset.core.schemas import (
    AnnotationEntityType,
    AnnotationLevel,
    CreativeTheme,
    ProductCategory,
    ReferenceView,
    SemanticRole,
    VerificationStatus,
    load_annotation_taxonomy,
)

PACKAGE_ROOT = Path(__file__).resolve().parents[2]
TAXONOMY = load_annotation_taxonomy(PACKAGE_ROOT / "configs" / "annotation_taxonomy.yaml")
FP = "a" * 64


def test_product_image_pair_schemas_project_valid_taxonomy_v1() -> None:
    prod = ProductProfileAnnotationPayload(
        sku_id="src:sku_1",
        category=ProductCategory.SERUM,
        subtype="hydrating_serum",
        formulation="water_based",
        brand="TestBrand",
        container_type="dropper_bottle",
        geometry="cylindrical",
        material="clear_glass",
        color="amber",
        label_attributes=["minimalist_typography"],
        cap_and_applicator="glass_pipette_dropper",
        identity_evidence=["amber_glass_dropper_visible"],
        unknown_attributes=["volume"],
        evidence_asset_ids=["src:ref_1"],
    )
    prod_rec = build_validated_annotation_record(
        annotation_id="ann_p1",
        entity_type=AnnotationEntityType.PRODUCT,
        entity_id="src:sku_1",
        annotation_level=AnnotationLevel.LEVEL_1_PRODUCT,
        taxonomy_payload=prod.to_taxonomy_payload(),
        provider="mock",
        model_identifier="mock-vlm-v1",
        model_revision="1.0.0",
        prompt_version="product_profile_v1.md",
        evidence=["vlm_request:req_1"],
        input_fingerprint=FP,
        taxonomy=TAXONOMY,
    )
    assert prod_rec.verification_status == VerificationStatus.PROVISIONAL

    img = ImageAnnotationPayload(
        asset_id="src:tgt_1",
        reference_view=ReferenceView.ANGLED,
        camera_angle="eye_level",
        shot_scale="medium",
        product_visibility="full_unobstructed",
        primary_role=SemanticRole.ARTISTIC,
        secondary_roles=[SemanticRole.HERO],
        primary_theme=CreativeTheme.BOTANICAL_EDITORIAL,
        secondary_themes=[CreativeTheme.SCULPTURAL_LUXURY],
        visual_attributes=VisualAttributesPayload(
            background=["stone_pedestal"],
            props=["botanical_leaves"],
            lighting=["hard_directional_sunlight"],
        ),
        product_count=1,
        box_count=0,
        applicator_count=0,
        product_state="sealed_closed",
        human_presence="none",
        face_visibility="none",
        hand_visibility="none",
        product_interaction="none",
        domain_validity="valid",
        overlay_presence=PresenceStatus.ABSENT,
        watermark_presence=PresenceStatus.ABSENT,
        label_readability="crisp_legible",
        sharpness="sharp",
        aesthetic_suitability="high",
        commercial_suitability="suitable",
    )
    img_rec = build_validated_annotation_record(
        annotation_id="ann_i1",
        entity_type=AnnotationEntityType.ASSET,
        entity_id="src:tgt_1",
        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
        taxonomy_payload=img.to_taxonomy_payload(),
        provider="mock",
        model_identifier="mock-vlm-v1",
        model_revision="1.0.0",
        prompt_version="image_annotation_v1.md",
        evidence=["vlm_request:req_2"],
        input_fingerprint=FP,
        taxonomy=TAXONOMY,
    )
    assert "management_fields" in img_rec.annotation_payload
    assert "conditioning_fields" in img_rec.annotation_payload

    pair = PairAnnotationPayload(
        pair_id="src:pair_1",
        sku_id="src:sku_1",
        reference_asset_ids=["src:ref_1", "src:ref_2"],
        target_asset_id="src:tgt_1",
        identity_consistency=IdentityConsistency.EXACT_SKU_MATCH,
        supporting_identity_evidence=["matching_dropper_cap"],
        preserved_attributes=["bottle_geometry"],
        changed_attributes=["background"],
        identity_constraints=["preserve_original_bottle_geometry"],
        target_caption="Serum bottle on stone pedestal with leaves.",
        semantic_decision=SemanticDecision.PASS,
    )
    pair_rec = build_validated_annotation_record(
        annotation_id="ann_pair1",
        entity_type=AnnotationEntityType.PAIR,
        entity_id="src:pair_1",
        annotation_level=AnnotationLevel.LEVEL_3_PAIR,
        taxonomy_payload=pair.to_taxonomy_payload(),
        provider="mock",
        model_identifier="mock-vlm-v1",
        model_revision="1.0.0",
        prompt_version="pair_annotation_v1.md",
        evidence=["vlm_request:req_3"],
        input_fingerprint=FP,
        taxonomy=TAXONOMY,
    )
    assert pair_rec.annotation_level == AnnotationLevel.LEVEL_3_PAIR


def test_schema_rejects_unknown_fields_invalid_enums_and_duplicate_or_self_refs() -> None:
    with pytest.raises(ValidationError):
        ProductProfileAnnotationPayload(sku_id="s1", unknown_extra_field="bad")  # type: ignore[call-arg]

    with pytest.raises(ValidationError):
        ImageAnnotationPayload(
            asset_id="a1",
            primary_role=SemanticRole.HERO,
            secondary_roles=[SemanticRole.HERO],  # duplicate primary in secondary
        )

    with pytest.raises(ValidationError):
        PairAnnotationPayload(
            pair_id="p1",
            sku_id="s1",
            reference_asset_ids=["ref1", "ref1"],  # duplicate ref
            target_asset_id="tgt1",
        )

    with pytest.raises(ValidationError):
        PairAnnotationPayload(
            pair_id="p1",
            sku_id="s1",
            reference_asset_ids=["ref1", "tgt1"],  # target in refs
            target_asset_id="tgt1",
        )


def test_validator_rejects_malformed_json_and_reordered_references() -> None:
    with pytest.raises(AnnotationValidationError, match="Malformed JSON"):
        parse_and_validate_response("{not-json", ProductProfileAnnotationPayload)

    raw_reordered = json.dumps(
        {
            "pair_id": "p1",
            "sku_id": "s1",
            "reference_asset_ids": ["ref_2", "ref_1"],  # reversed order!
            "target_asset_id": "tgt_1",
        }
    )
    with pytest.raises(AnnotationValidationError, match="order/membership mismatch"):
        parse_and_validate_response(
            raw_reordered,
            PairAnnotationPayload,
            expected_entity_ids={
                "pair_id": "p1",
                "sku_id": "s1",
                "reference_asset_ids": ["ref_1", "ref_2"],
                "target_asset_id": "tgt_1",
            },
        )


def test_semantic_gate_blocks_unauthorized_training_approval_and_handles_overlay_and_conflict() -> None:
    # Cannot construct SemanticDecisionRecord with training_approved=True when rights unverified
    with pytest.raises(ValidationError, match="training_approved"):
        SemanticDecisionRecord(
            decision_id="sd_bad",
            entity_type="pair",
            entity_id="p1",
            batch_id="b1",
            decision=SemanticDecision.PASS,
            risk_category=RiskCategory.STANDARD,
            training_approved=True,
            training_rights_status="unverified",
            provider="mock",
            model_identifier="mock-vlm-v1",
            input_fingerprint=FP,
        )

    routing = RiskRoutingRecord(
        pair_id="p1",
        sku_id="s1",
        reference_asset_ids=["r1"],
        target_asset_id="t1",
        phase3_pair_decision="REVIEW",
        pilot_stratum="REFERENCE_ONLY_REVIEW",
        risk_category=RiskCategory.IDENTITY_CONFLICT,
        has_cross_sku_conflict=True,
    )
    ref_ann = ImageAnnotationPayload(
        asset_id="r1",
        domain_validity="valid",
        overlay_presence=PresenceStatus.ABSENT,
        watermark_presence=PresenceStatus.ABSENT,
    )
    # Case 1: Present promotional overlay on target -> REJECT
    tgt_overlay = ImageAnnotationPayload(
        asset_id="t1",
        domain_validity="valid",
        overlay_presence=PresenceStatus.PRESENT,
        watermark_presence=PresenceStatus.ABSENT,
    )
    pair_ok = PairAnnotationPayload(
        pair_id="p1",
        sku_id="s1",
        reference_asset_ids=["r1"],
        target_asset_id="t1",
        identity_consistency=IdentityConsistency.EXACT_SKU_MATCH,
        semantic_decision=SemanticDecision.PASS,
    )
    dec_reject = evaluate_pair_semantic_decision(
        decision_id="sd_1",
        batch_id="b1",
        routing=routing,
        target_annotation=tgt_overlay,
        reference_annotations=[ref_ann],
        pair_annotation=pair_ok,
        supporting_annotation_ids=["a1"],
        provider="mock",
        model_identifier="mock-vlm-v1",
        input_fingerprint=FP,
    )
    assert dec_reject.decision == SemanticDecision.REJECT
    assert "TARGET_PROMOTIONAL_OVERLAY_PRESENT" in dec_reject.reason_codes
    assert dec_reject.training_approved is False

    # Case 2: Cross-SKU conflict with UNCERTAIN identity -> REVIEW (never PASS)
    tgt_clean = ImageAnnotationPayload(
        asset_id="t1",
        domain_validity="valid",
        overlay_presence=PresenceStatus.ABSENT,
        watermark_presence=PresenceStatus.ABSENT,
    )
    pair_unc = PairAnnotationPayload(
        pair_id="p1",
        sku_id="s1",
        reference_asset_ids=["r1"],
        target_asset_id="t1",
        identity_consistency=IdentityConsistency.UNCERTAIN,
        semantic_decision=SemanticDecision.PASS,
    )
    dec_rev = evaluate_pair_semantic_decision(
        decision_id="sd_2",
        batch_id="b1",
        routing=routing,
        target_annotation=tgt_clean,
        reference_annotations=[ref_ann],
        pair_annotation=pair_unc,
        supporting_annotation_ids=["a1"],
        provider="mock",
        model_identifier="mock-vlm-v1",
        input_fingerprint=FP,
    )
    assert dec_rev.decision == SemanticDecision.REVIEW
    assert "CROSS_SKU_CONFLICT_UNRESOLVED" in dec_rev.reason_codes
    assert dec_rev.training_approved is False

    for texture_side, expected in (
        ("target", "TEXTURE_ONLY_TARGET_IDENTITY_UNVERIFIABLE"),
        ("reference", "TEXTURE_ONLY_REFERENCES_IDENTITY_UNVERIFIABLE"),
        ("neither", None),
    ):
        texture = {"product_visibility": "texture_only", "product_count": 0}
        result = evaluate_pair_semantic_decision(
            decision_id="sd_texture",
            batch_id="b1",
            routing=routing,
            target_annotation=tgt_clean.model_copy(update=texture) if texture_side == "target" else tgt_clean,
            reference_annotations=[
                ref_ann.model_copy(update=texture) if texture_side == "reference" else ref_ann,
            ],
            pair_annotation=pair_ok,
            supporting_annotation_ids=["a1"],
            provider="mock",
            model_identifier="mock-vlm-v1",
            input_fingerprint=FP,
        )
        assert result.decision == (SemanticDecision.REVIEW if expected else SemanticDecision.PASS)
        assert result.reason_codes == ([expected] if expected else [])
        assert result.training_approved is False
