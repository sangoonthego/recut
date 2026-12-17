"""Integration tests for the IDEP Phase 1 CLI commands."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

import yaml

PACKAGE_DIR = Path(__file__).resolve().parents[2]


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "recut_dataset", *args],
        cwd=str(PACKAGE_DIR),
        capture_output=True,
        text=True,
    )


def test_cli_help_lists_idep_and_preserves_legacy_without_unimplemented() -> None:
    proc = _run_cli("--help")
    assert proc.returncode == 0
    for cmd in ("init", "doctor", "status", "plan", "run", "ingest", "preprocess", "annotate", "annotation-status", "annotation-evaluate", "audit", "curate"):
        assert cmd in proc.stdout
    # Future Phase 5+ commands must NOT be exposed as functional commands yet
    for unimplemented in ("freeze", "export", "sync"):
        assert f",{unimplemented}," not in proc.stdout
        assert f"{{{unimplemented}" not in proc.stdout


def test_cli_lifecycle_init_doctor_status_plan_run(tmp_path: Path) -> None:
    store = tmp_path / "idep_store"

    # Before init: status reports uninitialized cleanly without creating DB
    st_pre = _run_cli("status", "--storage-root", str(store))
    assert st_pre.returncode == 0
    st_pre_data = json.loads(st_pre.stdout)
    assert st_pre_data["initialized"] is False
    assert not (store / "registry" / "dataset_registry.sqlite").exists()

    # Before init: plan is strictly read-only and reports UNINITIALIZED
    pl_pre = _run_cli("plan", "--storage-root", str(store))
    assert pl_pre.returncode == 0
    pl_pre_data = json.loads(pl_pre.stdout)
    assert pl_pre_data["status"] == "UNINITIALIZED"
    assert not (store / "registry" / "dataset_registry.sqlite").exists()

    # Before init: doctor detects missing directories & DB and returns non-zero
    doc_pre = _run_cli("doctor", "--storage-root", str(store))
    assert doc_pre.returncode == 1
    doc_pre_data = json.loads(doc_pre.stdout)
    assert doc_pre_data["status"] == "FAIL"

    # init (first time)
    init_1 = _run_cli("init", "--storage-root", str(store))
    assert init_1.returncode == 0, init_1.stderr
    init_1_data = json.loads(init_1.stdout)
    assert init_1_data["status"] == "OK"
    assert init_1_data["migrations_applied_now"] == [1, 2, 3, 4]

    # init (idempotent second time)
    init_2 = _run_cli("init", "--storage-root", str(store))
    assert init_2.returncode == 0
    init_2_data = json.loads(init_2.stdout)
    assert init_2_data["migrations_applied_now"] == []

    # doctor passes after init
    doc_ok = _run_cli("doctor", "--storage-root", str(store))
    assert doc_ok.returncode == 0, doc_ok.stdout
    doc_ok_data = json.loads(doc_ok.stdout)
    assert doc_ok_data["status"] == "PASS"

    # run --fixture-smoke executes 3 fixture assets across 3 configured stages (3 + 3 + 1 = 7 tasks)
    run_1 = _run_cli("run", "--storage-root", str(store), "--fixture-smoke", "--fixture-count", "3")
    assert run_1.returncode == 0, run_1.stderr
    run_1_data = json.loads(run_1.stdout)
    assert run_1_data["status"] == "SUCCESS"
    assert run_1_data["seeded_fixture_assets"] == 3
    assert run_1_data["executed_task_count"] == 7
    assert run_1_data["cache_hit_count"] == 0
    assert (store / run_1_data["report_path"]).is_file()

    # plan after run reports 0 EXECUTE and 7 SKIP_CACHED (read-only)
    pl_post = _run_cli("plan", "--storage-root", str(store))
    assert pl_post.returncode == 0
    pl_post_data = json.loads(pl_post.stdout)
    assert pl_post_data["summary"]["execute"] == 0
    assert pl_post_data["summary"]["skip_cached"] == 7

    # second run hits 100% cache (0 executed, 7 cache hits)
    run_2 = _run_cli("run", "--storage-root", str(store))
    assert run_2.returncode == 0
    run_2_data = json.loads(run_2.stdout)
    assert run_2_data["executed_task_count"] == 0
    assert run_2_data["cache_hit_count"] == 7
    assert run_2_data["cache_hit_rate"] == 1.0

    # status reflects persisted assets, artifacts, and pipeline runs
    st_post = _run_cli("status", "--storage-root", str(store))
    assert st_post.returncode == 0
    st_post_data = json.loads(st_post.stdout)
    assert st_post_data["initialized"] is True
    assert st_post_data["registry"]["counts"]["assets"] == 3
    assert st_post_data["registry"]["counts"]["pipeline_runs"] == 2
    assert st_post_data["registry"]["valid_artifacts"] == 7


def test_cli_run_reports_clearly_when_no_stages_configured(tmp_path: Path) -> None:
    store = tmp_path / "empty_stages_store"
    cfg_file = tmp_path / "empty_pipeline.yaml"
    cfg_file.write_text(
        yaml.safe_dump(
            {
                "pipeline_version": "0.1.0",
                "schema_version": "1.0.0",
                "execution_mode": "configured",
                "storage": {"root": str(store)},
                "stages": {},
            }
        ),
        encoding="utf-8",
    )
    proc = _run_cli("run", "--config", str(cfg_file))
    assert proc.returncode == 0
    data = json.loads(proc.stdout)
    assert data["status"] == "NO_STAGES_CONFIGURED"
    assert data["configured_stage_count"] == 0
