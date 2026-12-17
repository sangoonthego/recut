"""Annotation evaluation metrics against human-verified Gold labels (and separate producer agreement)."""

from __future__ import annotations

from collections import Counter
from typing import Any, Sequence

ABSTAIN_VALUES = frozenset({None, "", "unknown", "uncertain", "unclassified"})


def compute_classification_metrics(
    *,
    gold_values: Sequence[str],
    pred_values: Sequence[str | None],
) -> dict[str, Any]:
    """Compute accuracy, per-class precision/recall/F1, macro F1, confusion matrix, and coverage."""
    if len(gold_values) != len(pred_values):
        raise ValueError("gold_values and pred_values must have identical lengths")
    total = len(gold_values)
    if total == 0:
        return {
            "status": "NOT_MEASURED",
            "support_total": 0,
            "reason": "No matched human-verified ground-truth examples",
        }

    answered_indices = [
        i for i, p in enumerate(pred_values) if p not in ABSTAIN_VALUES
    ]
    answered = len(answered_indices)
    abstained = total - answered
    coverage = round(answered / total, 4)
    abstention_rate = round(abstained / total, 4)

    correct_all = sum(
        1 for g, p in zip(gold_values, pred_values) if p not in ABSTAIN_VALUES and str(g) == str(p)
    )
    accuracy_overall = round(correct_all / total, 4)
    accuracy_answered = round(correct_all / answered, 4) if answered > 0 else None

    classes = sorted({str(g) for g in gold_values} | {str(p) for p in pred_values if p not in ABSTAIN_VALUES})
    confusion: dict[str, dict[str, int]] = {c: {c2: 0 for c2 in [*classes, "__ABSTAIN__"]} for c in classes}
    for g, p in zip(gold_values, pred_values):
        gk = str(g)
        pk = "__ABSTAIN__" if p in ABSTAIN_VALUES else str(p)
        confusion[gk][pk] = confusion[gk].get(pk, 0) + 1

    per_class: dict[str, dict[str, Any]] = {}
    gold_classes = sorted({str(g) for g in gold_values})
    f1_scores: list[float] = []
    for cls in gold_classes:
        tp = confusion[cls].get(cls, 0)
        fp = sum(confusion[other].get(cls, 0) for other in classes if other != cls)
        fn = sum(v for pk, v in confusion[cls].items() if pk != cls)
        support = tp + fn
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        per_class[cls] = {
            "support": support,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
        }
        f1_scores.append(f1)

    macro_f1 = round(sum(f1_scores) / len(f1_scores), 4) if f1_scores else 0.0

    return {
        "status": "MEASURED",
        "support_total": total,
        "answered_count": answered,
        "abstained_count": abstained,
        "coverage": coverage,
        "abstention_rate": abstention_rate,
        "correct_count": correct_all,
        "accuracy_overall": accuracy_overall,
        "accuracy_on_answered": accuracy_answered,
        "macro_f1": macro_f1,
        "per_class": per_class,
        "confusion_matrix": confusion,
    }


def compute_multilabel_micro_f1(
    *,
    gold_sets: Sequence[set[str]],
    pred_sets: Sequence[set[str]],
) -> dict[str, Any]:
    """Compute micro precision, recall, and F1 for multi-label tasks."""
    if len(gold_sets) != len(pred_sets):
        raise ValueError("gold_sets and pred_sets must have identical lengths")
    if not gold_sets:
        return {"status": "NOT_MEASURED", "support_total": 0}
    tp = sum(len(g & p) for g, p in zip(gold_sets, pred_sets))
    fp = sum(len(p - g) for g, p in zip(gold_sets, pred_sets))
    fn = sum(len(g - p) for g, p in zip(gold_sets, pred_sets))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    micro_f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
    return {
        "status": "MEASURED",
        "support_total": len(gold_sets),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "micro_precision": round(prec, 4),
        "micro_recall": round(rec, 4),
        "micro_f1": round(micro_f1, 4),
    }


def compute_count_mae(
    *,
    gold_counts: Sequence[int],
    pred_counts: Sequence[int | None],
) -> dict[str, Any]:
    """Compute Mean Absolute Error and coverage for integer object counts."""
    if len(gold_counts) != len(pred_counts):
        raise ValueError("gold_counts and pred_counts must have identical lengths")
    total = len(gold_counts)
    if total == 0:
        return {"status": "NOT_MEASURED", "support_total": 0}
    paired = [(g, p) for g, p in zip(gold_counts, pred_counts) if p is not None]
    if not paired:
        return {
            "status": "NOT_MEASURED",
            "support_total": total,
            "answered_count": 0,
            "coverage": 0.0,
            "abstention_rate": 1.0,
        }
    abs_errors = [abs(int(g) - int(p)) for g, p in paired]
    mae = round(sum(abs_errors) / len(abs_errors), 4)
    exact = sum(1 for e in abs_errors if e == 0)
    return {
        "status": "MEASURED",
        "support_total": total,
        "answered_count": len(paired),
        "coverage": round(len(paired) / total, 4),
        "abstention_rate": round((total - len(paired)) / total, 4),
        "mae": mae,
        "exact_match_rate": round(exact / len(paired), 4),
    }


