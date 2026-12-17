"""Content-level pixel & perceptual fingerprint extraction DAG stage."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Mapping, Sequence

from ...core.hashing import canonical_serialize
from ...core.registry import ProcessingRegistry
from ...core.schemas import ExecutionScope
from ...core.stage import (
    Stage,
    StageArtifactPayload,
    StageContext,
    StageResult,
    StageTaskInput,
)
from ..contracts import PerceptualHashConfig, PixelHashConfig, TechnicalStatus
from ..deduplication.perceptual_hash import compute_perceptual_hash
from ..deduplication.pixel_hash import compute_decoded_pixel_hash
from .inspect import load_batch_content_rows


class ImageFingerprintStage(Stage):
    """Extract Level 2 decoded-pixel SHA-256 and Level 3 perceptual hash per unique content object."""

    stage_name = "preprocess_fingerprint"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = ("preprocess_inspect",)
    relevant_config_keys = ("pixel_hash", "perceptual_hash")

    def __init__(self, batch_ids: Sequence[str]) -> None:
        self.batch_ids = tuple(batch_ids)

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        rows = load_batch_content_rows(registry, self.batch_ids)
        tasks: list[StageTaskInput] = []
        for row in rows:
            sha = str(row["content_sha256"])
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=sha,
                    input_content_hashes=(sha,),
                    dependency_keys={"preprocess_inspect": (sha,)},
                    metadata={"content_only": True},
                    payload={
                        "content_sha256": sha,
                        "canonical_storage_path": str(row["canonical_storage_path"] or ""),
                    },
                )
            )
        return tasks

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        sha = str(task_input.payload["content_sha256"])
        rel_path = str(task_input.payload["canonical_storage_path"])
        img_path = (ctx.storage_root / rel_path).resolve()

        insp_art = ctx.upstream_artifacts["preprocess_inspect"][0]
        insp_doc = json.loads(ctx.cache.resolve_artifact_path(insp_art.artifact_path).read_text(encoding="utf-8"))

        px_cfg = PixelHashConfig.model_validate(ctx.stage_config.get("pixel_hash") or {})
        ph_cfg = PerceptualHashConfig.model_validate(ctx.stage_config.get("perceptual_hash") or {})

        if insp_doc.get("technical_status") == TechnicalStatus.INVALID.value:
            doc = {
                "content_sha256": sha,
                "status": "SKIPPED_INVALID_IMAGE",
                "pixel_hash_sha256": None,
                "pixel_hash_mode": None,
                "pixel_hash_version": px_cfg.version,
                "perceptual_algorithm": ph_cfg.algorithm,
                "perceptual_hash_hex": None,
                "perceptual_hash_size": ph_cfg.hash_size,
                "perceptual_version": ph_cfg.implementation_version,
            }
            data = (canonical_serialize(doc) + "\n").encode("utf-8")
            return StageResult(
                artifacts=(StageArtifactPayload(artifact_type="content_fingerprint", data=data, extension="json"),)
            )

        pixel_sha, pixel_mode, (pw, ph) = compute_decoded_pixel_hash(img_path, px_cfg)
        phash_hex = compute_perceptual_hash(img_path, ph_cfg)

        fp = self.compute_fingerprint(task_input, ctx.stage_config, ctx.upstream_artifacts)
        ctx.registry.upsert_content_fingerprint(
            content_sha256=sha,
            algorithm=ph_cfg.algorithm,
            hash_size=ph_cfg.hash_size,
            implementation_version=ph_cfg.implementation_version,
            pixel_hash_sha256=pixel_sha,
            pixel_hash_mode=pixel_mode,
            pixel_hash_version=px_cfg.version,
            perceptual_hash_hex=phash_hex,
            input_fingerprint=fp,
        )

        doc = {
            "content_sha256": sha,
            "status": "OK",
            "pixel_hash_sha256": pixel_sha,
            "pixel_hash_mode": pixel_mode,
            "pixel_hash_version": px_cfg.version,
            "pixel_dimensions": [pw, ph],
            "perceptual_algorithm": ph_cfg.algorithm,
            "perceptual_hash_hex": phash_hex,
            "perceptual_hash_size": ph_cfg.hash_size,
            "perceptual_version": ph_cfg.implementation_version,
        }
        data = (canonical_serialize(doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="content_fingerprint",
                    data=data,
                    extension="json",
                    metadata={"algorithm": ph_cfg.algorithm, "hash_size": ph_cfg.hash_size},
                ),
            ),
            metrics={"pixel_mode": pixel_mode},
        )

