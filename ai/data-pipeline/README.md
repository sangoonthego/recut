# ReCut Incremental Dataset Engineering Pipeline (IDEP)

`ai/data-pipeline/` hosts the retained local reference video utilities (`audit`, `visual-review`, `curate`, `discover`, `prepare-training`, `prepare-ltx`), the **Phase 1 IDEP Foundation** (`recut_dataset/core/`), the **Phase 2 Unified Ingestion Layer** (`recut_dataset/ingestion/` + `recut_dataset/storage/`), the **Phase 3 CPU Image Preprocessing Subsystem** (`recut_dataset/preprocessing/`), and the **Phase 4 Cost-aware Multimodal Annotation Subsystem** (`recut_dataset/annotation/`).

Phase 1–4 provide a reusable, content-addressable, SQLite-backed dataset engineering, multi-source ingestion, CPU-first Silver preprocessing, and cost-controlled multimodal annotation pipeline for Beauty/Skincare Design Generation (FLUX Klein LoRA fine-tuning, Serum primary niche + Moisturizer & Sunscreen supporting categories). Paid live VLM execution is strictly disabled by default and requires explicit authorization and spending limits.

---

## Quickstart

Run commands from `ai/data-pipeline/`:

```powershell
# Inspect CLI help
python -m recut_dataset --help

# Initialize storage directories and SQLite registry (idempotent)
python -m recut_dataset init

# Verify Python runtime, dependencies, config, taxonomy, storage, and DB schema
python -m recut_dataset doctor

# Read-only status of persistent registry and recent pipeline runs
python -m recut_dataset status

# Read-only execution plan (never runs stages or external APIs)
python -m recut_dataset plan

# Phase 2 Unified Ingestion (dry-run and production snapshot import)
python -m recut_dataset ingest --help
python -m recut_dataset ingest --source codex --snapshot m2_extended_560_exact --dry-run
python -m recut_dataset ingest --source codex --snapshot m2_extended_560_exact
python -m recut_dataset ingest --source colab --path <colab_bundle_dir> --dry-run
python -m recut_dataset ingest --source manual --path <manual_dataset_dir> --dry-run

# Phase 3 CPU Image Preprocessing (dry-run, production run, report-only)
python -m recut_dataset preprocess --help
python -m recut_dataset preprocess --snapshot m2_extended_560_exact --dry-run
python -m recut_dataset preprocess --snapshot m2_extended_560_exact
python -m recut_dataset preprocess --snapshot m2_extended_560_exact --report-only

# Phase 4 Cost-aware Multimodal Annotation (read-only planning, pilot prep, isolated mock, status, eval)
python -m recut_dataset annotate --help
python -m recut_dataset annotate --snapshot m2_extended_560_exact --dry-run
python -m recut_dataset annotate --snapshot m2_extended_560_exact --pilot-count 30 --dry-run --publish-pilot-reports
python -m recut_dataset annotate --provider mock --storage-root "<isolated_test_store>"
python -m recut_dataset annotation-status
python -m recut_dataset annotation-evaluate --gold-labels "<human_verified_labels.jsonl>"

# Run Phase 1 synthetic fixture smoke stages in an isolated store
python -m recut_dataset run --storage-root "<isolated_dir>" --fixture-smoke --fixture-count 3
```

---

## Package Structure

```text
ai/data-pipeline/
  configs/
    pipeline.yaml                 # Versioned IDEP runtime & stage configuration (no secrets)
    annotation_taxonomy.yaml      # Annotation Taxonomy V1 (3 levels, 10 groups)
    ingestion.yaml                # Phase 2 ingestion source & Bronze storage configuration
  recut_dataset/
    core/
      schemas.py                  # Pydantic v2 canonical entities & Taxonomy V1 validator
      hashing.py                  # Streaming SHA-256, canonical serialization, fingerprint engine
      config.py                   # YAML config loader, precedence rules, path & secret guards
      registry.py                 # Single-writer SQLite registry, ExecutionLock, migrations 0001-0002
      cache.py                    # Atomic Windows-safe artifact cache & integrity verification
      stage.py                    # Reusable Stage execution contract & Phase 1 fixture stages
      pipeline.py                 # Dependency-aware DAG runner, recovery & structured reporting
      fixtures.py                 # Deterministic Pillow fixture generators
    ingestion/
      contracts.py                # Unified bundle manifest, actions, states, validation & plan DTOs
      validator.py                # Read-only structural, image decode, SHA-256, pair & rights checks
      reconciler.py               # Conservative namespaced SKU/asset/pair identity reconciliation
      planner.py                  # Read-only deterministic ingestion action planner
      service.py                  # 7-stage transactional & resumable ingestion coordinator
      testing_fixtures.py         # Deterministic Codex/Colab/Manual fixture bundle builders
      adapters/
        base.py                   # SourceAdapter ABC + safe path/MIME utilities
        codex.py                  # Codex/Sol snapshot adapter + read-only live delta reporter
        colab.py                  # Completed Colab immutable bundle adapter
        manual.py                 # Manual dataset adapter (never infers SKU from filenames)
    storage/
      object_store.py             # Content-addressed Bronze object store (`bronze/objects/sha256/...`)
    cli.py                        # IDEP CLI subcommands (init, doctor, status, plan, run, ingest)
    __main__.py                   # Unified entrypoint preserving all legacy video subcommands
  tests/
    fixtures/                     # Fixture re-exports (`fixture_factory.py`, `ingestion/bundle_builders.py`)
    unit/                         # Core + Phase 2 ingestion/object-store/adapter/validator unit tests
    integration/                  # CLI, Phase 1 benchmark, Phase 2 ingestion & incremental benchmarks
  docs/
    phase_01_audit_report.md
    phase_01_architecture.md
    phase_01_implementation_report.md
    phase_02_audit_report.md
    phase_02_architecture.md
    ingestion_contract.md
    phase_02_implementation_report.md
  outputs/                        # Gitignored local storage (Drive D)
    design-generation-d2/
      codex_acquisition_v1/       # Protected read-only acquisition corpus
      dataset_store/              # Authorized IDEP dataset store
        registry/dataset_registry.sqlite
        bronze/objects/sha256/    # Immutable raw content-addressed objects
        bronze/ingestion_manifests/
        bronze/receipts/
        silver/ gold/ cache/ quarantine/ runs/ reports/
```

