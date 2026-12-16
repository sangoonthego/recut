"""Unit tests for canonical versioned data contracts and Annotation Taxonomy V1."""

from __future__ import annotations

from pathlib import Path
from pydantic import ValidationError
import pytest

from recut_dataset.core.schemas import (
    AcquisitionBatchRecord,
    AnnotationEntityType,
    AnnotationLevel,
    AnnotationRecord,
    AssetRecord,
    AssetType,
    BatchSourceType,
    ContentObjectRecord,
    CreativeTheme,
    IdentityStatus,
    PairType,
    ProcessingArtifactRecord,
    ProductCategory,
    ProductRecord,
    QualityStatus,
    ReferenceTargetPairRecord,
    ReviewStatus,
    SemanticRole,
    TaxonomyValidationError,
    TrainingEligibility,
    TrainingRightsStatus,
    VerificationStatus,
    load_annotation_taxonomy,
)

TAXONOMY_PATH = Path(__file__).resolve().parents[2] / "configs" / "annotation_taxonomy.yaml"
VALID_SHA = "a" * 64
VALID_SHA_2 = "b" * 64


def test_valid_asset_and_safe_defaults() -> None:
    asset = AssetRecord(
        asset_id="asset_001",
        content_sha256=VALID_SHA,
        storage_path="bronze/batch1/img_001.jpg",
        source_batch_id="batch_001",
        asset_type=AssetType.REFERENCE,
        media_type="image/jpeg",
        width=1024,
        height=1024,
        file_size_bytes=52000,
    )
    assert asset.quality_status == QualityStatus.UNKNOWN
    assert asset.training_rights_status == TrainingRightsStatus.UNVERIFIED
    assert asset.training_approved is False
    assert asset.schema_version == "1.0.0"

    content = ContentObjectRecord(
        content_sha256=VALID_SHA,
        media_type="image/jpeg",
        width=1024,
        height=1024,
        file_size_bytes=52000,
    )
    assert content.content_sha256 == asset.content_sha256


def test_invalid_asset_records_rejected() -> None:
    # Bad SHA-256
    with pytest.raises(ValidationError):
        AssetRecord(
            asset_id="asset_bad_sha",
            content_sha256="not-a-sha",
            storage_path="bronze/a.png",
            source_batch_id="b1",
            media_type="image/png",
            file_size_bytes=100,
        )

    # Absolute path rejected
    with pytest.raises(ValidationError):
        AssetRecord(
            asset_id="asset_abs",
            content_sha256=VALID_SHA,
            storage_path="D:/saves/img.png",
            source_batch_id="b1",
            media_type="image/png",
            file_size_bytes=100,
        )

    # Path traversal rejected
    with pytest.raises(ValidationError):
        AssetRecord(
            asset_id="asset_trav",
            content_sha256=VALID_SHA,
            storage_path="../escape.png",
            source_batch_id="b1",
            media_type="image/png",
            file_size_bytes=100,
        )

    # training_approved=True requires confirmed rights
    with pytest.raises(ValidationError):
        AssetRecord(
            asset_id="asset_unapproved_rights",
            content_sha256=VALID_SHA,
            storage_path="bronze/img.png",
            source_batch_id="b1",
            media_type="image/png",
            file_size_bytes=100,
            training_rights_status=TrainingRightsStatus.UNVERIFIED,
            training_approved=True,
        )

    # Missing required fields
    with pytest.raises(ValidationError):
        AssetRecord(asset_id="asset_missing")  # type: ignore[call-arg]


def test_product_defaults_unverified() -> None:
    product = ProductRecord(
        sku_id="sku_0001",
        product_family_id="glow-recipe-dew-drops",
        category=ProductCategory.SERUM,
        brand="Glow Recipe",
        product_name="Watermelon Glow Niacinamide Dew Drops",
        volume="40 mL",
    )
    assert product.verification_status == VerificationStatus.UNVERIFIED
    assert product.product_subtype is None


