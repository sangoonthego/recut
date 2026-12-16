# Phase 1 Architecture — ReCut Incremental Dataset Engineering Pipeline (IDEP)

**Task:** `RECUT-DATA-ENGINEERING-01` (Phase 1: Foundation)
**Package:** `ai/data-pipeline/recut_dataset/`
**Schema Version:** `1.0.0` · **Taxonomy Version:** `1.0.0` · **Pipeline Version:** `0.1.0`

---

## 1. Architectural Goals & Boundaries

IDEP Phase 1 establishes the offline dataset engineering foundation for ReCut's Beauty/Skincare Design Generation research (FLUX Klein LoRA fine-tuning, Serum primary niche). It strictly adheres to ReCut subsystem boundaries:

- **Offline AI Data-Pipeline Scope Only:** Operates exclusively inside `ai/data-pipeline/`. Makes zero application DB (PostgreSQL/Neon), Backend (`server/`), Frontend (`src/`), or frozen contract modifications.
- **Non-Destructive:** Existing raw acquisition corpora (`codex_acquisition_v1/`, `gemini_acquisition_v1/`) and `references/` remain strictly read-only.
- **No Premature Distributed Infrastructure:** Single-writer local SQLite (WAL mode) + content-addressed filesystem cache + sequential dependency-aware Python runner. Designed for clean evolution to bounded parallelism later without changing schemas or cache keys.

---

## 2. Core Layer Architecture

```mermaid
flowchart TD
    CFG["config.py (YAML + Env + CLI Precedence)"] --> CLI["cli.py / __main__.py"]
    TAX["annotation_taxonomy.yaml (3 Levels, 10 Groups)"] --> SCH["schemas.py (Pydantic v2 Contracts)"]
    CLI --> RUN["pipeline.py (DAG Planner, Runner, Recovery)"]
    SCH --> REG["registry.py (SQLite + Forward Migrations)"]
    HSH["hashing.py (Streaming SHA-256 + Fingerprints)"] --> CACHE["cache.py (Atomic Immutable Artifact Cache)"]
    HSH --> STG["stage.py (Stage Contract + Fixture Stages)"]
    REG --> CACHE
    CACHE --> RUN
    STG --> RUN
    RUN --> RPT["outputs/.../dataset_store/reports/*.json"]
```

---

## 3. Data Identity & Entity Model

### Separation of Physical Content vs. Logical Asset Provenance
- **`content_objects`** (`content_sha256` PK): Stores immutable physical image byte identity (`media_type`, `width`, `height`, `file_size_bytes`, `first_seen_at`).
- **`assets`** (`asset_id` PK, FK -> `content_objects`, FK -> `ingestion_batches`): Stores logical source record identity, portable `storage_path` + `storage_root_id`, structured `source_provenance`, `quality_status`, `training_rights_status`, and `training_approved`.
- **Result:** Multiple acquisition sources (e.g., Codex + Colab + manual upload) referencing identical image bytes create ONE physical `content_object` and MULTIPLE logical `assets` with preserved provenance. Content-only stages key off `content_sha256` and never recompute duplicates.

### Conservative Verification & Training Safety Defaults
- Uncertain fields default explicitly to `unknown` / `unverified` / `pending` / `ineligible`.
- `AssetRecord.training_approved=True` is rejected unless `training_rights_status == "confirmed"`.
- `ReferenceTargetPairRecord.training_eligibility="approved"` is rejected unless `review_status == "approved"` AND `identity_status == "verified"`.
- Multi-reference pairs store an ordered, duplicate-free `reference_asset_ids` list (enforced relationally via `pair_references(pair_id, ref_ordinal, asset_id)`) and reject `target_asset_id` appearing inside `reference_asset_ids`.

---

## 4. Annotation Taxonomy V1 (`configs/annotation_taxonomy.yaml`)

- **Level 1 — Product (`level_1_product`, entity `product`)**:
  - Group 01: Product classification (`category`, `subtype`, `formulation`) — *training conditioning*
  - Group 02: Product identity (`brand`, `product_name`, `sku`, `product_family`, `volume`, `packaging_version`) — *dataset management*
  - Group 03: Physical attributes (`container_type`, `geometry`, `material`, `color`, `label_attributes`, `cap_and_applicator`) — *training conditioning*
- **Level 2 — Image (`level_2_image`, entity `asset`)**:
  - Group 04: Reference view and product state (`front`, `angled`, `side`, `back`, `top`, `detail`, `packaging`, `open_state`, `texture`, `camera_angle`, `shot_scale`, `product_visibility`) — *training conditioning*
  - Group 05: Semantic role (`hero`, `packaging`, `human_cameo`, `artistic`, `texture`; primary + secondary, no duplicates) — *training conditioning*
  - Group 06: Creative theme (6 canonical + `hybrid`, `other`, `unclassified`; primary + secondary, no duplicates) — *training conditioning*
  - Group 07: Visual attributes (`background`, `materials`, `props`, `lighting`, `composition`, `color_palette`, `visual_effects`, `depth_of_field`, `style_tags`) — *extensible normalized snake_case/kebab-case vocabularies*
  - Group 08: Object and human attributes (`product_count`, `box_count`, `applicator_count`, `product_state`, `human_presence`, `face_visibility`, `hand_visibility`, `product_interaction`) — *training conditioning*
  - Group 09: Quality annotations (10 fields including `quality_decision`) — *dataset management*
