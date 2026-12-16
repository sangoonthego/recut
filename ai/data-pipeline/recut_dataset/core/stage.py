"""Minimal reusable stage execution contract and Phase 1 deterministic fixture stages."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
import json
from pathlib import Path
from typing import Any, Mapping

from PIL import Image, ImageStat

from .cache import ArtifactCache
from .hashing import canonical_serialize, compute_stage_fingerprint
from .registry import ProcessingRegistry
from .schemas import ExecutionScope, ProcessingArtifactRecord


class StageError(RuntimeError):
    """Structured stage execution error distinguishing deterministic vs transient failures."""

    def __init__(self, code: str, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable


class StageValidationError(StageError):
    """Deterministic validation error that must never be retried indefinitely."""

    def __init__(self, message: str, *, code: str = "STAGE_VALIDATION_ERROR") -> None:
        super().__init__(code, message, retryable=False)


class TransientStageError(StageError):
    """Transient I/O or lock error eligible for bounded retry with backoff."""

    def __init__(self, message: str, *, code: str = "STAGE_TRANSIENT_ERROR") -> None:
        super().__init__(code, message, retryable=True)


@dataclass(frozen=True)
class StageTaskInput:
    """Single unit of work scheduled for a stage."""

    scope: ExecutionScope
    entity_id: str
    input_content_hashes: tuple[str, ...]
    dependency_keys: dict[str, tuple[str, ...]] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)
    payload: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StageArtifactPayload:
    """In-memory artifact produced by a stage prior to atomic publication."""

    artifact_type: str
    data: bytes
    extension: str = "json"
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StageResult:
    """Validated output bundle emitted by a stage execution."""

    artifacts: tuple[StageArtifactPayload, ...]
    metrics: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StageContext:
    """Execution context injected into Stage.execute()."""

    run_id: str
    registry: ProcessingRegistry
    cache: ArtifactCache
    storage_root: Path
    stage_config: dict[str, Any]
    upstream_artifacts: dict[str, tuple[ProcessingArtifactRecord, ...]]


class Stage(ABC):
    """Reusable contract for incremental, cacheable pipeline stages.

    Subclasses declare:
      - `stage_name`: unique identifier in the DAG.
      - `stage_version`: semver bumped whenever implementation semantics change.
      - `output_schema_version`: semver of emitted artifact payloads.
      - `scope`: logical execution granularity (PER_ASSET, PER_PRODUCT, PER_PAIR, PER_BATCH, PER_DATASET).
      - `dependencies`: tuple of upstream stage names required before execution.
      - `relevant_config_keys`: config keys that affect outputs and therefore participate in fingerprinting.
    """

    stage_name: str
    stage_version: str = "1.0.0"
    output_schema_version: str = "1.0.0"
    scope: ExecutionScope = ExecutionScope.PER_ASSET
    dependencies: tuple[str, ...] = ()
    relevant_config_keys: tuple[str, ...] = ()

    def effective_version(self, full_stage_config: Mapping[str, Any]) -> str:
        override = full_stage_config.get("stage_version")
        return str(override) if override else self.stage_version

    def relevant_config(self, full_stage_config: Mapping[str, Any]) -> dict[str, Any]:
        """Extract only declared relevant configuration keys so unrelated settings never bust cache."""
        return {
            key: full_stage_config[key]
            for key in sorted(self.relevant_config_keys)
            if key in full_stage_config
        }

    @abstractmethod
    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        """Enumerate deterministic units of work for this stage from persistent registry state."""

    def compute_fingerprint(
        self,
        task_input: StageTaskInput,
        stage_config: Mapping[str, Any],
        upstream_artifacts: Mapping[str, tuple[ProcessingArtifactRecord, ...]],
    ) -> str:
        """Compute deterministic input fingerprint including upstream artifact checksums."""
        upstream_hashes: dict[str, list[dict[str, str]]] = {}
        for dep_name in sorted(self.dependencies):
            records = upstream_artifacts.get(dep_name, ())
            upstream_hashes[dep_name] = [
                {
                    "artifact_type": rec.artifact_type,
                    "artifact_checksum": rec.artifact_checksum,
                    "stage_version": rec.stage_version,
                }
                for rec in sorted(records, key=lambda r: (r.artifact_type, r.artifact_checksum))
            ]

        return compute_stage_fingerprint(
            stage_name=self.stage_name,
            stage_version=self.effective_version(stage_config),
            output_schema_version=self.output_schema_version,
            input_content_hashes=task_input.input_content_hashes,
            upstream_artifact_hashes=upstream_hashes,
            metadata=task_input.metadata,
            stage_config=self.relevant_config(stage_config),
        )

    @abstractmethod
    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        """Run deterministic stage computation and return artifact payloads."""

    def validate_output(self, task_input: StageTaskInput, result: StageResult) -> None:
        """Validate produced artifacts before publication."""
        if not result.artifacts:
            raise StageValidationError(
                f"Stage {self.stage_name!r} emitted zero artifacts for entity {task_input.entity_id!r}"
            )
        for item in result.artifacts:
            if not item.artifact_type or not isinstance(item.data, bytes) or len(item.data) == 0:
                raise StageValidationError(
                    f"Stage {self.stage_name!r} emitted empty or invalid artifact payload"
                )

    def publish(
        self,
        task_input: StageTaskInput,
        result: StageResult,
        input_fingerprint: str,
        stage_run_id: str,
        ctx: StageContext,
    ) -> tuple[ProcessingArtifactRecord, ...]:
        """Atomically publish and register all validated stage artifacts."""
        version = self.effective_version(ctx.stage_config)
        published: list[ProcessingArtifactRecord] = []
        for item in result.artifacts:
            rec = ctx.cache.publish_artifact(
                stage_name=self.stage_name,
                stage_version=version,
                stage_run_id=stage_run_id,
                input_fingerprint=input_fingerprint,
                artifact_type=item.artifact_type,
                data=item.data,
                extension=item.extension,
                metadata={"entity_id": task_input.entity_id, **item.metadata},
            )
            published.append(rec)
        return tuple(published)


# --- Phase 1 Deterministic Fixture Stages (Smoke Testing & Incremental Benchmark) ---


class FixtureImageInspectStage(Stage):
    """Content-only image inspection stage using Pillow.

    Keyed by physical `content_sha256` so exact duplicate logical asset records
    share a single cached inspection artifact while keeping independent provenance.
    """

    stage_name = "fixture_image_inspect"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = ()
    relevant_config_keys = ("include_color_stats", "color_precision", "min_dimension_px")

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        assets = registry.list_assets()
        # Deduplicate by physical content_sha256 (deterministic first storage_path by asset_id)
        by_content: dict[str, dict[str, Any]] = {}
        for row in assets:
            sha = str(row["content_sha256"])
            if sha not in by_content:
                by_content[sha] = row

        tasks: list[StageTaskInput] = []
        for sha in sorted(by_content.keys()):
            row = by_content[sha]
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=sha,
                    input_content_hashes=(sha,),
                    dependency_keys={},
                    metadata={"content_only": True},
                    payload={
                        "storage_path": str(row["storage_path"]),
                        "content_sha256": sha,
                    },
                )
            )
        return tasks

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        rel_path = str(task_input.payload["storage_path"])
        img_path = (ctx.storage_root / rel_path).resolve()
        if not img_path.is_file():
            raise StageValidationError(
                f"Fixture image file missing for content {task_input.entity_id}: {rel_path}",
                code="INPUT_FILE_MISSING",
            )

        min_dim = int(ctx.stage_config.get("min_dimension_px", 16))
        include_color = bool(ctx.stage_config.get("include_color_stats", True))
        precision = int(ctx.stage_config.get("color_precision", 2))

        try:
            with Image.open(img_path) as img:
                img.load()
                width, height = img.size
                img_format = (img.format or "UNKNOWN").upper()
                mode = img.mode
                if width < min_dim or height < min_dim:
                    raise StageValidationError(
                        f"Image {rel_path} dimensions {width}x{height} below minimum {min_dim}px",
                        code="IMAGE_TOO_SMALL",
                    )
                rgb = img.convert("RGB")
                mean_rgb = [round(v, precision) for v in ImageStat.Stat(rgb).mean] if include_color else None
        except StageValidationError:
            raise
        except Exception as exc:
            raise StageValidationError(
                f"Failed to decode image {rel_path}: {exc}", code="IMAGE_DECODE_ERROR"
            ) from exc

        doc: dict[str, Any] = {
            "schema_version": self.output_schema_version,
            "content_sha256": task_input.entity_id,
            "width": width,
            "height": height,
            "aspect_ratio": round(width / height, 4),
            "format": img_format,
            "mode": mode,
            "mean_rgb": mean_rgb,
        }
        data = (canonical_serialize(doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="image_inspection",
                    data=data,
                    extension="json",
                    metadata={"width": width, "height": height, "format": img_format},
                ),
            ),
            metrics={"width": width, "height": height},
        )


class FixtureAssetMetadataStage(Stage):
    """Dependent per-asset metadata normalization stage combining image inspection + provenance."""

    stage_name = "fixture_asset_metadata"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_ASSET
    dependencies = ("fixture_image_inspect",)
    relevant_config_keys = ("include_aspect_bucket", "label_prefix")

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        tasks: list[StageTaskInput] = []
        for row in registry.list_assets():
            asset_id = str(row["asset_id"])
            sha = str(row["content_sha256"])
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=asset_id,
                    input_content_hashes=(sha,),
                    dependency_keys={"fixture_image_inspect": (sha,)},
                    metadata={
                        "asset_id": asset_id,
                        "source_batch_id": str(row["source_batch_id"]),
                        "asset_type": str(row["asset_type"]),
                    },
                    payload={
                        "asset_id": asset_id,
                        "content_sha256": sha,
                        "source_batch_id": str(row["source_batch_id"]),
                        "asset_type": str(row["asset_type"]),
                        "storage_path": str(row["storage_path"]),
                    },
                )
            )
        return tasks

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        upstream = ctx.upstream_artifacts.get("fixture_image_inspect", ())
        if not upstream:
            raise StageValidationError(
                f"Missing required upstream image_inspection artifact for asset {task_input.entity_id}"
            )
        inspect_path = ctx.cache.resolve_artifact_path(upstream[0].artifact_path)
        inspection = json.loads(inspect_path.read_text(encoding="utf-8"))

        width = int(inspection["width"])
        height = int(inspection["height"])
        include_bucket = bool(ctx.stage_config.get("include_aspect_bucket", True))
        label_prefix = str(ctx.stage_config.get("label_prefix", "recut_fixture"))

        if width > height:
            bucket = "landscape"
        elif height > width:
            bucket = "portrait"
        else:
            bucket = "square"

        doc: dict[str, Any] = {
            "schema_version": self.output_schema_version,
            "asset_id": task_input.payload["asset_id"],
            "content_sha256": task_input.payload["content_sha256"],
            "source_batch_id": task_input.payload["source_batch_id"],
            "asset_type": task_input.payload["asset_type"],
            "label": f"{label_prefix}:{task_input.payload['asset_id']}",
            "width": width,
            "height": height,
            "aspect_bucket": bucket if include_bucket else None,
            "mean_rgb": inspection.get("mean_rgb"),
        }
        data = (canonical_serialize(doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="asset_metadata",
                    data=data,
                    extension="json",
                    metadata={"asset_id": task_input.entity_id},
                ),
            ),
            metrics={"aspect_bucket": bucket},
        )


class FixtureCorpusSummaryStage(Stage):
    """Corpus-level summary stage demonstrating PER_DATASET scope and upstream aggregation."""

    stage_name = "fixture_corpus_summary"
    stage_version = "1.0.0"
    output_schema_version = "1.0.0"
    scope = ExecutionScope.PER_DATASET
    dependencies = ("fixture_asset_metadata",)
    relevant_config_keys = ("summary_format",)

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        assets = registry.list_assets()
        if not assets:
            return []
        asset_ids = tuple(str(r["asset_id"]) for r in assets)
        content_hashes = tuple(sorted({str(r["content_sha256"]) for r in assets}))
        return [
            StageTaskInput(
                scope=self.scope,
                entity_id="dataset",
                input_content_hashes=content_hashes,
                dependency_keys={"fixture_asset_metadata": asset_ids},
                metadata={"logical_asset_count": len(asset_ids), "unique_content_count": len(content_hashes)},
                payload={"asset_ids": list(asset_ids)},
            )
        ]

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        upstream = ctx.upstream_artifacts.get("fixture_asset_metadata", ())
        buckets: dict[str, int] = {}
        batches: dict[str, int] = {}
        for rec in upstream:
            meta_doc = json.loads(ctx.cache.resolve_artifact_path(rec.artifact_path).read_text(encoding="utf-8"))
            b = str(meta_doc.get("aspect_bucket") or "unclassified")
            buckets[b] = buckets.get(b, 0) + 1
            batch_id = str(meta_doc.get("source_batch_id") or "unknown")
            batches[batch_id] = batches.get(batch_id, 0) + 1

        summary_doc = {
            "schema_version": self.output_schema_version,
            "summary_format": str(ctx.stage_config.get("summary_format", "v1")),
            "logical_asset_count": len(upstream),
            "unique_content_count": len(task_input.input_content_hashes),
            "aspect_buckets": dict(sorted(buckets.items())),
            "batch_counts": dict(sorted(batches.items())),
        }
        data = (canonical_serialize(summary_doc) + "\n").encode("utf-8")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type="corpus_summary",
                    data=data,
                    extension="json",
                    metadata={"logical_asset_count": len(upstream)},
                ),
            ),
            metrics={"logical_asset_count": len(upstream)},
        )


def build_default_fixture_stages() -> list[Stage]:
    """Return the Phase 1 deterministic fixture stages."""
    return [
        FixtureImageInspectStage(),
        FixtureAssetMetadataStage(),
        FixtureCorpusSummaryStage(),
    ]
