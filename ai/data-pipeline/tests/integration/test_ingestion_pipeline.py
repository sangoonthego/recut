"""Integration tests for Phase 2 unified ingestion pipeline, CLI, locking, and migrations."""

from __future__ import annotations

import json
from pathlib import Path
import subprocess
import sys

import pytest

from recut_dataset.core.config import PipelineConfig
from recut_dataset.core.fixtures import make_test_pipeline_config
from recut_dataset.core.registry import (
    ConcurrentExecutionError,
    DEFAULT_MIGRATIONS,
    MIGRATION_0001,
    ProcessingRegistry,
)
from recut_dataset.core.schemas import AcquisitionBatchRecord, BatchSourceType
from recut_dataset.ingestion.adapters import (
    CodexSnapshotAdapter,
    ColabBundleAdapter,
    ManualDatasetAdapter,
)
from recut_dataset.ingestion.contracts import IngestionState
from recut_dataset.ingestion.service import IngestionService
from recut_dataset.ingestion.testing_fixtures import (
    build_colab_bundle,
    build_manual_bundle,
    build_mini_codex_dataset,
)
from recut_dataset.storage.object_store import BronzeObjectStore

PACKAGE_DIR = Path(__file__).resolve().parents[2]


def _run_cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "recut_dataset", *args],
        cwd=str(PACKAGE_DIR),
        capture_output=True,
        text=True,
    )


def _setup_service(storage_root: Path) -> tuple[PipelineConfig, ProcessingRegistry, BronzeObjectStore, IngestionService]:
    cfg = PipelineConfig.model_validate(make_test_pipeline_config(storage_root))
    reg = ProcessingRegistry(cfg.resolve_registry_path())
    store = BronzeObjectStore(storage_root)
    svc = IngestionService(cfg, reg, store, min_free_disk_bytes=1024)
    return cfg, reg, store, svc


def test_dry_run_is_strictly_read_only_and_codex_snapshot_ingests_cleanly(tmp_path: Path) -> None:
    codex_root = build_mini_codex_dataset(tmp_path / "codex_raw", snapshot_id="mini_snap_v1")
    storage_root = tmp_path / "dataset_store"
    _, reg, store, svc = _setup_service(storage_root)
    adapter = CodexSnapshotAdapter(codex_root, "mini_snap_v1")

    try:
        # 1. Dry-run BEFORE init creates NO SQLite DB and NO Bronze objects
        dry = svc.ingest(adapter, dry_run=True)
        assert dry.state == IngestionState.PLAN
        assert dry.dry_run is True
        assert dry.counts["discovered_assets"] == 5
        assert dry.counts["discovered_products"] == 2
        assert dry.counts["discovered_pairs"] == 2
        assert not reg.db_path.exists()
        assert not store.objects_root.exists()

        # 2. Full ingestion commits snapshot-only baseline (5 assets, 2 products, 2 pairs)
        res = svc.ingest(adapter, dry_run=False)
        assert res.state == IngestionState.COMPLETED
        assert res.idempotent_replay is False
        assert res.counts["new_content_objects"] == 5
        assert res.counts["new_assets"] == 5
        assert res.counts["new_products"] == 2
        assert res.counts["new_pairs"] == 2
        assert res.integrity is not None and res.integrity["ok"] is True

        # Verify multi-reference order preserved in SQLite pair_references (r2 ordinal 0, r1 ordinal 1)
        refs = [
            str(r["asset_id"])
            for r in reg.connect().execute(
                "SELECT asset_id FROM pair_references WHERE pair_id = 'codex_acquisition_v1:d2_pair_01' ORDER BY ref_ordinal"
            )
        ]
        assert refs == ["codex_acquisition_v1:d2_asset_r2", "codex_acquisition_v1:d2_asset_r1"]

        # Verify training_approved remains 0 and extra live SKU sku_0003 was NOT imported
        approved = reg.connect().execute("SELECT COUNT(*) AS c FROM assets WHERE training_approved = 1").fetchone()["c"]
        assert approved == 0
        assert reg.get_product("codex_acquisition_v1:sku_0003") is None

        # 3. Idempotent replay copies 0 objects and inserts 0 duplicate rows
        replay = svc.ingest(adapter, dry_run=False)
        assert replay.state == IngestionState.COMPLETED
        assert replay.idempotent_replay is True
        assert replay.counts["new_content_objects"] == 0
        assert replay.counts["reused_content_objects"] == 5
        assert replay.counts["bytes_copied"] == 0
        assert replay.counts["new_assets"] == 0
        assert len(reg.list_assets()) == 5
        assert len(reg.list_content_objects()) == 5
    finally:
        reg.close()


