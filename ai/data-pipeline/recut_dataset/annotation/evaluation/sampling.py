"""Deterministic stratified pilot sampling and paginated visual pilot review sheets."""

from __future__ import annotations

from collections import Counter
from pathlib import Path
import random
from typing import Any, Sequence

from PIL import Image, ImageDraw, ImageOps

from ..contracts import PilotSampleRecord, PilotSamplingConfig, RiskRoutingRecord


def select_stratified_pilot(
    records: Sequence[RiskRoutingRecord],
    *,
    config: PilotSamplingConfig | None = None,
) -> tuple[list[PilotSampleRecord], dict[str, Any]]:
    """Deterministically select a stratified, non-overlapping pilot subset of candidate pairs.

    Maximizes coverage of semantic roles, creative themes, categories (serum + moisturizer
    + sunscreen), and multi-reference pairs within each stratum quota using seeded greedy
    selection.
    """
    cfg = config or PilotSamplingConfig()
    eligible = [r for r in records if r.pilot_stratum != "BLOCKED"]
    eligible_sorted = sorted(eligible, key=lambda r: r.pair_id)

    by_stratum: dict[str, list[RiskRoutingRecord]] = {}
    for rec in eligible_sorted:
        by_stratum.setdefault(rec.pilot_stratum, []).append(rec)

    rng = random.Random(cfg.seed)
    for bucket in by_stratum.values():
        rng.shuffle(bucket)

    selected: list[tuple[RiskRoutingRecord, str]] = []
    selected_ids: set[str] = set()
    role_counts: Counter[str] = Counter()
    theme_counts: Counter[str] = Counter()
    cat_counts: Counter[str] = Counter()
    multi_ref_count = 0

    def _coverage_score(rec: RiskRoutingRecord) -> tuple[int, int, int, int, str]:
        # Higher priority for unseen roles, themes, supporting categories, and multi-ref pairs
        role_bonus = 3 if role_counts[rec.producer_target_role] == 0 else (1 if role_counts[rec.producer_target_role] < 3 else 0)
        theme_bonus = 3 if theme_counts[rec.producer_target_theme] == 0 else (1 if theme_counts[rec.producer_target_theme] < 2 else 0)
        cat_bonus = 2 if cat_counts[rec.producer_category] == 0 else (1 if rec.producer_category != "serum" and cat_counts[rec.producer_category] < 4 else 0)
        mref_bonus = 2 if len(rec.reference_asset_ids) >= 2 and multi_ref_count < 8 else 0
        return (role_bonus + theme_bonus + cat_bonus + mref_bonus, role_bonus, theme_bonus, mref_bonus, rec.pair_id)

    # First pass: fulfill stratum quotas in deterministic stratum order
    for stratum in ("READY", "REFERENCE_ONLY_REVIEW", "TARGET_ONLY_REVIEW", "MULTI_RISK"):
        quota = int(cfg.strata_targets.get(stratum, 0))
        if quota <= 0:
            continue
        pool = [r for r in by_stratum.get(stratum, []) if r.pair_id not in selected_ids]
        picked = 0
        while picked < quota and pool and len(selected) < cfg.pilot_count:
            best = max(pool, key=_coverage_score)
            pool.remove(best)
            selected_ids.add(best.pair_id)
            reason = (
                f"stratum={stratum};risk={best.risk_category.value};"
                f"role={best.producer_target_role};theme={best.producer_target_theme};"
                f"cat={best.producer_category};refs={len(best.reference_asset_ids)}"
            )
            selected.append((best, reason))
            role_counts[best.producer_target_role] += 1
            theme_counts[best.producer_target_theme] += 1
            cat_counts[best.producer_category] += 1
            if len(best.reference_asset_ids) >= 2:
                multi_ref_count += 1
            picked += 1

    # Second pass: if any stratum had fewer pairs than quota, top up cleanly from remaining eligible
    if len(selected) < min(cfg.pilot_count, len(eligible_sorted)):
        remaining = [r for r in eligible_sorted if r.pair_id not in selected_ids]
        rng.shuffle(remaining)
        while len(selected) < min(cfg.pilot_count, len(eligible_sorted)) and remaining:
            best = max(remaining, key=_coverage_score)
            remaining.remove(best)
            selected_ids.add(best.pair_id)
            reason = f"backfill_stratum={best.pilot_stratum};risk={best.risk_category.value}"
            selected.append((best, reason))
            role_counts[best.producer_target_role] += 1
            theme_counts[best.producer_target_theme] += 1
            cat_counts[best.producer_category] += 1
            if len(best.reference_asset_ids) >= 2:
                multi_ref_count += 1

    pilot_records = [
        PilotSampleRecord(
            pilot_rank=idx,
            pair_id=rec.pair_id,
            sku_id=rec.sku_id,
            reference_asset_ids=list(rec.reference_asset_ids),
            target_asset_id=rec.target_asset_id,
            reference_count=len(rec.reference_asset_ids),
            pilot_stratum=rec.pilot_stratum,
            risk_category=rec.risk_category,
            selection_reason=reason,
            producer_category=rec.producer_category,
            producer_target_role=rec.producer_target_role,
            producer_target_theme=rec.producer_target_theme,
            targeted_semantic_checks=list(rec.targeted_semantic_checks),
            training_approved=False,
        )
        for idx, (rec, reason) in enumerate(selected, start=1)
    ]

    summary = {
        "seed": cfg.seed,
        "requested_pilot_count": cfg.pilot_count,
        "selected_pilot_count": len(pilot_records),
        "strata_targets": dict(cfg.strata_targets),
        "actual_strata_counts": dict(sorted(Counter(r.pilot_stratum for r in pilot_records).items())),
        "risk_category_counts": dict(sorted(Counter(r.risk_category.value for r in pilot_records).items())),
        "category_counts": dict(sorted(Counter(r.producer_category for r in pilot_records).items())),
        "role_counts": dict(sorted(Counter(r.producer_target_role for r in pilot_records).items())),
        "theme_counts": dict(sorted(Counter(r.producer_target_theme for r in pilot_records).items())),
        "reference_count_distribution": dict(
            sorted(Counter(str(r.reference_count) for r in pilot_records).items())
        ),
        "multi_reference_pair_count": sum(1 for r in pilot_records if r.reference_count >= 2),
        "unique_sku_count": len({r.sku_id for r in pilot_records}),
        "selected_pair_ids": [r.pair_id for r in pilot_records],
    }
    return pilot_records, summary


