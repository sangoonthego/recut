"""Versioned Phase 3 preprocessing data contracts and YAML configuration loader."""

from __future__ import annotations

from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator
import yaml

from ..core.config import PACKAGE_ROOT
from ..core.schemas import ensure_utc, utc_now, validate_semver, validate_sha256

PREPROCESSING_SCHEMA_VERSION = "1.0.0"
DEFAULT_PREPROCESSING_CONFIG_PATH = PACKAGE_ROOT / "configs" / "preprocessing.yaml"

UNRESOLVED_SEMANTIC_CHECKS: tuple[str, ...] = (
    "semantic_role_verification",
    "creative_theme_verification",
    "promotional_overlay_semantic_check",
    "watermark_semantic_check",
    "product_identity_visual_verification",
    "training_rights_verification",
)


class TechnicalStatus(str, Enum):
    VALID = "VALID"
    WARNING = "WARNING"
    INVALID = "INVALID"


class ReadinessDecision(str, Enum):
    READY_FOR_ANNOTATION = "READY_FOR_ANNOTATION"
    REVIEW = "REVIEW"
    REJECT = "REJECT"
    BLOCKED = "BLOCKED"


class DuplicateCandidateType(str, Enum):
    EXACT_FILE = "EXACT_FILE"
    EXACT_DECODED_PIXEL = "EXACT_DECODED_PIXEL"
    PERCEPTUAL_NEAR_DUPLICATE = "PERCEPTUAL_NEAR_DUPLICATE"
    CROSS_SKU_CONFLICT = "CROSS_SKU_CONFLICT"
    REFERENCE_TARGET_EXACT_MATCH = "REFERENCE_TARGET_EXACT_MATCH"


class ResourceLimitsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_file_bytes: int = Field(default=52_428_800, gt=0)
    max_pixels: int = Field(default=89_478_485, gt=0)
    max_dimension: int = Field(default=16_384, gt=0)
    reject_animated: bool = True


class ResolutionPoliciesConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reference_min_short_edge: int = Field(default=512, ge=1)
    target_min_short_edge: int = Field(default=768, ge=1)
    max_aspect_ratio: float = Field(default=4.0, gt=1.0)


class PixelHashConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: str = "1.0.0"
    canonical_mode_opaque: str = "RGB"
    canonical_mode_alpha: str = "RGBA"
    apply_exif_orientation: bool = True


class PerceptualHashConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    algorithm: str = "dhash"
    hash_size: int = Field(default=8, ge=4, le=16)
    implementation_version: str = "1.0.0"
    apply_exif_orientation: bool = True

    @field_validator("algorithm")
    @classmethod
    def _check_algo(cls, v: str) -> str:
        low = v.lower()
        if low not in {"dhash", "phash"}:
            raise ValueError(f"Unsupported perceptual hash algorithm {v!r}; expected 'dhash' or 'phash'")
        return low


class DeduplicationConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    threshold_version: str = "1.0.0"
    near_duplicate_max_distance: int = Field(default=5, ge=0, le=64)
    strict_duplicate_max_distance: int = Field(default=2, ge=0, le=64)
    max_cluster_size_report: int = Field(default=50, ge=2)


class NormalizationConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile_name: str = "srgb_lossless_v1"
    profile_version: str = "1.0.0"
    target_color_space: str = "sRGB"
    alpha_strategy: str = "preserve_rgba_png"
    output_format: str = "PNG"
    reuse_compatible_original: bool = True

    @field_validator("alpha_strategy")
    @classmethod
    def _check_alpha(cls, v: str) -> str:
        if v not in {"preserve_rgba_png", "flatten_white"}:
            raise ValueError(f"Unsupported alpha_strategy: {v!r}")
        return v


class QualitySignalsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: str = "1.0.0"
    analysis_max_edge: int = Field(default=512, ge=64, le=2048)
    low_sharpness_review_threshold: float = Field(default=18.0, ge=0.0)
    dark_brightness_review_threshold: float = Field(default=22.0, ge=0.0, le=255.0)
    overexposure_fraction_review_threshold: float = Field(default=0.45, ge=0.0, le=1.0)
    underexposure_fraction_review_threshold: float = Field(default=0.45, ge=0.0, le=1.0)
    low_contrast_review_threshold: float = Field(default=12.0, ge=0.0)
    uniform_border_fraction_review_threshold: float = Field(default=0.30, ge=0.0, le=1.0)


class OcrConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool = False
    engine: str = "auto"


class ReportingConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    contact_sheet_cols: int = Field(default=4, ge=1, le=8)
    contact_sheet_rows: int = Field(default=4, ge=1, le=8)
    contact_sheet_thumb_size: int = Field(default=256, ge=64, le=512)
    max_contact_sheets_per_category: int = Field(default=5, ge=1, le=50)


class PreprocessingConfig(BaseModel):
    """Versioned Phase 3 CPU preprocessing configuration."""

    model_config = ConfigDict(extra="forbid")

    preprocessing_version: str = "1.0.0"
    schema_version: str = PREPROCESSING_SCHEMA_VERSION
    supported_formats: list[str] = Field(default_factory=lambda: ["JPEG", "PNG", "WEBP"])
    resource_limits: ResourceLimitsConfig = Field(default_factory=ResourceLimitsConfig)
    resolution_policies: ResolutionPoliciesConfig = Field(default_factory=ResolutionPoliciesConfig)
    pixel_hash: PixelHashConfig = Field(default_factory=PixelHashConfig)
    perceptual_hash: PerceptualHashConfig = Field(default_factory=PerceptualHashConfig)
    deduplication: DeduplicationConfig = Field(default_factory=DeduplicationConfig)
    normalization: NormalizationConfig = Field(default_factory=NormalizationConfig)
    quality_signals: QualitySignalsConfig = Field(default_factory=QualitySignalsConfig)
    ocr: OcrConfig = Field(default_factory=OcrConfig)
    reporting: ReportingConfig = Field(default_factory=ReportingConfig)

    @field_validator("preprocessing_version", "schema_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        return validate_semver(v)

    def stage_config_map(self) -> dict[str, dict[str, Any]]:
        """Build strictly isolated per-stage configuration dictionaries for selective cache invalidation."""
        return {
            "preprocess_inspect": {
                "supported_formats": sorted(f.upper() for f in self.supported_formats),
                "max_file_bytes": self.resource_limits.max_file_bytes,
                "max_pixels": self.resource_limits.max_pixels,
                "max_dimension": self.resource_limits.max_dimension,
                "reject_animated": self.resource_limits.reject_animated,
            },
            "preprocess_fingerprint": {
                "pixel_hash": self.pixel_hash.model_dump(mode="json"),
                "perceptual_hash": self.perceptual_hash.model_dump(mode="json"),
            },
            "preprocess_deduplicate": {
                "algorithm": self.perceptual_hash.algorithm,
                "hash_size": self.perceptual_hash.hash_size,
                "implementation_version": self.perceptual_hash.implementation_version,
                "threshold_version": self.deduplication.threshold_version,
                "near_duplicate_max_distance": self.deduplication.near_duplicate_max_distance,
                "strict_duplicate_max_distance": self.deduplication.strict_duplicate_max_distance,
                "max_cluster_size_report": self.deduplication.max_cluster_size_report,
            },
            "preprocess_quality_signals": {
                "version": self.quality_signals.version,
                "analysis_max_edge": self.quality_signals.analysis_max_edge,
                "ocr_enabled": self.ocr.enabled,
                "ocr_engine": self.ocr.engine,
            },
            "preprocess_normalize": self.normalization.model_dump(mode="json"),
            "preprocess_asset_readiness": {
                "resolution_policies": self.resolution_policies.model_dump(mode="json"),
                "quality_thresholds": {
                    "low_sharpness_review_threshold": self.quality_signals.low_sharpness_review_threshold,
                    "dark_brightness_review_threshold": self.quality_signals.dark_brightness_review_threshold,
                    "overexposure_fraction_review_threshold": self.quality_signals.overexposure_fraction_review_threshold,
                    "underexposure_fraction_review_threshold": self.quality_signals.underexposure_fraction_review_threshold,
                    "low_contrast_review_threshold": self.quality_signals.low_contrast_review_threshold,
                    "uniform_border_fraction_review_threshold": self.quality_signals.uniform_border_fraction_review_threshold,
                },
                "deduplication_threshold_version": self.deduplication.threshold_version,
                "near_duplicate_max_distance": self.deduplication.near_duplicate_max_distance,
            },
            "preprocess_pair_readiness": {
                "resolution_policies": self.resolution_policies.model_dump(mode="json"),
                "deduplication_threshold_version": self.deduplication.threshold_version,
            },
        }


def load_preprocessing_config(path: Path | str | None = None) -> PreprocessingConfig:
    chosen = Path(path) if path is not None else DEFAULT_PREPROCESSING_CONFIG_PATH
    if not chosen.is_file():
        return PreprocessingConfig()
    loaded = yaml.safe_load(chosen.read_text(encoding="utf-8"))
    if not isinstance(loaded, dict):
        return PreprocessingConfig()
    return PreprocessingConfig.model_validate(loaded)


# --- Versioned Preprocessing Artifact Contracts (Section 17) ---


class ImageInspectionRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_sha256: str
    inspection_version: str = "1.0.0"
    image_metadata: dict[str, Any]
    technical_status: TechnicalStatus
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    input_fingerprint: str

    @field_validator("content_sha256", "input_fingerprint")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v)


class ContentFingerprintRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_sha256: str
    pixel_hash_sha256: str
    pixel_hash_mode: str
    pixel_hash_version: str
    perceptual_algorithm: str
    perceptual_hash_hex: str
    perceptual_hash_size: int
    perceptual_version: str
    input_fingerprint: str

    @field_validator("content_sha256", "pixel_hash_sha256", "input_fingerprint")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v)


class DuplicateCandidateRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_hash_a: str
    content_hash_b: str
    algorithm: str
    hash_size: int
    distance: int = Field(ge=0)
    candidate_type: DuplicateCandidateType
    threshold_version: str
    relationship_scopes: list[str] = Field(default_factory=list)
    evidence: dict[str, Any] = Field(default_factory=dict)
    review_status: str = "pending"

    @field_validator("content_hash_a", "content_hash_b")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v)


class QualitySignalRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entity_id: str
    signal_name: str
    signal_value: Any
    calculation_method: str
    implementation_version: str
    input_fingerprint: str
    limitations: str

    @field_validator("input_fingerprint")
    @classmethod
    def _check_fp(cls, v: str) -> str:
        return validate_sha256(v)


class NormalizedArtifactRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content_sha256: str
    artifact_sha256: str
    normalization_profile: str
    transformation_fingerprint: str
    reused_original: bool
    transformations_applied: list[str] = Field(default_factory=list)
    artifact_path: str
    output_metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator("content_sha256", "artifact_sha256", "transformation_fingerprint")
    @classmethod
    def _check_sha(cls, v: str) -> str:
        return validate_sha256(v)


class ReadinessRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    entity_id: str
    entity_type: str  # asset | pair
    decision: ReadinessDecision
    reason_codes: list[str] = Field(default_factory=list)
    supporting_artifacts: dict[str, Any] = Field(default_factory=dict)
    relevant_configuration: dict[str, Any] = Field(default_factory=dict)
    unresolved_checks: list[str] = Field(default_factory=lambda: list(UNRESOLVED_SEMANTIC_CHECKS))
    training_approved: bool = False
    created_at: datetime = Field(default_factory=utc_now)

    @field_validator("created_at")
    @classmethod
    def _check_utc(cls, v: datetime) -> datetime:
        return ensure_utc(v)  # type: ignore[return-value]

