# Phase 1 Audit Report — RECUT-DATA-ENGINEERING-01

**Status:** VERIFIED (read-only audit completed prior to Phase 1 foundation implementation)
**Audit timestamp (local):** 2026-12-16
**Repository root:** `D:/saves/PBL/PBL6/recut`
**Git HEAD:** `3f0cd2544534892089e3db914980c805ed23d592`
**Git branch:** `feat/temp-e2e-integration`

---

## 1. Initial Repository State (Dirty Baseline Preserved)

The following pre-existing concurrent modifications were observed in `git status --short` before any Phase 1 edits and are treated as out-of-scope / preserved untouched:

- `M ai/README.md`
- `M ai/design-worker/client.py`
- `?? ai/design-worker/scripts/`
- `?? ai/design-worker/test_client_config.py`
- `?? ai/src/design-generation/baseline-planner.ts`
- `?? ai/src/design-generation/baseline-themes.ts`

Zero changes existed inside `ai/data-pipeline/` prior to Phase 1.

---

## 2. Existing `ai/data-pipeline/` Package & Runtime Audit

### Python runtime & available dependencies (VERIFIED)
- **Interpreter:** `E:\Programs\Programs\Python\Python313\python.exe` (Python `3.13.2`)
- **SQLite:** `3.45.3`
- **Installed compatible libraries:** `pydantic 2.11.7`, `PyYAML 6.0.2`, `Pillow 11.2.1`, `pytest 9.0.3`, `typer 0.16.0`, `jsonschema 4.24.0`
- **`pyproject.toml`:** declares package `recut-dataset` (`0.1.0`, `requires-python = ">=3.12"`, `dependencies = []`, `[tool.uv] package = false`).

### Existing modules in `ai/data-pipeline/recut_dataset/` (VERIFIED)
All existing modules belong to the video reference inventory / LTX-2.3 dataset preparation workflow:
- `__init__.py`, `__main__.py` (argparse CLI with 10 subcommands: `expand-temporal`, `review-clips`, `import-clip-decisions`, `curate`, `prepare-training`, `prepare-ltx`, `certify-ltx-cache`, `discover`, `audit`, `visual-review`)
- `records.py` (dataclass video inventory records, `canonical_json`, `fingerprint`, `safe_relative_path`, `is_link`, `resolve_source_path`)
- `workflow.py` (streaming SHA-256 verification, Windows/POSIX file lock `_output_lock`, atomic file replacement `_atomic_write`, checkpoint envelopes)
- `media.py`, `acquisition.py`, `curation.py`, `expansion.py`, `quality_review.py`, `training.py`, `ltx.py`
- `tests/`: 10 test modules (`test_acquisition.py`, `test_curation.py`, `test_expansion.py`, `test_incremental_acquisition.py`, `test_ltx.py`, `test_media.py`, `test_quality_review.py`, `test_records.py`, `test_training.py`, `test_workflow.py`)
- `configs/`: `ltx23-upstream.json`, `serum-poc.json`, `vimeo-beauty-seeds.json`
- `references/`: 16 reference images under `creative-target-images/`, `product-refernce-images/`, `sku/` (protected read-only)
- `reviews/`: `serum-calibration-v2/`

### Reusable patterns vs. architectural gaps
- **Reusable concepts:** Existing `recut_dataset` package namespace (no second competing package needed), `argparse` CLI dispatch in `__main__.py` (no command collision with `init`, `doctor`, `status`, `plan`, `run`), canonical JSON hashing pattern (`sort_keys=True`, `allow_nan=False`), Windows-safe path validation (`safe_relative_path`, symlink/junction checks, `.recut-data` ban enforcement), and atomic `NamedTemporaryFile` + `fsync` + `os.replace` pattern.
- **Gaps requiring Phase 1 Foundation (`recut_dataset/core/`):**
  - No Pydantic canonical data contracts for Design Generation image assets, products, reference-target pairs, batches, annotations, or processing artifacts.
  - No versioned Annotation Taxonomy (3 levels / 10 groups).
  - No SQLite processing registry or forward schema migration system.
  - No content-addressable artifact cache with integrity verification and selective invalidation.
  - No dependency-aware DAG stage runner or failure/interruption recovery engine.
  - No YAML configuration loader/validator for IDEP.

---

## 3. Storage & `.gitignore` Compatibility (VERIFIED)

- `ai/data-pipeline/.gitignore` already ignores:
  - `/outputs/`
  - `/.venv/`, `__pycache__/`, `*.py[cod]`, `.pytest_cache/`, `.ruff_cache/`, `.mypy_cache/`
