"""Unit tests for the SQLite processing registry."""

from __future__ import annotations

import json
from pathlib import Path
import sqlite3
import subprocess
import sys

import pytest

from recut_dataset.core.registry import (
    DEFAULT_MIGRATIONS,
    ProcessingRegistry,
    RegistryError,
    SchemaMigration,
)
from recut_dataset.core.schemas import (
    AcquisitionBatchRecord,
    AnnotationEntityType,
    AnnotationLevel,
    AnnotationRecord,
    AssetRecord,
    AssetType,
    BatchSourceType,
    ProductCategory,
    ProductRecord,
    ReferenceTargetPairRecord,
)

SHA_A = "a" * 64
SHA_B = "b" * 64


def test_registry_init_and_idempotent_reinit(tmp_path: Path) -> None:
    db_path = tmp_path / "registry" / "dataset_registry.sqlite"
    expected_versions = [m.version for m in DEFAULT_MIGRATIONS]
    with ProcessingRegistry(db_path) as reg:
        applied_1 = reg.initialize()
        assert applied_1 == expected_versions
        assert reg.get_schema_version() == max(expected_versions)
        tables = set(reg.list_tables())
        for required in (
            "schema_migrations",
            "ingestion_batches",
            "content_objects",
            "assets",
            "products",
            "pairs",
            "pair_references",
            "annotations",
            "pipeline_runs",
            "stage_runs",
            "artifacts",
            "source_mappings",
            "batch_memberships",
            "ingestion_receipts",
            "ingestion_conflicts",
            "content_fingerprints",
            "duplicate_candidates",
            "readiness_decisions",
            "annotation_requests",
            "semantic_decisions",
            "gold_labels",
        ):
            assert required in tables

        # Repeated initialization is a safe no-op
        applied_2 = reg.initialize()
        assert applied_2 == []
        assert reg.get_schema_version() == max(expected_versions)


def test_schema_migration_forward_and_checksum_guard(tmp_path: Path) -> None:
    db_path = tmp_path / "registry.sqlite"
    base_versions = [m.version for m in DEFAULT_MIGRATIONS]
    next_ver = max(base_versions) + 1
    with ProcessingRegistry(db_path) as reg:
        assert reg.initialize() == base_versions

    m_next = SchemaMigration(
        version=next_ver,
        name="add_future_dataset_releases_stub",
        statements=(
            "CREATE TABLE IF NOT EXISTS dataset_releases (release_id TEXT PRIMARY KEY, created_at TEXT NOT NULL)",
        ),
    )
    with ProcessingRegistry(db_path, migrations=(*DEFAULT_MIGRATIONS, m_next)) as reg:
        assert reg.initialize() == [next_ver]
        assert reg.get_schema_version() == next_ver
        assert "dataset_releases" in reg.list_tables()

    # Tampered migration definition for already-applied version must fail closed
    tampered = SchemaMigration(
        version=next_ver,
        name="add_future_dataset_releases_stub",
        statements=("CREATE TABLE IF NOT EXISTS different_table (id TEXT PRIMARY KEY)",),
    )
    with ProcessingRegistry(db_path, migrations=(*DEFAULT_MIGRATIONS, tampered)) as reg:
        with pytest.raises(RegistryError, match="checksum mismatch"):
            reg.initialize()


