"""Content-level image inspection DAG stage reading strictly from Bronze canonical objects."""

from __future__ import annotations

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
from ..contracts import ResourceLimitsConfig
from ..image.inspector import inspect_image_file


def load_batch_content_rows(registry: ProcessingRegistry, batch_ids: Sequence[str]) -> list[dict[str, Any]]:
    """Return distinct content_objects belonging to the selected completed batch(es)."""
    if not batch_ids:
        return []
    placeholders = ",".join("?" * len(batch_ids))
    rows = registry.connect().execute(
        f"""
        SELECT DISTINCT c.content_sha256, c.canonical_storage_path, c.file_size_bytes, c.media_type
        FROM assets a
        JOIN content_objects c ON a.content_sha256 = c.content_sha256
        WHERE a.source_batch_id IN ({placeholders})
        ORDER BY c.content_sha256
        """,
        list(batch_ids),
    ).fetchall()
    return [dict(r) for r in rows]


class ImageInspectStage(Stage):
    """Content-level deterministic inspection stage (1 task per unique Bronze content_sha256)."""

    stage_name = "preprocess_inspect"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = ()
    relevant_config_keys = (
        "supported_formats",
        "max_file_bytes",
        "max_pixels",
        "max_dimension",
        "reject_animated",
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
        tasks: list[StageTaskInput] = []
        for row in rows:
            sha = str(row["content_sha256"])
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=sha,
                    input_content_hashes=(sha,),
                    dependency_keys={},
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

        supported = tuple(ctx.stage_config.get("supported_formats") or ("JPEG", "PNG", "WEBP"))
        limits = ResourceLimitsConfig(
            max_file_bytes=int(ctx.stage_config.get("max_file_bytes", 52_428_800)),
            max_pixels=int(ctx.stage_config.get("max_pixels", 89_478_485)),
            max_dimension=int(ctx.stage_config.get("max_dimension", 16_384)),
            reject_animated=bool(ctx.stage_config.get("reject_animated", True)),
        )
        doc = inspect_image_file(
            img_path,
            content_sha256=sha,
            supported_formats=supported,
            limits=limits,
        )
        data = (canonical_serialize(doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="image_inspection",
                    data=data,
                    extension="json",
                    metadata={"technical_status": doc["technical_status"]},
                ),
            ),
            metrics={"technical_status": doc["technical_status"]},
        )

