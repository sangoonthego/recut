"""CLI foundation for the ReCut Incremental Dataset Engineering Pipeline (IDEP).

Phase 1 implements:
  - init
  - doctor
  - status
  - plan
  - run

Future Phase 2+ CLI extension points (documented, intentionally not exposed until implemented):
  - ingest
  - annotate
  - freeze
  - export
  - sync
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import platform
import sqlite3
import sys
from typing import Any, Sequence

from PIL import Image
import yaml

from .core.cache import ArtifactCache
from .core.config import ConfigError, PACKAGE_ROOT, PipelineConfig, load_pipeline_config
from .core.hashing import hash_file_sha256
from .core.pipeline import PipelineDefinitionError, PipelineRunner
from .core.registry import ConcurrentExecutionError, DEFAULT_MIGRATIONS, ProcessingRegistry, RegistryError
from .core.schemas import (
    AcquisitionBatchRecord,
    AssetRecord,
    AssetType,
    BatchSourceType,
    IngestionStatus,
    QualityStatus,
    SourceProvenance,
    TrainingRightsStatus,
    load_annotation_taxonomy,
)
from .core.stage import Stage, build_default_fixture_stages
from .ingestion.adapters import (
    AdapterError,
    CodexSnapshotAdapter,
    ColabBundleAdapter,
    ManualDatasetAdapter,
    SourceAdapter,
)
from .ingestion.contracts import IngestionState
from .ingestion.service import IngestionService
from .annotation.agent_assisted import AgentAnnotation
from .annotation.contracts import AnnotationStrategy, load_annotation_config
from .annotation.profiles import ExecutionProvenance, ReleaseGateError
from .annotation.evaluation.gold_labels import GoldLabelImportError
from .annotation.providers.base import VLMProviderError
from .annotation.service import AnnotationService
from .preprocessing.contracts import load_preprocessing_config
from .preprocessing.service import PreprocessingError, PreprocessingService
from .storage.object_store import BronzeObjectStore, InsufficientDiskSpaceError, ObjectIntegrityError
from .dataset.commands import PREP_COMMANDS, execute as execute_preparation, register as register_preparation

IDEP_COMMANDS = frozenset(
    {
        "init",
        "doctor",
        "status",
        "plan",
        "run",
        "ingest",
        "preprocess",
        "annotate",
        "annotation-status",
        "agent-annotation",
        "annotation-evaluate",
    }
) | PREP_COMMANDS


def _add_common_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument(
        "--config",
        type=Path,
        default=None,
        help="Path to pipeline.yaml configuration file (defaults to configs/pipeline.yaml).",
    )
    parser.add_argument(
        "--storage-root",
        type=Path,
        default=None,
        help="Override dataset storage root directory (isolated test/dev runs).",
    )


def register_idep_subcommands(subparsers: argparse._SubParsersAction) -> None:
    """Attach Phase 1 IDEP subcommands to an argparse subparsers container."""
    p_init = subparsers.add_parser(
        "init",
        help="Initialize IDEP storage directories and persistent SQLite registry (idempotent).",
    )
    _add_common_args(p_init)

    p_doctor = subparsers.add_parser(
        "doctor",
        help="Verify Python environment, config, taxonomy, storage paths, and SQLite registry health.",
    )
    _add_common_args(p_doctor)

    p_status = subparsers.add_parser(
        "status",
        help="Display persistent IDEP registry and pipeline execution state (read-only).",
    )
    _add_common_args(p_status)

    p_plan = subparsers.add_parser(
        "plan",
        help="Compute a read-only execution plan (EXECUTE / SKIP_CACHED / BLOCKED) without running stages.",
    )
    _add_common_args(p_plan)
    p_plan.add_argument(
        "--stage",
        action="append",
        dest="stages",
        default=None,
        help="Optional target stage name to plan (repeatable; includes upstream dependencies).",
    )

    p_run = subparsers.add_parser(
        "run",
        help="Execute configured Phase 1 fixture stages incrementally (never processes production data implicitly).",
    )
    _add_common_args(p_run)
    p_run.add_argument(
        "--stage",
        action="append",
        dest="stages",
        default=None,
        help="Optional target stage name to execute (repeatable; includes upstream dependencies).",
    )
    p_run.add_argument(
        "--fixture-smoke",
        action="store_true",
        help="Generate and register deterministic synthetic fixture images under bronze/fixture_smoke/ before running.",
    )
    p_run.add_argument(
        "--fixture-count",
        type=int,
        default=3,
        help="Number of synthetic fixture images to seed with --fixture-smoke (default: 3).",
    )
    p_run.add_argument(
        "--fail-fast",
        action="store_true",
        help="Stop remaining tasks after the first stage failure.",
    )

    p_ingest = subparsers.add_parser(
        "ingest",
        help="Ingest an explicitly selected Codex snapshot, Colab bundle, or Manual dataset into Bronze storage and SQLite registry.",
    )
    _add_common_args(p_ingest)
    p_ingest.add_argument(
        "--source",
        choices=("codex", "colab", "manual"),
        required=True,
        help="Acquisition source adapter to invoke.",
    )
    p_ingest.add_argument(
        "--snapshot",
        type=str,
        default=None,
        help="Explicit frozen snapshot ID (required when --source codex, e.g. m2_extended_560_exact).",
    )
    p_ingest.add_argument(
        "--path",
        type=Path,
        default=None,
        help="Local path to acquisition root (optional for codex; required for colab and manual).",
    )
    p_ingest.add_argument(
        "--namespace",
        type=str,
        default=None,
        help="Optional explicit source namespace override for canonical ID isolation.",
    )
    p_ingest.add_argument(
        "--batch-id",
        type=str,
        default=None,
        help="Optional explicit batch ID override (codex adapter).",
    )
    p_ingest.add_argument(
        "--dry-run",
        action="store_true",
        help="Run read-only discovery, validation, and planning without mutating registry or Bronze objects.",
    )

    p_prep = subparsers.add_parser(
        "preprocess",
        help="Run Phase 3 incremental CPU image preprocessing and Silver manifest publication on a registered batch.",
    )
    _add_common_args(p_prep)
    p_prep.add_argument(
        "--snapshot",
        type=str,
        default=None,
        help="Registered Codex snapshot ID to preprocess (e.g. m2_extended_560_exact).",
    )
    p_prep.add_argument(
        "--batch-id",
        action="append",
        dest="batch_ids",
        default=None,
        help="Explicit registered batch ID to preprocess (repeatable).",
    )
    p_prep.add_argument(
        "--preprocessing-config",
        type=Path,
        default=None,
        help="Optional path to preprocessing.yaml override.",
    )
    p_prep.add_argument(
        "--dry-run",
        action="store_true",
        help="Compute read-only preprocessing execution plan without modifying registry, cache, or Silver outputs.",
    )
    p_prep.add_argument(
        "--report-only",
        action="store_true",
        help="Republish Silver manifests and reports purely from existing cached artifacts without running stages.",
    )
    p_prep.add_argument(
        "--no-contact-sheets",
        action="store_true",
        help="Skip generating paginated JPEG review contact sheets.",
    )

    p_agent = subparsers.add_parser(
        "agent-annotation",
        help="Export, inspect, import, or resume offline visual annotation tasks across versioned profiles.",
    )
    _add_common_args(p_agent)
    p_agent.add_argument("--annotation-config", type=Path)
    p_agent.add_argument(
        "--profile",
        choices=("legacy_pilot_v1", "production_v2"),
        default="legacy_pilot_v1",
        help="Versioned annotation profile (default: legacy_pilot_v1).",
    )
    p_agent.add_argument(
        "--batch",
        dest="batch_id",
        default=None,
        help="Frozen production batch ID (required for --profile production_v2, e.g. 04d-batch-01).",
    )
    p_agent.add_argument(
        "--plan-file",
        dest="plan_file",
        default="phase_04c_production_annotation_plan.json",
        help="Production or research plan JSON filename inside dataset_store/reports/.",
    )
    p_agent.add_argument(
        "--agent",
        dest="execution_agent_id",
        default=None,
        help="Configurable execution agent identifier (required on production_v2 import unless embedded in submission).",
    )
    p_agent.add_argument(
        "--provider",
        dest="execution_provider",
        default="unknown",
        help="Optional execution provider identifier (default: unknown).",
    )
    p_agent.add_argument(
        "--model",
        dest="model_identifier",
        default="unknown",
        help="Optional reliable model identifier (default: unknown; never inferred from agent ID).",
    )
    p_agent.add_argument(
        "--model-revision",
        dest="model_revision",
        default="unknown",
        help="Optional reliable model revision identifier (default: unknown).",
    )
    p_agent.add_argument(
        "--compiler-version",
        default=None,
        help="Optional TrainingInstructionCompiler template semver override (e.g. 3.0.0).",
    )
    p_agent.add_argument(
        "--allow-provisional-execution",
        action="store_true",
        help="Explicitly authorize provisional import while independent Human Gold evaluation is incomplete (training_approved stays false).",
    )
    agent_commands = p_agent.add_subparsers(dest="agent_action", required=True)
    for name in ("export", "resume"):
        command = agent_commands.add_parser(name)
        command.add_argument("--pilot-count", type=int, choices=range(1, 31), default=None)
        command.add_argument("--limit", type=int, default=None, help="Optional pending task limit for staged checkpoints.")
        if name == "export":
            command.add_argument(
                "--no-contact-sheets",
                action="store_true",
                help="Skip rendering batch contact sheets during production export.",
            )
    agent_commands.add_parser("status")
    agent_commands.add_parser("readiness")
    agent_commands.add_parser("import").add_argument("--path", type=Path, required=True)
    agent_commands.add_parser("review-sheets")
    register_preparation(subparsers, _add_common_args)

    p_ann = subparsers.add_parser(
        "annotate",
        help="Plan, pilot-sample, or execute cost-aware multimodal annotation (live calls disabled by default).",
    )
    _add_common_args(p_ann)
    p_ann.add_argument(
        "--snapshot",
        default=None,
        help="Registered Codex snapshot ID to annotate (e.g. m2_extended_560_exact).",
    )
    p_ann.add_argument(
        "--batch-id",
        action="append",
        dest="batch_ids",
        default=None,
        help="Explicit registered batch ID to annotate (repeatable).",
    )
    p_ann.add_argument(
        "--annotation-config",
        type=Path,
        default=None,
        help="Optional path to annotation.yaml override.",
    )
    p_ann.add_argument(
        "--provider",
        default=None,
        help="Annotation provider ('mock' for isolated tests, 'gemini' for configured live provider).",
    )
    p_ann.add_argument(
        "--model",
        default=None,
        help="Optional allowlisted model identifier override.",
    )
    p_ann.add_argument(
        "--strategy",
        choices=("joint_pair", "hierarchical"),
        default=None,
        help="Annotation execution strategy ('joint_pair' or 'hierarchical').",
    )
    p_ann.add_argument(
        "--pilot-count",
        type=int,
        default=None,
        help="Select deterministic stratified pilot subset of N candidate pairs (e.g. 30).",
    )
    p_ann.add_argument(
        "--pilot-manifest",
        type=Path,
        default=None,
        help="Pin execution to an exact frozen pilot manifest JSONL (e.g. phase_04_pilot_manifest.jsonl) without re-sampling.",
    )
    p_ann.add_argument(
        "--pair-limit",
        type=int,
        default=None,
        help="Optional staged execution checkpoint limit (e.g. 1 for smoke test, 5 for checkpoint, 30 for full pilot).",
    )
    p_ann.add_argument(
        "--dry-run",
        action="store_true",
        help="Strictly read-only planning, risk routing, and cost estimation (zero API calls).",
    )
    p_ann.add_argument(
        "--publish-pilot-reports",
        action="store_true",
        help="With --dry-run, write Phase 4 planning, risk, budget, pilot manifest, and visual contact sheets.",
    )
    p_ann.add_argument(
        "--live",
        action="store_true",
        help="Explicitly authorize live paid API execution (requires --max-cost-usd > 0 and configured credentials).",
    )
    p_ann.add_argument(
        "--max-cost-usd",
        type=float,
        default=None,
        help="Explicit spending cap in USD for live execution.",
    )
    p_ann.add_argument(
        "--max-requests",
        type=int,
        default=None,
        help="Optional request count cap override.",
    )
    p_ann.add_argument(
        "--allow-retry-unknown",
        action="store_true",
        help="Explicitly authorize retrying previously timed-out UNKNOWN_OUTCOME requests.",
    )

    p_ann_status = subparsers.add_parser(
        "annotation-status",
        help="Display persistent Phase 4 annotation, request ledger, semantic decision, and gold-label state.",
    )
    _add_common_args(p_ann_status)
    p_ann_status.add_argument(
        "--annotation-config",
        type=Path,
        default=None,
        help="Optional path to annotation.yaml override.",
    )
    p_ann_status.add_argument(
        "--provider",
        default=None,
        help="Optional provider filter for request ledger summary.",
    )

    p_ann_eval = subparsers.add_parser(
        "annotation-evaluate",
        help="Import human-verified Gold labels and evaluate annotation predictions.",
    )
    _add_common_args(p_ann_eval)
    p_ann_eval.add_argument(
        "--annotation-config",
        type=Path,
        default=None,
        help="Optional path to annotation.yaml override.",
    )
    p_ann_eval.add_argument(
        "--gold-labels",
        type=Path,
        default=None,
        help="Path to human-verified Gold labels JSONL file to import before evaluation.",
    )
    p_ann_eval.add_argument(
        "--provider",
        default="gemini",
        help="Provider whose VLM predictions to evaluate (default: gemini).",
    )
    p_ann_eval.add_argument(
        "--export-template",
        type=Path,
        default=None,
        help="Optional output path to export an empty human Gold-label annotation template JSON.",
    )


def _open_runtime(cfg: PipelineConfig) -> tuple[ProcessingRegistry, ArtifactCache]:
    rel = cfg.reliability
    registry = ProcessingRegistry(
        cfg.resolve_registry_path(),
        busy_timeout_ms=rel.sqlite_busy_timeout_ms,
        max_retries=rel.sqlite_max_retries,
        retry_backoff_ms=rel.sqlite_retry_backoff_ms,
        enable_wal=rel.enable_wal,
    )
    cache = ArtifactCache(
        cfg.resolve_cache_dir(),
        registry,
        file_replace_max_retries=rel.file_replace_max_retries,
        file_replace_backoff_ms=rel.file_replace_backoff_ms,
    )
    return registry, cache


def _configured_stages(cfg: PipelineConfig) -> list[Stage]:
    available = {stage.stage_name: stage for stage in build_default_fixture_stages()}
    selected: list[Stage] = []
    for name, stage in available.items():
        st_cfg = cfg.stages.get(name)
        if st_cfg is not None and st_cfg.get("enabled", True):
            selected.append(stage)
    return selected


def seed_deterministic_smoke_fixtures(
    cfg: PipelineConfig,
    registry: ProcessingRegistry,
    *,
    count: int = 3,
    batch_id: str = "fixture_smoke_v1",
) -> list[AssetRecord]:
    """Create deterministic Pillow PNG fixtures inside bronze/fixture_smoke/ and register them."""
    if count < 1 or count > 100:
        raise ValueError("fixture_count must be between 1 and 100")

    storage_root = cfg.resolve_storage_root()
    fixture_dir = cfg.resolve_data_dirs()["bronze"] / batch_id
    fixture_dir.mkdir(parents=True, exist_ok=True)

    batch = AcquisitionBatchRecord(
        batch_id=batch_id,
        source_type=BatchSourceType.FIXTURE_TEST,
        source_identifier=f"synthetic_pillow_fixtures:{batch_id}",
        expected_asset_count=count,
        ingestion_status=IngestionStatus.COMPLETED,
        completed_at=datetime.now(timezone.utc),
    )
    registry.register_batch(batch)

    records: list[AssetRecord] = []
    shapes = [(64, 64), (80, 64), (64, 80)]
    for idx in range(1, count + 1):
        width, height = shapes[(idx - 1) % len(shapes)]
        rel_path = f"{cfg.storage.bronze_dir}/{batch_id}/fixture_{idx:03d}.png"
        full_path = (storage_root / rel_path).resolve()
        if not full_path.is_file():
            color = ((idx * 37) % 255, (idx * 73) % 255, (idx * 109) % 255)
            img = Image.new("RGB", (width, height), color=color)
            img.save(full_path, format="PNG")
        sha = hash_file_sha256(full_path)
        size_bytes = full_path.stat().st_size
        asset = AssetRecord(
            asset_id=f"{batch_id}_asset_{idx:03d}",
            content_sha256=sha,
            storage_root_id=cfg.storage.storage_root_id,
            storage_path=rel_path,
            source_batch_id=batch_id,
            asset_type=AssetType.REFERENCE if idx % 2 == 1 else AssetType.TARGET,
            media_type="image/png",
            width=width,
            height=height,
            file_size_bytes=size_bytes,
            source_provenance=SourceProvenance(
                source_type=BatchSourceType.FIXTURE_TEST,
                provider="recut_phase1_smoke_generator",
                acquisition_agent="idep_cli",
                source_record_ref=f"{batch_id}:{idx:03d}",
            ),
            quality_status=QualityStatus.PENDING,
            training_rights_status=TrainingRightsStatus.UNVERIFIED,
            training_approved=False,
        )
        registry.register_asset(asset)
        records.append(asset)
    return records


def cmd_init(cfg: PipelineConfig) -> tuple[int, dict[str, Any]]:
    dirs = cfg.resolve_data_dirs()
    created_dirs: list[str] = []
    for key, path in dirs.items():
        existed = path.exists()
        path.mkdir(parents=True, exist_ok=True)
        if not existed:
            created_dirs.append(key)

    registry, cache = _open_runtime(cfg)
    try:
        cache.ensure_initialized()
        applied = registry.initialize()
        schema_version = registry.get_schema_version()
        tables = registry.list_tables()
        journal_mode = registry.journal_mode
    finally:
        registry.close()

    return 0, {
        "command": "init",
        "status": "OK",
        "pipeline_version": cfg.pipeline_version,
        "schema_version": schema_version,
        "storage_root": str(dirs["root"]),
        "registry_path": str(cfg.resolve_registry_path()),
        "journal_mode": journal_mode,
        "created_directories": created_dirs,
        "migrations_applied_now": applied,
        "tables": tables,
    }


def cmd_doctor(cfg: PipelineConfig) -> tuple[int, dict[str, Any]]:
    checks: list[dict[str, Any]] = []
    all_ok = True

    def record(name: str, ok: bool, detail: Any) -> None:
        nonlocal all_ok
        if not ok:
            all_ok = False
        checks.append({"check": name, "status": "PASS" if ok else "FAIL", "detail": detail})

    # 1. Python version
    py_ok = sys.version_info >= (3, 12)
    record("python_version", py_ok, platform.python_version())

    # 2. Core dependencies
    deps: dict[str, str] = {}
    deps_ok = True
    for mod_name in ("pydantic", "yaml", "PIL", "sqlite3"):
        try:
            mod = __import__(mod_name)
            deps[mod_name] = str(getattr(mod, "__version__", getattr(mod, "sqlite_version", "ok")))
        except Exception as exc:
            deps[mod_name] = f"MISSING ({exc})"
            deps_ok = False
    record("dependencies", deps_ok, deps)

    # 3. Config & storage safety
    storage_root = cfg.resolve_storage_root()
    registry_path = cfg.resolve_registry_path()
    record(
        "configuration",
        True,
        {
            "config_source": cfg.config_source or "defaults",
            "pipeline_version": cfg.pipeline_version,
            "execution_mode": cfg.execution_mode,
            "storage_root": str(storage_root),
            "registry_path": str(registry_path),
        },
    )

    # 4. Annotation taxonomy V1
    taxonomy_path = cfg.resolve_taxonomy_path()
    try:
        taxonomy = load_annotation_taxonomy(taxonomy_path)
        record(
            "annotation_taxonomy",
            True,
            {
                "path": str(taxonomy_path),
                "taxonomy_version": taxonomy.version,
                "levels": len(taxonomy.levels),
                "groups": taxonomy.group_count,
            },
        )
    except Exception as exc:
        record("annotation_taxonomy", False, str(exc))

    # 5. Storage directories
    dirs = cfg.resolve_data_dirs()
    missing_dirs = [k for k, p in dirs.items() if not p.is_dir()]
    record(
        "storage_directories",
        len(missing_dirs) == 0,
        {"storage_root": str(storage_root), "missing": missing_dirs},
    )

    # 6. SQLite registry connectivity & schema compatibility
    expected_version = max(m.version for m in DEFAULT_MIGRATIONS)
    if not registry_path.is_file():
        record(
            "registry_database",
            False,
            f"Registry database not initialized at {registry_path}; run `python -m recut_dataset init`",
        )
    else:
        registry, _ = _open_runtime(cfg)
        try:
            conn = registry.connect()
            fk_row = conn.execute("PRAGMA foreign_keys").fetchone()
            fk_on = bool(fk_row and int(fk_row[0]) == 1)
            cur_ver = registry.get_schema_version()
            tables = registry.list_tables()
            db_ok = fk_on and cur_ver == expected_version and len(tables) >= 9
            record(
                "registry_database",
                db_ok,
                {
                    "sqlite_version": sqlite3.sqlite_version,
                    "foreign_keys": fk_on,
                    "journal_mode": registry.journal_mode,
                    "schema_version": cur_ver,
                    "expected_schema_version": expected_version,
                    "table_count": len(tables),
                },
            )
        except Exception as exc:
            record("registry_database", False, str(exc))
        finally:
            registry.close()

    # 7. Orphaned temp file check (informational)
    cache_dir = cfg.resolve_cache_dir()
    orphans = [p.name for p in cache_dir.rglob(".tmp.*") if p.is_file()] if cache_dir.is_dir() else []
    record("orphaned_temp_files", True, {"count": len(orphans)})

    return (0 if all_ok else 1), {
        "command": "doctor",
        "status": "PASS" if all_ok else "FAIL",
        "checks": checks,
    }


def cmd_status(cfg: PipelineConfig) -> tuple[int, dict[str, Any]]:
    registry_path = cfg.resolve_registry_path()
    if not registry_path.is_file():
        return 0, {
            "command": "status",
            "initialized": False,
            "storage_root": str(cfg.resolve_storage_root()),
            "registry_path": str(registry_path),
            "message": "Registry is not initialized yet. Run `python -m recut_dataset init`.",
        }

    registry, _ = _open_runtime(cfg)
    try:
        summary = registry.get_summary()
    finally:
        registry.close()

    return 0, {
        "command": "status",
        "initialized": True,
        "pipeline_version": cfg.pipeline_version,
        "execution_mode": cfg.execution_mode,
        "configured_stages": [s.stage_name for s in _configured_stages(cfg)],
        "registry": summary,
    }


def cmd_plan(cfg: PipelineConfig, target_stages: Sequence[str] | None = None) -> tuple[int, dict[str, Any]]:
    stages = _configured_stages(cfg)
    if not stages:
        return 0, {
            "command": "plan",
            "status": "NO_STAGES_CONFIGURED",
            "message": "No runnable stages are configured in pipeline.yaml.",
            "configured_stage_count": 0,
            "tasks": [],
        }

    registry_path = cfg.resolve_registry_path()
    if not registry_path.is_file():
        return 0, {
            "command": "plan",
            "status": "UNINITIALIZED",
            "message": "Registry is not initialized. Run `python -m recut_dataset init` first.",
            "configured_stage_count": len(stages),
            "stage_order": [s.stage_name for s in stages],
            "tasks": [],
        }

    registry, cache = _open_runtime(cfg)
    try:
        runner = PipelineRunner(cfg, registry, cache, stages=stages)
        plan = runner.plan(target_stages=target_stages)
    finally:
        registry.close()

    return 0, {
        "command": "plan",
        "status": "OK",
        **plan.to_dict(),
    }


def cmd_run(
    cfg: PipelineConfig,
    *,
    target_stages: Sequence[str] | None = None,
    fixture_smoke: bool = False,
    fixture_count: int = 3,
    fail_fast: bool = False,
) -> tuple[int, dict[str, Any]]:
    stages = _configured_stages(cfg)
    if not stages:
        return 0, {
            "command": "run",
            "status": "NO_STAGES_CONFIGURED",
            "message": "No runnable stages are configured in pipeline.yaml. Nothing executed.",
            "configured_stage_count": 0,
        }

    # Ensure storage and registry exist when explicitly running
    for path in cfg.resolve_data_dirs().values():
        path.mkdir(parents=True, exist_ok=True)

    registry, cache = _open_runtime(cfg)
    try:
        registry.initialize()
        cache.ensure_initialized()
        seeded_count = 0
        if fixture_smoke:
            seeded = seed_deterministic_smoke_fixtures(cfg, registry, count=fixture_count)
            seeded_count = len(seeded)

        runner = PipelineRunner(cfg, registry, cache, stages=stages)
        report = runner.run(target_stages=target_stages, fail_fast=fail_fast, persist_report=True)
    finally:
        registry.close()

    exit_code = 0 if report.failed_task_count == 0 and report.blocked_task_count == 0 else 1
    payload = {
        "command": "run",
        "fixture_smoke": fixture_smoke,
        "seeded_fixture_assets": seeded_count,
        **report.to_dict(),
    }
    if report.total_task_count == 0:
        payload["message"] = (
            "No registered fixture assets found to process. "
            "Pass `--fixture-smoke` to execute Phase 1 synthetic fixture stages."
        )
    return exit_code, payload


def _load_ingestion_yaml() -> dict[str, Any]:
    path = PACKAGE_ROOT / "configs" / "ingestion.yaml"
    if not path.is_file():
        return {}
    loaded = yaml.safe_load(path.read_text(encoding="utf-8"))
    return loaded if isinstance(loaded, dict) else {}


def _build_source_adapter(args: argparse.Namespace, ingestion_cfg: dict[str, Any]) -> SourceAdapter:
    sources_cfg = ingestion_cfg.get("sources") or {}
    if args.source == "codex":
        if not args.snapshot:
            raise AdapterError(
                "--snapshot is required for --source codex (live manifests are never implicitly ingested)"
            )
        codex_cfg = sources_cfg.get("codex") or {}
        default_root = codex_cfg.get("default_root") or "outputs/design-generation-d2/codex_acquisition_v1"
        codex_root = args.path if args.path is not None else (PACKAGE_ROOT / default_root)
        namespace = args.namespace or codex_cfg.get("default_namespace") or "codex_acquisition_v1"
        return CodexSnapshotAdapter(
            codex_root,
            args.snapshot,
            source_namespace=namespace,
            batch_id=args.batch_id,
        )
    if args.source == "colab":
        if args.path is None:
            raise AdapterError("--path is required for --source colab")
        return ColabBundleAdapter(args.path, source_namespace=args.namespace)
    if args.source == "manual":
        if args.path is None:
            raise AdapterError("--path is required for --source manual")
        return ManualDatasetAdapter(args.path, source_namespace=args.namespace)
    raise AdapterError(f"Unsupported ingestion source: {args.source!r}")


def cmd_ingest(cfg: PipelineConfig, args: argparse.Namespace) -> tuple[int, dict[str, Any]]:
    ingestion_cfg = _load_ingestion_yaml()
    adapter = _build_source_adapter(args, ingestion_cfg)

    bronze_cfg = ingestion_cfg.get("bronze_storage") or {}
    val_cfg = ingestion_cfg.get("validation") or {}

    registry, _ = _open_runtime(cfg)
    object_store = BronzeObjectStore(
        cfg.resolve_storage_root(),
        objects_rel_dir=str(bronze_cfg.get("objects_dir", "bronze/objects/sha256")),
        file_replace_max_retries=cfg.reliability.file_replace_max_retries,
        file_replace_backoff_ms=cfg.reliability.file_replace_backoff_ms,
    )
    service = IngestionService(
        cfg,
        registry,
        object_store,
        min_free_disk_bytes=int(bronze_cfg.get("min_free_disk_bytes", 512 * 1024 * 1024)),
        verify_image_decode=bool(val_cfg.get("verify_image_decode", True)),
        verify_image_dimensions=bool(val_cfg.get("verify_image_dimensions", True)),
    )
    try:
        result = service.ingest(adapter, dry_run=bool(args.dry_run))
    finally:
        registry.close()

    ok_states = {IngestionState.COMPLETED, IngestionState.PLAN}
    exit_code = 0 if result.state in ok_states else 1
    return exit_code, {
        "command": "ingest",
        "adapter": adapter.describe(),
        **result.to_dict(),
    }


def cmd_preprocess(cfg: PipelineConfig, args: argparse.Namespace) -> tuple[int, dict[str, Any]]:
    prep_cfg = load_preprocessing_config(getattr(args, "preprocessing_config", None))
    registry, cache = _open_runtime(cfg)
    try:
        service = PreprocessingService(cfg, registry, cache, prep_cfg)
        if args.dry_run:
            result = service.plan(snapshot_id=args.snapshot, batch_ids=args.batch_ids)
            return 0, {"command": "preprocess", "mode": "dry_run", **result}
        if args.report_only:
            result = service.report_only(
                snapshot_id=args.snapshot,
                batch_ids=args.batch_ids,
                generate_contact_sheets=not bool(args.no_contact_sheets),
            )
            return 0, {"command": "preprocess", **result}
        result = service.run(
            snapshot_id=args.snapshot,
            batch_ids=args.batch_ids,
            publish_reports=True,
            generate_contact_sheets=not bool(args.no_contact_sheets),
        )
        exit_code = 0 if result["status"] == "SUCCESS" else 1
        return exit_code, {"command": "preprocess", **result}
    finally:
        registry.close()


def _build_annotation_service(cfg: PipelineConfig, args: argparse.Namespace) -> AnnotationService:
    ann_cfg_path = getattr(args, "annotation_config", None) or (PACKAGE_ROOT / "configs" / "annotation.yaml")
    ann_cfg = load_annotation_config(ann_cfg_path)
    return AnnotationService(
        pipeline_config=cfg,
        annotation_config=ann_cfg,
        package_root=PACKAGE_ROOT,
        storage_root_override=getattr(args, "storage_root", None),
    )


def cmd_annotate(cfg: PipelineConfig, args: argparse.Namespace) -> tuple[int, dict[str, Any]]:
    service = _build_annotation_service(cfg, args)
    strategy = AnnotationStrategy(args.strategy) if args.strategy else None
    if args.dry_run:
        result = service.plan(
            snapshot_id=args.snapshot,
            batch_ids=args.batch_ids,
            provider_name=args.provider,
            model_override=args.model,
            strategy=strategy,
            pilot_count=args.pilot_count,
            publish_reports=bool(args.publish_pilot_reports),
            render_pilot_sheets=bool(args.publish_pilot_reports and args.pilot_count),
        )
        return 0, result

    eff_provider = args.provider or service.config.execution.default_provider
    result = service.run(
        snapshot_id=args.snapshot,
        batch_ids=args.batch_ids,
        provider_name=eff_provider,
        model_override=args.model,
        strategy=strategy,
        pilot_count=args.pilot_count,
        pilot_manifest_path=args.pilot_manifest,
        pair_limit=args.pair_limit,
        live_authorized=bool(args.live),
        max_cost_usd=args.max_cost_usd,
        max_requests=args.max_requests,
        allow_retry_unknown=bool(args.allow_retry_unknown),
    )
    exit_code = 0 if result.get("status") == "SUCCESS" else 1
    return exit_code, result


def cmd_annotation_status(cfg: PipelineConfig, args: argparse.Namespace) -> tuple[int, dict[str, Any]]:
    service = _build_annotation_service(cfg, args)
    return 0, service.status(provider_filter=args.provider)


def cmd_annotation_evaluate(cfg: PipelineConfig, args: argparse.Namespace) -> tuple[int, dict[str, Any]]:
    service = _build_annotation_service(cfg, args)
    result = service.evaluate(
        gold_labels_path=args.gold_labels,
        provider_name=args.provider,
        export_template_path=args.export_template,
    )
    return 0, result


def dispatch_idep_command(args: argparse.Namespace) -> int:
    """Execute a parsed IDEP CLI subcommand and print structured JSON output."""
    try:
        cfg = load_pipeline_config(
            config_path=getattr(args, "config", None),
            storage_root_override=getattr(args, "storage_root", None),
        )
        if args.command == "init":
            code, payload = cmd_init(cfg)
        elif args.command == "doctor":
            code, payload = cmd_doctor(cfg)
        elif args.command == "status":
            code, payload = cmd_status(cfg)
        elif args.command == "plan":
            code, payload = cmd_plan(cfg, target_stages=args.stages)
        elif args.command == "run":
            code, payload = cmd_run(
                cfg,
                target_stages=args.stages,
                fixture_smoke=bool(args.fixture_smoke),
                fixture_count=int(args.fixture_count),
                fail_fast=bool(args.fail_fast),
            )
        elif args.command == "ingest":
            code, payload = cmd_ingest(cfg, args)
        elif args.command == "preprocess":
            code, payload = cmd_preprocess(cfg, args)
        elif args.command == "annotate":
            code, payload = cmd_annotate(cfg, args)
        elif args.command == "agent-annotation":
            has_explicit_prov = any(
                (
                    getattr(args, "execution_agent_id", None) is not None,
                    getattr(args, "execution_provider", "unknown") != "unknown",
                    getattr(args, "model_identifier", "unknown") != "unknown",
                    getattr(args, "model_revision", "unknown") != "unknown",
                )
            )
            exec_prov = (
                ExecutionProvenance(
                    execution_agent_id=args.execution_agent_id,
                    execution_provider=args.execution_provider,
                    model_identifier=args.model_identifier,
                    model_revision=args.model_revision,
                )
                if has_explicit_prov
                else None
            )
            service = _build_annotation_service(cfg, args)
            agent = AgentAnnotation.for_profile(
                service,
                profile_id=args.profile,
                batch_id=args.batch_id,
                execution_provenance=exec_prov,
                compiler_version=args.compiler_version,
                plan_filename=args.plan_file,
                allow_provisional=bool(args.allow_provisional_execution),
            )
            if args.agent_action == "review-sheets":
                code, payload = 0, {"review_sheets": agent.review_sheets()}
            elif args.agent_action == "readiness":
                code, payload = 0, agent.readiness()
            else:
                limit = getattr(args, "limit", None)
                if limit is None:
                    limit = getattr(args, "pilot_count", None)
                payload = agent.run(
                    args.agent_action,
                    path=getattr(args, "path", None),
                    pilot_count=limit,
                    render_contact_sheets=not bool(getattr(args, "no_contact_sheets", False)),
                )
                code = 2 if payload["errors"] else 0
        elif args.command == "annotation-status":
            code, payload = cmd_annotation_status(cfg, args)
        elif args.command == "annotation-evaluate":
            code, payload = cmd_annotation_evaluate(cfg, args)
        elif args.command in PREP_COMMANDS:
            code, payload = execute_preparation(cfg, args, _build_annotation_service)
        else:
            print(f"Unknown IDEP command: {args.command}", file=sys.stderr)
            return 2
    except ReleaseGateError as exc:
        print(
            json.dumps(
                {
                    "command": getattr(args, "command", "unknown"),
                    "status": "PENDING_RELEASE_GATE",
                    "error": str(exc),
                }
            ),
            file=sys.stderr,
        )
        return 2
    except (
        ConfigError,
        RegistryError,
        ConcurrentExecutionError,
        PipelineDefinitionError,
        AdapterError,
        ObjectIntegrityError,
        InsufficientDiskSpaceError,
        PreprocessingError,
        VLMProviderError,
        GoldLabelImportError,
        ValueError,
        OSError,
    ) as exc:
        print(json.dumps({"command": getattr(args, "command", "unknown"), "status": "ERROR", "error": str(exc)}), file=sys.stderr)
        return 2

    print(json.dumps(payload, indent=2, sort_keys=True))
    return code


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m recut_dataset",
        description="ReCut Incremental Dataset Engineering Pipeline (IDEP) CLI Foundation.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)
    register_idep_subcommands(subparsers)
    args = parser.parse_args(argv)
    return dispatch_idep_command(args)


if __name__ == "__main__":
    raise SystemExit(main())