def test_foreign_key_enforcement_and_unique_constraints(tmp_path: Path) -> None:
    db_path = tmp_path / "registry.sqlite"
    with ProcessingRegistry(db_path) as reg:
        reg.initialize()

        # Asset with non-existent source_batch_id fails FK enforcement
        orphan_asset = AssetRecord(
            asset_id="asset_orphan",
            content_sha256=SHA_A,
            storage_path="bronze/orphan.png",
            source_batch_id="missing_batch",
            media_type="image/png",
            file_size_bytes=123,
        )
        with pytest.raises(sqlite3.IntegrityError):
            reg.register_asset(orphan_asset)

        # Register batch & asset properly
        reg.register_batch(
            AcquisitionBatchRecord(
                batch_id="batch_1",
                source_type=BatchSourceType.FIXTURE_TEST,
                source_identifier="test",
                expected_asset_count=2,
            )
        )
        assert reg.register_asset(
            AssetRecord(
                asset_id="asset_1",
                content_sha256=SHA_A,
                storage_path="bronze/img_1.png",
                source_batch_id="batch_1",
                asset_type=AssetType.REFERENCE,
                media_type="image/png",
                file_size_bytes=123,
            )
        ) is True

        # Unique constraint on (source_batch_id, storage_path)
        with pytest.raises(sqlite3.IntegrityError):
            reg.register_asset(
                AssetRecord(
                    asset_id="asset_1_conflict_path",
                    content_sha256=SHA_B,
                    storage_path="bronze/img_1.png",
                    source_batch_id="batch_1",
                    media_type="image/png",
                    file_size_bytes=123,
                )
            )

        # Duplicate content bytes with DIFFERENT logical asset_id & path is ALLOWED (1 content_object, 2 assets)
        assert reg.register_asset(
            AssetRecord(
                asset_id="asset_2_same_bytes",
                content_sha256=SHA_A,
                storage_path="bronze/img_2.png",
                source_batch_id="batch_1",
                asset_type=AssetType.TARGET,
                media_type="image/png",
                file_size_bytes=123,
            )
        ) is True
        assert len(reg.list_content_objects()) == 1
        assert len(reg.list_assets()) == 2

        # Pair with missing SKU fails FK enforcement
        with pytest.raises(sqlite3.IntegrityError):
            reg.register_pair(
                ReferenceTargetPairRecord(
                    pair_id="pair_1",
                    sku_id="missing_sku",
                    reference_asset_ids=["asset_1"],
                    target_asset_id="asset_2_same_bytes",
                )
            )

        reg.register_product(
            ProductRecord(
                sku_id="sku_1",
                product_family_id="fam_1",
                category=ProductCategory.SERUM,
                brand="BrandA",
                product_name="SerumA",
            )
        )
        reg.register_pair(
            ReferenceTargetPairRecord(
                pair_id="pair_1",
                sku_id="sku_1",
                reference_asset_ids=["asset_1"],
                target_asset_id="asset_2_same_bytes",
            )
        )

        # Annotation idempotency on unique (entity_type, entity_id, annotation_level, input_fingerprint)
        ann = AnnotationRecord(
            annotation_id="ann_1",
            entity_type=AnnotationEntityType.ASSET,
            entity_id="asset_1",
            annotation_level=AnnotationLevel.LEVEL_2_IMAGE,
            annotation_payload={"group_05_semantic_role": {"primary_role": "hero"}},
            provider="test",
            model_identifier="mock",
            prompt_version="v1",
            input_fingerprint=SHA_A,
        )
        assert reg.register_annotation(ann) is True
        assert reg.register_annotation(ann) is False


def test_transaction_rollback_and_cross_process_persistence(tmp_path: Path) -> None:
    db_path = tmp_path / "persist.sqlite"
    with ProcessingRegistry(db_path) as reg:
        reg.initialize()
        reg.register_batch(
            AcquisitionBatchRecord(
                batch_id="batch_committed",
                source_type=BatchSourceType.MANUAL_COLLECTION,
                source_identifier="manual_01",
                expected_asset_count=1,
            )
        )

        # Force rollback inside transaction
        with pytest.raises(RuntimeError, match="forced_abort"):
            with reg.transaction() as conn:
                conn.execute(
                    """
                    INSERT INTO ingestion_batches (
                        batch_id, source_type, source_identifier, manifest_checksum,
                        expected_asset_count, ingestion_status, schema_version, created_at, completed_at
                    ) VALUES (?, ?, ?, NULL, 1, 'pending', '1.0.0', '2026-01-01T00:00:00+00:00', NULL)
                    """,
                    ("batch_rolled_back", "manual_collection", "manual_02"),
                )
                raise RuntimeError("forced_abort")

    # Verify persistence from a completely separate Python process
    code = (
        "import json; from pathlib import Path; "
        "from recut_dataset.core.registry import ProcessingRegistry; "
        f"reg = ProcessingRegistry(Path({str(db_path)!r})); "
        "summary = reg.get_summary(); "
        "rows = [r['batch_id'] for r in reg.connect().execute('SELECT batch_id FROM ingestion_batches')]; "
        "reg.close(); "
        "print(json.dumps({'batches': rows, 'schema_version': summary['schema_version']}))"
    )
    proc = subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(Path(__file__).resolve().parents[2]),
        capture_output=True,
        text=True,
        check=True,
    )
    result = json.loads(proc.stdout)
    assert result["schema_version"] == max(m.version for m in DEFAULT_MIGRATIONS)
    assert result["batches"] == ["batch_committed"]
