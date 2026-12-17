"""Phase 4 cost-aware multimodal annotation subsystem for ReCut IDEP."""

from .contracts import (
    ANNOTATION_ENGINE_SCHEMA_VERSION,
    AnnotationConfig,
    AnnotationStrategy,
    BudgetConfig,
    BudgetEstimate,
    CompiledTrainingInstruction,
    GoldLabelRecord,
    IdentityConsistency,
    ImageAnnotationPayload,
    JointPairAnnotationPayload,
    PairAnnotationPayload,
    PilotSampleRecord,
    PresenceStatus,
    ProductProfileAnnotationPayload,
    ProviderErrorKind,
    RequestLedgerStatus,
    RiskCategory,
    RiskRoutingRecord,
    SemanticDecision,
    SemanticDecisionRecord,
    SubmittedImageInput,
    load_annotation_config,
)
from .planner import AnnotationPlanner, AnnotationPlanSummary
from .prompt_compiler import TrainingInstructionCompiler
from .request_ledger import BudgetEnforcer, RequestLedger
from .risk_router import classify_pair_risk, summarize_risk_distribution
from .service import AnnotationService

__all__ = [
    "ANNOTATION_ENGINE_SCHEMA_VERSION",
    "AnnotationConfig",
    "AnnotationPlanSummary",
    "AnnotationPlanner",
    "AnnotationService",
    "AnnotationStrategy",
    "BudgetConfig",
    "BudgetEstimate",
    "BudgetEnforcer",
    "CompiledTrainingInstruction",
    "GoldLabelRecord",
    "IdentityConsistency",
    "ImageAnnotationPayload",
    "JointPairAnnotationPayload",
    "PairAnnotationPayload",
    "PilotSampleRecord",
    "PresenceStatus",
    "ProductProfileAnnotationPayload",
    "ProviderErrorKind",
    "RequestLedger",
    "RequestLedgerStatus",
    "RiskCategory",
    "RiskRoutingRecord",
    "SemanticDecision",
    "SemanticDecisionRecord",
    "SubmittedImageInput",
    "TrainingInstructionCompiler",
    "classify_pair_risk",
    "load_annotation_config",
    "summarize_risk_distribution",
]
