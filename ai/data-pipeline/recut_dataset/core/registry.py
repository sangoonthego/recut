"""Persistent SQLite processing registry with forward migrations, FK enforcement, and lock retry."""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import time
from typing import Any, Callable, Iterator, Sequence, TypeVar

from .schemas import (
    AcquisitionBatchRecord,
    AnnotationRecord,
    AssetRecord,
    ContentObjectRecord,
    PipelineRunStatus,
    ProcessingArtifactRecord,
    ProductRecord,
    ReferenceTargetPairRecord,
    StageRunStatus,
)

T = TypeVar("T")


def _utc_iso(dt: datetime | None = None) -> str:
    value = datetime.now(timezone.utc) if dt is None else (
        dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    )
    return value.isoformat()


class RegistryError(RuntimeError):
    """Raised on registry migration, integrity, or connection failures."""


class ConcurrentExecutionError(RuntimeError):
    """Raised when another active process already holds the registry execution lock."""


class ExecutionLock:
    """Cross-process exclusive OS-level file lock protecting single-writer operations.

    Prevents concurrent ingestion/pipeline executions and ensures interrupted-run
    recovery can never mark an active process's RUNNING records as failed.
    """

    def __init__(self, lock_path: Path | str, *, operation: str = "idep") -> None:
        self.lock_path = Path(lock_path)
        self.operation = operation
        self._handle: Any = None

    def acquire(self) -> None:
        if self._handle is not None:
            return
        self.lock_path.parent.mkdir(parents=True, exist_ok=True)
        handle = self.lock_path.open("a+b")
        try:
            if handle.tell() == 0:
                handle.write(b" ")
                handle.flush()
            handle.seek(0)
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            # Write lock owner metadata after byte 0 (leaving locked byte 0 intact)
            meta = json.dumps(
                {"pid": os.getpid(), "operation": self.operation, "acquired_at_utc": _utc_iso()},
                sort_keys=True,
            ).encode("utf-8")
            handle.seek(1)
            handle.truncate(1)
            handle.write(b"\n" + meta + b"\n")
            handle.flush()
            self._handle = handle
        except OSError as exc:
            handle.close()
            raise ConcurrentExecutionError(
                f"Another active process already holds the IDEP execution lock at {self.lock_path}"
            ) from exc

    def release(self) -> None:
        if self._handle is None:
            return
        handle = self._handle
        self._handle = None
        try:
            if os.name == "nt":
                import msvcrt

                handle.seek(0)
                try:
                    msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
                except OSError:
                    pass
            else:
                import fcntl

                try:
                    fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
                except OSError:
                    pass
        finally:
            handle.close()

    def __enter__(self) -> ExecutionLock:
        self.acquire()
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.release()


@dataclass(frozen=True)
class SchemaMigration:
    version: int
    name: str
    statements: tuple[str, ...]

    @property
    def checksum(self) -> str:
        body = "\n;\n".join(stmt.strip() for stmt in self.statements)
        return hashlib.sha256(body.encode("utf-8")).hexdigest()