def test_multi_reference_pair_validation() -> None:
    pair = ReferenceTargetPairRecord(
        pair_id="pair_001",
        sku_id="sku_0001",
        reference_asset_ids=["asset_ref_01", "asset_ref_02"],
        target_asset_id="asset_tgt_01",
        pair_type=PairType.MULTI_REFERENCE_TARGET,
    )
    assert pair.reference_asset_ids == ["asset_ref_01", "asset_ref_02"]
    assert pair.identity_status == IdentityStatus.UNKNOWN
    assert pair.review_status == ReviewStatus.PENDING
    assert pair.training_eligibility == TrainingEligibility.INELIGIBLE

    # Empty reference list rejected
    with pytest.raises(ValidationError):
        ReferenceTargetPairRecord(
            pair_id="pair_empty",
            sku_id="sku_0001",
            reference_asset_ids=[],
            target_asset_id="asset_tgt_01",
        )

    # Duplicate reference IDs rejected
    with pytest.raises(ValidationError):
        ReferenceTargetPairRecord(
            pair_id="pair_dup",
            sku_id="sku_0001",
            reference_asset_ids=["asset_ref_01", "asset_ref_01"],
            target_asset_id="asset_tgt_01",
        )

    # Target inside references rejected
    with pytest.raises(ValidationError):
        ReferenceTargetPairRecord(
            pair_id="pair_self",
            sku_id="sku_0001",
            reference_asset_ids=["asset_ref_01", "asset_tgt_01"],
            target_asset_id="asset_tgt_01",
        )

    # Cannot mark training_eligibility='approved' without verified identity and approved review
    with pytest.raises(ValidationError):
        ReferenceTargetPairRecord(
            pair_id="pair_premature",
            sku_id="sku_0001",
            reference_asset_ids=["asset_ref_01"],
            target_asset_id="asset_tgt_01",
            training_eligibility=TrainingEligibility.APPROVED,
        )


def test_batch_and_artifact_contracts() -> None:
    batch = AcquisitionBatchRecord(
        batch_id="batch_sol_01",
        source_type=BatchSourceType.SOL_LOCAL,
        source_identifier="codex_acquisition_v1",
        manifest_checksum=VALID_SHA,
        expected_asset_count=10,
    )
    assert batch.expected_asset_count == 10

    art = ProcessingArtifactRecord(
        artifact_id="art_001",
        stage_name="fixture_image_inspect",
        stage_version="1.0.0",
        input_fingerprint=VALID_SHA,
        artifact_checksum=VALID_SHA_2,
        artifact_path="fixture_image_inspect/1.0.0/aa/file.json",
        artifact_type="image_inspection",
        byte_size=256,
    )
    assert art.byte_size == 256


def test_annotation_taxonomy_v1_structure_and_validation() -> None:
    taxonomy = load_annotation_taxonomy(TAXONOMY_PATH)
    assert taxonomy.version == "1.0.0"
    assert len(taxonomy.levels) == 3
    assert taxonomy.group_count == 10

    # Valid Level 1 Product annotation
    ann_prod = AnnotationRecord(
        annotation_id="ann_prod_01",
        entity_type=AnnotationEntityType.PRODUCT,
        entity_id="sku_0001",
        annotation_level=AnnotationLevel.LEVEL_1_PRODUCT,
        annotation_payload={
            "conditioning_fields": {
                "group_01_product_classification": {
                    "category": "serum",
                    "subtype": "niacinamide_serum",
                    "formulation": "gel",
                },
                "group_03_physical_attributes": {
                    "container_type": "pump_bottle",
                    "geometry": "pear_shaped",
                    "material": "tinted_glass",
                    "color": "pink",
                    "label_attributes": ["bilingual_label"],
                    "cap_and_applicator": "pump_nozzle",
                },
            },
            "management_fields": {
                "group_02_product_identity": {
                    "brand": "Glow Recipe",
                    "product_name": "Dew Drops",
                    "sku": "sku_0001",
                    "product_family": "glow-recipe-dew-drops",
                    "volume": "40 mL",
                    "packaging_version": "standard_retail",
                }
            },
        },
        provider="manual_fixture",
        model_identifier="none",
        prompt_version="v1",
        input_fingerprint=VALID_SHA,
    )
    taxonomy.validate_annotation(ann_prod)
    assert ann_prod.verification_status == VerificationStatus.UNVERIFIED

    # Valid Level 2 Image annotation covering canonical roles & themes & quality gates
    ann_img = AnnotationRecord(
        annotation_id="ann_img_01",
        entity_type=AnnotationEntityType.ASSET,
        entity_id="asset_001",
        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
        annotation_payload={
            "conditioning_fields": {
                "group_04_reference_view_and_product_state": {
                    "reference_view": "front",
                    "camera_angle": "eye_level",
                    "shot_scale": "closeup",
                    "product_visibility": "full_unobstructed",
                },
                "group_05_semantic_role": {
                    "primary_role": SemanticRole.HERO.value,
                    "secondary_roles": [SemanticRole.TEXTURE.value],
                },
                "group_06_creative_theme": {
                    "primary_theme": CreativeTheme.BOTANICAL_EDITORIAL.value,
                    "secondary_themes": [CreativeTheme.SCULPTURAL_LUXURY.value],
                },
                "group_07_visual_attributes": {
                    "background": ["stone_pedestal"],
                    "lighting": ["soft_diffused_studio"],
                    "color_palette": ["pastel_pink"],
                },
                "group_08_object_and_human_attributes": {
                    "product_count": 1,
                    "box_count": 0,
                    "applicator_count": 1,
                    "product_state": "sealed_closed",
                    "human_presence": "none",
                    "face_visibility": "none",
                    "hand_visibility": "none",
                    "product_interaction": "none",
                },
            },
            "management_fields": {
                "group_09_quality_annotations": {
                    "domain_validity": "valid",
                    "promotional_overlay": "none",
                    "external_watermark": "none",
                    "label_readability": "crisp_legible",
                    "sharpness": "sharp",
                    "aesthetic_suitability": "high",
                    "commercial_suitability": "suitable",
                    "duplicate_status": "unique",
                    "synthetic_status": "real_photo",
                    "quality_decision": "review_required",
                }
            },
        },
        provider="manual_fixture",
        model_identifier="none",
        prompt_version="v1",
        input_fingerprint=VALID_SHA,
    )
    taxonomy.validate_annotation(ann_img)

    # Valid Level 3 Pair annotation
    ann_pair = AnnotationRecord(
        annotation_id="ann_pair_01",
        entity_type=AnnotationEntityType.PAIR,
        entity_id="pair_001",
        annotation_level=AnnotationLevel.LEVEL_3_PAIR,
        annotation_payload={
            "group_10_reference_target_relationship": {
                "identity_consistency": "exact_sku_match",
                "preserved_attributes": ["bottle_silhouette", "front_label_typography"],
                "changed_attributes": ["background_environment", "lighting_angle"],
                "identity_constraints": ["preserve_brand_logo"],
                "object_relationships": ["bottle_centered_on_plinth"],
                "product_state_transitions": ["closed_to_open_pump"],
                "target_caption": "Pink pear-shaped serum bottle on a sunlit botanical stone pedestal.",
                "training_instruction": "Place the exact serum bottle on a soft sunlit botanical pedestal.",
            }
        },
        provider="manual_fixture",
        model_identifier="none",
        prompt_version="v1",
        input_fingerprint=VALID_SHA_2,
    )
    taxonomy.validate_annotation(ann_pair)