def test_batch_id_checksum_conflict_and_corrupted_bronze_object_repair(tmp_path: Path) -> None:
    storage_root = tmp_path / "store"
    _, reg, store, svc = _setup_service(storage_root)

    try:
        # Ingest initial Colab bundle
        b1 = build_colab_bundle(tmp_path / "colab_b1", batch_id="same_batch_id")
        res1 = svc.ingest(ColabBundleAdapter(b1), dry_run=False)
        assert res1.state == IngestionState.COMPLETED

        # Different bundle reusing the SAME completed batch_id MUST be BLOCKED with BATCH_CHECKSUM_MISMATCH
        b1_diff = build_colab_bundle(
            tmp_path / "colab_b1_diff",
            batch_id="same_batch_id",
            assets_spec=[
                {"asset_id": "diff_a1", "filename": "other.png", "seed": 99, "asset_type": "unpaired_target", "sku_id": None}
            ],
            products=[],
            pairs=[],
        )
        blocked = svc.ingest(ColabBundleAdapter(b1_diff), dry_run=False)
        assert blocked.state == IngestionState.BLOCKED
        assert any(c.conflict_type == "BATCH_CHECKSUM_MISMATCH" for c in blocked.conflicts)
        # Existing 2 assets untouched
        assert len(reg.list_assets()) == 2

        # Corrupt 1 Bronze object on disk, then re-ingest original bundle -> detects corruption & repairs safely!
        sha0 = reg.list_content_objects()[0]["content_sha256"]
        store.resolve_path(sha0).write_bytes(b"CORRUPTED_BRONZE_BYTES")
        assert store.verify_object(sha0) == (False, "checksum_mismatch")

        repaired = svc.ingest(ColabBundleAdapter(b1), dry_run=False)
        assert repaired.state == IngestionState.COMPLETED
        assert repaired.counts["repaired_content_objects"] == 1
        assert store.verify_object(sha0) == (True, "valid")
    finally:
        reg.close()


def test_concurrent_execution_lock_blocks_second_writer(tmp_path: Path) -> None:
    storage_root = tmp_path / "lock_store"
    _, reg, _, svc = _setup_service(storage_root)
    b1 = build_manual_bundle(tmp_path / "manual_lock")

    try:
        reg.initialize()
        with reg.execution_lock(operation="active_other_process"):
            with pytest.raises(ConcurrentExecutionError):
                svc.ingest(ManualDatasetAdapter(b1), dry_run=False)
    finally:
        reg.close()


def test_migration_0001_to_0002_creates_backup_and_preserves_phase1_data(tmp_path: Path) -> None:
    db_path = tmp_path / "registry" / "dataset_registry.sqlite"
    # Initialize a Phase 1 (v1-only) registry with existing data
    with ProcessingRegistry(db_path, migrations=(MIGRATION_0001,)) as reg_v1:
        assert reg_v1.initialize() == [1]
        reg_v1.register_batch(
            AcquisitionBatchRecord(
                batch_id="phase1_batch",
                source_type=BatchSourceType.FIXTURE_TEST,
                source_identifier="phase1_preserved",
                expected_asset_count=0,
            )
        )

    # Open with DEFAULT_MIGRATIONS -> creates pre-v1 backup and applies forward migrations cleanly
    with ProcessingRegistry(db_path) as reg_v2:
        expected_new = [m.version for m in DEFAULT_MIGRATIONS if m.version > 1]
        applied = reg_v2.initialize(backup_on_upgrade=True)
        assert applied == expected_new
        assert reg_v2.get_schema_version() == max(m.version for m in DEFAULT_MIGRATIONS)
        assert reg_v2.get_batch("phase1_batch") is not None
        backups = list((db_path.parent / "backups").glob("dataset_registry_pre_v1_*.sqlite"))
        assert len(backups) == 1
        assert reg_v2.verify_integrity()["ok"] is True


def test_cli_ingest_help_and_adapters_dry_run(tmp_path: Path) -> None:
    help_proc = _run_cli("ingest", "--help")
    assert help_proc.returncode == 0
    assert "--source" in help_proc.stdout
    assert "--snapshot" in help_proc.stdout
    assert "--dry-run" in help_proc.stdout

    store = tmp_path / "cli_store"
    colab_dir = build_colab_bundle(tmp_path / "cli_colab")
    man_dir = build_manual_bundle(tmp_path / "cli_manual")
    codex_dir = build_mini_codex_dataset(tmp_path / "cli_codex", snapshot_id="mini_snap_v1")

    for args in (
        ("ingest", "--source", "colab", "--path", str(colab_dir), "--storage-root", str(store), "--dry-run"),
        ("ingest", "--source", "manual", "--path", str(man_dir), "--storage-root", str(store), "--dry-run"),
        ("ingest", "--source", "codex", "--snapshot", "mini_snap_v1", "--path", str(codex_dir), "--storage-root", str(store), "--dry-run"),
    ):
        proc = _run_cli(*args)
        assert proc.returncode == 0, proc.stderr
        data = json.loads(proc.stdout)
        assert data["dry_run"] is True
        assert data["state"] == "PLAN"

    # Codex without --snapshot must fail with non-zero exit (never ingests live manifests!)
    bad_codex = _run_cli("ingest", "--source", "codex", "--path", str(codex_dir), "--storage-root", str(store))
    assert bad_codex.returncode != 0

