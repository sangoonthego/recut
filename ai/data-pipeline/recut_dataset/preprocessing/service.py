"""Phase 3 CPU preprocessing coordinator: planning, execution, Silver publication, and contact sheets."""

from __future__ import annotations

import collections
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import time
from typing import Any, Sequence

from PIL import Image, ImageDraw, ImageOps
import psutil

from ..core.cache import ArtifactCache, atomic_write_bytes, atomic_write_json
from ..core.config import PipelineConfig
from ..core.pipeline import ExecutionPlan, ExecutionReport, PipelineRunner
from ..core.registry import ProcessingRegistry
from ..storage.object_store import BronzeObjectStore
from .contracts import (
    PreprocessingConfig,
    ReadinessDecision,
    UNRESOLVED_SEMANTIC_CHECKS,
    load_preprocessing_config,
)
from .stages import (
    AssetReadinessStage,
    DuplicateDiscoveryStage,
    ImageFingerprintStage,
    ImageInspectStage,
    ImageNormalizeStage,
    PairReadinessStage,
    QualitySignalsStage,
    load_batch_content_rows,
)


class PreprocessingError(RuntimeError):
    """Raised when batch resolution, Bronze preflight, or report-only lookup fails."""


def _write_jsonl_atomic(path: Path, rows: Sequence[dict[str, Any]]) -> None:
    lines = [json.dumps(row, sort_keys=True, ensure_ascii=True) for row in rows]
    payload = ("\n".join(lines) + ("\n" if lines else "")).encode("utf-8")
    atomic_write_bytes(path, payload)


def _render_contact_sheet(
    items: Sequence[tuple[Path, str]],
    output_path: Path,
    *,
    cols: int = 4,
    rows: int = 4,
    thumb_size: int = 256,
) -> Path:
    """Render a paginated JPEG review contact sheet with captions."""
    cell_w = thumb_size + 16
    cell_h = thumb_size + 44
    canvas = Image.new("RGB", (cols * cell_w, rows * cell_h), (245, 245, 245))
    draw = ImageDraw.Draw(canvas)

    for idx, (img_path, caption) in enumerate(items[: cols * rows]):
        r, c = divmod(idx, cols)
        x0 = c * cell_w + 8
        y0 = r * cell_h + 8
        try:
            with Image.open(img_path) as im:
                im.load()
                im = ImageOps.exif_transpose(im)
                if "A" in im.getbands() or (im.mode == "P" and "transparency" in im.info):
                    rgba = im.convert("RGBA")
                    bg = Image.new("RGB", rgba.size, (255, 255, 255))
                    bg.paste(rgba, mask=rgba.getchannel("A"))
                    rgb = bg
                else:
                    rgb = im.convert("RGB")
                rgb.thumbnail((thumb_size, thumb_size), Image.Resampling.LANCZOS)
                paste_x = x0 + (thumb_size - rgb.width) // 2
                paste_y = y0 + (thumb_size - rgb.height) // 2
                canvas.paste(rgb, (paste_x, paste_y))
        except Exception:
            draw.rectangle([x0, y0, x0 + thumb_size, y0 + thumb_size], fill=(220, 180, 180))
        draw.rectangle([x0, y0, x0 + thumb_size, y0 + thumb_size], outline=(180, 180, 180))
        draw.text((x0 + 2, y0 + thumb_size + 4), caption[:38], fill=(30, 30, 30))
        if len(caption) > 38:
            draw.text((x0 + 2, y0 + thumb_size + 18), caption[38:76], fill=(80, 80, 80))

    import io

    buf = io.BytesIO()
    canvas.save(buf, format="JPEG", quality=85)
    atomic_write_bytes(output_path, buf.getvalue())
    return output_path