def evaluate_predictions_against_gold(
    *,
    gold_rows: Sequence[dict[str, Any]],
    predictions_by_entity: dict[tuple[str, str], dict[str, Any]],
    provider: str,
) -> dict[str, Any]:
    """Evaluate structured predictions against imported human-verified Gold labels.

    Returns `status="NOT_MEASURED"` whenever human-verified labels are unavailable;
    NEVER computes object detection mAP (no localization bounding boxes in Phase 4).
    """
    if not gold_rows:
        return {
            "status": "NOT_MEASURED",
            "provider": provider,
            "gold_label_count": 0,
            "reason": "No independently human-verified Gold labels have been imported.",
            "object_detection_map": "NOT_APPLICABLE_NO_LOCALIZATION_GROUND_TRUTH",
            "tasks": {},
        }

    cls_fields = (
        ("product", "category"),
        ("asset", "semantic_role"),
        ("asset", "creative_theme"),
        ("asset", "overlay_presence"),
        ("asset", "watermark_presence"),
        ("asset", "product_state"),
        ("pair", "same_sku_verified"),
        ("pair", "identity_consistency"),
    )

    tasks: dict[str, Any] = {}
    for etype, field in cls_fields:
        g_vals: list[str] = []
        p_vals: list[str | None] = []
        for gr in gold_rows:
            if gr["entity_type"] != etype:
                continue
            labels = gr["labels"]
            if field not in labels or labels[field] is None:
                continue
            pred = predictions_by_entity.get((etype, gr["entity_id"]), {})
            g_vals.append(str(labels[field]).lower() if isinstance(labels[field], bool) else str(labels[field]))
            raw_p = pred.get(field)
            p_vals.append(str(raw_p).lower() if isinstance(raw_p, bool) else (None if raw_p is None else str(raw_p)))
        if g_vals:
            tasks[f"{etype}.{field}"] = compute_classification_metrics(
                gold_values=g_vals, pred_values=p_vals
            )

    # Object count MAE
    g_cnt: list[int] = []
    p_cnt: list[int | None] = []
    for gr in gold_rows:
        if gr["entity_type"] != "asset":
            continue
        if gr["labels"].get("product_count") is None:
            continue
        pred = predictions_by_entity.get(("asset", gr["entity_id"]), {})
        g_cnt.append(int(gr["labels"]["product_count"]))
        raw_p = pred.get("product_count")
        p_cnt.append(None if raw_p is None else int(raw_p))
    if g_cnt:
        tasks["asset.product_count_mae"] = compute_count_mae(
            gold_counts=g_cnt, pred_counts=p_cnt
        )

    measured_any = any(t.get("status") == "MEASURED" for t in tasks.values())
    return {
        "status": "MEASURED" if measured_any else "NOT_MEASURED",
        "provider": provider,
        "gold_label_count": len(gold_rows),
        "entity_type_support": dict(sorted(Counter(r["entity_type"] for r in gold_rows).items())),
        "object_detection_map": "NOT_APPLICABLE_NO_LOCALIZATION_GROUND_TRUTH",
        "tasks": tasks,
    }


def compute_producer_vlm_agreement(
    *,
    producer_by_asset: dict[str, dict[str, Any]],
    vlm_by_asset: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    """Report producer-metadata vs. VLM agreement separately from human ground truth."""
    common = sorted(set(producer_by_asset.keys()) & set(vlm_by_asset.keys()))
    if not common:
        return {"status": "NOT_MEASURED", "matched_assets": 0}

    role_agree = 0
    role_total = 0
    theme_agree = 0
    theme_total = 0
    for aid in common:
        pr = producer_by_asset[aid]
        vr = vlm_by_asset[aid]
        if pr.get("semantic_role") and vr.get("semantic_role"):
            role_total += 1
            if pr["semantic_role"] == vr["semantic_role"]:
                role_agree += 1
        if pr.get("creative_theme") and vr.get("creative_theme"):
            theme_total += 1
            if pr["creative_theme"] == vr["creative_theme"]:
                theme_agree += 1

    return {
        "status": "MEASURED_AGREEMENT_NOT_GROUND_TRUTH",
        "note": "Agreement with provisional producer metadata is NOT semantic ground-truth accuracy.",
        "matched_assets": len(common),
        "semantic_role_agreement": {
            "numerator": role_agree,
            "denominator": role_total,
            "rate": round(role_agree / role_total, 4) if role_total else None,
        },
        "creative_theme_agreement": {
            "numerator": theme_agree,
            "denominator": theme_total,
            "rate": round(theme_agree / theme_total, 4) if theme_total else None,
        },
    }
