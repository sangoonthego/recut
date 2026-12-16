"""Canonical versioned data contracts and Annotation Taxonomy V1 validation for IDEP."""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
import re
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
import yaml

CANONICAL_SCHEMA_VERSION = "1.0.0"
ANNOTATION_SCHEMA_VERSION = "1.0.0"
SUPPORTED_ANNOTATION_MAJOR_VERSIONS = frozenset({1})

_SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
_SEMVER_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")
_SAFE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$")
_NORMALIZED_TAG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
_WIN_RESERVED_RE = re.compile(r"^(?i:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$")
_MIME_RE = re.compile(r"^[a-z0-9][a-z0-9.+-]*/[a-z0-9][a-z0-9.+-]*$")


def utc_now() -> datetime:
    """Return timezone-aware UTC timestamp."""
    return datetime.now(timezone.utc)


def ensure_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def validate_sha256(value: str, field_name: str = "sha256") -> str:
    if not isinstance(value, str) or not _SHA256_RE.fullmatch(value):
        raise ValueError(f"{field_name} must be a 64-character lowercase hex SHA-256 digest")
    return value


def validate_portable_relative_path(value: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("storage_path must be a non-empty relative path")
    normalized = value.replace("\\", "/")
    if normalized.startswith("/") or re.match(r"^[A-Za-z]:", normalized):
        raise ValueError("storage_path must be relative, not absolute")
    parts = normalized.split("/")
    for part in parts:
        if part in {"", ".", ".."}:
            raise ValueError(f"storage_path contains unsafe component: {part!r}")
        if any(ord(ch) < 32 for ch in part) or re.search(r'[<>:"|?*]', part):
            raise ValueError(f"storage_path contains forbidden characters: {part!r}")
        if _WIN_RESERVED_RE.fullmatch(part):
            raise ValueError(f"storage_path contains reserved Windows device name: {part!r}")
    return "/".join(parts)


def validate_semver(value: str, field_name: str = "schema_version") -> str:
    if not isinstance(value, str) or not _SEMVER_RE.fullmatch(value):
        raise ValueError(f"{field_name} must follow semantic versioning MAJOR.MINOR.PATCH")
    return value


def parse_semver_major(value: str) -> int:
    match = _SEMVER_RE.fullmatch(value)
    if not match:
        raise ValueError(f"Invalid semantic version: {value!r}")
    return int(match.group(1))


class AssetType(str, Enum):
    REFERENCE = "reference"
    TARGET = "target"
    QUARANTINE = "quarantine"
    UNPAIRED_TARGET = "unpaired_target"
    UNKNOWN = "unknown"


class QualityStatus(str, Enum):
    UNKNOWN = "unknown"
    PENDING = "pending"
    ELIGIBLE = "eligible"
    VISUALLY_ELIGIBLE = "visually_eligible"
    QUARANTINED = "quarantined"
    REJECTED = "rejected"


class TrainingRightsStatus(str, Enum):
    UNKNOWN = "unknown"
    UNVERIFIED = "unverified"
    CONFIRMED = "confirmed"
    RESTRICTED = "restricted"
    DENIED = "denied"


class VerificationStatus(str, Enum):
    UNKNOWN = "unknown"
    UNVERIFIED = "unverified"
    PROVISIONAL = "provisional"
    VERIFIED = "verified"
    DISPUTED = "disputed"
    REJECTED = "rejected"


class ProductCategory(str, Enum):
    SERUM = "serum"
    MOISTURIZER = "moisturizer"
    SUNSCREEN = "sunscreen"
    CLEANSER = "cleanser"
    TONER = "toner"
    ESSENCE = "essence"
    OIL = "oil"
    MASK = "mask"
    EYE_CREAM = "eye_cream"
    OTHER = "other"
    UNKNOWN = "unknown"


class PairType(str, Enum):
    INDEPENDENT_REFERENCE_TARGET = "independent_reference_target"
    MULTI_REFERENCE_TARGET = "multi_reference_target"
    SYNTHETIC_PAIR = "synthetic_pair"
    UNKNOWN = "unknown"


class IdentityStatus(str, Enum):
    UNKNOWN = "unknown"
    UNVERIFIED = "unverified"
    PROVISIONAL = "provisional"
    VERIFIED = "verified"
    MISMATCH = "mismatch"
    UNCERTAIN = "uncertain"


class ReviewStatus(str, Enum):
    PENDING = "pending"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    REJECTED = "rejected"
    NEEDS_REVISION = "needs_revision"


class TrainingEligibility(str, Enum):
    INELIGIBLE = "ineligible"
    PENDING_REVIEW = "pending_review"
    ELIGIBLE_UNAPPROVED = "eligible_unapproved"
    APPROVED = "approved"


class BatchSourceType(str, Enum):
    SOL_LOCAL = "sol_local"
    COLAB_ACQUISITION = "colab_acquisition"
    PUBLIC_DATASET = "public_dataset"
    MANUAL_COLLECTION = "manual_collection"
    FIXTURE_TEST = "fixture_test"
    OTHER = "other"


class IngestionStatus(str, Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    PARTIAL = "partial"
    FAILED = "failed"


class AnnotationEntityType(str, Enum):
    PRODUCT = "product"
    ASSET = "asset"
    PAIR = "pair"


class AnnotationLevel(str, Enum):
    LEVEL_1_PRODUCT = "level_1_product"
    LEVEL_2_IMAGE = "level_2_image"
    LEVEL_3_PAIR = "level_3_pair"


class ExecutionScope(str, Enum):
    PER_ASSET = "per_asset"
    PER_PRODUCT = "per_product"
    PER_PAIR = "per_pair"
    PER_BATCH = "per_batch"
    PER_DATASET = "per_dataset"


class StageRunStatus(str, Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    BLOCKED = "BLOCKED"


class PipelineRunStatus(str, Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    SUCCESS = "SUCCESS"
    PARTIAL = "PARTIAL"
    FAILED = "FAILED"


class SemanticRole(str, Enum):
    HERO = "hero"
    PACKAGING = "packaging"
    HUMAN_CAMEO = "human_cameo"
    ARTISTIC = "artistic"
    TEXTURE = "texture"


class CreativeTheme(str, Enum):
    SCULPTURAL_LUXURY = "sculptural_luxury"
    OPTICAL_ART = "optical_art"
    BOTANICAL_EDITORIAL = "botanical_editorial"
    ABSTRACT_LIQUID = "abstract_liquid"
    CLINICAL_SCIENCE = "clinical_science"
    MODERN_BOLD = "modern_bold"
    HYBRID = "hybrid"
    OTHER = "other"
    UNCLASSIFIED = "unclassified"


class ReferenceView(str, Enum):
    FRONT = "front"
    ANGLED = "angled"
    SIDE = "side"
    BACK = "back"
    TOP = "top"
    DETAIL = "detail"
    PACKAGING = "packaging"
    OPEN_STATE = "open_state"
    TEXTURE = "texture"
    UNKNOWN = "unknown"


class SourceProvenance(BaseModel):
    """Structured provenance for a logical asset record."""

    model_config = ConfigDict(extra="allow")

    source_type: BatchSourceType = BatchSourceType.OTHER
    provider: str | None = None
    source_page_url: str | None = None
    original_asset_url: str | None = None
    creator: str | None = None
    declared_license: str | None = None
    acquisition_agent: str | None = None
    source_record_ref: str | None = None


class ContentObjectRecord(BaseModel):
    """Physical content-addressed image object shared across logical asset records."""

    model_config = ConfigDict(extra="forbid")

    content_sha256: str
    media_type: str
    width: int | None = Field(default=None, gt=0)
    height: int | None = Field(default=None, gt=0)
    file_size_bytes: int = Field(gt=0)
    canonical_storage_path: str | None = None
    first_seen_at: datetime = Field(default_factory=utc_now)
    schema_version: str = CANONICAL_SCHEMA_VERSION

    @field_validator("content_sha256")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v, "content_sha256")

    @field_validator("media_type")
    @classmethod
    def _check_mime(cls, v: str) -> str:
        if not isinstance(v, str) or not _MIME_RE.fullmatch(v.lower()):
            raise ValueError("media_type must be a valid MIME type (e.g. image/png)")
        return v.lower()

    @field_validator("canonical_storage_path")
    @classmethod
    def _check_path(cls, v: str | None) -> str | None:
        return None if v is None else validate_portable_relative_path(v)

    @field_validator("first_seen_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]

    @field_validator("schema_version")
    @classmethod
    def _check_semver(cls, v: str) -> str:
        return validate_semver(v)


class AssetRecord(BaseModel):
    """Logical asset record referencing a content-addressed physical image object."""

    model_config = ConfigDict(extra="forbid")

    asset_id: str
    content_sha256: str
    storage_root_id: str = "recut_d2_dataset_store"
    storage_path: str
    source_batch_id: str
    asset_type: AssetType = AssetType.UNKNOWN
    media_type: str
    width: int | None = Field(default=None, gt=0)
    height: int | None = Field(default=None, gt=0)
    file_size_bytes: int = Field(gt=0)
    source_provenance: SourceProvenance = Field(default_factory=SourceProvenance)
    acquired_at: datetime = Field(default_factory=utc_now)
    quality_status: QualityStatus = QualityStatus.UNKNOWN
    training_rights_status: TrainingRightsStatus = TrainingRightsStatus.UNVERIFIED
    training_approved: bool = False
    schema_version: str = CANONICAL_SCHEMA_VERSION

    @field_validator("asset_id", "source_batch_id", "storage_root_id")
    @classmethod
    def _check_id(cls, v: str) -> str:
        if not isinstance(v, str) or not _SAFE_ID_RE.fullmatch(v):
            raise ValueError(f"Invalid identifier format: {v!r}")
        return v

    @field_validator("content_sha256")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v, "content_sha256")

    @field_validator("storage_path")
    @classmethod
    def _check_path(cls, v: str) -> str:
        return validate_portable_relative_path(v)

    @field_validator("media_type")
    @classmethod
    def _check_mime(cls, v: str) -> str:
        if not isinstance(v, str) or not _MIME_RE.fullmatch(v.lower()):
            raise ValueError("media_type must be a valid MIME type (e.g. image/jpeg)")
        return v.lower()

    @field_validator("acquired_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]

    @field_validator("schema_version")
    @classmethod
    def _check_semver(cls, v: str) -> str:
        return validate_semver(v)

    @model_validator(mode="after")
    def _check_training_invariants(self) -> AssetRecord:
        if self.training_approved and self.training_rights_status != TrainingRightsStatus.CONFIRMED:
            raise ValueError("training_approved cannot be True unless training_rights_status is 'confirmed'")
        return self


class ProductRecord(BaseModel):
    """Canonical Beauty/Skincare SKU product contract."""

    model_config = ConfigDict(extra="forbid")

    sku_id: str
    product_family_id: str
    category: ProductCategory = ProductCategory.UNKNOWN
    product_subtype: str | None = None
    brand: str
    product_name: str
    formulation: str | None = None
    volume: str | None = None
    packaging_version: str | None = None
    identity_evidence: list[str] = Field(default_factory=list)
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    schema_version: str = CANONICAL_SCHEMA_VERSION

    @field_validator("sku_id", "product_family_id")
    @classmethod
    def _check_id(cls, v: str) -> str:
        if not isinstance(v, str) or not _SAFE_ID_RE.fullmatch(v):
            raise ValueError(f"Invalid product identifier: {v!r}")
        return v

    @field_validator("brand", "product_name")
    @classmethod
    def _check_non_empty(cls, v: str) -> str:
        if not isinstance(v, str) or not v.strip():
            raise ValueError("brand and product_name must be non-empty strings")
        return v.strip()

    @field_validator("schema_version")
    @classmethod
    def _check_semver(cls, v: str) -> str:
        return validate_semver(v)


class ReferenceTargetPairRecord(BaseModel):
    """Canonical multi-reference to target creative pair contract."""

    model_config = ConfigDict(extra="forbid")

    pair_id: str
    sku_id: str
    reference_asset_ids: list[str] = Field(min_length=1)
    target_asset_id: str
    pair_type: PairType = PairType.INDEPENDENT_REFERENCE_TARGET
    identity_status: IdentityStatus = IdentityStatus.UNKNOWN
    review_status: ReviewStatus = ReviewStatus.PENDING
    training_eligibility: TrainingEligibility = TrainingEligibility.INELIGIBLE
    schema_version: str = CANONICAL_SCHEMA_VERSION

    @field_validator("pair_id", "sku_id", "target_asset_id")
    @classmethod
    def _check_id(cls, v: str) -> str:
        if not isinstance(v, str) or not _SAFE_ID_RE.fullmatch(v):
            raise ValueError(f"Invalid pair/sku/target identifier: {v!r}")
        return v

    @field_validator("reference_asset_ids")
    @classmethod
    def _check_refs(cls, refs: list[str]) -> list[str]:
        if not refs:
            raise ValueError("reference_asset_ids must contain at least one reference asset")
        seen: set[str] = set()
        for ref_id in refs:
            if not isinstance(ref_id, str) or not _SAFE_ID_RE.fullmatch(ref_id):
                raise ValueError(f"Invalid reference_asset_id: {ref_id!r}")
            if ref_id in seen:
                raise ValueError(f"Duplicate reference_asset_id in ordered list: {ref_id!r}")
            seen.add(ref_id)
        return refs

    @field_validator("schema_version")
    @classmethod
    def _check_semver(cls, v: str) -> str:
        return validate_semver(v)

    @model_validator(mode="after")
    def _check_pair_invariants(self) -> ReferenceTargetPairRecord:
        if self.target_asset_id in self.reference_asset_ids:
            raise ValueError("target_asset_id must not appear inside reference_asset_ids")
        if self.training_eligibility == TrainingEligibility.APPROVED:
            if self.review_status != ReviewStatus.APPROVED:
                raise ValueError("training_eligibility='approved' requires review_status='approved'")
            if self.identity_status != IdentityStatus.VERIFIED:
                raise ValueError("training_eligibility='approved' requires identity_status='verified'")
        return self


class AcquisitionBatchRecord(BaseModel):
    """Canonical acquisition batch contract."""

    model_config = ConfigDict(extra="forbid")

    batch_id: str
    source_type: BatchSourceType
    source_identifier: str
    manifest_checksum: str | None = None
    expected_asset_count: int = Field(ge=0)
    ingestion_status: IngestionStatus = IngestionStatus.PENDING
    created_at: datetime = Field(default_factory=utc_now)
    completed_at: datetime | None = None
    schema_version: str = CANONICAL_SCHEMA_VERSION

    @field_validator("batch_id")
    @classmethod
    def _check_id(cls, v: str) -> str:
        if not isinstance(v, str) or not _SAFE_ID_RE.fullmatch(v):
            raise ValueError(f"Invalid batch_id: {v!r}")
        return v

    @field_validator("source_identifier")
    @classmethod
    def _check_source_id(cls, v: str) -> str:
        if not isinstance(v, str) or not v.strip():
            raise ValueError("source_identifier must be non-empty")
        return v.strip()

    @field_validator("manifest_checksum")
    @classmethod
    def _check_checksum(cls, v: str | None) -> str | None:
        return None if v is None else validate_sha256(v, "manifest_checksum")

    @field_validator("created_at", "completed_at")
    @classmethod
    def _check_utc(cls, v: datetime | None) -> datetime | None:
        return ensure_utc(v)

    @field_validator("schema_version")
    @classmethod
    def _check_semver(cls, v: str) -> str:
        return validate_semver(v)


class AnnotationRecord(BaseModel):
    """Versioned annotation record supporting product, image, and pair levels."""

    model_config = ConfigDict(extra="forbid")

    annotation_id: str
    entity_type: AnnotationEntityType
    entity_id: str
    annotation_level: AnnotationLevel
    annotation_payload: dict[str, Any]
    annotation_schema_version: str = ANNOTATION_SCHEMA_VERSION
    provider: str
    model_identifier: str
    model_revision: str | None = None
    prompt_version: str
    evidence: list[str] = Field(default_factory=list)
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED
    input_fingerprint: str
    created_at: datetime = Field(default_factory=utc_now)

    @field_validator("annotation_id", "entity_id")
    @classmethod
    def _check_id(cls, v: str) -> str:
        if not isinstance(v, str) or not _SAFE_ID_RE.fullmatch(v):
            raise ValueError(f"Invalid annotation/entity identifier: {v!r}")
        return v

    @field_validator("provider", "model_identifier", "prompt_version")
    @classmethod
    def _check_non_empty(cls, v: str) -> str:
        if not isinstance(v, str) or not v.strip():
            raise ValueError("provider, model_identifier, and prompt_version must be non-empty")
        return v.strip()

    @field_validator("input_fingerprint")
    @classmethod
    def _check_fp(cls, v: str) -> str:
        return validate_sha256(v, "input_fingerprint")

    @field_validator("annotation_schema_version")
    @classmethod
    def _check_version(cls, v: str) -> str:
        validate_semver(v, "annotation_schema_version")
        major = parse_semver_major(v)
        if major not in SUPPORTED_ANNOTATION_MAJOR_VERSIONS:
            raise ValueError(
                f"Unsupported annotation_schema_version major {major}; supported: {sorted(SUPPORTED_ANNOTATION_MAJOR_VERSIONS)}"
            )
        return v

    @field_validator("created_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]

    @model_validator(mode="after")
    def _check_level_entity_alignment(self) -> AnnotationRecord:
        expected = {
            AnnotationLevel.LEVEL_1_PRODUCT: AnnotationEntityType.PRODUCT,
            AnnotationLevel.LEVEL_2_IMAGE: AnnotationEntityType.ASSET,
            AnnotationLevel.LEVEL_3_PAIR: AnnotationEntityType.PAIR,
        }
        if expected[self.annotation_level] != self.entity_type:
            raise ValueError(
                f"annotation_level {self.annotation_level.value!r} requires entity_type "
                f"{expected[self.annotation_level].value!r}, got {self.entity_type.value!r}"
            )
        return self


class ProcessingArtifactRecord(BaseModel):
    """Immutable processing artifact registered in the cache and SQLite registry."""

    model_config = ConfigDict(extra="forbid")

    artifact_id: str
    stage_name: str
    stage_version: str
    input_fingerprint: str
    artifact_checksum: str
    artifact_path: str
    artifact_type: str
    byte_size: int = Field(ge=0, default=0)
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=utc_now)

    @field_validator("artifact_id", "stage_name", "artifact_type")
    @classmethod
    def _check_id(cls, v: str) -> str:
        if not isinstance(v, str) or not _SAFE_ID_RE.fullmatch(v):
            raise ValueError(f"Invalid artifact identifier or stage/type name: {v!r}")
        return v

    @field_validator("stage_version")
    @classmethod
    def _check_stage_ver(cls, v: str) -> str:
        return validate_semver(v, "stage_version")

    @field_validator("input_fingerprint")
    @classmethod
    def _check_fp(cls, v: str) -> str:
        return validate_sha256(v, "input_fingerprint")

    @field_validator("artifact_checksum")
    @classmethod
    def _check_csum(cls, v: str) -> str:
        return validate_sha256(v, "artifact_checksum")

    @field_validator("artifact_path")
    @classmethod
    def _check_path(cls, v: str) -> str:
        return validate_portable_relative_path(v)

    @field_validator("created_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]


class TaxonomyValidationError(ValueError):
    """Raised when an annotation payload violates Annotation Taxonomy V1."""


class AnnotationTaxonomy:
    """Loaded versioned Annotation Taxonomy V1 validator."""

    def __init__(self, raw: dict[str, Any]) -> None:
        if not isinstance(raw, dict):
            raise TaxonomyValidationError("Taxonomy YAML root must be a mapping")
        self.version = validate_semver(str(raw.get("taxonomy_version", "")), "taxonomy_version")
        supported = raw.get("supported_major_versions", [])
        if not isinstance(supported, list) or not all(isinstance(v, int) for v in supported):
            raise TaxonomyValidationError("supported_major_versions must be a list of integers")
        self.supported_major_versions = frozenset(supported)
        self.levels: dict[str, Any] = raw.get("levels", {})
        expected_levels = {
            AnnotationLevel.LEVEL_1_PRODUCT.value,
            AnnotationLevel.LEVEL_2_IMAGE.value,
            AnnotationLevel.LEVEL_3_PAIR.value,
        }
        if not expected_levels.issubset(self.levels.keys()):
            missing = sorted(expected_levels - set(self.levels.keys()))
            raise TaxonomyValidationError(f"Taxonomy missing required levels: {missing}")

        self.group_count = sum(
            len(level_def.get("groups", {})) for level_def in self.levels.values()
        )
        if self.group_count != 10:
            raise TaxonomyValidationError(
                f"Taxonomy must define 10 canonical groups across 3 levels, found {self.group_count}"
            )

    def check_schema_version_compatible(self, annotation_schema_version: str) -> None:
        validate_semver(annotation_schema_version, "annotation_schema_version")
        major = parse_semver_major(annotation_schema_version)
        if major not in self.supported_major_versions:
            raise TaxonomyValidationError(
                f"Annotation schema version {annotation_schema_version!r} (major {major}) "
                f"is incompatible with taxonomy {self.version!r} (supported majors: {sorted(self.supported_major_versions)})"
            )

    def validate_annotation(self, record: AnnotationRecord) -> None:
        """Validate an AnnotationRecord's schema compatibility and payload against Taxonomy V1."""
        self.check_schema_version_compatible(record.annotation_schema_version)
        level_def = self.levels.get(record.annotation_level.value)
        if level_def is None:
            raise TaxonomyValidationError(f"Unknown annotation level: {record.annotation_level.value}")

        groups_def: dict[str, Any] = level_def.get("groups", {})
        payload = record.annotation_payload
        if not isinstance(payload, dict) or not payload:
            raise TaxonomyValidationError("annotation_payload must be a non-empty object")

        # Validate top-level payload sections: either direct group keys or explicit
        # {"management_fields": {...}, "conditioning_fields": {...}} separation.
        if set(payload.keys()).issubset({"management_fields", "conditioning_fields"}):
            group_entries: dict[str, Any] = {}
            for section in ("management_fields", "conditioning_fields"):
                section_data = payload.get(section)
                if section_data is not None:
                    if not isinstance(section_data, dict):
                        raise TaxonomyValidationError(f"{section} must be a mapping")
                    for gk, gv in section_data.items():
                        if gk in group_entries:
                            raise TaxonomyValidationError(f"Duplicate group {gk!r} across sections")
                        group_entries[gk] = gv
        else:
            group_entries = payload

        if not group_entries:
            raise TaxonomyValidationError("annotation_payload contains no taxonomy group entries")

        for group_name, group_values in group_entries.items():
            if group_name not in groups_def:
                raise TaxonomyValidationError(
                    f"Unknown group {group_name!r} for level {record.annotation_level.value!r}"
                )
            if not isinstance(group_values, dict):
                raise TaxonomyValidationError(f"Group {group_name!r} payload must be a mapping")
            self._validate_group(group_name, group_values, groups_def[group_name])

    def _validate_group(
        self, group_name: str, group_values: dict[str, Any], group_def: dict[str, Any]
    ) -> None:
        fields_def: dict[str, Any] = group_def.get("fields", {})
        visual_vocabs: dict[str, list[str]] = group_def.get("extensible_normalized_vocabularies", {})

        allowed_keys = set(fields_def.keys()) | set(visual_vocabs.keys())
        for field_name, value in group_values.items():
            if field_name not in allowed_keys:
                raise TaxonomyValidationError(
                    f"Unknown field {field_name!r} in group {group_name!r}"
                )
            if value is None:
                continue

            if field_name in visual_vocabs:
                self._validate_normalized_tags(group_name, field_name, value)
                continue

            spec = fields_def[field_name]
            if "controlled_vocabulary" in spec:
                allowed = set(spec["controlled_vocabulary"])
                if not isinstance(value, str) or value not in allowed:
                    raise TaxonomyValidationError(
                        f"Invalid value {value!r} for {group_name}.{field_name}; "
                        f"allowed: {sorted(allowed)}"
                    )
            elif "list_of_controlled_vocabulary" in spec:
                allowed = set(spec["list_of_controlled_vocabulary"])
                if not isinstance(value, list):
                    raise TaxonomyValidationError(
                        f"{group_name}.{field_name} must be a list of controlled vocabulary values"
                    )
                for item in value:
                    if not isinstance(item, str) or item not in allowed:
                        raise TaxonomyValidationError(
                            f"Invalid item {item!r} in {group_name}.{field_name}; "
                            f"allowed: {sorted(allowed)}"
                        )
            elif spec.get("extensible_normalized"):
                self._validate_normalized_scalar_or_list(group_name, field_name, value)
            elif spec.get("extensible_normalized_list"):
                self._validate_normalized_tags(group_name, field_name, value)
            elif spec.get("type") == "integer":
                if type(value) is not int:
                    raise TaxonomyValidationError(f"{group_name}.{field_name} must be an integer")
                minimum = spec.get("minimum")
                if minimum is not None and value < minimum:
                    raise TaxonomyValidationError(
                        f"{group_name}.{field_name} must be >= {minimum}, got {value}"
                    )
            elif spec.get("type") == "string":
                if not isinstance(value, str):
                    raise TaxonomyValidationError(f"{group_name}.{field_name} must be a string")

        # Additional group-level semantic checks
        if group_name == "group_05_semantic_role":
            primary = group_values.get("primary_role")
            secondaries = group_values.get("secondary_roles") or []
            if primary and primary in secondaries:
                raise TaxonomyValidationError(
                    f"primary_role {primary!r} must not be duplicated in secondary_roles"
                )
        if group_name == "group_06_creative_theme":
            primary = group_values.get("primary_theme")
            secondaries = group_values.get("secondary_themes") or []
            if primary and primary in secondaries:
                raise TaxonomyValidationError(
                    f"primary_theme {primary!r} must not be duplicated in secondary_themes"
                )

    @staticmethod
    def _validate_normalized_tags(group_name: str, field_name: str, value: Any) -> None:
        if not isinstance(value, list):
            raise TaxonomyValidationError(f"{group_name}.{field_name} must be a list of normalized tags")
        for item in value:
            if not isinstance(item, str) or not _NORMALIZED_TAG_RE.fullmatch(item):
                raise TaxonomyValidationError(
                    f"Tag {item!r} in {group_name}.{field_name} must be lowercase snake_case/kebab-case"
                )

    @staticmethod
    def _validate_normalized_scalar_or_list(group_name: str, field_name: str, value: Any) -> None:
        if isinstance(value, str):
            if not _NORMALIZED_TAG_RE.fullmatch(value):
                raise TaxonomyValidationError(
                    f"Value {value!r} in {group_name}.{field_name} must be lowercase snake_case/kebab-case"
                )
        elif isinstance(value, list):
            AnnotationTaxonomy._validate_normalized_tags(group_name, field_name, value)
        else:
            raise TaxonomyValidationError(
                f"{group_name}.{field_name} must be a normalized string or list of strings"
            )


def load_annotation_taxonomy(path: Path) -> AnnotationTaxonomy:
    """Load and validate Annotation Taxonomy YAML from disk."""
    if not path.is_file():
        raise FileNotFoundError(f"Annotation taxonomy file not found: {path}")
    with path.open("r", encoding="utf-8") as handle:
        data = yaml.safe_load(handle)
    return AnnotationTaxonomy(data)
