"""Versioned data contracts and configuration models for Phase 4 multimodal annotation."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
import yaml

from ..core.schemas import (
    CreativeTheme,
    ProductCategory,
    ReferenceView,
    SemanticRole,
    ensure_utc,
    utc_now,
    validate_portable_relative_path,
    validate_semver,
    validate_sha256,
)

ANNOTATION_ENGINE_SCHEMA_VERSION = "1.0.0"


class AnnotationStrategy(str, Enum):
    JOINT_PAIR = "joint_pair"
    HIERARCHICAL = "hierarchical"


class RiskCategory(str, Enum):
    STANDARD = "STANDARD"
    REFERENCE_REVIEW = "REFERENCE_REVIEW"
    TARGET_REVIEW = "TARGET_REVIEW"
    MULTI_RISK = "MULTI_RISK"
    IDENTITY_CONFLICT = "IDENTITY_CONFLICT"
    BLOCKED = "BLOCKED"


class SemanticDecision(str, Enum):
    PASS = "PASS"
    REVIEW = "REVIEW"
    REJECT = "REJECT"
    UNKNOWN = "UNKNOWN"


class PresenceStatus(str, Enum):
    PRESENT = "present"
    ABSENT = "absent"
    UNCERTAIN = "uncertain"


class IdentityConsistency(str, Enum):
    EXACT_SKU_MATCH = "exact_sku_match"
    SAME_FAMILY_MINOR_VARIANT = "same_family_minor_variant"
    UNCERTAIN = "uncertain"
    MISMATCH = "mismatch"
    UNKNOWN = "unknown"


class RequestLedgerStatus(str, Enum):
    PLANNED = "PLANNED"
    SUBMITTED = "SUBMITTED"
    SUCCEEDED = "SUCCEEDED"
    FAILED = "FAILED"
    UNKNOWN_OUTCOME = "UNKNOWN_OUTCOME"
    BLOCKED = "BLOCKED"


class ProviderErrorKind(str, Enum):
    RETRYABLE_RATE_LIMIT = "RETRYABLE_RATE_LIMIT"
    RETRYABLE_TRANSIENT = "RETRYABLE_TRANSIENT"
    TIMEOUT_UNKNOWN_OUTCOME = "TIMEOUT_UNKNOWN_OUTCOME"
    NON_RETRYABLE_AUTH = "NON_RETRYABLE_AUTH"
    NON_RETRYABLE_INVALID_REQUEST = "NON_RETRYABLE_INVALID_REQUEST"
    NON_RETRYABLE_SCHEMA = "NON_RETRYABLE_SCHEMA"
    BUDGET_EXCEEDED = "BUDGET_EXCEEDED"
    NOT_AUTHORIZED = "NOT_AUTHORIZED"


# ---------------------------------------------------------------------------
# Configuration Contracts
# ---------------------------------------------------------------------------


class ProviderPricingConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    currency: str = "USD"
    input_per_1m_tokens_usd: float = Field(ge=0.0, default=0.0)
    output_per_1m_tokens_usd: float = Field(ge=0.0, default=0.0)
    tokens_per_image_estimate: int = Field(ge=1, default=258)
    avg_prompt_text_tokens: int = Field(ge=1, default=450)
    avg_output_tokens: int = Field(ge=1, default=380)
    pricing_source: str = "unconfigured"
    pricing_as_of: str = "unknown"
    pricing_verified_live: bool = False


class ProviderConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    api_key_env_var: str | None = None
    model_identifier: str
    model_revision: str | None = None
    cache_version: str = "v1"
    supports_multi_image: bool = True
    supports_structured_output: bool = True
    supports_batch: bool = False
    supports_idempotency_key: bool = False
    generation_config: dict[str, Any] = Field(default_factory=dict)
    pricing: ProviderPricingConfig = Field(default_factory=ProviderPricingConfig)


class ExecutionControlConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    live_execution_enabled: bool = False
    default_strategy: AnnotationStrategy = AnnotationStrategy.HIERARCHICAL
    default_provider: str = "mock"
    default_live_provider: str = "gemini"
    provider_allowlist: list[str] = Field(default_factory=lambda: ["mock", "gemini"])
    model_allowlist: list[str] = Field(
        default_factory=lambda: ["mock-vlm-v1", "gemini-2.5-flash", "gemini-2.5-pro"]
    )
    concurrency: int = Field(ge=1, le=8, default=1)
    max_retries: int = Field(ge=0, le=5, default=2)
    retry_backoff_seconds: float = Field(ge=0.0, default=1.5)
    request_timeout_seconds: float = Field(gt=0.0, default=45.0)


class BudgetConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_cost_usd: float = Field(ge=0.0, default=0.0)
    max_pairs: int = Field(ge=1, default=30)
    max_requests: int = Field(ge=1, default=150)
    max_input_tokens: int = Field(ge=1, default=500000)
    max_output_tokens: int = Field(ge=1, default=180000)
    reserve_safety_multiplier: float = Field(ge=1.0, default=1.15)


class ImageInputPolicyConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_name: str = "aspect_preserved_1024_v1"
    profile_version: str = "1.0.0"
    max_long_edge: int | None = Field(default=1024, ge=256)
    output_format: str = "JPEG"
    jpeg_quality: int = Field(ge=60, le=100, default=90)
    escalate_full_res_on_illegible_label: bool = True

    @field_validator("profile_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v, "profile_version")


class PromptsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    prompts_dir: str = "prompts/annotation"
    product_template: str = "product_profile_v1.md"
    image_template: str = "image_annotation_v1.md"
    pair_template: str = "pair_annotation_v1.md"


class PromptCompilerConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    template_version: str = "1.0.0"
    include_secondary_themes: bool = True
    max_visual_attributes_per_group: int = Field(ge=1, le=10, default=4)

    @field_validator("template_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v, "template_version")


class RiskRoutingConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    escalate_cross_sku_conflicts_to_review: bool = True
    escalate_unresolved_identity_to_review: bool = True
    max_duplicate_edge_api_escalations: int = Field(ge=0, default=0)


class PilotSamplingConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    seed: int = 42
    pilot_count: int = Field(ge=1, default=30)
    strata_targets: dict[str, int] = Field(
        default_factory=lambda: {
            "READY": 10,
            "REFERENCE_ONLY_REVIEW": 10,
            "TARGET_ONLY_REVIEW": 5,
            "MULTI_RISK": 5,
        }
    )


class AnnotationStorageConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    annotations_dir: str = "silver/annotations"
    semantic_decisions_dir: str = "silver/semantic_decisions"
    annotation_manifests_dir: str = "silver/annotation_manifests"
    reports_dir: str = "reports"


class AnnotationConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    annotation_version: str = "1.0.0"
    schema_version: str = ANNOTATION_ENGINE_SCHEMA_VERSION
    execution: ExecutionControlConfig = Field(default_factory=ExecutionControlConfig)
    providers: dict[str, ProviderConfig] = Field(default_factory=dict)
    budget: BudgetConfig = Field(default_factory=BudgetConfig)
    image_input_policy: ImageInputPolicyConfig = Field(default_factory=ImageInputPolicyConfig)
    prompts: PromptsConfig = Field(default_factory=PromptsConfig)
    prompt_compiler: PromptCompilerConfig = Field(default_factory=PromptCompilerConfig)
    risk_routing: RiskRoutingConfig = Field(default_factory=RiskRoutingConfig)
    pilot_sampling: PilotSamplingConfig = Field(default_factory=PilotSamplingConfig)
    storage: AnnotationStorageConfig = Field(default_factory=AnnotationStorageConfig)

    @field_validator("annotation_version", "schema_version")
    @classmethod
    def _check_semvers(cls, v: str) -> str:
        return validate_semver(v)


def load_annotation_config(path: Path) -> AnnotationConfig:
    """Load and validate configs/annotation.yaml."""
    if not path.is_file():
        raise FileNotFoundError(f"Annotation config file not found: {path}")
    with path.open("r", encoding="utf-8") as handle:
        raw = yaml.safe_load(handle) or {}
    return AnnotationConfig.model_validate(raw)


# ---------------------------------------------------------------------------
# Three-Level Structured VLM Output Contracts
# ---------------------------------------------------------------------------


class ProductProfileAnnotationPayload(BaseModel):
    """Level 1 — Reusable SKU product profile structured output."""

    model_config = ConfigDict(extra="forbid")

    sku_id: str
    category: ProductCategory = ProductCategory.UNKNOWN
    subtype: str | None = None
    formulation: str | None = None
    brand: str | None = None
    product_name: str | None = None
    product_family: str | None = None
    volume: str | None = None
    packaging_version: str | None = None
    container_type: str | None = None
    geometry: str | None = None
    material: str | None = None
    color: str | None = None
    label_attributes: list[str] = Field(default_factory=list)
    cap_and_applicator: str | None = None
    identity_evidence: list[str] = Field(default_factory=list)
    unknown_attributes: list[str] = Field(default_factory=list)
    evidence_asset_ids: list[str] = Field(default_factory=list)
    schema_version: str = ANNOTATION_ENGINE_SCHEMA_VERSION

    @field_validator("schema_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v)

    def to_taxonomy_payload(self) -> dict[str, Any]:
        """Project into canonical Annotation Taxonomy V1 management/conditioning sections."""
        g1: dict[str, Any] = {"category": self.category.value}
        if self.subtype is not None:
            g1["subtype"] = self.subtype
        if self.formulation is not None:
            g1["formulation"] = self.formulation

        g2: dict[str, Any] = {"sku": self.sku_id}
        for key in ("brand", "product_name", "product_family", "volume", "packaging_version"):
            val = getattr(self, key)
            if val is not None:
                g2[key] = val

        g3: dict[str, Any] = {}
        for key in ("container_type", "geometry", "material", "color", "cap_and_applicator"):
            val = getattr(self, key)
            if val is not None:
                g3[key] = val
        if self.label_attributes:
            g3["label_attributes"] = list(self.label_attributes)

        conditioning: dict[str, Any] = {"group_01_product_classification": g1}
        if g3:
            conditioning["group_03_physical_attributes"] = g3
        return {
            "management_fields": {"group_02_product_identity": g2},
            "conditioning_fields": conditioning,
        }


class VisualAttributesPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    background: list[str] = Field(default_factory=list)
    materials: list[str] = Field(default_factory=list)
    props: list[str] = Field(default_factory=list)
    lighting: list[str] = Field(default_factory=list)
    composition: list[str] = Field(default_factory=list)
    color_palette: list[str] = Field(default_factory=list)
    visual_effects: list[str] = Field(default_factory=list)
    depth_of_field: list[str] = Field(default_factory=list)
    style_tags: list[str] = Field(default_factory=list)


class ImageAnnotationPayload(BaseModel):
    """Level 2 — Image-level observation structured output."""

    model_config = ConfigDict(extra="forbid")

    asset_id: str
    reference_view: ReferenceView = ReferenceView.UNKNOWN
    camera_angle: str = "unknown"
    shot_scale: str = "unknown"
    product_visibility: str = "unknown"
    primary_role: SemanticRole = SemanticRole.HERO
    secondary_roles: list[SemanticRole] = Field(default_factory=list)
    primary_theme: CreativeTheme = CreativeTheme.UNCLASSIFIED
    secondary_themes: list[CreativeTheme] = Field(default_factory=list)
    visual_attributes: VisualAttributesPayload = Field(default_factory=VisualAttributesPayload)
    product_count: int | None = Field(default=None, ge=0)
    box_count: int | None = Field(default=None, ge=0)
    applicator_count: int | None = Field(default=None, ge=0)
    product_state: str = "unknown"
    human_presence: str = "unknown"
    face_visibility: str = "unknown"
    hand_visibility: str = "unknown"
    product_interaction: str = "unknown"
    domain_validity: str = "unknown"
    overlay_presence: PresenceStatus = PresenceStatus.UNCERTAIN
    overlay_evidence: str | None = None
    watermark_presence: PresenceStatus = PresenceStatus.UNCERTAIN
    watermark_evidence: str | None = None
    label_readability: str = "unknown"
    sharpness: str = "unknown"
    aesthetic_suitability: str = "unknown"
    commercial_suitability: str = "unknown"
    quality_concerns: list[str] = Field(default_factory=list)
    evidence_notes: list[str] = Field(default_factory=list)
    schema_version: str = ANNOTATION_ENGINE_SCHEMA_VERSION

    @field_validator("schema_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v)

    @model_validator(mode="after")
    def _check_non_duplicate_secondaries(self) -> ImageAnnotationPayload:
        if self.primary_role in self.secondary_roles:
            raise ValueError("primary_role must not appear in secondary_roles")
        if self.primary_theme in self.secondary_themes:
            raise ValueError("primary_theme must not appear in secondary_themes")
        return self

    def to_taxonomy_payload(self) -> dict[str, Any]:
        """Project into canonical Annotation Taxonomy V1 management/conditioning sections."""
        overlay_map = {
            PresenceStatus.ABSENT: "none",
            PresenceStatus.PRESENT: "heavy_text_overlay",
            PresenceStatus.UNCERTAIN: "unknown",
        }
        watermark_map = {
            PresenceStatus.ABSENT: "none",
            PresenceStatus.PRESENT: "present",
            PresenceStatus.UNCERTAIN: "unknown",
        }
        vis_dict = {
            k: v for k, v in self.visual_attributes.model_dump(mode="json").items() if v
        }
        g8: dict[str, Any] = {
            "product_state": self.product_state,
            "human_presence": self.human_presence,
            "face_visibility": self.face_visibility,
            "hand_visibility": self.hand_visibility,
            "product_interaction": self.product_interaction,
        }
        if self.product_count is not None:
            g8["product_count"] = self.product_count
        if self.box_count is not None:
            g8["box_count"] = self.box_count
        if self.applicator_count is not None:
            g8["applicator_count"] = self.applicator_count

        g9: dict[str, Any] = {
            "domain_validity": self.domain_validity,
            "promotional_overlay": overlay_map[self.overlay_presence],
            "external_watermark": watermark_map[self.watermark_presence],
            "label_readability": self.label_readability,
            "sharpness": self.sharpness,
            "aesthetic_suitability": self.aesthetic_suitability,
            "commercial_suitability": self.commercial_suitability,
            "quality_decision": (
                "reject"
                if self.domain_validity == "invalid"
                or self.watermark_presence == PresenceStatus.PRESENT
                or self.overlay_presence == PresenceStatus.PRESENT
                else (
                    "review_required"
                    if self.overlay_presence == PresenceStatus.UNCERTAIN
                    or self.watermark_presence == PresenceStatus.UNCERTAIN
                    or self.quality_concerns
                    else "pending"
                )
            ),
        }
        conditioning: dict[str, Any] = {
            "group_04_reference_view_and_product_state": {
                "reference_view": self.reference_view.value,
                "camera_angle": self.camera_angle,
                "shot_scale": self.shot_scale,
                "product_visibility": self.product_visibility,
            },
            "group_05_semantic_role": {
                "primary_role": self.primary_role.value,
                "secondary_roles": [r.value for r in self.secondary_roles],
            },
            "group_06_creative_theme": {
                "primary_theme": self.primary_theme.value,
                "secondary_themes": [t.value for t in self.secondary_themes],
            },
            "group_08_object_and_human_attributes": g8,
        }
        if vis_dict:
            conditioning["group_07_visual_attributes"] = vis_dict
        return {
            "management_fields": {"group_09_quality_annotations": g9},
            "conditioning_fields": conditioning,
        }


class PairAnnotationPayload(BaseModel):
    """Level 3 — Reference-target pair relationship structured output."""

    model_config = ConfigDict(extra="forbid")

    pair_id: str
    sku_id: str
    reference_asset_ids: list[str] = Field(min_length=1)
    target_asset_id: str
    identity_consistency: IdentityConsistency = IdentityConsistency.UNKNOWN
    supporting_identity_evidence: list[str] = Field(default_factory=list)
    contradictory_evidence: list[str] = Field(default_factory=list)
    preserved_attributes: list[str] = Field(default_factory=list)
    changed_attributes: list[str] = Field(default_factory=list)
    identity_constraints: list[str] = Field(default_factory=list)
    object_relationships: list[str] = Field(default_factory=list)
    product_state_transitions: list[str] = Field(default_factory=list)
    target_caption: str = ""
    creative_intent: str = ""
    semantic_decision: SemanticDecision = SemanticDecision.UNKNOWN
    unresolved_uncertainties: list[str] = Field(default_factory=list)
    schema_version: str = ANNOTATION_ENGINE_SCHEMA_VERSION

    @field_validator("schema_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v)

    @model_validator(mode="after")
    def _check_refs_and_target(self) -> PairAnnotationPayload:
        if len(self.reference_asset_ids) != len(set(self.reference_asset_ids)):
            raise ValueError("reference_asset_ids must not contain duplicates")
        if self.target_asset_id in self.reference_asset_ids:
            raise ValueError("target_asset_id must not appear in reference_asset_ids")
        return self

    def to_taxonomy_payload(self, training_instruction: str | None = None) -> dict[str, Any]:
        """Project into canonical Annotation Taxonomy V1 Group 10."""
        g10: dict[str, Any] = {
            "identity_consistency": self.identity_consistency.value,
            "preserved_attributes": list(self.preserved_attributes),
            "changed_attributes": list(self.changed_attributes),
            "identity_constraints": list(self.identity_constraints),
            "object_relationships": list(self.object_relationships),
            "product_state_transitions": list(self.product_state_transitions),
            "target_caption": self.target_caption,
        }
        if training_instruction is not None:
            g10["training_instruction"] = training_instruction
        return {"group_10_reference_target_relationship": g10}


class JointPairAnnotationPayload(BaseModel):
    """Strategy A — Single-request joint product + image + pair structured output."""

    model_config = ConfigDict(extra="forbid")

    product_profile: ProductProfileAnnotationPayload
    reference_annotations: list[ImageAnnotationPayload] = Field(min_length=1)
    target_annotation: ImageAnnotationPayload
    pair_annotation: PairAnnotationPayload
    schema_version: str = ANNOTATION_ENGINE_SCHEMA_VERSION


# ---------------------------------------------------------------------------
# Compiler, Image Input, Routing, Ledger, Pilot & Evaluation Contracts
# ---------------------------------------------------------------------------


class SubmittedImageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    asset_id: str
    role: str  # "reference" | "target"
    original_content_sha256: str
    submitted_content_sha256: str
    original_width: int = Field(gt=0)
    original_height: int = Field(gt=0)
    submitted_width: int = Field(gt=0)
    submitted_height: int = Field(gt=0)
    api_image_profile: str
    media_type: str
    source_path: str
    escalated_full_res: bool = False

    @field_validator("original_content_sha256", "submitted_content_sha256")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v)

    @field_validator("source_path")
    @classmethod
    def _check_rel_path(cls, v: str) -> str:
        return validate_portable_relative_path(v)


class CompiledTrainingInstruction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pair_id: str
    sku_id: str
    template_version: str
    instruction_text: str
    target_caption: str
    included_role: str
    included_theme: str
    preservation_constraints: list[str] = Field(default_factory=list)
    excluded_overlay_claims: bool = True
    upstream_annotation_fingerprints: dict[str, str] = Field(default_factory=dict)
    instruction_sha256: str
    training_approved: bool = False
    schema_version: str = ANNOTATION_ENGINE_SCHEMA_VERSION

    @field_validator("template_version", "schema_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v)

    @field_validator("instruction_sha256")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v)


class SemanticDecisionRecord(BaseModel):
    """Semantic quality gate outcome — strictly distinct from legal training approval."""

    model_config = ConfigDict(extra="forbid")

    decision_id: str
    entity_type: str  # "asset" | "pair"
    entity_id: str
    batch_id: str
    decision: SemanticDecision
    risk_category: RiskCategory
    reason_codes: list[str] = Field(default_factory=list)
    unresolved_checks: list[str] = Field(default_factory=list)
    supporting_annotation_ids: list[str] = Field(default_factory=list)
    training_approved: bool = False
    training_rights_status: str = "unverified"
    provider: str
    model_identifier: str
    input_fingerprint: str
    created_at: datetime = Field(default_factory=utc_now)

    @field_validator("input_fingerprint")
    @classmethod
    def _check_fp(cls, v: str) -> str:
        return validate_sha256(v)

    @field_validator("created_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]

    @model_validator(mode="after")
    def _enforce_conservative_training_gate(self) -> SemanticDecisionRecord:
        if self.training_approved and self.training_rights_status != "confirmed":
            raise ValueError(
                "training_approved cannot be True while training_rights_status is not 'confirmed'"
            )
        return self


class RiskRoutingRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pair_id: str
    sku_id: str
    reference_asset_ids: list[str]
    target_asset_id: str
    phase3_pair_decision: str
    pilot_stratum: str  # READY | REFERENCE_ONLY_REVIEW | TARGET_ONLY_REVIEW | MULTI_RISK | BLOCKED
    risk_category: RiskCategory
    phase3_pair_reason_codes: list[str] = Field(default_factory=list)
    phase3_reference_reason_codes: list[str] = Field(default_factory=list)
    phase3_target_reason_codes: list[str] = Field(default_factory=list)
    targeted_semantic_checks: list[str] = Field(default_factory=list)
    has_cross_sku_conflict: bool = False
    duplicate_candidate_edge_count: int = 0
    producer_category: str = "unknown"
    producer_target_role: str = "unknown"
    producer_target_theme: str = "unknown"


class BudgetEstimate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    strategy: AnnotationStrategy
    provider: str
    model_identifier: str
    model_revision: str | None = None
    cache_version: str
    total_pairs: int
    total_skus: int
    total_unique_assets: int
    planned_requests: int
    cached_requests: int
    new_requests_required: int
    estimated_input_images: int
    estimated_input_tokens: int
    estimated_output_tokens: int
    estimated_cost_usd: float
    reserved_budget_usd: float
    currency: str = "USD"
    pricing_source: str
    pricing_as_of: str
    pricing_verified_live: bool
    is_estimated_only: bool = True


class PilotSampleRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    pilot_rank: int = Field(ge=1)
    pair_id: str
    sku_id: str
    reference_asset_ids: list[str]
    target_asset_id: str
    reference_count: int = Field(ge=1)
    pilot_stratum: str
    risk_category: RiskCategory
    selection_reason: str
    producer_category: str
    producer_target_role: str
    producer_target_theme: str
    targeted_semantic_checks: list[str] = Field(default_factory=list)
    training_approved: bool = False


class GoldLabelRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    gold_label_id: str
    entity_type: str  # "product" | "asset" | "pair"
    entity_id: str
    label_source: str = "human_verified"
    annotator_id: str = "human_reviewer"
    labels: dict[str, Any] = Field(default_factory=dict)
    verified_at: datetime = Field(default_factory=utc_now)

    @field_validator("entity_type")
    @classmethod
    def _check_etype(cls, v: str) -> str:
        if v not in {"product", "asset", "pair"}:
            raise ValueError(f"Unsupported gold label entity_type: {v!r}")
        return v

    @field_validator("verified_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]