class PreprocessingService:
    """Coordinate Phase 3 CPU preprocessing stages, Silver manifest publication, and reporting."""

    def __init__(
        self,
        pipeline_config: PipelineConfig,
        registry: ProcessingRegistry,
        cache: ArtifactCache,
        preprocessing_config: PreprocessingConfig | None = None,
    ) -> None:
        self.pipeline_config = pipeline_config
        self.registry = registry
        self.cache = cache
        self.prep_config = preprocessing_config or load_preprocessing_config()
        self.storage_root = pipeline_config.resolve_storage_root()
        self.object_store = BronzeObjectStore(self.storage_root)

    def resolve_batch_ids(
        self,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
    ) -> list[str]:
        """Resolve explicitly requested snapshot or batch IDs and verify completed ingestion."""
        if batch_ids:
            targets = list(dict.fromkeys(batch_ids))
        elif snapshot_id:
            targets = [f"codex_snapshot_{snapshot_id}"]
        else:
            raise PreprocessingError("Either --snapshot or --batch-id must be explicitly provided")

        for bid in targets:
            row = self.registry.get_batch(bid)
            if row is None:
                raise PreprocessingError(f"Requested batch {bid!r} is not registered in SQLite registry")
            if str(row["ingestion_status"]) != "completed":
                raise PreprocessingError(
                    f"Requested batch {bid!r} has status {row['ingestion_status']!r}; only completed batches may be preprocessed"
                )
        return targets

    def _effective_pipeline_config(self) -> PipelineConfig:
        """Return a PipelineConfig carrying isolated Phase 3 stage configs."""
        dumped = self.pipeline_config.model_dump(mode="json")
        dumped["stages"] = {
            **dumped.get("stages", {}),
            **self.prep_config.stage_config_map(),
        }
        cfg = PipelineConfig.model_validate(dumped)
        cfg.config_source = self.pipeline_config.config_source
        cfg.base_dir = self.pipeline_config.base_dir
        return cfg

    def _build_runner(self, batch_ids: Sequence[str]) -> PipelineRunner:
        eff_cfg = self._effective_pipeline_config()
        scope_id = "corpus:" + "+".join(sorted(batch_ids))
        stages = [
            ImageInspectStage(batch_ids),
            ImageFingerprintStage(batch_ids),
            DuplicateDiscoveryStage(batch_ids, scope_id=scope_id),
            QualitySignalsStage(batch_ids),
            ImageNormalizeStage(batch_ids),
            AssetReadinessStage(batch_ids, dedup_scope_id=scope_id),
            PairReadinessStage(batch_ids),
        ]
        return PipelineRunner(eff_cfg, self.registry, self.cache, stages=stages)

    def verify_bronze_inputs(self, batch_ids: Sequence[str]) -> dict[str, Any]:
        rows = load_batch_content_rows(self.registry, batch_ids)
        missing = 0
        corrupt = 0
        total_bytes = 0
        for row in rows:
            sha = str(row["content_sha256"])
            ok, reason = self.object_store.verify_object(sha)
            if not ok:
                if reason == "missing_file":
                    missing += 1
                else:
                    corrupt += 1
            else:
                total_bytes += int(row["file_size_bytes"])
        return {
            "unique_content_objects": len(rows),
            "verified_ok": len(rows) - missing - corrupt,
            "missing": missing,
            "corrupt": corrupt,
            "total_bronze_bytes": total_bytes,
        }

    def plan(
        self,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
    ) -> dict[str, Any]:
        """Strictly read-only preprocessing execution plan."""
        targets = self.resolve_batch_ids(snapshot_id=snapshot_id, batch_ids=batch_ids)
        runner = self._build_runner(targets)
        plan: ExecutionPlan = runner.plan()
        stage_counts: dict[str, dict[str, int]] = {}
        for t in plan.tasks:
            st = stage_counts.setdefault(t.stage_name, {"EXECUTE": 0, "SKIP_CACHED": 0, "BLOCKED": 0})
            st[t.action] = st.get(t.action, 0) + 1
        return {
            "batch_ids": targets,
            "snapshot_id": snapshot_id,
            "preprocessing_version": self.prep_config.preprocessing_version,
            "stage_order": list(plan.stage_order),
            "summary": {
                "total_tasks": len(plan.tasks),
                "execute": plan.execute_count,
                "skip_cached": plan.skip_cached_count,
                "blocked": plan.blocked_count,
            },
            "stage_plan_counts": stage_counts,
        }

    def run(
        self,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
        publish_reports: bool = True,
        generate_contact_sheets: bool = True,
        verify_bronze_preflight: bool = True,
    ) -> dict[str, Any]:
        """Execute Phase 3 DAG stages incrementally and publish Silver manifests & reports."""
        # Ensure schema migrated cleanly to v3 (auto-backups v2 -> v3)
        self.registry.initialize(backup_on_upgrade=True)
        targets = self.resolve_batch_ids(snapshot_id=snapshot_id, batch_ids=batch_ids)

        bronze_check = self.verify_bronze_inputs(targets) if verify_bronze_preflight else None
        if bronze_check and (bronze_check["missing"] > 0 or bronze_check["corrupt"] > 0):
            raise PreprocessingError(f"Bronze input preflight failed: {bronze_check}")

        proc = psutil.Process(os.getpid())
        cpu_start = proc.cpu_times()
        rss_start = proc.memory_info().rss
        t0 = time.perf_counter()

        runner = self._build_runner(targets)
        report: ExecutionReport = runner.run(persist_report=True)

        run_duration = time.perf_counter() - t0
        cpu_end = proc.cpu_times()
        rss_end = proc.memory_info().rss

        t_pub0 = time.perf_counter()
        published: dict[str, Any] = {}
        if publish_reports:
            published = self.publish_silver_outputs(
                batch_ids=targets,
                snapshot_id=snapshot_id,
                execution_report=report,
                generate_contact_sheets=generate_contact_sheets,
            )
        pub_duration = time.perf_counter() - t_pub0

        integrity = self.registry.verify_integrity()
        return {
            "batch_ids": targets,
            "snapshot_id": snapshot_id,
            "run_id": report.run_id,
            "status": report.status,
            "preprocessing_version": self.prep_config.preprocessing_version,
            "bronze_preflight": bronze_check,
            "execution_summary": {
                "total_tasks": report.total_task_count,
                "executed_task_count": report.executed_task_count,
                "cache_hit_count": report.cache_hit_count,
                "cache_miss_count": report.cache_miss_count,
                "cache_hit_rate": report.cache_hit_rate,
                "failed_task_count": report.failed_task_count,
                "blocked_task_count": report.blocked_task_count,
                "pipeline_duration_seconds": round(run_duration, 6),
                "silver_publication_duration_seconds": round(pub_duration, 6),
                "stage_summaries": report.stage_summaries,
                "recovery_info": report.recovery_info,
            },
            "resource_usage": {
                "cpu_user_seconds": round(cpu_end.user - cpu_start.user, 4),
                "cpu_system_seconds": round(cpu_end.system - cpu_start.system, 4),
                "rss_start_mib": round(rss_start / (1024**2), 2),
                "rss_end_mib": round(rss_end / (1024**2), 2),
            },
            "integrity": integrity,
            "silver_summary": published,
        }

    def report_only(
        self,
        *,
        snapshot_id: str | None = None,
        batch_ids: Sequence[str] | None = None,
        generate_contact_sheets: bool = True,
    ) -> dict[str, Any]:
        """Publish Silver manifests and reports purely from existing cached artifacts (no stage execution)."""
        targets = self.resolve_batch_ids(snapshot_id=snapshot_id, batch_ids=batch_ids)
        runner = self._build_runner(targets)
        plan = runner.plan()
        if plan.execute_count > 0 or plan.blocked_count > 0:
            raise PreprocessingError(
                f"--report-only requires all cached preprocessing artifacts to be valid "
                f"(pending execute={plan.execute_count}, blocked={plan.blocked_count})"
            )
        published = self.publish_silver_outputs(
            batch_ids=targets,
            snapshot_id=snapshot_id,
            execution_report=None,
            generate_contact_sheets=generate_contact_sheets,
        )
        return {
            "batch_ids": targets,
            "snapshot_id": snapshot_id,
            "mode": "report_only",
            "status": "OK",
            "cached_tasks_verified": plan.skip_cached_count,
            "silver_summary": published,
        }

    def _collect_cached_stage_docs(
        self,
        runner: PipelineRunner,
        stage_name: str,
        artifact_type: str,
        plan: ExecutionPlan,
    ) -> dict[str, tuple[str, dict[str, Any]]]:
        """Read cached JSON documents for all SKIP_CACHED tasks of `stage_name`."""
        result: dict[str, tuple[str, dict[str, Any]]] = {}
        stage = runner.stages[stage_name]
        st_cfg = runner.config.get_stage_config(stage_name)
        st_ver = stage.effective_version(st_cfg)
        for task in plan.tasks:
            if task.stage_name != stage_name or not task.input_fingerprint:
                continue
            lookup = self.cache.lookup(
                stage_name=stage_name,
                input_fingerprint=task.input_fingerprint,
                stage_version=st_ver,
                record_invalidation=False,
            )
            if not lookup.hit:
                continue
            art = next((a for a in lookup.artifacts if a.artifact_type == artifact_type), None)
            if art is None:
                continue
            doc = json.loads(self.cache.resolve_artifact_path(art.artifact_path).read_text(encoding="utf-8"))
            result[task.entity_id] = (art.artifact_path, doc)
        return result

    def publish_silver_outputs(
        self,
        *,
        batch_ids: Sequence[str],
        snapshot_id: str | None,
        execution_report: ExecutionReport | None,
        generate_contact_sheets: bool = True,
    ) -> dict[str, Any]:
        """Emit all reproducible Silver manifests, JSON/JSONL reports, and review contact sheets."""
        silver_root = self.storage_root / "silver"
        reports_root = self.storage_root / "reports"
        for sub in ("images", "image_metadata", "quality_signals", "duplicate_candidates", "pair_readiness", "manifests", "manifests/contact_sheets"):
            (silver_root / sub).mkdir(parents=True, exist_ok=True)
        reports_root.mkdir(parents=True, exist_ok=True)

        runner = self._build_runner(batch_ids)
        plan = runner.plan()

        inspections = self._collect_cached_stage_docs(runner, "preprocess_inspect", "image_inspection", plan)
        fingerprints = self._collect_cached_stage_docs(runner, "preprocess_fingerprint", "content_fingerprint", plan)
        dedups = self._collect_cached_stage_docs(runner, "preprocess_deduplicate", "duplicate_candidates", plan)
        q_signals = self._collect_cached_stage_docs(runner, "preprocess_quality_signals", "quality_signals", plan)
        normalizations = self._collect_cached_stage_docs(runner, "preprocess_normalize", "normalization_manifest", plan)
        asset_readiness = self._collect_cached_stage_docs(runner, "preprocess_asset_readiness", "asset_readiness", plan)
        pair_readiness = self._collect_cached_stage_docs(runner, "preprocess_pair_readiness", "pair_readiness", plan)

        # 1. Image statistics summary
        formats = collections.Counter()
        modes = collections.Counter()
        tech_statuses = collections.Counter()
        exif_orients = collections.Counter()
        icc_profiles = collections.Counter()
        has_alpha_cnt = 0
        non_opaque_alpha_cnt = 0
        short_edges: list[int] = []
        bronze_bytes_total = 0

        for sha, (_, doc) in inspections.items():
            tech_statuses[doc["technical_status"]] += 1
            meta = doc.get("image_metadata") or {}
            if meta.get("actual_format"):
                formats[meta["actual_format"]] += 1
            if meta.get("color_mode"):
                modes[meta["color_mode"]] += 1
            if meta.get("exif_orientation") is not None:
                exif_orients[str(meta["exif_orientation"])] += 1
            if meta.get("has_icc_profile"):
                icc_profiles[str(meta.get("icc_profile_description") or "UNKNOWN")] += 1
            if meta.get("has_alpha"):
                has_alpha_cnt += 1
            if meta.get("has_non_opaque_alpha"):
                non_opaque_alpha_cnt += 1
            if meta.get("short_edge"):
                short_edges.append(int(meta["short_edge"]))
            bronze_bytes_total += int(meta.get("file_size_bytes") or 0)

        # Normalization metrics
        reused_original_cnt = 0
        normalized_created_cnt = 0
        normalized_bytes_total = 0
        transform_counts = collections.Counter()
        for sha, (_, ndoc) in normalizations.items():
            if ndoc.get("reused_original"):
                reused_original_cnt += 1
            elif ndoc.get("status") == "OK":
                normalized_created_cnt += 1
                normalized_bytes_total += int((ndoc.get("output_metadata") or {}).get("byte_size") or 0)
                for tr in ndoc.get("transformations_applied", []):
                    transform_counts[tr.split(":")[0]] += 1

        # Pixel & perceptual fingerprint stats
        unique_pixel_hashes = {
            doc["pixel_hash_sha256"]
            for _, doc in fingerprints.values()
            if doc.get("pixel_hash_sha256")
        }
        unique_phashes = {
            doc["perceptual_hash_hex"]
            for _, doc in fingerprints.values()
            if doc.get("perceptual_hash_hex")
        }

        image_stats = {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "batch_ids": list(batch_ids),
            "snapshot_id": snapshot_id,
            "inspected_content_count": len(inspections),
            "technical_status_counts": dict(tech_statuses),
            "format_counts": dict(formats),
            "color_mode_counts": dict(modes),
            "exif_orientation_counts": dict(exif_orients),
            "icc_profile_counts": dict(icc_profiles),
            "alpha_channel_count": has_alpha_cnt,
            "non_opaque_alpha_count": non_opaque_alpha_cnt,
            "short_edge_min": min(short_edges) if short_edges else 0,
            "short_edge_max": max(short_edges) if short_edges else 0,
            "fingerprints": {
                "computed_count": len(fingerprints),
                "unique_decoded_pixel_hashes": len(unique_pixel_hashes),
                "decoded_pixel_collisions": len(fingerprints) - len(unique_pixel_hashes),
                "unique_perceptual_hashes": len(unique_phashes),
                "algorithm": self.prep_config.perceptual_hash.algorithm,
                "hash_size": self.prep_config.perceptual_hash.hash_size,
            },
            "normalization": {
                "profile": f"{self.prep_config.normalization.profile_name}@{self.prep_config.normalization.profile_version}",
                "reused_original_count": reused_original_cnt,
                "normalized_artifact_created_count": normalized_created_cnt,
                "reuse_rate": round(reused_original_cnt / max(1, len(normalizations)), 4),
                "transformations_applied_counts": dict(transform_counts),
                "bronze_total_bytes": bronze_bytes_total,
                "normalized_added_bytes": normalized_bytes_total,
                "storage_amplification_ratio": round(
                    (bronze_bytes_total + normalized_bytes_total) / max(1, bronze_bytes_total), 4
                ),
            },
        }
        atomic_write_json(silver_root / "image_metadata/image_statistics.json", image_stats, pretty=True)
        atomic_write_json(reports_root / "phase_03_image_statistics.json", image_stats, pretty=True)

        # 2. Duplicate candidates & summary
        dedup_doc = next(iter(dedups.values()))[1] if dedups else {}
        dup_candidates = dedup_doc.get("candidates", [])
        dup_summary = {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "batch_ids": list(batch_ids),
            "indexed_content_count": dedup_doc.get("indexed_content_count", 0),
            "comparisons_performed": dedup_doc.get("comparisons_performed", 0),
            "algorithm": dedup_doc.get("algorithm", self.prep_config.perceptual_hash.algorithm),
            "hash_size": dedup_doc.get("hash_size", self.prep_config.perceptual_hash.hash_size),
            "threshold_version": dedup_doc.get("threshold_version", self.prep_config.deduplication.threshold_version),
            "near_duplicate_max_distance": dedup_doc.get(
                "near_duplicate_max_distance", self.prep_config.deduplication.near_duplicate_max_distance
            ),
            "candidate_count": len(dup_candidates),
            "candidate_type_counts": dedup_doc.get("candidate_type_counts", {}),
            "relationship_scope_counts": dedup_doc.get("relationship_scope_counts", {}),
            "cluster_count": dedup_doc.get("cluster_count", 0),
            "clusters_top_20": dedup_doc.get("clusters", [])[:20],
        }
        _write_jsonl_atomic(silver_root / "duplicate_candidates/duplicate_candidates.jsonl", dup_candidates)
        _write_jsonl_atomic(reports_root / "phase_03_duplicate_candidates.jsonl", dup_candidates)
        atomic_write_json(silver_root / "duplicate_candidates/duplicate_summary.json", dup_summary, pretty=True)
        atomic_write_json(reports_root / "phase_03_duplicate_summary.json", dup_summary, pretty=True)

        # 3. Quality signals summary & readiness distributions
        asset_decision_counts = collections.Counter()
        asset_reason_counts = collections.Counter()
        asset_rows_out: list[dict[str, Any]] = []
        for aid in sorted(asset_readiness.keys()):
            _, adoc = asset_readiness[aid]
            asset_decision_counts[adoc["decision"]] += 1
            for rc in adoc.get("reason_codes", []):
                asset_reason_counts[rc.split(":")[0]] += 1
            asset_rows_out.append(adoc)

        pair_decision_counts = collections.Counter()
        pair_reason_counts = collections.Counter()
        pair_rows_out: list[dict[str, Any]] = []
        for pid in sorted(pair_readiness.keys()):
            _, pdoc = pair_readiness[pid]
            pair_decision_counts[pdoc["decision"]] += 1
            for rc in pdoc.get("reason_codes", []):
                pair_reason_counts[rc.split(":")[0]] += 1
            pair_rows_out.append(pdoc)

        sharpness_vals: list[float] = []
        brightness_vals: list[float] = []
        contrast_vals: list[float] = []
        ocr_statuses = collections.Counter()
        for _, qdoc in q_signals.values():
            sigs = qdoc.get("signals") or {}
            if "sharpness_laplacian_var" in sigs:
                sharpness_vals.append(float(sigs["sharpness_laplacian_var"]))
            if "brightness_mean" in sigs:
                brightness_vals.append(float(sigs["brightness_mean"]))
            if "brightness_std" in sigs:
                contrast_vals.append(float(sigs["brightness_std"]))
            if isinstance(sigs.get("ocr"), dict):
                ocr_statuses[str(sigs["ocr"].get("status", "UNKNOWN"))] += 1

        def _summary_stats(vals: list[float]) -> dict[str, float]:
            if not vals:
                return {}
            s = sorted(vals)
            n = len(s)
            return {
                "min": round(s[0], 4),
                "p10": round(s[int(0.10 * (n - 1))], 4),
                "median": round(s[n // 2], 4),
                "p90": round(s[int(0.90 * (n - 1))], 4),
                "max": round(s[-1], 4),
            }

        quality_summary = {
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "batch_ids": list(batch_ids),
            "ocr_status_counts": dict(ocr_statuses),
            "signal_distributions": {
                "sharpness_laplacian_var": _summary_stats(sharpness_vals),
                "brightness_mean": _summary_stats(brightness_vals),
                "brightness_std": _summary_stats(contrast_vals),
            },
            "asset_readiness_counts": dict(asset_decision_counts),
            "asset_reason_counts": dict(asset_reason_counts),
            "pair_readiness_counts": dict(pair_decision_counts),
            "pair_reason_counts": dict(pair_reason_counts),
            "unresolved_semantic_checks": list(UNRESOLVED_SEMANTIC_CHECKS),
            "training_approved_count": 0,
            "note": "READY_FOR_ANNOTATION indicates technical suitability for Phase 4 annotation only, NOT training approval.",
        }
        atomic_write_json(silver_root / "quality_signals/quality_summary.json", quality_summary, pretty=True)
        atomic_write_json(reports_root / "phase_03_quality_summary.json", quality_summary, pretty=True)

        _write_jsonl_atomic(silver_root / "pair_readiness/asset_readiness.jsonl", asset_rows_out)
        _write_jsonl_atomic(reports_root / "phase_03_asset_readiness.jsonl", asset_rows_out)
        _write_jsonl_atomic(silver_root / "pair_readiness/pair_readiness.jsonl", pair_rows_out)
        _write_jsonl_atomic(reports_root / "phase_03_pair_readiness.jsonl", pair_rows_out)

        # 4. Annotation Input Manifest (technically eligible pairs & assets; explicitly NOT training-ready!)
        annotation_manifest_rows: list[dict[str, Any]] = []
        for pdoc in pair_rows_out:
            if pdoc["decision"] in {ReadinessDecision.READY_FOR_ANNOTATION.value, ReadinessDecision.REVIEW.value}:
                ref_paths = []
                for rid in pdoc["reference_asset_ids"]:
                    adoc = asset_readiness.get(rid, ("", {}))[1]
                    ref_paths.append(
                        {
                            "asset_id": rid,
                            "content_sha256": (adoc.get("supporting_artifacts") or {}).get("content_sha256"),
                            "image_path": (adoc.get("supporting_artifacts") or {}).get("normalized_image_path"),
                            "asset_decision": adoc.get("decision"),
                        }
                    )
                tgt_id = pdoc["target_asset_id"]
                tdoc = asset_readiness.get(tgt_id, ("", {}))[1]
                annotation_manifest_rows.append(
                    {
                        "pair_id": pdoc["entity_id"],
                        "sku_id": pdoc["sku_id"],
                        "pair_readiness": pdoc["decision"],
                        "pair_reason_codes": pdoc["reason_codes"],
                        "references": ref_paths,
                        "target": {
                            "asset_id": tgt_id,
                            "content_sha256": (tdoc.get("supporting_artifacts") or {}).get("content_sha256"),
                            "image_path": (tdoc.get("supporting_artifacts") or {}).get("normalized_image_path"),
                            "asset_decision": tdoc.get("decision"),
                        },
                        "unresolved_checks": pdoc["unresolved_checks"],
                        "training_approved": False,
                        "is_training_ready_manifest": False,
                    }
                )
        _write_jsonl_atomic(silver_root / "manifests/annotation_input_manifest.jsonl", annotation_manifest_rows)
        _write_jsonl_atomic(reports_root / "phase_03_annotation_input_manifest.jsonl", annotation_manifest_rows)

        # 5. Paginated contact sheets for duplicate candidates, review cases, and technical failures
        contact_sheets: dict[str, list[str]] = {"duplicates": [], "review": [], "failures": []}
        if generate_contact_sheets:
            rcfg = self.prep_config.reporting
            per_page = rcfg.contact_sheet_cols * rcfg.contact_sheet_rows
            max_pages = rcfg.max_contact_sheets_per_category
            sheets_dir = silver_root / "manifests/contact_sheets"

            # Duplicates (pairs side-by-side: A then B)
            dup_items: list[tuple[Path, str]] = []
            for cand in dup_candidates[: (per_page * max_pages) // 2]:
                pa = self.object_store.resolve_path(cand["content_hash_a"])
                pb = self.object_store.resolve_path(cand["content_hash_b"])
                tag = f"d={cand['distance']} {cand['candidate_type'][:14]}"
                dup_items.append((pa, f"A {cand['content_hash_a'][:10]} {tag}"))
                dup_items.append((pb, f"B {cand['content_hash_b'][:10]} {','.join(cand['relationship_scopes'][:2])}"))
            for page in range(min(max_pages, (len(dup_items) + per_page - 1) // per_page)):
                chunk = dup_items[page * per_page : (page + 1) * per_page]
                out = sheets_dir / f"duplicates_page_{page + 1:02d}.jpg"
                _render_contact_sheet(
                    chunk, out, cols=rcfg.contact_sheet_cols, rows=rcfg.contact_sheet_rows, thumb_size=rcfg.contact_sheet_thumb_size
                )
                contact_sheets["duplicates"].append(out.relative_to(self.storage_root).as_posix())

            # Review assets
            rev_items: list[tuple[Path, str]] = []
            fail_items: list[tuple[Path, str]] = []
            for adoc in asset_rows_out:
                sha = (adoc.get("supporting_artifacts") or {}).get("content_sha256")
                if not sha:
                    continue
                img_p = self.object_store.resolve_path(sha)
                lbl = f"{adoc['entity_id'].split(':')[-1][:14]} {','.join(adoc['reason_codes'][:1])[:22]}"
                if adoc["decision"] == ReadinessDecision.REVIEW.value:
                    rev_items.append((img_p, lbl))
                elif adoc["decision"] in {ReadinessDecision.REJECT.value, ReadinessDecision.BLOCKED.value}:
                    fail_items.append((img_p, lbl))

            for key, items in (("review", rev_items), ("failures", fail_items)):
                for page in range(min(max_pages, (len(items) + per_page - 1) // per_page)):
                    chunk = items[page * per_page : (page + 1) * per_page]
                    out = sheets_dir / f"{key}_page_{page + 1:02d}.jpg"
                    _render_contact_sheet(
                        chunk, out, cols=rcfg.contact_sheet_cols, rows=rcfg.contact_sheet_rows, thumb_size=rcfg.contact_sheet_thumb_size
                    )
                    contact_sheets[key].append(out.relative_to(self.storage_root).as_posix())

        return {
            "image_statistics": image_stats,
            "duplicate_summary": dup_summary,
            "quality_summary": quality_summary,
            "annotation_input_manifest_count": len(annotation_manifest_rows),
            "contact_sheets": contact_sheets,
        }
