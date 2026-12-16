"""Unified Phase 2 ingestion layer for the ReCut Incremental Dataset Engineering Pipeline."""

from .adapters import (
    AdapterError,
    CodexSnapshotAdapter,
    ColabBundleAdapter,
    ManualDatasetAdapter,
    SourceAdapter,
    compute_codex_live_vs_snapshot_delta,
)
from .contracts import (
    BUNDLE_SCHEMA_VERSION,
    BundleManifest,
    ConflictDetail,
    DiscoveredBatch,
    IngestionAction,
    IngestionPlan,
    IngestionResult,
    IngestionState,
    PlannedRecord,
    ProvisionalAnnotationInput,
    StagedAssetInput,
    StagedPairInput,
    StagedProductInput,
    ValidatedAssetMetrics,
    ValidationIssue,
    ValidationReport,
)
from .planner import IngestionPlanner
from .reconciler import IdentityReconciler, make_canonical_id
from .service import IngestionService
from .validator import IngestionValidator

__all__ = [
    "AdapterError",
    "BUNDLE_SCHEMA_VERSION",
    "BundleManifest",
    "CodexSnapshotAdapter",
    "ColabBundleAdapter",
    "ConflictDetail",
    "DiscoveredBatch",
    "IdentityReconciler",
    "IngestionAction",
    "IngestionPlan",
    "IngestionPlanner",
    "IngestionResult",
    "IngestionService",
    "IngestionState",
    "IngestionValidator",
    "ManualDatasetAdapter",
    "PlannedRecord",
    "ProvisionalAnnotationInput",
    "SourceAdapter",
    "StagedAssetInput",
    "StagedPairInput",
    "StagedProductInput",
    "ValidatedAssetMetrics",
    "ValidationIssue",
    "ValidationReport",
    "compute_codex_live_vs_snapshot_delta",
    "make_canonical_id",
]