MIGRATION_0001 = SchemaMigration(
    version=1,
    name="initial_idep_foundation",
    statements=(
        """
        CREATE TABLE IF NOT EXISTS ingestion_batches (
            batch_id TEXT PRIMARY KEY,
            source_type TEXT NOT NULL,
            source_identifier TEXT NOT NULL,
            manifest_checksum TEXT,
            expected_asset_count INTEGER NOT NULL CHECK (expected_asset_count >= 0),
            ingestion_status TEXT NOT NULL,
            schema_version TEXT NOT NULL,
            created_at TEXT NOT NULL,
            completed_at TEXT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS content_objects (
            content_sha256 TEXT PRIMARY KEY CHECK (length(content_sha256) = 64),
            media_type TEXT NOT NULL,
            width INTEGER CHECK (width IS NULL OR width > 0),
            height INTEGER CHECK (height IS NULL OR height > 0),
            file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
            canonical_storage_path TEXT,
            first_seen_at TEXT NOT NULL,
            schema_version TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS assets (
            asset_id TEXT PRIMARY KEY,
            content_sha256 TEXT NOT NULL,
            storage_root_id TEXT NOT NULL,
            storage_path TEXT NOT NULL,
            source_batch_id TEXT NOT NULL,
            asset_type TEXT NOT NULL,
            media_type TEXT NOT NULL,
            width INTEGER CHECK (width IS NULL OR width > 0),
            height INTEGER CHECK (height IS NULL OR height > 0),
            file_size_bytes INTEGER NOT NULL CHECK (file_size_bytes > 0),
            source_provenance_json TEXT NOT NULL,
            acquired_at TEXT NOT NULL,
            quality_status TEXT NOT NULL,
            training_rights_status TEXT NOT NULL,
            training_approved INTEGER NOT NULL DEFAULT 0 CHECK (training_approved IN (0, 1)),
            schema_version TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (content_sha256) REFERENCES content_objects(content_sha256) ON DELETE RESTRICT,
            FOREIGN KEY (source_batch_id) REFERENCES ingestion_batches(batch_id) ON DELETE RESTRICT,
            UNIQUE (source_batch_id, storage_path)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS products (
            sku_id TEXT PRIMARY KEY,
            product_family_id TEXT NOT NULL,
            category TEXT NOT NULL,
            product_subtype TEXT,
            brand TEXT NOT NULL,
            product_name TEXT NOT NULL,
            formulation TEXT,
            volume TEXT,
            packaging_version TEXT,
            identity_evidence_json TEXT NOT NULL,
            verification_status TEXT NOT NULL,
            schema_version TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS pairs (
            pair_id TEXT PRIMARY KEY,
            sku_id TEXT NOT NULL,
            reference_asset_ids_json TEXT NOT NULL,
            target_asset_id TEXT NOT NULL,
            pair_type TEXT NOT NULL,
            identity_status TEXT NOT NULL,
            review_status TEXT NOT NULL,
            training_eligibility TEXT NOT NULL,
            schema_version TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (sku_id) REFERENCES products(sku_id) ON DELETE RESTRICT,
            FOREIGN KEY (target_asset_id) REFERENCES assets(asset_id) ON DELETE RESTRICT,
            UNIQUE (sku_id, reference_asset_ids_json, target_asset_id)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS pair_references (
            pair_id TEXT NOT NULL,
            ref_ordinal INTEGER NOT NULL CHECK (ref_ordinal >= 0),
            asset_id TEXT NOT NULL,
            PRIMARY KEY (pair_id, ref_ordinal),
            UNIQUE (pair_id, asset_id),
            FOREIGN KEY (pair_id) REFERENCES pairs(pair_id) ON DELETE CASCADE,
            FOREIGN KEY (asset_id) REFERENCES assets(asset_id) ON DELETE RESTRICT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS annotations (
            annotation_id TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL CHECK (entity_type IN ('product', 'asset', 'pair')),
            entity_id TEXT NOT NULL,
            annotation_level TEXT NOT NULL CHECK (annotation_level IN ('level_1_product', 'level_2_image', 'level_3_pair')),
            annotation_payload_json TEXT NOT NULL,
            annotation_schema_version TEXT NOT NULL,
            provider TEXT NOT NULL,
            model_identifier TEXT NOT NULL,
            model_revision TEXT,
            prompt_version TEXT NOT NULL,
            evidence_json TEXT NOT NULL,
            verification_status TEXT NOT NULL,
            input_fingerprint TEXT NOT NULL CHECK (length(input_fingerprint) = 64),
            created_at TEXT NOT NULL,
            UNIQUE (entity_type, entity_id, annotation_level, input_fingerprint)
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS pipeline_runs (
            run_id TEXT PRIMARY KEY,
            pipeline_version TEXT NOT NULL,
            config_fingerprint TEXT NOT NULL,
            execution_mode TEXT NOT NULL,
            status TEXT NOT NULL,
            started_at TEXT NOT NULL,
            completed_at TEXT,
            metrics_json TEXT NOT NULL,
            report_path TEXT,
            error_summary TEXT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS stage_runs (
            stage_run_id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            stage_name TEXT NOT NULL,
            stage_version TEXT NOT NULL,
            scope TEXT NOT NULL,
            scope_entity_id TEXT NOT NULL,
            input_fingerprint TEXT NOT NULL CHECK (length(input_fingerprint) = 64),
            status TEXT NOT NULL CHECK (status IN ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'BLOCKED')),
            cache_hit INTEGER NOT NULL DEFAULT 0 CHECK (cache_hit IN (0, 1)),
            reused_from_stage_run_id TEXT,
            started_at TEXT NOT NULL,
            completed_at TEXT,
            duration_ms REAL,
            error_code TEXT,
            error_message TEXT,
            recovery_note TEXT,
            attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number >= 1),
            FOREIGN KEY (run_id) REFERENCES pipeline_runs(run_id) ON DELETE RESTRICT,
            FOREIGN KEY (reused_from_stage_run_id) REFERENCES stage_runs(stage_run_id) ON DELETE SET NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS artifacts (
            artifact_id TEXT PRIMARY KEY,
            stage_name TEXT NOT NULL,
            stage_version TEXT NOT NULL,
            stage_run_id TEXT NOT NULL,
            input_fingerprint TEXT NOT NULL CHECK (length(input_fingerprint) = 64),
            artifact_checksum TEXT NOT NULL CHECK (length(artifact_checksum) = 64),
            artifact_path TEXT NOT NULL,
            artifact_type TEXT NOT NULL,
            byte_size INTEGER NOT NULL DEFAULT 0 CHECK (byte_size >= 0),
            metadata_json TEXT NOT NULL,
            is_valid INTEGER NOT NULL DEFAULT 1 CHECK (is_valid IN (0, 1)),
            invalidated_at TEXT,
            invalidation_reason TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (stage_run_id) REFERENCES stage_runs(stage_run_id) ON DELETE RESTRICT,
            UNIQUE (stage_name, input_fingerprint, artifact_type, artifact_checksum)
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_assets_content_sha256 ON assets(content_sha256)",
        "CREATE INDEX IF NOT EXISTS idx_assets_source_batch_id ON assets(source_batch_id)",
        "CREATE INDEX IF NOT EXISTS idx_assets_asset_type ON assets(asset_type)",
        "CREATE INDEX IF NOT EXISTS idx_products_family ON products(product_family_id)",
        "CREATE INDEX IF NOT EXISTS idx_products_category ON products(category)",
        "CREATE INDEX IF NOT EXISTS idx_pairs_sku ON pairs(sku_id)",
        "CREATE INDEX IF NOT EXISTS idx_pairs_target ON pairs(target_asset_id)",
        "CREATE INDEX IF NOT EXISTS idx_annotations_entity ON annotations(entity_type, entity_id)",
        "CREATE INDEX IF NOT EXISTS idx_annotations_fingerprint ON annotations(input_fingerprint)",
        "CREATE INDEX IF NOT EXISTS idx_stage_runs_lookup ON stage_runs(stage_name, input_fingerprint, status)",
        "CREATE INDEX IF NOT EXISTS idx_stage_runs_run_id ON stage_runs(run_id)",
        "CREATE INDEX IF NOT EXISTS idx_stage_runs_status ON stage_runs(status)",
        "CREATE INDEX IF NOT EXISTS idx_artifacts_lookup ON artifacts(stage_name, input_fingerprint, is_valid)",
        "CREATE INDEX IF NOT EXISTS idx_artifacts_stage_run ON artifacts(stage_run_id)",
    ),
)

MIGRATION_0002 = SchemaMigration(
    version=2,
    name="unified_ingestion_tables",
    statements=(
        """
        CREATE TABLE IF NOT EXISTS source_mappings (
            source_namespace TEXT NOT NULL,
            entity_type TEXT NOT NULL CHECK (entity_type IN ('asset', 'product', 'pair')),
            source_local_id TEXT NOT NULL,
            canonical_id TEXT NOT NULL,
            first_batch_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (source_namespace, entity_type, source_local_id),
            FOREIGN KEY (first_batch_id) REFERENCES ingestion_batches(batch_id) ON DELETE RESTRICT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS batch_memberships (
            batch_id TEXT NOT NULL,
            entity_type TEXT NOT NULL CHECK (entity_type IN ('asset', 'product', 'pair', 'content_object')),
            entity_id TEXT NOT NULL,
            source_local_id TEXT,
            action TEXT NOT NULL,
            recorded_at TEXT NOT NULL,
            PRIMARY KEY (batch_id, entity_type, entity_id),
            FOREIGN KEY (batch_id) REFERENCES ingestion_batches(batch_id) ON DELETE RESTRICT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS ingestion_receipts (
            receipt_id TEXT PRIMARY KEY,
            batch_id TEXT NOT NULL,
            source_type TEXT NOT NULL,
            source_namespace TEXT NOT NULL,
            source_identifier TEXT NOT NULL,
            manifest_checksum TEXT NOT NULL,
            state TEXT NOT NULL CHECK (
                state IN (
                    'DISCOVER', 'PLAN', 'VALIDATE', 'STAGE_OBJECTS',
                    'COMMIT_REGISTRY', 'VERIFY', 'COMPLETED', 'FAILED', 'BLOCKED'
                )
            ),
            dry_run INTEGER NOT NULL DEFAULT 0 CHECK (dry_run IN (0, 1)),
            started_at TEXT NOT NULL,
            completed_at TEXT,
            owner_pid INTEGER,
            summary_json TEXT NOT NULL,
            receipt_path TEXT,
            error_message TEXT,
            FOREIGN KEY (batch_id) REFERENCES ingestion_batches(batch_id) ON DELETE RESTRICT
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS ingestion_conflicts (
            conflict_id TEXT PRIMARY KEY,
            batch_id TEXT NOT NULL,
            receipt_id TEXT,
            entity_type TEXT NOT NULL,
            source_namespace TEXT NOT NULL,
            source_local_id TEXT NOT NULL,
            canonical_id TEXT,
            conflict_type TEXT NOT NULL,
            resolution_status TEXT NOT NULL DEFAULT 'OPEN' CHECK (resolution_status IN ('OPEN', 'RESOLVED', 'IGNORED')),
            existing_snapshot_json TEXT,
            incoming_snapshot_json TEXT,
            detail TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_source_mappings_canonical ON source_mappings(entity_type, canonical_id)",
        "CREATE INDEX IF NOT EXISTS idx_batch_memberships_entity ON batch_memberships(entity_type, entity_id)",
        "CREATE INDEX IF NOT EXISTS idx_ingestion_receipts_batch ON ingestion_receipts(batch_id)",
        "CREATE INDEX IF NOT EXISTS idx_ingestion_receipts_state ON ingestion_receipts(state)",
        "CREATE INDEX IF NOT EXISTS idx_ingestion_conflicts_batch ON ingestion_conflicts(batch_id)",
        "CREATE INDEX IF NOT EXISTS idx_ingestion_conflicts_entity ON ingestion_conflicts(entity_type, source_namespace, source_local_id)",
    ),
)

DEFAULT_MIGRATIONS: tuple[SchemaMigration, ...] = (MIGRATION_0001, MIGRATION_0002)


class ProcessingRegistry:
    """Single-writer SQLite registry for incremental dataset engineering state."""

    def __init__(
        self,
        db_path: Path | str,
        *,
        busy_timeout_ms: int = 5000,
        max_retries: int = 5,
        retry_backoff_ms: int = 50,
        enable_wal: bool = True,
        migrations: Sequence[SchemaMigration] = DEFAULT_MIGRATIONS,
    ) -> None:
        self.db_path = Path(db_path)
        self.busy_timeout_ms = busy_timeout_ms
        self.max_retries = max_retries
        self.retry_backoff_ms = retry_backoff_ms
        self.enable_wal = enable_wal
        self.migrations = tuple(sorted(migrations, key=lambda m: m.version))
        self._conn: sqlite3.Connection | None = None
        self.journal_mode: str = "unknown"

    def connect(self) -> sqlite3.Connection:
        if self._conn is not None:
            return self._conn
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(
            str(self.db_path),
            timeout=self.busy_timeout_ms / 1000.0,
            isolation_level=None,  # Explicit transaction control
        )
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute(f"PRAGMA busy_timeout = {int(self.busy_timeout_ms)}")
        if self.enable_wal:
            try:
                row = conn.execute("PRAGMA journal_mode = WAL").fetchone()
                self.journal_mode = str(row[0]).lower() if row else "unknown"
            except sqlite3.OperationalError:
                self.journal_mode = "delete"
        else:
            row = conn.execute("PRAGMA journal_mode").fetchone()
            self.journal_mode = str(row[0]).lower() if row else "unknown"
        conn.execute("PRAGMA synchronous = NORMAL")
        self._conn = conn
        return conn

    def close(self) -> None:
        if self._conn is not None:
            self._conn.close()
            self._conn = None

    def __enter__(self) -> ProcessingRegistry:
        self.connect()
        return self

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        self.close()

    def _with_lock_retry(self, fn: Callable[[], T]) -> T:
        attempt = 0
        while True:
            try:
                return fn()
            except sqlite3.OperationalError as exc:
                msg = str(exc).lower()
                transient = "locked" in msg or "busy" in msg
                if not transient or attempt >= self.max_retries:
                    raise
                sleep_s = (self.retry_backoff_ms / 1000.0) * (2**attempt)
                time.sleep(sleep_s)
                attempt += 1

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        conn = self.connect()

        def _begin() -> None:
            conn.execute("BEGIN IMMEDIATE")

        self._with_lock_retry(_begin)
        try:
            yield conn
        except BaseException:
            conn.execute("ROLLBACK")
            raise
        else:
            self._with_lock_retry(lambda: conn.execute("COMMIT"))

    @property
    def lock_path(self) -> Path:
        return self.db_path.parent / ".idep.lock"

    def execution_lock(self, *, operation: str = "idep") -> ExecutionLock:
        return ExecutionLock(self.lock_path, operation=operation)

    def backup_database(self, backup_dir: Path | None = None) -> Path | None:
        """Create a consistent SQLite online backup before schema migrations."""
        if not self.db_path.is_file() or self.db_path.stat().st_size == 0:
            return None
        dest_dir = backup_dir or (self.db_path.parent / "backups")
        dest_dir.mkdir(parents=True, exist_ok=True)
        cur_ver = self.get_schema_version()
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        dest_path = dest_dir / f"{self.db_path.stem}_pre_v{cur_ver}_{stamp}.sqlite"
        src_conn = self.connect()
        dst_conn = sqlite3.connect(str(dest_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
        return dest_path

    def initialize(self, *, backup_on_upgrade: bool = True) -> list[int]:
        """Idempotently initialize schema_migrations and apply pending forward migrations."""
        applied_now: list[int] = []
        if backup_on_upgrade and self.db_path.is_file() and self.db_path.stat().st_size > 0:
            cur_ver = self.get_schema_version()
            if cur_ver > 0 and any(m.version > cur_ver for m in self.migrations):
                self.backup_database()
        with self.transaction() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    version INTEGER PRIMARY KEY,
                    name TEXT NOT NULL,
                    checksum TEXT NOT NULL,
                    applied_at TEXT NOT NULL
                )
                """
            )
            existing = {
                int(row["version"]): (str(row["name"]), str(row["checksum"]))
                for row in conn.execute("SELECT version, name, checksum FROM schema_migrations")
            }
            for migration in self.migrations:
                if migration.version in existing:
                    ex_name, ex_checksum = existing[migration.version]
                    if ex_checksum != migration.checksum:
                        raise RegistryError(
                            f"Migration {migration.version} ({ex_name}) checksum mismatch: "
                            f"expected {ex_checksum}, got {migration.checksum}"
                        )
                    continue
                for stmt in migration.statements:
                    conn.execute(stmt)
                conn.execute(
                    """
                    INSERT INTO schema_migrations (version, name, checksum, applied_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    (migration.version, migration.name, migration.checksum, _utc_iso()),
                )
                applied_now.append(migration.version)
        return applied_now

    def get_schema_version(self) -> int:
        conn = self.connect()
        try:
            row = conn.execute("SELECT MAX(version) AS v FROM schema_migrations").fetchone()
            return int(row["v"]) if row and row["v"] is not None else 0
        except sqlite3.OperationalError:
            return 0

    def list_tables(self) -> list[str]:
        conn = self.connect()
        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall()
        return [str(r["name"]) for r in rows]

    # --- Entity Upserts / Lookups ---

    def register_batch(self, batch: AcquisitionBatchRecord) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO ingestion_batches (
                    batch_id, source_type, source_identifier, manifest_checksum,
                    expected_asset_count, ingestion_status, schema_version,
                    created_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(batch_id) DO UPDATE SET
                    manifest_checksum = COALESCE(excluded.manifest_checksum, ingestion_batches.manifest_checksum),
                    expected_asset_count = excluded.expected_asset_count,
                    ingestion_status = excluded.ingestion_status,
                    completed_at = COALESCE(excluded.completed_at, ingestion_batches.completed_at)
                """,
                (
                    batch.batch_id,
                    batch.source_type.value,
                    batch.source_identifier,
                    batch.manifest_checksum,
                    batch.expected_asset_count,
                    batch.ingestion_status.value,
                    batch.schema_version,
                    _utc_iso(batch.created_at),
                    _utc_iso(batch.completed_at) if batch.completed_at else None,
                ),
            )

    def register_content_object(self, obj: ContentObjectRecord) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO content_objects (
                    content_sha256, media_type, width, height, file_size_bytes,
                    canonical_storage_path, first_seen_at, schema_version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(content_sha256) DO NOTHING
                """,
                (
                    obj.content_sha256,
                    obj.media_type,
                    obj.width,
                    obj.height,
                    obj.file_size_bytes,
                    obj.canonical_storage_path,
                    _utc_iso(obj.first_seen_at),
                    obj.schema_version,
                ),
            )

    def register_asset(self, asset: AssetRecord) -> bool:
        """Idempotently register a logical asset and its underlying content object.

        Returns True if a new logical asset row was inserted, False if already present.
        """
        now = _utc_iso()
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO content_objects (
                    content_sha256, media_type, width, height, file_size_bytes,
                    canonical_storage_path, first_seen_at, schema_version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(content_sha256) DO NOTHING
                """,
                (
                    asset.content_sha256,
                    asset.media_type,
                    asset.width,
                    asset.height,
                    asset.file_size_bytes,
                    asset.storage_path,
                    _utc_iso(asset.acquired_at),
                    asset.schema_version,
                ),
            )
            existing = conn.execute(
                "SELECT asset_id FROM assets WHERE asset_id = ?",
                (asset.asset_id,),
            ).fetchone()
            if existing is not None:
                return False
            conn.execute(
                """
                INSERT INTO assets (
                    asset_id, content_sha256, storage_root_id, storage_path,
                    source_batch_id, asset_type, media_type, width, height,
                    file_size_bytes, source_provenance_json, acquired_at,
                    quality_status, training_rights_status, training_approved,
                    schema_version, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    asset.asset_id,
                    asset.content_sha256,
                    asset.storage_root_id,
                    asset.storage_path,
                    asset.source_batch_id,
                    asset.asset_type.value,
                    asset.media_type,
                    asset.width,
                    asset.height,
                    asset.file_size_bytes,
                    json.dumps(asset.source_provenance.model_dump(mode="json"), sort_keys=True),
                    _utc_iso(asset.acquired_at),
                    asset.quality_status.value,
                    asset.training_rights_status.value,
                    1 if asset.training_approved else 0,
                    asset.schema_version,
                    now,
                    now,
                ),
            )
            return True

    def list_assets(self) -> list[dict[str, Any]]:
        conn = self.connect()
        rows = conn.execute("SELECT * FROM assets ORDER BY asset_id").fetchall()
        return [dict(r) for r in rows]

    def list_content_objects(self) -> list[dict[str, Any]]:
        conn = self.connect()
        rows = conn.execute("SELECT * FROM content_objects ORDER BY content_sha256").fetchall()
        return [dict(r) for r in rows]

    def register_product(self, product: ProductRecord) -> None:
        now = _utc_iso()
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO products (
                    sku_id, product_family_id, category, product_subtype,
                    brand, product_name, formulation, volume, packaging_version,
                    identity_evidence_json, verification_status, schema_version,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(sku_id) DO UPDATE SET
                    product_family_id = excluded.product_family_id,
                    category = excluded.category,
                    product_subtype = excluded.product_subtype,
                    brand = excluded.brand,
                    product_name = excluded.product_name,
                    formulation = excluded.formulation,
                    volume = excluded.volume,
                    packaging_version = excluded.packaging_version,
                    identity_evidence_json = excluded.identity_evidence_json,
                    verification_status = excluded.verification_status,
                    updated_at = excluded.updated_at
                """,
                (
                    product.sku_id,
                    product.product_family_id,
                    product.category.value,
                    product.product_subtype,
                    product.brand,
                    product.product_name,
                    product.formulation,
                    product.volume,
                    product.packaging_version,
                    json.dumps(product.identity_evidence, sort_keys=True),
                    product.verification_status.value,
                    product.schema_version,
                    now,
                    now,
                ),
            )

    def register_pair(self, pair: ReferenceTargetPairRecord) -> None:
        now = _utc_iso()
        refs_json = json.dumps(pair.reference_asset_ids)
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO pairs (
                    pair_id, sku_id, reference_asset_ids_json, target_asset_id,
                    pair_type, identity_status, review_status, training_eligibility,
                    schema_version, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(pair_id) DO UPDATE SET
                    identity_status = excluded.identity_status,
                    review_status = excluded.review_status,
                    training_eligibility = excluded.training_eligibility,
                    updated_at = excluded.updated_at
                """,
                (
                    pair.pair_id,
                    pair.sku_id,
                    refs_json,
                    pair.target_asset_id,
                    pair.pair_type.value,
                    pair.identity_status.value,
                    pair.review_status.value,
                    pair.training_eligibility.value,
                    pair.schema_version,
                    now,
                    now,
                ),
            )
            conn.execute("DELETE FROM pair_references WHERE pair_id = ?", (pair.pair_id,))
            for ordinal, ref_id in enumerate(pair.reference_asset_ids):
                conn.execute(
                    """
                    INSERT INTO pair_references (pair_id, ref_ordinal, asset_id)
                    VALUES (?, ?, ?)
                    """,
                    (pair.pair_id, ordinal, ref_id),
                )

    def register_annotation(self, annotation: AnnotationRecord) -> bool:
        with self.transaction() as conn:
            existing = conn.execute(
                """
                SELECT annotation_id FROM annotations
                WHERE entity_type = ? AND entity_id = ? AND annotation_level = ? AND input_fingerprint = ?
                """,
                (
                    annotation.entity_type.value,
                    annotation.entity_id,
                    annotation.annotation_level.value,
                    annotation.input_fingerprint,
                ),
            ).fetchone()
            if existing is not None:
                return False
            conn.execute(
                """
                INSERT INTO annotations (
                    annotation_id, entity_type, entity_id, annotation_level,
                    annotation_payload_json, annotation_schema_version, provider,
                    model_identifier, model_revision, prompt_version, evidence_json,
                    verification_status, input_fingerprint, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    annotation.annotation_id,
                    annotation.entity_type.value,
                    annotation.entity_id,
                    annotation.annotation_level.value,
                    json.dumps(annotation.annotation_payload, sort_keys=True),
                    annotation.annotation_schema_version,
                    annotation.provider,
                    annotation.model_identifier,
                    annotation.model_revision,
                    annotation.prompt_version,
                    json.dumps(annotation.evidence),
                    annotation.verification_status.value,
                    annotation.input_fingerprint,
                    _utc_iso(annotation.created_at),
                ),
            )
            return True

    # --- Pipeline & Stage Run Persistence ---

    def create_pipeline_run(
        self,
        *,
        run_id: str,
        pipeline_version: str,
        config_fingerprint: str,
        execution_mode: str,
        started_at: datetime | None = None,
    ) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO pipeline_runs (
                    run_id, pipeline_version, config_fingerprint, execution_mode,
                    status, started_at, completed_at, metrics_json, report_path, error_summary
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, '{}', NULL, NULL)
                """,
                (
                    run_id,
                    pipeline_version,
                    config_fingerprint,
                    execution_mode,
                    PipelineRunStatus.RUNNING.value,
                    _utc_iso(started_at),
                ),
            )

    def complete_pipeline_run(
        self,
        *,
        run_id: str,
        status: PipelineRunStatus,
        metrics: dict[str, Any],
        report_path: str | None = None,
        error_summary: str | None = None,
        completed_at: datetime | None = None,
    ) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                UPDATE pipeline_runs
                SET status = ?, completed_at = ?, metrics_json = ?, report_path = ?, error_summary = ?
                WHERE run_id = ?
                """,
                (
                    status.value,
                    _utc_iso(completed_at),
                    json.dumps(metrics, sort_keys=True),
                    report_path,
                    error_summary,
                    run_id,
                ),
            )

    def create_stage_run(
        self,
        *,
        stage_run_id: str,
        run_id: str,
        stage_name: str,
        stage_version: str,
        scope: str,
        scope_entity_id: str,
        input_fingerprint: str,
        status: StageRunStatus,
        cache_hit: bool = False,
        reused_from_stage_run_id: str | None = None,
        attempt_number: int = 1,
        error_code: str | None = None,
        error_message: str | None = None,
        started_at: datetime | None = None,
        completed_at: datetime | None = None,
        duration_ms: float | None = None,
    ) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO stage_runs (
                    stage_run_id, run_id, stage_name, stage_version, scope,
                    scope_entity_id, input_fingerprint, status, cache_hit,
                    reused_from_stage_run_id, started_at, completed_at, duration_ms,
                    error_code, error_message, recovery_note, attempt_number
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
                """,
                (
                    stage_run_id,
                    run_id,
                    stage_name,
                    stage_version,
                    scope,
                    scope_entity_id,
                    input_fingerprint,
                    status.value,
                    1 if cache_hit else 0,
                    reused_from_stage_run_id,
                    _utc_iso(started_at),
                    _utc_iso(completed_at) if completed_at else None,
                    duration_ms,
                    error_code,
                    error_message,
                    attempt_number,
                ),
            )

    def update_stage_run(
        self,
        *,
        stage_run_id: str,
        status: StageRunStatus,
        completed_at: datetime | None = None,
        duration_ms: float | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
        recovery_note: str | None = None,
    ) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                UPDATE stage_runs
                SET status = ?, completed_at = ?, duration_ms = ?,
                    error_code = COALESCE(?, error_code),
                    error_message = COALESCE(?, error_message),
                    recovery_note = COALESCE(?, recovery_note)
                WHERE stage_run_id = ?
                """,
                (
                    status.value,
                    _utc_iso(completed_at),
                    duration_ms,
                    error_code,
                    error_message,
                    recovery_note,
                    stage_run_id,
                ),
            )

    def register_artifact(self, artifact: ProcessingArtifactRecord, stage_run_id: str) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO artifacts (
                    artifact_id, stage_name, stage_version, stage_run_id,
                    input_fingerprint, artifact_checksum, artifact_path,
                    artifact_type, byte_size, metadata_json, is_valid,
                    invalidated_at, invalidation_reason, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL, ?)
                ON CONFLICT(stage_name, input_fingerprint, artifact_type, artifact_checksum)
                DO UPDATE SET
                    is_valid = 1,
                    invalidated_at = NULL,
                    invalidation_reason = NULL,
                    stage_run_id = excluded.stage_run_id
                """,
                (
                    artifact.artifact_id,
                    artifact.stage_name,
                    artifact.stage_version,
                    stage_run_id,
                    artifact.input_fingerprint,
                    artifact.artifact_checksum,
                    artifact.artifact_path,
                    artifact.artifact_type,
                    artifact.byte_size,
                    json.dumps(artifact.metadata, sort_keys=True),
                    _utc_iso(artifact.created_at),
                ),
            )

    def find_successful_stage_run(
        self,
        stage_name: str,
        input_fingerprint: str,
        *,
        stage_version: str | None = None,
    ) -> dict[str, Any] | None:
        conn = self.connect()
        if stage_version is not None:
            row = conn.execute(
                """
                SELECT * FROM stage_runs
                WHERE stage_name = ? AND input_fingerprint = ? AND stage_version = ?
                  AND status = 'SUCCESS' AND cache_hit = 0
                ORDER BY completed_at DESC, started_at DESC
                LIMIT 1
                """,
                (stage_name, input_fingerprint, stage_version),
            ).fetchone()
        else:
            row = conn.execute(
                """
                SELECT * FROM stage_runs
                WHERE stage_name = ? AND input_fingerprint = ?
                  AND status = 'SUCCESS' AND cache_hit = 0
                ORDER BY completed_at DESC, started_at DESC
                LIMIT 1
                """,
                (stage_name, input_fingerprint),
            ).fetchone()
        return dict(row) if row is not None else None

    def list_valid_artifacts_for_fingerprint(
        self,
        stage_name: str,
        input_fingerprint: str,
        *,
        stage_version: str | None = None,
    ) -> list[dict[str, Any]]:
        conn = self.connect()
        if stage_version is not None:
            rows = conn.execute(
                """
                SELECT * FROM artifacts
                WHERE stage_name = ? AND input_fingerprint = ? AND stage_version = ? AND is_valid = 1
                ORDER BY artifact_type, created_at
                """,
                (stage_name, input_fingerprint, stage_version),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM artifacts
                WHERE stage_name = ? AND input_fingerprint = ? AND is_valid = 1
                ORDER BY artifact_type, created_at
                """,
                (stage_name, input_fingerprint),
            ).fetchall()
        return [dict(r) for r in rows]

    def invalidate_artifacts(
        self,
        *,
        stage_name: str | None = None,
        input_fingerprint: str | None = None,
        artifact_id: str | None = None,
        reason: str = "manual_invalidation",
    ) -> int:
        clauses: list[str] = ["is_valid = 1"]
        params: list[Any] = []
        if stage_name is not None:
            clauses.append("stage_name = ?")
            params.append(stage_name)
        if input_fingerprint is not None:
            clauses.append("input_fingerprint = ?")
            params.append(input_fingerprint)
        if artifact_id is not None:
            clauses.append("artifact_id = ?")
            params.append(artifact_id)
        if len(clauses) == 1:
            raise ValueError("At least one filter (stage_name, input_fingerprint, or artifact_id) is required")
        now = _utc_iso()
        sql = f"""
            UPDATE artifacts
            SET is_valid = 0, invalidated_at = ?, invalidation_reason = ?
            WHERE {' AND '.join(clauses)}
        """
        with self.transaction() as conn:
            cur = conn.execute(sql, [now, reason, *params])
            return cur.rowcount

    def recover_interrupted_runs(self, *, note: str = "recovered_after_interruption") -> dict[str, list[str]]:
        """Mark stale RUNNING stage_runs and pipeline_runs as FAILED with recovery metadata."""
        now = _utc_iso()
        recovered_stages: list[str] = []
        recovered_pipelines: list[str] = []
        with self.transaction() as conn:
            stage_rows = conn.execute(
                "SELECT stage_run_id FROM stage_runs WHERE status = 'RUNNING'"
            ).fetchall()
            for r in stage_rows:
                sr_id = str(r["stage_run_id"])
                recovered_stages.append(sr_id)
                conn.execute(
                    """
                    UPDATE stage_runs
                    SET status = 'FAILED', completed_at = ?,
                        error_code = COALESCE(error_code, 'INTERRUPTED_EXECUTION'),
                        error_message = COALESCE(error_message, 'Stage run remained RUNNING across restart'),
                        recovery_note = ?
                    WHERE stage_run_id = ?
                    """,
                    (now, note, sr_id),
                )
            pipe_rows = conn.execute(
                "SELECT run_id FROM pipeline_runs WHERE status = 'RUNNING'"
            ).fetchall()
            for r in pipe_rows:
                pr_id = str(r["run_id"])
                recovered_pipelines.append(pr_id)
                conn.execute(
                    """
                    UPDATE pipeline_runs
                    SET status = 'FAILED', completed_at = ?,
                        error_summary = COALESCE(error_summary, 'Interrupted pipeline run recovered on restart')
                    WHERE run_id = ?
                    """,
                    (now, pr_id),
                )
        return {
            "recovered_stage_run_ids": recovered_stages,
            "recovered_pipeline_run_ids": recovered_pipelines,
        }

    def get_batch(self, batch_id: str) -> dict[str, Any] | None:
        row = self.connect().execute(
            "SELECT * FROM ingestion_batches WHERE batch_id = ?", (batch_id,)
        ).fetchone()
        return dict(row) if row is not None else None

    def get_content_object(self, content_sha256: str) -> dict[str, Any] | None:
        row = self.connect().execute(
            "SELECT * FROM content_objects WHERE content_sha256 = ?", (content_sha256,)
        ).fetchone()
        return dict(row) if row is not None else None

    def get_asset(self, asset_id: str) -> dict[str, Any] | None:
        row = self.connect().execute(
            "SELECT * FROM assets WHERE asset_id = ?", (asset_id,)
        ).fetchone()
        return dict(row) if row is not None else None

    def get_product(self, sku_id: str) -> dict[str, Any] | None:
        row = self.connect().execute(
            "SELECT * FROM products WHERE sku_id = ?", (sku_id,)
        ).fetchone()
        return dict(row) if row is not None else None

    def find_products_by_brand_and_name(self, brand: str, product_name: str) -> list[dict[str, Any]]:
        rows = self.connect().execute(
            """
            SELECT * FROM products
            WHERE lower(trim(brand)) = lower(trim(?))
              AND lower(trim(product_name)) = lower(trim(?))
            ORDER BY sku_id
            """,
            (brand, product_name),
        ).fetchall()
        return [dict(r) for r in rows]

    def get_pair(self, pair_id: str) -> dict[str, Any] | None:
        row = self.connect().execute(
            "SELECT * FROM pairs WHERE pair_id = ?", (pair_id,)
        ).fetchone()
        return dict(row) if row is not None else None

    def resolve_source_mapping(
        self, source_namespace: str, entity_type: str, source_local_id: str
    ) -> str | None:
        row = self.connect().execute(
            """
            SELECT canonical_id FROM source_mappings
            WHERE source_namespace = ? AND entity_type = ? AND source_local_id = ?
            """,
            (source_namespace, entity_type, source_local_id),
        ).fetchone()
        return str(row["canonical_id"]) if row is not None else None

    def list_batch_memberships(self, batch_id: str) -> list[dict[str, Any]]:
        rows = self.connect().execute(
            """
            SELECT * FROM batch_memberships
            WHERE batch_id = ?
            ORDER BY entity_type, entity_id
            """,
            (batch_id,),
        ).fetchall()
        return [dict(r) for r in rows]

    def create_ingestion_receipt(
        self,
        *,
        receipt_id: str,
        batch_id: str,
        source_type: str,
        source_namespace: str,
        source_identifier: str,
        manifest_checksum: str,
        state: str,
        dry_run: bool = False,
        summary: dict[str, Any] | None = None,
    ) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                INSERT INTO ingestion_receipts (
                    receipt_id, batch_id, source_type, source_namespace, source_identifier,
                    manifest_checksum, state, dry_run, started_at, completed_at, owner_pid,
                    summary_json, receipt_path, error_message
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, NULL)
                """,
                (
                    receipt_id,
                    batch_id,
                    source_type,
                    source_namespace,
                    source_identifier,
                    manifest_checksum,
                    state,
                    1 if dry_run else 0,
                    _utc_iso(),
                    os.getpid(),
                    json.dumps(summary or {}, sort_keys=True),
                ),
            )

    def update_ingestion_receipt(
        self,
        *,
        receipt_id: str,
        state: str,
        summary: dict[str, Any] | None = None,
        receipt_path: str | None = None,
        error_message: str | None = None,
        completed: bool = False,
    ) -> None:
        with self.transaction() as conn:
            conn.execute(
                """
                UPDATE ingestion_receipts
                SET state = ?,
                    completed_at = CASE WHEN ? THEN ? ELSE completed_at END,
                    summary_json = COALESCE(?, summary_json),
                    receipt_path = COALESCE(?, receipt_path),
                    error_message = COALESCE(?, error_message)
                WHERE receipt_id = ?
                """,
                (
                    state,
                    1 if completed else 0,
                    _utc_iso() if completed else None,
                    json.dumps(summary, sort_keys=True) if summary is not None else None,
                    receipt_path,
                    error_message,
                    receipt_id,
                ),
            )

    def record_ingestion_conflict(
        self,
        *,
        conflict_id: str,
        batch_id: str,
        receipt_id: str | None,
        entity_type: str,
        source_namespace: str,
        source_local_id: str,
        canonical_id: str | None,
        conflict_type: str,
        detail: str,
        existing_snapshot: dict[str, Any] | None = None,
        incoming_snapshot: dict[str, Any] | None = None,
        conn: sqlite3.Connection | None = None,
    ) -> None:
        params = (
            conflict_id,
            batch_id,
            receipt_id,
            entity_type,
            source_namespace,
            source_local_id,
            canonical_id,
            conflict_type,
            json.dumps(existing_snapshot, sort_keys=True) if existing_snapshot is not None else None,
            json.dumps(incoming_snapshot, sort_keys=True) if incoming_snapshot is not None else None,
            detail,
            _utc_iso(),
        )
        sql = """
            INSERT OR IGNORE INTO ingestion_conflicts (
                conflict_id, batch_id, receipt_id, entity_type, source_namespace,
                source_local_id, canonical_id, conflict_type, resolution_status,
                existing_snapshot_json, incoming_snapshot_json, detail, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?)
        """
        if conn is not None:
            conn.execute(sql, params)
        else:
            with self.transaction() as tx:
                tx.execute(sql, params)

    def list_ingestion_conflicts(self, *, batch_id: str | None = None) -> list[dict[str, Any]]:
        conn = self.connect()
        if batch_id is not None:
            rows = conn.execute(
                "SELECT * FROM ingestion_conflicts WHERE batch_id = ? ORDER BY created_at, conflict_id",
                (batch_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM ingestion_conflicts ORDER BY created_at, conflict_id"
            ).fetchall()
        return [dict(r) for r in rows]

    def recover_interrupted_ingestion_receipts(self) -> list[str]:
        """Mark stale non-terminal ingestion_receipts as FAILED (must be called under ExecutionLock)."""
        active_states = ("DISCOVER", "PLAN", "VALIDATE", "STAGE_OBJECTS", "COMMIT_REGISTRY", "VERIFY")
        recovered: list[str] = []
        now = _utc_iso()
        with self.transaction() as conn:
            rows = conn.execute(
                f"SELECT receipt_id, batch_id FROM ingestion_receipts WHERE state IN ({','.join('?' * len(active_states))})",
                active_states,
            ).fetchall()
            for r in rows:
                rid = str(r["receipt_id"])
                bid = str(r["batch_id"])
                recovered.append(rid)
                conn.execute(
                    """
                    UPDATE ingestion_receipts
                    SET state = 'FAILED', completed_at = ?,
                        error_message = COALESCE(error_message, 'Recovered interrupted ingestion receipt on restart')
                    WHERE receipt_id = ?
                    """,
                    (now, rid),
                )
                conn.execute(
                    """
                    UPDATE ingestion_batches
                    SET ingestion_status = 'failed'
                    WHERE batch_id = ? AND ingestion_status = 'in_progress'
                    """,
                    (bid,),
                )
        return recovered

    def verify_integrity(self) -> dict[str, Any]:
        """Run SQLite PRAGMA integrity_check and PRAGMA foreign_key_check."""
        conn = self.connect()
        fk_rows = conn.execute("PRAGMA foreign_key_check").fetchall()
        ic_rows = conn.execute("PRAGMA integrity_check").fetchall()
        ic_messages = [str(r[0]) for r in ic_rows]
        ok = len(fk_rows) == 0 and ic_messages == ["ok"]
        return {
            "ok": ok,
            "foreign_key_violations": len(fk_rows),
            "integrity_check": ic_messages,
        }

    def get_summary(self) -> dict[str, Any]:
        """Return a read-only summary of registry tables, entity counts, and recent runs."""
        conn = self.connect()
        existing_tables = set(self.list_tables())
        counts: dict[str, int] = {}
        for table in (
            "ingestion_batches",
            "content_objects",
            "assets",
            "products",
            "pairs",
            "annotations",
            "pipeline_runs",
            "stage_runs",
            "artifacts",
            "source_mappings",
            "batch_memberships",
            "ingestion_receipts",
            "ingestion_conflicts",
        ):
            if table in existing_tables:
                row = conn.execute(f"SELECT COUNT(*) AS c FROM {table}").fetchone()
                counts[table] = int(row["c"]) if row else 0
            else:
                counts[table] = 0

        stage_statuses = {
            str(r["status"]): int(r["c"])
            for r in conn.execute("SELECT status, COUNT(*) AS c FROM stage_runs GROUP BY status")
        }
        cache_hits_row = conn.execute(
            "SELECT COUNT(*) AS c FROM stage_runs WHERE cache_hit = 1"
        ).fetchone()
        valid_artifacts_row = conn.execute(
            "SELECT COUNT(*) AS c FROM artifacts WHERE is_valid = 1"
        ).fetchone()
        invalid_artifacts_row = conn.execute(
            "SELECT COUNT(*) AS c FROM artifacts WHERE is_valid = 0"
        ).fetchone()
        recent_runs = [
            dict(r)
            for r in conn.execute(
                """
                SELECT run_id, pipeline_version, execution_mode, status, started_at, completed_at, report_path
                FROM pipeline_runs
                ORDER BY started_at DESC
                LIMIT 5
                """
            ).fetchall()
        ]

        return {
            "db_path": str(self.db_path),
            "schema_version": self.get_schema_version(),
            "journal_mode": self.journal_mode,
            "counts": counts,
            "stage_run_statuses": stage_statuses,
            "total_cache_hits": int(cache_hits_row["c"]) if cache_hits_row else 0,
            "valid_artifacts": int(valid_artifacts_row["c"]) if valid_artifacts_row else 0,
            "invalid_artifacts": int(invalid_artifacts_row["c"]) if invalid_artifacts_row else 0,
            "recent_pipeline_runs": recent_runs,
        }
