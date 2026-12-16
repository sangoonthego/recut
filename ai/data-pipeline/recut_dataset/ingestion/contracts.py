"""Canonical versioned contracts for the ReCut IDEP Phase 2 Unified Ingestion layer."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator

from ..core.schemas import (
    AnnotationEntityType,
    AnnotationLevel,
    AssetType,
    BatchSourceType,
    IdentityStatus,
    PairType,
    ProductCategory,
    QualityStatus,
    ReviewStatus,
    SourceProvenance,
    TrainingEligibility,
    TrainingRightsStatus,
    VerificationStatus,
    ensure_utc,
    parse_semver_major,
    utc_now,
    validate_semver,
    validate_sha256,
)

BUNDLE_SCHEMA_VERSION = "1.0.0"
SUPPORTED_BUNDLE_MAJOR_VERSIONS = frozenset({1})


class IngestionAction(str, Enum):
    NEW_CONTENT = "NEW_CONTENT"
    EXISTING_CONTENT = "EXISTING_CONTENT"
    NEW_SOURCE_RECORD = "NEW_SOURCE_RECORD"
    EXISTING_SOURCE_RECORD = "EXISTING_SOURCE_RECORD"
    METADATA_CHANGED = "METADATA_CHANGED"
    PRODUCT_CONFLICT = "PRODUCT_CONFLICT"
    PAIR_CONFLICT = "PAIR_CONFLICT"
    INVALID_RECORD = "INVALID_RECORD"
    QUARANTINED = "QUARANTINED"
    UNPAIRED = "UNPAIRED"


class IngestionState(str, Enum):
    DISCOVER = "DISCOVER"
    PLAN = "PLAN"
    VALIDATE = "VALIDATE"
    STAGE_OBJECTS = "STAGE_OBJECTS"
    COMMIT_REGISTRY = "COMMIT_REGISTRY"
    VERIFY = "VERIFY"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    BLOCKED = "BLOCKED"


class BundleManifest(BaseModel):
    """Portable versioned manifest for Colab and Manual acquisition bundles."""

    model_config = ConfigDict(extra="forbid")

    batch_id: str
    source_type: BatchSourceType
    source_namespace: str
    source_identifier: str
    schema_version: str = BUNDLE_SCHEMA_VERSION
    created_at: datetime = Field(default_factory=utc_now)
    completed_at: datetime | None = None
    expected_counts: dict[str, int] = Field(default_factory=dict)
    manifest_checksums: dict[str, str] = Field(default_factory=dict)
    provenance: dict[str, Any] = Field(default_factory=dict)
    completion_status: str = "completed"

    @field_validator("schema_version")
    @classmethod
    def _check_ver(cls, v: str) -> str:
        validate_semver(v, "schema_version")
        major = parse_semver_major(v)
        if major not in SUPPORTED_BUNDLE_MAJOR_VERSIONS:
            raise ValueError(
                f"Unsupported bundle schema_version major {major}; "
                f"supported: {sorted(SUPPORTED_BUNDLE_MAJOR_VERSIONS)}"
            )
        return v

    @field_validator("created_at", "completed_at")
    @classmethod
    def _check_utc(cls, v: datetime | None) -> datetime | None:
        return ensure_utc(v)

    @field_validator("manifest_checksums")
    @classmethod
    def _check_csums(cls, value: dict[str, str]) -> dict[str, str]:
        return {k: validate_sha256(v, f"manifest_checksums[{k}]") for k, v in value.items()}


@dataclass(frozen=True)
class StagedAssetInput:
    """Adapter-normalized logical asset candidate prior to validation and Bronze staging."""

    source_local_id: str
    source_relative_path: str
    resolved_source_path: Path | None
    declared_sha256: str | None
    declared_file_size_bytes: int | None
    declared_width: int | None
    declared_height: int | None
    declared_media_type: str
    asset_type: AssetType
    sku_local_id: str | None
    quality_status: QualityStatus
    training_rights_status: TrainingRightsStatus
    training_approved: bool
    acquired_at: datetime
    provenance: SourceProvenance
    raw_metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StagedProductInput:
    """Adapter-normalized SKU product candidate."""

    sku_local_id: str
    product_family_id: str
    category: ProductCategory
    product_subtype: str | None
    brand: str
    product_name: str
    formulation: str | None
    volume: str | None
    packaging_version: str | None
    identity_evidence: tuple[str, ...]
    verification_status: VerificationStatus
    raw_metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StagedPairInput:
    """Adapter-normalized reference-target candidate pair preserving ordered references."""

    pair_local_id: str
    sku_local_id: str
    reference_local_ids: tuple[str, ...]
    target_local_id: str
    pair_type: PairType
    identity_status: IdentityStatus
    review_status: ReviewStatus
    training_eligibility: TrainingEligibility
    raw_metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ProvisionalAnnotationInput:
    """Producer-originated metadata retained strictly as provisional annotation evidence."""

    entity_type: AnnotationEntityType
    entity_local_id: str
    annotation_level: AnnotationLevel
    annotation_payload: dict[str, Any]
    provider: str
    model_identifier: str
    model_revision: str | None
    prompt_version: str
    evidence: tuple[str, ...] = ()
    verification_status: VerificationStatus = VerificationStatus.PROVISIONAL


@dataclass(frozen=True)
class ValidationIssue:
    severity: str  # ERROR | WARNING
    code: str
    entity_type: str
    source_local_id: str | None
    message: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "severity": self.severity,
            "code": self.code,
            "entity_type": self.entity_type,
            "source_local_id": self.source_local_id,
            "message": self.message,
        }


@dataclass(frozen=True)
class DiscoveredBatch:
    """Source-agnostic batch representation produced by any SourceAdapter."""

    batch_id: str
    source_type: BatchSourceType
    source_namespace: str
    source_identifier: str
    source_root: Path
    manifest_checksum: str
    schema_version: str
    expected_counts: dict[str, int]
    assets: tuple[StagedAssetInput, ...]
    products: tuple[StagedProductInput, ...]
    pairs: tuple[StagedPairInput, ...]
    provisional_annotations: tuple[ProvisionalAnnotationInput, ...] = ()
    source_issues: tuple[ValidationIssue, ...] = ()
    source_metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ValidatedAssetMetrics:
    """Verified on-disk physical measurements for a validated asset."""

    source_local_id: str
    actual_sha256: str
    actual_file_size_bytes: int
    actual_width: int | None
    actual_height: int | None
    actual_format: str | None


@dataclass(frozen=True)
class ValidationReport:
    valid: bool
    errors: tuple[ValidationIssue, ...]
    warnings: tuple[ValidationIssue, ...]
    asset_metrics: dict[str, ValidatedAssetMetrics]
    total_unique_bytes_on_disk: int

    def to_dict(self) -> dict[str, Any]:
        return {
            "valid": self.valid,
            "error_count": len(self.errors),
            "warning_count": len(self.warnings),
            "validated_assets": len(self.asset_metrics),
            "total_unique_bytes_on_disk": self.total_unique_bytes_on_disk,
            "errors": [e.to_dict() for e in self.errors],
            "warnings": [w.to_dict() for w in self.warnings],
        }


@dataclass(frozen=True)
class ConflictDetail:
    conflict_type: str
    entity_type: str
    source_namespace: str
    source_local_id: str
    canonical_id: str | None
    detail: str
    blocking: bool
    existing_snapshot: dict[str, Any] | None = None
    incoming_snapshot: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "conflict_type": self.conflict_type,
            "entity_type": self.entity_type,
            "source_namespace": self.source_namespace,
            "source_local_id": self.source_local_id,
            "canonical_id": self.canonical_id,
            "detail": self.detail,
            "blocking": self.blocking,
            "existing_snapshot": self.existing_snapshot,
            "incoming_snapshot": self.incoming_snapshot,
        }


@dataclass(frozen=True)
class PlannedRecord:
    entity_type: str
    source_local_id: str
    canonical_id: str | None
    actions: tuple[IngestionAction, ...]
    content_sha256: str | None = None
    note: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "entity_type": self.entity_type,
            "source_local_id": self.source_local_id,
            "canonical_id": self.canonical_id,
            "actions": [a.value for a in self.actions],
            "content_sha256": self.content_sha256,
            "note": self.note,
        }


@dataclass(frozen=True)
class IngestionPlan:
    batch_id: str
    source_type: str
    source_namespace: str
    source_identifier: str
    manifest_checksum: str
    is_idempotent_replay: bool
    batch_conflict: ConflictDetail | None
    can_proceed: bool
    bytes_to_stage: int
    action_counts: dict[str, int]
    planned_records: tuple[PlannedRecord, ...]
    conflicts: tuple[ConflictDetail, ...]
    validation: ValidationReport
    canonical_id_map: dict[tuple[str, str], str] = field(default_factory=dict)

    def to_dict(self, *, include_records: bool = False) -> dict[str, Any]:
        data: dict[str, Any] = {
            "batch_id": self.batch_id,
            "source_type": self.source_type,
            "source_namespace": self.source_namespace,
            "source_identifier": self.source_identifier,
            "manifest_checksum": self.manifest_checksum,
            "is_idempotent_replay": self.is_idempotent_replay,
            "batch_conflict": self.batch_conflict.to_dict() if self.batch_conflict else None,
            "can_proceed": self.can_proceed,
            "bytes_to_stage": self.bytes_to_stage,
            "action_counts": self.action_counts,
            "conflict_count": len(self.conflicts),
            "blocking_conflict_count": sum(1 for c in self.conflicts if c.blocking),
            "conflicts": [c.to_dict() for c in self.conflicts],
            "validation": self.validation.to_dict(),
        }
        if include_records:
            data["planned_records"] = [r.to_dict() for r in self.planned_records]
        return data


@dataclass(frozen=True)
class IngestionResult:
    receipt_id: str | None
    batch_id: str
    source_type: str
    source_namespace: str
    source_identifier: str
    manifest_checksum: str
    state: IngestionState
    dry_run: bool
    idempotent_replay: bool
    duration_seconds: float
    plan_duration_seconds: float
    stage_objects_duration_seconds: float
    commit_duration_seconds: float
    counts: dict[str, int]
    action_counts: dict[str, int]
    conflicts: tuple[ConflictDetail, ...]
    validation: ValidationReport
    integrity: dict[str, Any] | None = None
    disk_preflight: dict[str, int] | None = None
    recovery_info: dict[str, Any] = field(default_factory=dict)
    receipt_path: str | None = None
    error_message: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "receipt_id": self.receipt_id,
            "batch_id": self.batch_id,
            "source_type": self.source_type,
            "source_namespace": self.source_namespace,
            "source_identifier": self.source_identifier,
            "manifest_checksum": self.manifest_checksum,
            "state": self.state.value,
            "dry_run": self.dry_run,
            "idempotent_replay": self.idempotent_replay,
            "duration_seconds": round(self.duration_seconds, 6),
            "plan_duration_seconds": round(self.plan_duration_seconds, 6),
            "stage_objects_duration_seconds": round(self.stage_objects_duration_seconds, 6),
            "commit_duration_seconds": round(self.commit_duration_seconds, 6),
            "counts": self.counts,
            "action_counts": self.action_counts,
            "conflict_count": len(self.conflicts),
            "conflicts": [c.to_dict() for c in self.conflicts],
            "validation": self.validation.to_dict(),
            "integrity": self.integrity,
            "disk_preflight": self.disk_preflight,
            "recovery_info": self.recovery_info,
            "receipt_path": self.receipt_path,
            "error_message": self.error_message,
        }