---

## Configuration Precedence & Path Resolution

`load_pipeline_config()` resolves configuration in strict precedence order (highest to lowest):

1. **Explicit CLI / programmatic overrides** (`--storage-root`, function keyword overrides)
2. **Whitelisted non-secret environment variables**:
   - `RECUT_IDEP_CONFIG`
   - `RECUT_IDEP_STORAGE_ROOT`
   - `RECUT_IDEP_EXECUTION_MODE`
   - `RECUT_IDEP_LOG_LEVEL`
3. **YAML configuration file** (`--config`, `RECUT_IDEP_CONFIG`, or default `configs/pipeline.yaml`)
4. **Safe Pydantic defaults**

**Safety guarantees:**
- Secret-like keys (`api_key`, `secret`, `token`, `password`, `credential`, `private_key`, etc.) are rejected anywhere in YAML config files.
- Storage paths targeting `.recut-data/` or protected read-only directories (`codex_acquisition_v1`, `gemini_acquisition_v1`, `references`) are rejected.
- Relative paths resolve deterministically against `ai/data-pipeline/`.

---

## Declaring Stage Dependencies & Cache Isolation

Every stage subclasses `recut_dataset.core.stage.Stage` and declares:

- `stage_name`: Unique DAG node identifier.
- `stage_version`: Semver bumped whenever stage implementation semantics change.
- `output_schema_version`: Semver of emitted artifacts.
- `scope`: `PER_ASSET`, `PER_PRODUCT`, `PER_PAIR`, `PER_BATCH`, or `PER_DATASET`.
- `dependencies`: Tuple of upstream `stage_name` values.
- `relevant_config_keys`: Exact config keys from `stages.<stage_name>` that affect output.

Unrelated global settings (such as `logging.level`) or config keys of other stages are excluded from `compute_fingerprint()`, preventing false cache invalidation. Downstream stages automatically fold verified upstream artifact checksums into their own fingerprints so upstream changes propagate selectively.

---

## Integrating Phase 2+ Ingestion Adapters

Future acquisition sources integrate cleanly without modifying the Phase 1 core:

1. **Sol / Codex local acquisition adapter (`source_type="sol_local"`)**:
   - Read immutable snapshot manifests (e.g., `codex_acquisition_v1/reports/snapshots/<snapshot_id>/assets.jsonl`, `candidate_pairs.jsonl`, and `products/<sku_id>/product_metadata.json`) read-only.
   - Stream-hash raw image bytes via `hash_file_sha256()`, map legacy aliases (`sha256 -> content_sha256`, `local_path -> storage_path` with `storage_root_id="codex_acquisition_v1"`, `candidate_id -> pair_id`, `image_format -> media_type`), and normalize duplicate fields (`reference_type`/`reference_view`, `creative_theme`/`primary_theme`).
   - Preserve explicit `training_rights_status="unverified"`, `training_approved=False`, `review_status="pending"`, and map producer-screened identity assertions to `provisional` until human verification.
2. **Google Colab acquisition adapter (`source_type="colab_acquisition"`)**:
   - Export manifests + verified image checksums from Colab as an immutable transfer bundle (never mount a live SQLite database on Google Drive).
   - Register a new `AcquisitionBatchRecord` locally on Drive D with `manifest_checksum`, then register content objects & logical assets incrementally; exact duplicates automatically reuse physical `content_objects` and content-only stage caches while retaining Colab provenance.
3. **Public research dataset & manual collection adapters (`source_type="public_dataset"` / `"manual_collection"`)**:
   - Emit `AcquisitionBatchRecord`, `ProductRecord`, `AssetRecord`, and `ReferenceTargetPairRecord` objects validated by `recut_dataset.core.schemas`, recording explicit rights/license provenance before calling `registry.register_*()`.

---

## Planned Phase 3+ CLI Extension Points (Not Yet Implemented)

The following commands are intentionally **not exposed** yet and will be added in later phases:

- `annotate`: Execute VLM/human annotation stages protected by `AnnotationFingerprintContext` cache keys.
- `freeze`: Publish reproducible immutable dataset releases and splits.
- `export`: Emit trainer-specific manifests (e.g., FLUX Klein LoRA conditioning packages).
- `sync`: Perform incremental artifact/release synchronization to Google Drive (never live SQLite sync).

See [docs/ingestion_contract.md](docs/ingestion_contract.md) for the portable Colab and Manual bundle format specification.

---

## Running Validation Tests

```powershell
python -m compileall -q recut_dataset
python -m pytest tests/unit tests/integration -v
python -m pytest tests -q
```
