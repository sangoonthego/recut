# Phase 2 Audit Report — RECUT-DATA-ENGINEERING-02

**Status:** VERIFIED (read-only audit completed prior to Phase 2 implementation)
**Audit date (local):** 2026-12-16
**Repository root:** `D:/saves/PBL/PBL6/recut`
**Git HEAD:** `3f0cd2544534892089e3db914980c805ed23d592`
**Git branch:** `feat/temp-e2e-integration`

---

## 1. Phase 1 Foundation Verification (VERIFIED)

- **Package:** `ai/data-pipeline/recut_dataset/` (`core/` + `cli.py` + `__main__.py` + 9 legacy video modules).
- **Phase 1 baseline tests:** Verified `221 passed, 85 subtests passed, 0 failed, 0 skipped` (`196` legacy + `25` Phase 1). `ruff check` and `compileall` exit `0`.
- **Existing SQLite registry:** `outputs/design-generation-d2/dataset_store/registry/dataset_registry.sqlite` is initialized at schema version `1` (`journal_mode=wal`, `foreign_keys=ON`, `11` tables, `0` ingested assets/products/pairs).
- **Storage & Git ignore:** `ai/data-pipeline/.gitignore` ignores `/outputs/`. Drive D has **`95.21 GiB` free** of `151.37 GiB` total (snapshot raw payload is `381,836,753` bytes = `364.15 MiB`, leaving >94 GiB margin).

---

## 2. Critical Phase 1 Concurrency Defect Identified (VERIFIED)

- **Finding:** `ProcessingRegistry.recover_interrupted_runs()` and `PipelineRunner.recover_interrupted()` unconditionally mark every `status = 'RUNNING'` row in `stage_runs` and `pipeline_runs` as `FAILED` on startup without holding a cross-process execution lock.
- **Risk:** If two processes invoke commands concurrently against the same `dataset_store`, Process B could falsely mark Process A's active `RUNNING` execution as failed.
- **Phase 2 Remediation:** Introduce a cross-process OS-level exclusive file lock (`ExecutionLock` via `msvcrt.locking` on Windows / `fcntl.flock` on POSIX at `<registry_dir>/.idep.lock`) acquired before migration, interrupted-run recovery, or mutating ingestion/pipeline runs. Concurrent writers fail closed with `ConcurrentExecutionError` without modifying active `RUNNING` rows.

---

## 3. Authoritative Baseline Snapshot Audit (`m2_extended_560_exact`) (VERIFIED)

**Location:** `ai/data-pipeline/outputs/design-generation-d2/codex_acquisition_v1/reports/snapshots/m2_extended_560_exact/`

- **Snapshot manifest checksums (`snapshot_metadata.json`):** `7/7` artifact SHA-256 digests match (`0` mismatches).
- **Asset & image integrity on disk:**
  - `1,120` assets (`400` `reference`, `720` `target`), `1,120` unique SHA-256 hashes.
  - `0` missing files, `0` SHA-256 mismatches against actual disk bytes, `0` byte-size mismatches.
  - Pillow decode & dimension check across all `1,120` files: **`0` decode errors, `0` width/height mismatches, `0` format mismatches**.
  - Total raw bytes: `381,836,753` bytes (`364.15 MiB`).
- **Pairs & SKUs:**
  - `720` candidate pairs (`544` single-reference, `174` two-reference, `2` three-reference), `0` broken references.
  - `345` distinct SKUs referenced by snapshot assets and pairs; `345/345` have `product_metadata.json` on disk.
  - `8` additional SKUs exist in `products/` (`353` total on disk) outside the frozen snapshot and **must not** be imported as part of the `m2_extended_560_exact` baseline.
- **Training eligibility:** `0/1,120` `training_approved=True`, `1,120/1,120` `training_rights_status='unverified'`, `720/720` `review_status='pending'`.

---

## 4. Snapshot vs. Live Acquisition Manifest Divergence (VERIFIED)

- **Live `manifests/assets.jsonl`:** `4,495` records (`500` reference, `748` target, `3,246` quarantine, `1` unpaired_target); `1,248` non-quarantine ref+target records (`128` new SHA-256 hashes beyond the 1,120 snapshot); `0` snapshot assets removed from live; only `dataset_snapshot_id` differs across the `1,120` shared asset rows.
- **Live `manifests/candidate_pairs.jsonl`:** `748` pairs (`720` shared `candidate_id`s + `28` live-only pairs). Critically, **`194` of the `720` shared pairs have different `reference_asset_ids` / `reference_paths` / `provenance` in live manifests** compared to `m2_extended_560_exact` due to surplus reference attachment in the live pool.
- **Conclusion:** Live manifests and frozen snapshot `m2_extended_560_exact` represent distinct populations. Production Phase 2 ingestion must import ONLY `m2_extended_560_exact` and emit a separate read-only live-vs-snapshot delta report.

---

## 5. Registry Schema Gaps Requiring Forward Migration `0002` (VERIFIED)

Phase 1 tables (`ingestion_batches`, `content_objects`, `assets`, `products`, `pairs`, `pair_references`, `annotations`) cover core entities, and keeping `content_objects.canonical_storage_path` for Bronze object paths while `assets.storage_path` stores source-relative paths cleanly preserves `UNIQUE (source_batch_id, storage_path)` even when duplicate content appears within one batch.

Migration `0002_unified_ingestion_tables` is justified to add:
1. `source_mappings` — prevents cross-source local ID collisions (`(source_namespace, entity_type, source_local_id) -> canonical_id`).
2. `batch_memberships` — tracks exact entity membership and ingestion action per batch.
3. `ingestion_receipts` — durable resumable state machine (`DISCOVER`..`COMPLETED`/`FAILED`/`BLOCKED`) and audit receipt references.
4. `ingestion_conflicts` — non-destructive conflict & reconciliation candidate ledger.

---

## 6. Dependency & Workspace Baseline Audit (VERIFIED)

- `ai/data-pipeline/pyproject.toml` retains `dependencies = []` and `uv.lock` is untouched (protected lockfile policy; runtime dependencies and versions documented explicitly in Phase 2 docs and implementation report).
- Pre-existing concurrent changes outside `ai/data-pipeline/` (`ai/README.md`, `ai/design-worker/*`, `ai/src/design-generation/*`, `ai/evaluation/design-generation-dynamic.test.ts`, `server/src/modules/design-generation/*`, `tests/design-generation-*.test.ts`) are preserved untouched.

