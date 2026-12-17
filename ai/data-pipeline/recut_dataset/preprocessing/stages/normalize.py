"""Content-level visual quality signal extraction and non-destructive image normalization stages."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping, Sequence

from ...core.hashing import canonical_serialize, hash_bytes_sha256
from ...core.registry import ProcessingRegistry
from ...core.schemas import ExecutionScope
from ...core.stage import (
    Stage,
    StageArtifactPayload,
    StageContext,
    StageResult,
    StageTaskInput,
)
from ..contracts import NormalizationConfig, QualitySignalsConfig, TechnicalStatus
from ..image.normalizer import normalize_image_bytes
from ..image.statistics import compute_image_quality_signals
from ..quality.signals import build_quality_signal_records
from .inspect import load_batch_content_rows


class QualitySignalsStage(Stage):
    """Extract deterministic CPU visual quality signals per unique content object."""

    stage_name = "preprocess_quality_signals"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = ("preprocess_inspect",)
    relevant_config_keys = ("version", "analysis_max_edge", "ocr_enabled", "ocr_engine")

    def __init__(self, batch_ids: Sequence[str]) -> None:
        self.batch_ids = tuple(batch_ids)

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        rows = load_batch_content_rows(registry, self.batch_ids)
        return [
            StageTaskInput(
                scope=self.scope,
                entity_id=str(row["content_sha256"]),
                input_content_hashes=(str(row["content_sha256"]),),
                dependency_keys={"preprocess_inspect": (str(row["content_sha256"]),)},
                metadata={"content_only": True},
                payload={
                    "content_sha256": str(row["content_sha256"]),
                    "canonical_storage_path": str(row["canonical_storage_path"] or ""),
                },
            )
            for row in rows
        ]

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        sha = str(task_input.payload["content_sha256"])
        rel_path = str(task_input.payload["canonical_storage_path"])
        img_path = (ctx.storage_root / rel_path).resolve()

        insp_art = ctx.upstream_artifacts["preprocess_inspect"][0]
        insp_doc = json.loads(ctx.cache.resolve_artifact_path(insp_art.artifact_path).read_text(encoding="utf-8"))
        if insp_doc.get("technical_status") == TechnicalStatus.INVALID.value:
            doc = {"content_sha256": sha, "status": "SKIPPED_INVALID_IMAGE", "signals": {}, "signal_records": []}
            data = (canonical_serialize(doc) + "\n").encode("utf-8")
            return StageResult(
                artifacts=(StageArtifactPayload(artifact_type="quality_signals", data=data, extension="json"),)
            )

        q_cfg = QualitySignalsConfig(
            version=str(ctx.stage_config.get("version", "1.0.0")),
            analysis_max_edge=int(ctx.stage_config.get("analysis_max_edge", 512)),
        )
        raw_signals = compute_image_quality_signals(img_path, insp_doc["image_metadata"], q_cfg)
        fp = self.compute_fingerprint(task_input, ctx.stage_config, ctx.upstream_artifacts)
        signal_records = [
            rec.model_dump(mode="json")
            for rec in build_quality_signal_records(entity_id=sha, raw_signals=raw_signals, input_fingerprint=fp)
        ]

        doc = {
            "content_sha256": sha,
            "status": "OK",
            "signals": raw_signals,
            "signal_records": signal_records,
        }
        data = (canonical_serialize(doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(StageArtifactPayload(artifact_type="quality_signals", data=data, extension="json"),)
        )


class ImageNormalizeStage(Stage):
    """Non-destructive normalization stage reusing compatible Bronze originals without redundant copies."""

    stage_name = "preprocess_normalize"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = ("preprocess_inspect",)
    relevant_config_keys = (
        "profile_name",
        "profile_version",
        "target_color_space",
        "alpha_strategy",
        "output_format",
        "reuse_compatible_original",
    )

    def __init__(self, batch_ids: Sequence[str]) -> None:
        self.batch_ids = tuple(batch_ids)

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        rows = load_batch_content_rows(registry, self.batch_ids)
        return [
            StageTaskInput(
                scope=self.scope,
                entity_id=str(row["content_sha256"]),
                input_content_hashes=(str(row["content_sha256"]),),
                dependency_keys={"preprocess_inspect": (str(row["content_sha256"]),)},
                metadata={"content_only": True},
                payload={
                    "content_sha256": str(row["content_sha256"]),
                    "canonical_storage_path": str(row["canonical_storage_path"] or ""),
                },
            )
            for row in rows
        ]

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        sha = str(task_input.payload["content_sha256"])
        bronze_rel = str(task_input.payload["canonical_storage_path"])
        img_path = (ctx.storage_root / bronze_rel).resolve()

        insp_art = ctx.upstream_artifacts["preprocess_inspect"][0]
        insp_doc = json.loads(ctx.cache.resolve_artifact_path(insp_art.artifact_path).read_text(encoding="utf-8"))
        norm_cfg = NormalizationConfig.model_validate(ctx.stage_config or {})
        fp = self.compute_fingerprint(task_input, ctx.stage_config, ctx.upstream_artifacts)

        if insp_doc.get("technical_status") == TechnicalStatus.INVALID.value:
            manifest = {
                "content_sha256": sha,
                "status": "SKIPPED_INVALID_IMAGE",
                "artifact_sha256": sha,
                "normalization_profile": f"{norm_cfg.profile_name}@{norm_cfg.profile_version}",
                "transformation_fingerprint": fp,
                "reused_original": False,
                "transformations_applied": [],
                "artifact_path": bronze_rel,
                "output_metadata": {},
            }
            data = (canonical_serialize(manifest) + "\n").encode("utf-8")
            return StageResult(
                artifacts=(StageArtifactPayload(artifact_type="normalization_manifest", data=data, extension="json"),)
            )

        out_bytes, applied, out_meta = normalize_image_bytes(img_path, insp_doc["image_metadata"], norm_cfg)

        if out_bytes is None:
            # Original Bronze object is already profile-compatible -> ZERO duplicate copy!
            manifest = {
                "content_sha256": sha,
                "status": "OK",
                "artifact_sha256": sha,
                "normalization_profile": f"{norm_cfg.profile_name}@{norm_cfg.profile_version}",
                "transformation_fingerprint": fp,
                "reused_original": True,
                "transformations_applied": [],
                "artifact_path": bronze_rel,
                "output_metadata": out_meta,
            }
            data = (canonical_serialize(manifest) + "\n").encode("utf-8")
            return StageResult(
                artifacts=(
                    StageArtifactPayload(
                        artifact_type="normalization_manifest",
                        data=data,
                        extension="json",
                        metadata={"reused_original": True},
                    ),
                ),
                metrics={"reused_original": True},
            )

        out_sha = hash_bytes_sha256(out_bytes)
        expected_cache_rel = ctx.cache.build_relative_artifact_path(
            stage_name=self.stage_name,
            stage_version=self.effective_version(ctx.stage_config),
            input_fingerprint=fp,
            artifact_type="normalized_image",
            artifact_checksum=out_sha,
            extension="png",
        )
        manifest = {
            "content_sha256": sha,
            "status": "OK",
            "artifact_sha256": out_sha,
            "normalization_profile": f"{norm_cfg.profile_name}@{norm_cfg.profile_version}",
            "transformation_fingerprint": fp,
            "reused_original": False,
            "transformations_applied": applied,
            "artifact_path": f"cache/{expected_cache_rel}",
            "output_metadata": out_meta,
        }
        manifest_bytes = (canonical_serialize(manifest) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="normalized_image",
                    data=out_bytes,
                    extension="png",
                    metadata={"width": out_meta["width"], "height": out_meta["height"], "mode": out_meta["color_mode"]},
                ),
                StageArtifactPayload(
                    artifact_type="normalization_manifest",
                    data=manifest_bytes,
                    extension="json",
                    metadata={"reused_original": False, "transformations": applied},
                ),
            ),
            metrics={"reused_original": False},
        )