- **Level 3 — Pair (`level_3_pair`, entity `pair`)**:
  - Group 10: Reference–target relationship (`identity_consistency` [*dataset management*]; `preserved_attributes`, `changed_attributes`, `identity_constraints`, `object_relationships`, `product_state_transitions`, `target_caption`, `training_instruction` [*training conditioning*]).

`AnnotationTaxonomy.validate_annotation()` enforces semantic major-version compatibility, level/entity alignment, controlled enum values, normalized tags, and optional explicit `{"management_fields": ..., "conditioning_fields": ...}` sectioning.

---

## 5. SQLite Registry Schema & Migrations

Stored at `outputs/design-generation-d2/dataset_store/registry/dataset_registry.sqlite`:
- **Tables (11):** `schema_migrations`, `ingestion_batches`, `content_objects`, `assets`, `products`, `pairs`, `pair_references`, `annotations`, `pipeline_runs`, `stage_runs`, `artifacts`.
- **Reliability:** `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, `PRAGMA busy_timeout = 5000`, `BEGIN IMMEDIATE` single-writer transactions, bounded exponential-backoff retry for transient `locked`/`busy` errors, immediate fail-fast for deterministic `IntegrityError`.
- **Migrations:** Immutable forward-only SQL statements verified by SHA-256 checksum recorded in `schema_migrations`.

---

## 6. Deterministic Fingerprinting & Immutable Artifact Cache

### Stage Fingerprint Engine (`hashing.py`)
`compute_stage_fingerprint()` hashes a canonically serialized JSON document (`sort_keys=True`, `allow_nan=False`, preserving array order, rejecting sets) containing:
- `fingerprint_version`, `stage_name`, `stage_version`, `output_schema_version`
- `input_content_hashes` (list order preserved)
- `upstream_artifact_hashes` (sorted upstream artifact checksums & versions)
- `metadata_fingerprint`
- `stage_config` (strictly filtered to `stage.relevant_config_keys`)
- Optional `AnnotationFingerprintContext` (`ordered_reference_hashes`, `target_image_hash`, `provider`, `model_identifier`, `model_revision`, `prompt_template_hash`, `response_schema_version`, `generation_config`).

### Artifact Cache (`cache.py`)
- **Path layout:** `cache/<stage_name>/<stage_version>/<fp[:2]>/<fp>/<artifact_type>_<checksum[:12]>.<ext>`
- **Atomic writes:** `.tmp.<pid>.<uuid>` -> `flush()` -> `os.fsync()` -> bounded Windows retry `os.replace()` (handles `WinError 5/32/33`).
- **Verification before registration:** Live streaming SHA-256 of the published file on disk must match the expected digest before inserting into `artifacts`, and `stage_runs.status = 'SUCCESS'` is committed only after all artifacts are durably registered.
- **Cache hit rule:** Valid ONLY if a matching non-cache-hit `SUCCESS` `stage_run` exists, valid `artifacts` exist, every file exists on disk without symlink escape, and live streaming SHA-256 matches `artifact_checksum`. Missing or corrupted artifacts are soft-invalidated (`is_valid = 0`) with reason preserved and rebuilt safely.

---

## 7. Failure Recovery & Windows Reliability Policy

1. **Interrupted runs (`RUNNING` on restart):** `PipelineRunner.recover_interrupted()` marks stale `RUNNING` `stage_runs` and `pipeline_runs` as `FAILED` (`error_code='INTERRUPTED_EXECUTION'`, `recovery_note='recovered_after_interruption'`) and removes orphaned `.tmp.*` files in the cache directory while preserving all prior `SUCCESS` runs and artifacts.
2. **Error classification:** `StageValidationError` (`retryable=False`) fails immediately without retrying; `TransientStageError` / `OSError` retries up to `stage_transient_max_retries` with exponential backoff.
3. **Dependency propagation:** Upstream `FAILED` or `BLOCKED` tasks cause dependent downstream tasks to be recorded as `BLOCKED` without executing.
4. **Non-destructive history:** Cache hits record lightweight `stage_runs` rows with `cache_hit=1` and `reused_from_stage_run_id` pointing to the original producer run, never overwriting historical execution records.

---

## 8. Trade-offs & Future Evolution

- **Sequential execution first:** Eliminates SQLite write contention and keeps failure traces deterministic; `StageTaskInput` independence per entity allows bounded read/compute worker pools in Phase 2+ while funneling registry commits through the single writer.
- **No automatic cache eviction:** Preserves historical reproducibility and avoids accidental deletion of artifacts referenced by prior runs; explicit soft invalidation (`cache.invalidate(...)`) is provided for controlled rebuilds.
- **No live Google Drive SQLite mounting:** SQLite WAL requires local POSIX/NTFS file locking semantics; Colab/Drive integration will use immutable export bundles synchronized asynchronously in Phase 2+.