def render_pilot_contact_sheets(
    *,
    pilot_records: Sequence[PilotSampleRecord],
    image_path_by_asset: dict[str, Path],
    output_dir: Path,
    storage_root: Path,
    pairs_per_page: int = 6,
) -> list[str]:
    """Render paginated JPEG visual review sheets showing [Ref(s) -> Target] for each pilot pair."""
    output_dir.mkdir(parents=True, exist_ok=True)
    if not pilot_records:
        return []

    thumb = 180
    row_h = thumb + 48
    sheet_w = 1200
    written: list[str] = []

    for page_idx in range(0, len(pilot_records), pairs_per_page):
        chunk = pilot_records[page_idx : page_idx + pairs_per_page]
        page_num = (page_idx // pairs_per_page) + 1
        sheet_h = 44 + len(chunk) * row_h
        canvas = Image.new("RGB", (sheet_w, sheet_h), (248, 249, 250))
        draw = ImageDraw.Draw(canvas)
        draw.text(
            (16, 12),
            f"Phase 4 Pilot Review Sheet — Page {page_num} ({len(chunk)} pairs; NOT training-approved)",
            fill=(20, 20, 20),
        )

        for row_i, rec in enumerate(chunk):
            y0 = 40 + row_i * row_h
            draw.rectangle([(8, y0), (sheet_w - 8, y0 + row_h - 8)], outline=(210, 214, 220), fill=(255, 255, 255))
            header = (
                f"#{rec.pilot_rank:02d} {rec.pair_id[-20:]} | {rec.pilot_stratum} | {rec.risk_category.value} | "
                f"{rec.producer_category} | {rec.producer_target_role}/{rec.producer_target_theme} | refs={rec.reference_count}"
            )
            draw.text((16, y0 + 6), header, fill=(30, 30, 30))

            x = 16
            for r_i, rid in enumerate(rec.reference_asset_ids[:3], start=1):
                p = image_path_by_asset.get(rid)
                _paste_thumb(canvas, draw, p, x, y0 + 26, thumb, f"REF {r_i}")
                x += thumb + 14

            # Target placed cleanly on the right
            tp = image_path_by_asset.get(rec.target_asset_id)
            _paste_thumb(canvas, draw, tp, sheet_w - thumb - 20, y0 + 26, thumb, "TARGET")

        out_path = output_dir / f"pilot_page_{page_num:02d}.jpg"
        canvas.save(out_path, format="JPEG", quality=88, optimize=True)
        written.append(out_path.relative_to(storage_root).as_posix())
    return written


def render_blind_gold_review_sheets(
    *,
    pilot_rows: Sequence[dict[str, Any]],
    image_path_by_asset: dict[str, Path],
    output_dir: Path,
    storage_root: Path,
    pairs_per_page: int = 6,
) -> list[str]:
    """Render blind human-annotation contact sheets exposing ONLY Ref(s), Target, and IDs.

    Excludes ALL producer metadata and VLM predictions to avoid reviewer anchoring bias.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    if not pilot_rows:
        return []

    thumb = 180
    row_h = thumb + 48
    sheet_w = 1200
    written: list[str] = []

    for page_idx in range(0, len(pilot_rows), pairs_per_page):
        chunk = pilot_rows[page_idx : page_idx + pairs_per_page]
        page_num = (page_idx // pairs_per_page) + 1
        sheet_h = 44 + len(chunk) * row_h
        canvas = Image.new("RGB", (sheet_w, sheet_h), (248, 249, 250))
        draw = ImageDraw.Draw(canvas)
        draw.text(
            (16, 12),
            f"BLIND Human Gold Annotation Sheet — Page {page_num} ({len(chunk)} pairs; zero model/producer labels)",
            fill=(20, 20, 20),
        )

        for row_i, rec in enumerate(chunk):
            y0 = 40 + row_i * row_h
            draw.rectangle([(8, y0), (sheet_w - 8, y0 + row_h - 8)], outline=(210, 214, 220), fill=(255, 255, 255))
            header = (
                f"#{int(rec['pilot_rank']):02d} pair={str(rec['pair_id'])[-24:]} | "
                f"sku={str(rec['sku_id'])} | refs={len(rec['reference_asset_ids'])}"
            )
            draw.text((16, y0 + 6), header, fill=(30, 30, 30))

            x = 16
            for r_i, rid in enumerate(list(rec["reference_asset_ids"])[:3], start=1):
                p = image_path_by_asset.get(str(rid))
                _paste_thumb(canvas, draw, p, x, y0 + 26, thumb, f"REF {r_i}")
                x += thumb + 14

            tp = image_path_by_asset.get(str(rec["target_asset_id"]))
            _paste_thumb(canvas, draw, tp, sheet_w - thumb - 20, y0 + 26, thumb, "TARGET")

        out_path = output_dir / f"blind_gold_page_{page_num:02d}.jpg"
        canvas.save(out_path, format="JPEG", quality=88, optimize=True)
        written.append(out_path.relative_to(storage_root).as_posix())
    return written


def _paste_thumb(
    canvas: Image.Image,
    draw: ImageDraw.ImageDraw,
    path: Path | None,
    x: int,
    y: int,
    size: int,
    label: str,
) -> None:
    if path is not None and path.is_file():
        try:
            with Image.open(path) as img:
                img = ImageOps.exif_transpose(img).convert("RGB")
                img.thumbnail((size, size), Image.Resampling.LANCZOS)
                box = Image.new("RGB", (size, size), (240, 240, 240))
                ox = (size - img.width) // 2
                oy = (size - img.height) // 2
                box.paste(img, (ox, oy))
                canvas.paste(box, (x, y))
        except Exception:
            draw.rectangle([(x, y), (x + size, y + size)], fill=(235, 220, 220))
    else:
        draw.rectangle([(x, y), (x + size, y + size)], fill=(235, 235, 235))
    draw.rectangle([(x, y), (x + 62, y + 16)], fill=(25, 25, 25))
    draw.text((x + 4, y + 2), label, fill=(255, 255, 255))
