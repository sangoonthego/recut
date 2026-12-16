"""Unit tests for the dependency-aware DAG pipeline runner and failure recovery."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping
import pytest

from recut_dataset.core.cache import ArtifactCache
from recut_dataset.core.config import PipelineConfig
from recut_dataset.core.pipeline import (
    CycleDetectedError,
    MissingDependencyError,
    PipelineRunner,
)
from recut_dataset.core.registry import ProcessingRegistry
from recut_dataset.core.schemas import ExecutionScope, StageRunStatus
from recut_dataset.core.stage import (
    Stage,
    StageArtifactPayload,
    StageContext,
    StageResult,
    StageTaskInput,
    StageValidationError,
    TransientStageError,
)
from recut_dataset.core.fixtures import make_test_pipeline_config


class _DummyStage(Stage):
    def __init__(
        self,
        name: str,
        deps: tuple[str, ...] = (),
        *,
        fail_entities: set[str] | None = None,
        transient_failures: dict[str, int] | None = None,
        entities: tuple[str, ...] = ("e1", "e2"),
    ) -> None:
        self.stage_name = name
        self.stage_version = "1.0.0"
        self.output_schema_version = "1.0.0"
        self.scope = ExecutionScope.PER_ASSET
        self.dependencies = deps
        self.relevant_config_keys = ()
        self._fail_entities = fail_entities or set()
        self._transient_failures = dict(transient_failures or {})
        self._entities = entities
        self.call_counts: dict[str, int] = {}

    def build_tasks(
        self,
        registry: ProcessingRegistry,
        stage_config: Mapping[str, Any],
        storage_root: Path,
    ) -> list[StageTaskInput]:
        tasks = []
        for idx, eid in enumerate(self._entities, start=1):
            sha = f"{idx:064x}"
            dep_keys = {dep: (eid,) for dep in self.dependencies}
            tasks.append(
                StageTaskInput(
                    scope=self.scope,
                    entity_id=eid,
                    input_content_hashes=(sha,),
                    dependency_keys=dep_keys,
                    metadata={"entity": eid},
                )
            )
        return tasks

    def execute(self, task_input: StageTaskInput, ctx: StageContext) -> StageResult:
        eid = task_input.entity_id
        self.call_counts[eid] = self.call_counts.get(eid, 0) + 1
        if eid in self._fail_entities:
            raise StageValidationError(f"deterministic failure on {eid}")
        remaining = self._transient_failures.get(eid, 0)
        if remaining > 0:
            self._transient_failures[eid] = remaining - 1
            raise TransientStageError(f"transient lock on {eid}")
        return StageResult(
            artifacts=(
                StageArtifactPayload(
                    artifact_type=f"{self.stage_name}_out",
                    data=f'{{"stage":"{self.stage_name}","entity":"{eid}"}}\n'.encode("utf-8"),
                ),
            )
        )


def _setup_runner(tmp_path: Path, stages: list[Stage]) -> tuple[PipelineRunner, ProcessingRegistry, ArtifactCache]:
    storage_root = tmp_path / "store"
    cfg = PipelineConfig.model_validate(make_test_pipeline_config(storage_root))
    reg = ProcessingRegistry(cfg.resolve_registry_path())
    reg.initialize()
    cache = ArtifactCache(cfg.resolve_cache_dir(), reg)
    return PipelineRunner(cfg, reg, cache, stages=stages), reg, cache


def test_dag_ordering_missing_dep_and_cycle_detection(tmp_path: Path) -> None:
    s_a = _DummyStage("stage_a")
    s_b = _DummyStage("stage_b", deps=("stage_a",))
    s_c = _DummyStage("stage_c", deps=("stage_a",))
    s_d = _DummyStage("stage_d", deps=("stage_b", "stage_c"))

    runner, reg, _ = _setup_runner(tmp_path, [s_d, s_c, s_b, s_a])
    try:
        order = runner.resolve_order()
        assert order == ["stage_a", "stage_b", "stage_c", "stage_d"]
    finally:
        reg.close()

    # Missing dependency
    bad_missing, reg2, _ = _setup_runner(tmp_path / "m", [_DummyStage("orphan", deps=("nonexistent",))])
    try:
        with pytest.raises(MissingDependencyError):
            bad_missing.resolve_order()
    finally:
        reg2.close()

    # Cycle detection
    c1 = _DummyStage("c1", deps=("c2",))
    c2 = _DummyStage("c2", deps=("c1",))
    bad_cycle, reg3, _ = _setup_runner(tmp_path / "c", [c1, c2])
    try:
        with pytest.raises(CycleDetectedError):
            bad_cycle.resolve_order()
    finally:
        reg3.close()


def test_upstream_failure_blocks_downstream_and_does_not_retry_validation(tmp_path: Path) -> None:
    s_up = _DummyStage("up", fail_entities={"e2"}, entities=("e1", "e2"))
    s_down = _DummyStage("down", deps=("up",), entities=("e1", "e2"))
    runner, reg, _ = _setup_runner(tmp_path, [s_up, s_down])
    try:
        report = runner.run()
        assert report.status == "PARTIAL"
        assert report.failed_task_count == 1
        assert report.blocked_task_count == 1
        assert report.executed_task_count == 2  # up:e1 and down:e1

        # Deterministic validation failure was attempted ONCE (never retried!)
        assert s_up.call_counts["e2"] == 1
        # Downstream stage NEVER executed for failed entity e2
        assert "e2" not in s_down.call_counts
        assert s_down.call_counts["e1"] == 1
    finally:
        reg.close()


def test_transient_retry_recovers_and_interrupted_run_recovery(tmp_path: Path) -> None:
    s1 = _DummyStage("stage_1", transient_failures={"e1": 1}, entities=("e1", "e2"))
    runner, reg, cache = _setup_runner(tmp_path, [s1])
    try:
        # Simulate an interrupted prior RUNNING pipeline_run and stage_run + orphaned temp file
        reg.create_pipeline_run(
            run_id="run_crashed",
            pipeline_version="0.1.0",
            config_fingerprint="0" * 64,
            execution_mode="fixture_smoke",
        )
        reg.create_stage_run(
            stage_run_id="sr_crashed",
            run_id="run_crashed",
            stage_name="stage_1",
            stage_version="1.0.0",
            scope="per_asset",
            scope_entity_id="e1",
            input_fingerprint="f" * 64,
            status=StageRunStatus.RUNNING,
        )
        orphan = cache.cache_root / ".tmp.9999.orphan"
        orphan.parent.mkdir(parents=True, exist_ok=True)
        orphan.write_bytes(b"half")

        report = runner.run()
        assert report.status == "SUCCESS"
        assert report.executed_task_count == 2
        assert s1.call_counts["e1"] == 2  # 1 transient failure + 1 retry success
        assert "sr_crashed" in report.recovery_info["recovered_stage_run_ids"]
        assert "run_crashed" in report.recovery_info["recovered_pipeline_run_ids"]
        assert ".tmp.9999.orphan" in report.recovery_info["cleaned_orphaned_temp_files"]
        assert not orphan.exists()

        # Verify crashed record marked FAILED with recovery_note
        row = reg.connect().execute(
            "SELECT status, error_code, recovery_note FROM stage_runs WHERE stage_run_id = 'sr_crashed'"
        ).fetchone()
        assert row["status"] == "FAILED"
        assert row["error_code"] == "INTERRUPTED_EXECUTION"
        assert row["recovery_note"] == "recovered_after_interruption"

        # Rerun preserves original successful record and records cache hits
        report2 = runner.run()
        assert report2.executed_task_count == 0
        assert report2.cache_hit_count == 2
        assert s1.call_counts["e1"] == 2  # No recomputation
    finally:
        reg.close()
