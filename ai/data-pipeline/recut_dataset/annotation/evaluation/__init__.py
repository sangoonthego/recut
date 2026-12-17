"""Pilot sampling, human Gold-label import, and semantic evaluation metrics."""

from .gold_labels import (
    GoldLabelImportError,
    export_gold_label_template,
    export_pilot_gold_review_template_jsonl,
    import_gold_labels_jsonl,
)
from .metrics import (
    compute_classification_metrics,
    compute_count_mae,
    compute_multilabel_micro_f1,
    compute_producer_vlm_agreement,
    evaluate_predictions_against_gold,
)
from .sampling import (
    render_blind_gold_review_sheets,
    render_pilot_contact_sheets,
    select_stratified_pilot,
)

__all__ = [
    "GoldLabelImportError",
    "compute_classification_metrics",
    "compute_count_mae",
    "compute_multilabel_micro_f1",
    "compute_producer_vlm_agreement",
    "evaluate_predictions_against_gold",
    "export_gold_label_template",
    "export_pilot_gold_review_template_jsonl",
    "import_gold_labels_jsonl",
    "render_blind_gold_review_sheets",
    "render_pilot_contact_sheets",
    "select_stratified_pilot",
]