- Root `.gitignore` ignores `.recut-data/` and `*.png` (with narrow exceptions).
- **Proposed foundation storage path:** `ai/data-pipeline/outputs/design-generation-d2/dataset_store/`
  - Confirmed on Drive D (`D:/saves/PBL/PBL6/recut/...`).
  - Confirmed excluded from Git tracking by existing `ai/data-pipeline/.gitignore` without modifying any `.gitignore`.
  - Confirmed non-overlapping with protected raw datasets (`codex_acquisition_v1/`, `gemini_acquisition_v1/`) and compliant with the permanent `.recut-data/` ban.

---

## 4. Read-Only Production Dataset Inventory (`codex_acquisition_v1`)

**Location:** `D:/saves/PBL/PBL6/recut/ai/data-pipeline/outputs/design-generation-d2/codex_acquisition_v1/`
**Mutation status:** Strictly read-only; zero files moved, renamed, modified, or imported.

### Observed counts (VERIFIED)
| Scope | Assets | Unique SHA-256 | References | Targets | Quarantine / Unpaired | Candidate Pairs | SKU Groups | Missing Files |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Live `manifests/` | 4,495 | 4,495 | 500 | 748 | 3,246 / 1 | 748 | 353 | 0 |
| Snapshot `m2_extended_560_exact` | 1,120 | 1,120 | 400 | 720 | 0 / 0 | 720 | 345 | 0 |
| On-disk `products/` | 1,248 image files + 353 `product_metadata.json` | — | 500 | 748 | — | — | 353 dirs | 0 |

- **Snapshot referential integrity:** `0` missing reference asset IDs and `0` missing target asset IDs across all `720` pairs.
- **Snapshot multi-reference distribution:** 1-ref: `544`, 2-ref: `174`, 3-ref: `2` (live pool: 1-ref `378`, 2-ref `346`, 3-ref `24`).
- **Product categories across 353 SKU metadata files:** `serum: 218`, `moisturizer: 68`, `sunscreen: 67`.
- **Image formats in snapshot:** `JPEG: 837`, `PNG: 280`, `WEBP: 3`.
- **Training rights & approval status:** `training_rights_status = "unverified"` and `training_approved = false` for `100%` of live (`4,495`) and snapshot (`1,120`) records. All `review_status` values are `"pending"`. Producer-reported counts match snapshot `m2_extended_560_exact` on disk, but **none are human-approved or training-ready**.
- **Adjacent dataset noted (read-only):** `gemini_acquisition_v1/` exists alongside `codex_acquisition_v1/` with `117` manifest assets, `59` pairs, and `34` product directories (untouched).

---

## 5. Observed Schema Inconsistencies & Adapter Requirements

1. **Duplicate alias fields in Codex manifests:** Both `reference_type` and `reference_view`, both `creative_theme` and `primary_theme`, and both `available_reference_types` and `available_reference_views` coexist on records (currently 0 mismatches in `m2_extended_560_exact`, but redundant fields risk drift).
2. **Field naming differences vs. canonical IDEP contracts:**
   - `sha256` -> `content_sha256`
   - `local_path` -> `storage_path` (with explicit `storage_root_id`)
   - `candidate_id` -> `pair_id`
   - `image_format` (`JPEG`/`PNG`/`WEBP`) -> MIME `media_type` (`image/jpeg`, `image/png`, `image/webp`)
   - `retrieved_at` -> `acquired_at`
   - `acquisition_batch_id` -> `source_batch_id`
3. **Producer vs. human verification conflation:** All 353 `product_metadata.json` files set `verification_status: "verified"` and all 720 snapshot pairs set `identity_verification_status: "verified"` from producer screening (`producer_review_status: "screened"`), while `review_status` remains `"pending"`. Phase 2 adapters must map producer assertions as provisional (`producer_screened` / `provisional`) and preserve explicit `unverified`/`pending` human verification and training eligibility defaults.
4. **Missing `schema_version`:** Existing JSONL/JSON records carry no explicit `schema_version` field.
5. **High unclassified/other theme share:** `237 / 720` (`32.9%`) snapshot targets carry `other` and `30` carry `hybrid`, underscoring the need for structured Phase 2/3 annotation stages.
6. **File-lock fragility in legacy acquisition:** `manifests/.acquisition.lock` and `reports/m2_extended_recovery_backup/` confirm Windows file-locking and recovery sensitivity that Phase 1 must address via SQLite WAL + bounded lock retry + atomic file replacement.

---

## 6. Architectural Conflicts Checked

- **No conflict with `AGENTS.md` / `.recut-data/` ban:** All Phase 1 storage lives in `ai/data-pipeline/outputs/design-generation-d2/dataset_store/`.
- **No conflict with protected paths:** `references/`, `codex_acquisition_v1/`, `gemini_acquisition_v1/`, FE, BE, DB, contracts, and `.gitignore` remain untouched.
- **No conflict with existing `recut_dataset` CLI:** Adding `init`, `doctor`, `status`, `plan`, `run` to `recut_dataset/__main__.py` via `recut_dataset/cli.py` preserves all 10 existing video pipeline commands and tests.
