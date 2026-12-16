# Phase 2 Architecture — Unified Ingestion (`RECUT-DATA-ENGINEERING-02`)

**Package:** `ai/data-pipeline/recut_dataset/`
**Registry Schema Version:** `2` (`MIGRATION_0001` + `MIGRATION_0002`)
**Bundle Contract Version:** `1.0.0`

---

## 1. Module Boundaries & Responsibilities

```mermaid
flowchart LR
    CLI["cli.py (`ingest`)"] --> SVC["ingestion/service.py (IngestionService)"]
    ADP["ingestion/adapters/{codex,colab,manual}.py"] -->|"DiscoveredBatch (read-only)"| SVC
    SVC --> VAL["ingestion/validator.py (IngestionValidator)"]
    SVC --> PLN["ingestion/planner.py (IngestionPlanner)"]
    PLN --> REC["ingestion/reconciler.py (IdentityReconciler)"]
    SVC --> LOCK["core/registry.py (ExecutionLock)"]
    SVC --> OBJ["storage/object_store.py (BronzeObjectStore)"]
    SVC --> REG["core/registry.py (ProcessingRegistry)"]
```

- **CLI (`cli.py`, `__main__.py`):** Parses flags, selects adapter, delegates to `IngestionService`, prints JSON, returns non-zero on `BLOCKED`/`FAILED`/errors.
- **Adapters (`ingestion/adapters/`):** Source-specific discovery, manifest checksum checks, and canonical DTO translation. Strictly read-only; zero DB or object-store writes.
- **Validator (`ingestion/validator.py`):** Pure read-only structural, path-safety, streaming SHA-256, Pillow decode/dimension/format, pair referential, and training-rights validation.
- **Reconciler (`ingestion/reconciler.py`):** Conservative canonical ID namespacing (`<source_namespace>:<source_local_id>`), conflict detection (`PRODUCT_CONFLICT`, `ASSET_CONTENT_CONFLICT`, `PAIR_CONFLICT`, `CORRUPTED_OBJECT`), and brand+name `RECONCILIATION_CANDIDATE` logging without auto-merging.
- **Planner (`ingestion/planner.py`):** Strictly read-only batch replay vs. conflict detection (`BATCH_CHECKSUM_MISMATCH`) and per-record action classification (`NEW_CONTENT`, `EXISTING_CONTENT`, `NEW_SOURCE_RECORD`, `EXISTING_SOURCE_RECORD`, `METADATA_CHANGED`, `PRODUCT_CONFLICT`, `PAIR_CONFLICT`, `INVALID_RECORD`, `QUARANTINED`, `UNPAIRED`).
- **Bronze Object Store (`storage/object_store.py`):** Content-addressed immutable raw file publication at `bronze/objects/sha256/<prefix>/<sha256>`, disk-space preflight, atomic write + `fsync` + Windows-retry `os.replace`, post-publish checksum verification, exact deduplication reuse, and corrupted object detection/repair.
- **Service (`ingestion/service.py`):** Source-agnostic 7-stage coordinator (`DISCOVER -> PLAN -> VALIDATE -> STAGE_OBJECTS -> COMMIT_REGISTRY -> VERIFY -> COMPLETE`) protected by `ExecutionLock` and atomic SQLite transactions.
- **Core Boundary:** Zero imports from `ingestion/` or source-specific adapters exist inside `core/`.

---

## 2. Registry Schema Evolution (`MIGRATION_0002`)

Before applying forward migrations to an existing database, `ProcessingRegistry.initialize(backup_on_upgrade=True)` creates a consistent SQLite online backup under `registry/backups/`.

Migration `0002_unified_ingestion_tables` adds 4 tables and 6 indexes while keeping all 11 Phase 1 tables and `MIGRATION_0001` checksum untouched:
1. `source_mappings (source_namespace, entity_type, source_local_id -> canonical_id, first_batch_id)`
2. `batch_memberships (batch_id, entity_type, entity_id, source_local_id, action)`
3. `ingestion_receipts (receipt_id, batch_id, source_type, source_namespace, manifest_checksum, state, owner_pid, summary_json, receipt_path)`
4. `ingestion_conflicts (conflict_id, batch_id, receipt_id, entity_type, source_namespace, source_local_id, canonical_id, conflict_type, resolution_status, existing_snapshot_json, incoming_snapshot_json, detail)`

---

## 3. Single-Writer Execution Lock & Crash Recovery

- **Process-level `ExecutionLock`** (`<registry_dir>/.idep.lock` using OS-level `msvcrt.locking` on Windows / `fcntl.flock` on POSIX) is acquired by BOTH `IngestionService.ingest(dry_run=False)` and `PipelineRunner.run()`.
- Concurrent writers fail closed with `ConcurrentExecutionError` before any recovery query executes, eliminating the Phase 1 risk of marking an active process's `RUNNING` records as failed.
- If a process crashes between `STAGE_OBJECTS` and `COMMIT_REGISTRY`:
  - The SQLite transaction rolls back atomically (batch never marked `completed`, zero partial asset/product/pair commits).
  - Already-published valid Bronze objects remain on disk.
  - On restart under `ExecutionLock`, stale receipts are transitioned to `FAILED`, orphaned `.tmp.*` files are cleaned, and retrying the batch reuses all valid staged objects (`bytes_copied = 0`) and completes atomically.