def test_annotation_rejects_unknown_role_theme_version_and_mismatch() -> None:
    taxonomy = load_annotation_taxonomy(TAXONOMY_PATH)

    # Unknown canonical semantic role
    bad_role = AnnotationRecord(
        annotation_id="ann_bad_role",
        entity_type=AnnotationEntityType.ASSET,
        entity_id="asset_001",
        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
        annotation_payload={
            "group_05_semantic_role": {"primary_role": "invalid_role_xyz"}
        },
        provider="test",
        model_identifier="test",
        prompt_version="v1",
        input_fingerprint=VALID_SHA,
    )
    with pytest.raises(TaxonomyValidationError):
        taxonomy.validate_annotation(bad_role)

    # Unknown creative theme
    bad_theme = AnnotationRecord(
        annotation_id="ann_bad_theme",
        entity_type=AnnotationEntityType.ASSET,
        entity_id="asset_001",
        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
        annotation_payload={
            "group_06_creative_theme": {"primary_theme": "cyberpunk_neon"}
        },
        provider="test",
        model_identifier="test",
        prompt_version="v1",
        input_fingerprint=VALID_SHA,
    )
    with pytest.raises(TaxonomyValidationError):
        taxonomy.validate_annotation(bad_theme)

    # Duplicate primary in secondary roles rejected
    dup_role = AnnotationRecord(
        annotation_id="ann_dup_role",
        entity_type=AnnotationEntityType.ASSET,
        entity_id="asset_001",
        annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
        annotation_payload={
            "group_05_semantic_role": {
                "primary_role": "hero",
                "secondary_roles": ["hero"],
            }
        },
        provider="test",
        model_identifier="test",
        prompt_version="v1",
        input_fingerprint=VALID_SHA,
    )
    with pytest.raises(TaxonomyValidationError):
        taxonomy.validate_annotation(dup_role)

    # Unsupported major annotation schema version rejected
    with pytest.raises(ValidationError):
        AnnotationRecord(
            annotation_id="ann_bad_ver",
            entity_type=AnnotationEntityType.ASSET,
            entity_id="asset_001",
            annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
            annotation_payload={"group_05_semantic_role": {"primary_role": "hero"}},
            annotation_schema_version="2.0.0",
            provider="test",
            model_identifier="test",
            prompt_version="v1",
            input_fingerprint=VALID_SHA,
        )

    # Level / entity type mismatch rejected
    with pytest.raises(ValidationError):
        AnnotationRecord(
            annotation_id="ann_mismatch",
            entity_type=AnnotationEntityType.PRODUCT,
            entity_id="sku_0001",
            annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
            annotation_payload={"group_05_semantic_role": {"primary_role": "hero"}},
            provider="test",
            model_identifier="test",
            prompt_version="v1",
            input_fingerprint=VALID_SHA,
        )
