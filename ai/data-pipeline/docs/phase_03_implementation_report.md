# Phase 3 Implementation Report — CPU Image Preprocessing (`RECUT-DATA-ENGINEERING-03`)

## 1. Executive Status

**Status:** `PASS` (**VERIFIED**)

Phase 3 of the ReCut Incremental Dataset Engineering Pipeline (IDEP) has been implemented, integrated with the Phase 1/2 foundation, executed against the authoritative 1,120-image Milestone 2 Bronze baseline (`codex_snapshot_m2_extended_560_exact`), verified for idempotent cache reuse (`100.0%` cache hit rate, `28.74x` pipeline speedup on unchanged rerun), benchmarked on isolated synthetic incremental scenarios, and validated across the full 249-test regression suite (`249 passed, 85 subtests passed, 0 failed, 0 skipped`).

- **Zero paid API calls** executed (**VERIFIED**).
- **Zero GPU dependencies** introduced (**VERIFIED**).
- **Zero records promoted to `training_approved=true`** (**VERIFIED**: `0/1,120` assets, `0/720` pairs).
- **Live acquisition delta NOT ingested** (`128` surplus ref/target assets, `8` SKUs, `194` modified pairs remain preserved outside Phase 3 scope) (**VERIFIED**).
- **All protected paths untouched** (`1,120/1,120` Bronze objects and `1,120/1,120` raw Codex snapshot files checksum-verified unchanged; `.gitignore`, `pyproject.toml`, `uv.lock`, `references/`, FE/BE/app DB unmodified) (**VERIFIED**).

---

## 2. Repository Audit Summary

Audited prior to implementation in [phase_03_audit_report.md](./phase_03_audit_report.md):

- **Repository root:** `d:/saves/PBL/PBL6/recut` on branch `feat/temp-e2e-integration` (`HEAD c6a1242e0f73859102676bdc4525b6e26b536984`) (**VERIFIED**).
- **Drive D free space:** `94.84 GiB` available on `151.37 GiB` volume prior to execution (**VERIFIED**).
- **Installed CPU runtime dependencies:** `Python 3.13.2`, `Pillow 11.2.1`, `numpy 2.2.6`, `scipy 1.15.3`, `psutil 7.0.0`, `pydantic 2.11.7`, `PyYAML 6.0.2`, `pytest 9.0.3`, `ruff 0.12.1` (**VERIFIED**).
- **Optional libraries not installed:** `imagehash`, `pytesseract`, `easyocr`, `rapidocr_onnxruntime`, `paddleocr`, and system `tesseract` binary are absent; perceptual hashing uses deterministic pure Pillow + NumPy implementations and OCR reports `OCR_NOT_AVAILABLE` (**VERIFIED**).
- **Baseline Bronze population:** `1,120` logical assets, `1,120` unique Bronze SHA-256 content objects (`381,836,753` bytes / `364.15 MiB`), `400` references, `720` targets, `345` SKU groups (`211` serum, `67` moisturizer, `67` sunscreen), `720` candidate pairs (`544` 1-ref, `174` 2-ref, `2` 3-ref), `1,120` provisional producer annotations (**VERIFIED**).
- **Technical debt carried forward:** `ai/data-pipeline/pyproject.toml` and `uv.lock` remain protected lockfiles/manifests and still do not declare `pydantic`, `PyYAML`, `Pillow`, `numpy`, `scipy`, `psutil`, or `pytest` (documented as technical debt rather than mutating protected manifests).

---

## 3. Architecture and Final Folder Structure

Architecture documented in [phase_03_architecture.md](./phase_03_architecture.md) and versioned schemas in [preprocessing_contract.md](./preprocessing_contract.md).

### Separation of Concerns

- `cli.py`: Parses `preprocess` subcommand arguments and delegates to `PreprocessingService`.
- `preprocessing/service.py`: Coordinates Bronze preflight, `ExecutionLock` acquisition, DAG construction, `PipelineRunner` execution, `psutil` resource telemetry, Silver manifest publication, and paginated JPEG review contact sheets.
- `preprocessing/image/`: Deterministic image inspection (`inspector.py`), non-destructive lossless normalization (`normalizer.py`), and corpus image statistics (`statistics.py`).
- `preprocessing/deduplication/`: Canonical decoded pixel SHA-256 (`pixel_hash.py`), deterministic CPU perceptual hashes `dHash`/`aHash`/`pHash` (`perceptual_hash.py`), persistent SQLite index queries (`index.py`), and pairwise candidate/cluster discovery (`candidates.py`).
- `preprocessing/quality/`: Deterministic CPU visual quality signals + local OCR probe (`signals.py`), configurable hard/soft asset readiness gates (`rules.py`), and non-mutating pair readiness propagation (`pair_gate.py`).
- `preprocessing/stages/`: Seven thin `Stage` subclasses plugging directly into the Phase 1 `PipelineRunner`, `FingerprintEngine`, and `ArtifactCache`.
- `core/registry.py`: Owns SQLite persistence and Migration `0003` (`content_fingerprints`, `duplicate_candidates`, `readiness_decisions`). Core modules never import `preprocessing.*`.

### Actual Final Folder Structure (`ai/data-pipeline/`)

```text
ai/data-pipeline/
├── README.md
├── configs/
│   ├── annotation_taxonomy.yaml
│   ├── ingestion.yaml
│   ├── ltx23-upstream.json
│   ├── pipeline.yaml
│   ├── preprocessing.yaml
│   ├── serum-poc.json
│   └── vimeo-beauty-seeds.json
├── docs/
│   ├── ingestion_contract.md
│   ├── phase_01_architecture.md
│   ├── phase_01_audit_report.md
│   ├── phase_01_implementation_report.md
│   ├── phase_02_architecture.md
│   ├── phase_02_audit_report.md
│   ├── phase_02_implementation_report.md
│   ├── phase_03_architecture.md
│   ├── phase_03_audit_report.md
│   ├── phase_03_implementation_report.md
│   └── preprocessing_contract.md
├── recut_dataset/
│   ├── __init__.py
│   ├── __main__.py
│   ├── cli.py
│   ├── core/
│   │   ├── __init__.py
│   │   ├── cache.py
│   │   ├── config.py
│   │   ├── fixtures.py
│   │   ├── hashing.py
│   │   ├── pipeline.py
│   │   ├── registry.py
│   │   ├── schemas.py
│   │   └── stage.py
│   ├── storage/
│   │   ├── __init__.py
│   │   └── object_store.py
│   ├── ingestion/
│   │   ├── __init__.py
│   │   ├── contracts.py
│   │   ├── planner.py
│   │   ├── reconciler.py
│   │   ├── service.py
│   │   ├── testing_fixtures.py
│   │   ├── validator.py
│   │   └── adapters/
│   │       ├── __init__.py
│   │       ├── base.py
│   │       ├── codex.py
│   │       ├── colab.py
│   │       └── manual.py
│   └── preprocessing/
│       ├── __init__.py
│       ├── contracts.py
│       ├── service.py
│       ├── image/
│       │   ├── __init__.py
│       │   ├── inspector.py
│       │   ├── normalizer.py
│       │   └── statistics.py
│       ├── deduplication/
│       │   ├── __init__.py
│       │   ├── candidates.py
│       │   ├── index.py
│       │   ├── perceptual_hash.py
│       │   └── pixel_hash.py
│       ├── quality/
│       │   ├── __init__.py
│       │   ├── pair_gate.py
│       │   ├── rules.py
│       │   └── signals.py
│       └── stages/
│           ├── __init__.py
│           ├── deduplicate.py
│           ├── fingerprint.py
│           ├── inspect.py
│           ├── normalize.py
│           └── readiness.py
└── tests/
    ├── conftest.py
    ├── fixtures/
    │   ├── fixture_factory.py
    │   ├── ingestion/bundle_builders.py
    │   └── preprocessing/image_builders.py
    ├── unit/
    │   ├── test_cache.py
    │   ├── test_hashing_and_config.py
    │   ├── test_ingestion_contracts.py
    │   ├── test_ingestion_validator.py
    │   ├── test_object_store.py
    │   ├── test_pipeline_runner.py
    │   ├── test_preprocessing_dedup.py
    │   ├── test_preprocessing_image.py
    │   ├── test_preprocessing_quality.py
    │   ├── test_registry.py
    │   ├── test_schemas_and_taxonomy.py
    │   └── test_source_adapters.py
    └── integration/
        ├── test_cli_foundation.py
        ├── test_incremental_benchmark.py
        ├── test_incremental_ingestion.py
        ├── test_ingestion_pipeline.py
        └── test_preprocessing_pipeline.py
```

---

## 4. Processing DAG and Selective Cache Invalidation

Seven stages run sequentially via `PipelineRunner` with explicit scope separation:

1. `preprocess_inspect` (`content` scope, `1,120` tasks) — reads immutable Bronze object bytes, extracts technical metadata & EXIF/ICC/alpha/animation diagnostics.
2. `preprocess_fingerprint` (`content` scope, `1,120` tasks; depends on `preprocess_inspect`) — computes decoded pixel SHA-256 and `dHash`/`aHash`/`pHash` (64-bit, `hash_size=8`), persists into `content_fingerprints`.
3. `preprocess_deduplicate` (`dataset` scope, `1` task; depends on `preprocess_fingerprint`) — compares all indexed content hashes in the selected batch(es), computes pairwise edges and non-transitive review clusters, syncs `duplicate_candidates` while preserving historical inactive rows.
4. `preprocess_normalize` (`content` scope, `1,120` tasks; depends on `preprocess_inspect`) — reuses compatible original Bronze objects without copying; writes lossless PNG into content-addressed cache only when EXIF transpose, palette/CMYK conversion, Adobe RGB ICC conversion, or opaque-alpha cleanup is required.
5. `preprocess_quality_signals` (`content` scope, `1,120` tasks; depends on `preprocess_inspect`) — computes deterministic brightness, contrast, Laplacian variance sharpness proxy, over/under-exposure fractions, HSV saturation, dominant color, transparency, border/padding fraction, and local OCR availability probe (`OCR_NOT_AVAILABLE`).
6. `preprocess_asset_readiness` (`asset` scope, `1,120` tasks; depends on `preprocess_inspect`, `preprocess_deduplicate`, `preprocess_normalize`, `preprocess_quality_signals`) — applies role-specific resolution hard gates (`ref >= 512px`, `target >= 768px`) and soft quality/duplicate review flags; persists into `readiness_decisions`.
7. `preprocess_pair_readiness` (`pair` scope, `720` tasks; depends on `preprocess_asset_readiness`) — validates target + ordered reference integrity, propagates hard failures/reviews without mutating pair membership, flags exact-content reference–target matches, and persists into `readiness_decisions`.

Selective invalidation verified in Scenario D:
- Changing `deduplication.near_duplicate_max_distance` re-executes ONLY `preprocess_deduplicate` and downstream readiness stages (`0` recomputations in `inspect`, `fingerprint`, `normalize`, `quality_signals`).
- Changing `normalization.drop_opaque_alpha` re-executes ONLY `preprocess_normalize` and downstream readiness stages (`0` recomputations in `inspect`, `fingerprint`, `deduplicate`, `quality_signals`).

---

## 5. Registry Migration (`0003`)

- Executed `python -m recut_dataset init` on the production registry:
  - Automatic pre-migration backup created at `dataset_store/registry/backups/dataset_registry_pre_v2_20261216T111820Z.sqlite` (`6,221,824` bytes) (**VERIFIED**).
  - Applied `MIGRATION_0003` (`preprocessing_index_and_readiness`), upgrading `schema_version` from `2` to `3` (`18` tables total, WAL journal mode, foreign keys enforced) (**VERIFIED**).
  - Added tables: `content_fingerprints`, `duplicate_candidates`, `readiness_decisions` with 5 lookup indexes (**VERIFIED**).
  - Post-run `PRAGMA integrity_check` = `["ok"]`, `PRAGMA foreign_key_check` = `0` violations (**VERIFIED**).

---

## 6. Production Baseline Execution Results (`m2_extended_560_exact`)

### Bronze Preflight & Image Inspection

| Metric | Value (Numerator / Denominator) | Status |
|---|---|---|
| Bronze content objects verified | `1,120 / 1,120` (`100.0%`), `0` missing, `0` corrupt | VERIFIED |
| Bronze payload size | `381,836,753` bytes (`364.15 MiB`) | VERIFIED |
| Asset inspection coverage | `1,120 / 1,120` (`100.0%`) | VERIFIED |
| Technical validation pass (`VALID` + `WARNING`) | `1,120 / 1,120` (`100.0%`): `923` `VALID`, `197` `WARNING`, `0` `FAILED` | VERIFIED |
| File formats | `JPEG: 837`, `PNG: 280`, `WEBP: 3` | VERIFIED |
| Color modes | `RGB: 841`, `P: 195`, `RGBA: 84` | VERIFIED |
| EXIF orientation | `1 (normal): 1,120` (`0` rotated) | VERIFIED |
| Animated / multi-frame images | `0 / 1,120` | VERIFIED |
| Alpha channels | `138 / 1,120` (`135` non-opaque, `3` opaque) | VERIFIED |
| ICC profiles | `594 / 1,120` (`554` `c2ci`, `1` `c2`, `37` sRGB variants, `2` `Adobe RGB (1998)`) | VERIFIED |
| Short edge range | `min = 643 px`, `max = 5,304 px` (`0` ref `< 512 px`, `0` target `< 768 px`) | VERIFIED |

### Multi-Level Deduplication & Candidate Discovery

| Metric | Value | Status |
|---|---|---|
| Exact file SHA-256 duplicates | `0` (`1,120 / 1,120` unique) | VERIFIED |
| Exact decoded-pixel SHA-256 duplicates | `0` (`1,120 / 1,120` unique) | VERIFIED |
| Unique perceptual `dhash` values (`hash_size=8`) | `1,099 / 1,120` | VERIFIED |
| Pairwise comparisons performed | `626,640` (`1,120 * 1,119 / 2`) | VERIFIED |
| Total candidate edges (`distance <= 5`) | `695` (`550` `PERCEPTUAL_NEAR_DUPLICATE`, `145` `CROSS_SKU_CONFLICT`) | VERIFIED |
| Hamming distance histogram (`0..5`) | `d=0: 34`, `d=1: 45`, `d=2: 67`, `d=3: 112`, `d=4: 165`, `d=5: 272` | VERIFIED |
| Relationship scopes | `reference_to_reference: 633`, `target_to_target: 38`, `reference_to_target: 24`; `cross_sku: 694`, `within_sku: 1` | VERIFIED |
| Connected review clusters | `22` (largest cluster `152` members — studio white-background packshots; explicitly non-transitive review evidence only) | VERIFIED |

> **Key Domain Observation (VERIFIED):** `633 / 695` (`91.1%`) of perceptual near-duplicate candidates are `reference_to_reference` pairs across different SKUs (`cross_sku = 694`). Clean studio e-commerce packshots on uniform white backgrounds share very similar low-frequency horizontal gradients under 64-bit `dHash`. Because Phase 3 intentionally keeps perceptual similarity non-destructive (`REVIEW` flag only, never auto-deleting images or merging SKUs), zero valid product references were lost, and human/Phase 4 review can inspect the paginated `duplicates_page_01..05.jpg` contact sheets directly.

### Non-Destructive Normalization (`srgb_lossless_v1@1.0.0`)

| Metric | Value | Status |
|---|---|---|
| Original Bronze objects reused without copy | `920 / 1,120` (`82.14%`) | VERIFIED |
| Lossless normalized PNGs created in cache | `200 / 1,120` (`17.86%`) | VERIFIED |
| Applied transformations | `convert_mode: 141`, `preserve_alpha_channel: 54`, `drop_opaque_alpha_to_rgb: 3`, `icc_to_srgb: 2` | VERIFIED |
| Added normalized image bytes | `303,081,836` bytes (`289.04 MiB`) | VERIFIED |
| Image-level storage amplification (`(Bronze + Normalized) / Bronze`) | `1.7937x` | VERIFIED |
| Total store amplification (`(Bronze + Cache + Silver) / Bronze`) | `1.8367x` (Bronze `381.84 MB`, Cache `313.70 MB`, Silver `5.78 MB`) | VERIFIED |

### Deterministic Quality Signals, OCR, Asset & Pair Readiness

- **Brightness mean:** `min = 7.66`, `p10 = 112.27`, `median = 205.31`, `p90 = 242.27`, `max = 252.80` (**VERIFIED**).
- **Brightness std (contrast):** `min = 3.86`, `p10 = 15.88`, `median = 37.21`, `p90 = 72.49`, `max = 113.61` (**VERIFIED**).
- **Sharpness (Laplacian variance proxy):** `min = 2.05`, `p10 = 58.07`, `median = 326.72`, `p90 = 959.43`, `max = 3,636.51` (**VERIFIED**).
- **Local OCR status:** `OCR_NOT_AVAILABLE` for `1,120 / 1,120` assets (promotional overlay remains `unknown`, deferred to Phase 4) (**VERIFIED**).
- **Asset readiness (`1,120 / 1,120` covered):**
  - `READY_FOR_ANNOTATION`: `711 / 1,120` (`63.48%`)
  - `REVIEW`: `409 / 1,120` (`36.52%`)
  - `REJECT`: `0 / 1,120` (`0.00%`)
  - `BLOCKED`: `0 / 1,120` (`0.00%`)
  - Soft review reason counts (non-exclusive): `PERCEPTUAL_NEAR_DUPLICATE_CANDIDATE: 198`, `UNIFORM_BORDER_OR_PADDING_REVIEW: 139`, `CROSS_SKU_DUPLICATE_CONFLICT: 109`, `HIGH_BRIGHT_OR_OVEREXPOSURE_REVIEW: 72`, `POSSIBLE_BLUR_OR_SHALLOW_DOF_REVIEW: 58`, `HIGH_DARK_OR_UNDEREXPOSURE_REVIEW: 54`, `LOW_CONTRAST_REVIEW: 52`, `DARK_EXPOSURE_REVIEW: 9`.
- **Pair readiness (`720 / 720` covered):**
  - `READY_FOR_ANNOTATION`: `219 / 720` (`30.42%`)
  - `REVIEW`: `501 / 720` (`69.58%`)
  - `REJECT`: `0 / 720` (`0.00%`)
  - `BLOCKED`: `0 / 720` (`0.00%`)
  - Pair review reasons (non-exclusive): `REFERENCE_FLAGGED_FOR_REVIEW: 434`, `TARGET_FLAGGED_FOR_REVIEW: 199`.
- **Annotation Input Manifest (`phase_03_annotation_input_manifest.jsonl`):** `720 / 720` pairs exported with **`training_approved = false`** (`0` approved) and explicit `unresolved_semantic_checks` (`semantic_role_verification`, `creative_theme_verification`, `promotional_overlay_semantic_check`, `watermark_semantic_check`, `product_identity_visual_verification`, `training_rights_verification`) (**VERIFIED**).
- **Paginated Contact Sheets (`silver/manifests/contact_sheets/`):** `5` duplicate review sheets (`duplicates_page_01..05.jpg`), `5` quality review sheets (`review_page_01..05.jpg`), `0` failure sheets (`0` hard failures) (**VERIFIED**).

---

## 7. Incremental Preprocessing Benchmark Results

Full machine-readable report: `outputs/design-generation-d2/dataset_store/reports/phase_03_incremental_benchmark.json`.

### Production Scenarios (Authoritative 1,120-Image Baseline)

| Scenario | Executed Tasks | Cache Hits | Hit Rate | Pipeline Duration | Silver Pub Duration | Total Wall | CPU User / Sys | RSS Start / End |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **A — Production Cold Run** (`run_20261216T111855Z_24dc6559`) | `6,321 / 6,321` | `0` | `0.0%` | `699.82 s` | `44.93 s` | `749.87 s` | `373.05 s / 114.67 s` | `81.82 / 74.92 MiB` |
| **B — Production Warm Rerun** (`run_20261216T113144Z_6f7fddc0`) | `0 / 6,321` | `6,321` | `100.0%` | `24.35 s` (**`28.74x` speedup**) | `35.64 s` | `64.69 s` | `13.48 s / 8.70 s` | `82.13 / 101.84 MiB` |
| **Report-Only (`--report-only --no-contact-sheets`)** | `0` | N/A | N/A | `0.00 s` | N/A | `56.67 s` | N/A | N/A |

- **Artifact duplication on Scenario B:** `0` duplicate artifacts created (`6,521` valid artifacts = `6,321` stage JSON + `200` lossless PNGs; `0` invalid).
- **Readiness decision stability:** `decisions_identical_to_cold = true`.

### Isolated Synthetic Fixture Scenarios (`2.02 s` total; NOT claimed as production-scale timings)

| Scenario | Outcome | Key Verified Measurements |
|---|---|---|
| **C — New Fixture Batch** | `PASS` | Added 1 new unique image + 1 duplicate image: `inspect`/`fingerprint`/`normalize`/`quality_signals` each executed `1` new task and reused `2` cached tasks; `deduplicate` ran `3` comparisons across the combined index. |
| **D — Config Changes** | `PASS` | Threshold change: `0` recomputations in `inspect`/`fingerprint`/`normalize`/`quality_signals`, only `deduplicate` (`1`) + readiness (`4` assets, `2` pairs) recomputed. Normalization change: `0` recomputations in `inspect`/`fingerprint`/`deduplicate`/`quality_signals`, only `normalize` (`3`) + readiness recomputed. |
| **E — Failure & Corruption Recovery** | `PASS` | Recovered crashed `sr_prep_crashed` & `run_prep_crashed`, detected & invalidated corrupt artifact `art_a59d23e2c2064cd55fa7`, rebuilt ONLY `1` corrupted fingerprint task while reusing `2` valid fingerprints and `3` valid inspections. |

---

## 8. Validation Commands & Results

All commands executed from `d:/saves/PBL/PBL6/recut/ai/data-pipeline` (and Git commands from repository root). Full machine-readable log in `phase_03_validation_report.json`:

| Command | Exit Code | Duration / Result |
|---|---:|---|
| `ruff check recut_dataset/core recut_dataset/storage recut_dataset/ingestion recut_dataset/preprocessing recut_dataset/cli.py recut_dataset/__main__.py tests/conftest.py tests/fixtures tests/unit tests/integration` | `0` | `All checks passed!` |
| `python -m compileall -q recut_dataset` | `0` | Clean bytecode compilation |
| `python -m pytest tests/unit tests/integration -q` | `0` | `53 passed, 0 failed, 0 skipped` (`75.53 s`) |
| `python -m recut_dataset init` | `0` | Applied Migration `3` (`schema_version=3`, `18` tables, pre-v2 backup created) |
| `python -m recut_dataset doctor` | `0` | `7/7` checks `PASS` (`orphaned_temp_files=0`) |
| `python -m recut_dataset preprocess --help` | `0` | Help output verified |
| `python -m recut_dataset preprocess --snapshot m2_extended_560_exact --dry-run` | `0` | `6,321` tasks planned read-only (`1.606 s`) |
| `python -m recut_dataset preprocess --snapshot m2_extended_560_exact` (cold) | `0` | `6,321/6,321` executed (`749.868 s`) |
| `python -m recut_dataset preprocess --snapshot m2_extended_560_exact` (warm) | `0` | `0` executed, `6,321/6,321` cache hits (`64.687 s`) |
| `python -m recut_dataset preprocess --snapshot m2_extended_560_exact --report-only --no-contact-sheets` | `0` | Republished manifests without stage execution (`56.67 s`) |
| `python -m recut_dataset status` | `0` | `content_fingerprints=1,120`, `duplicate_candidates=695`, `readiness_decisions=1,840`, `valid_artifacts=6,521`, `invalid_artifacts=0` |
| `python -m pytest tests -q` | `0` | `249 passed, 85 subtests passed, 0 failed, 0 skipped` (`289.94 s`) |
| `git diff --check` | `0` | Zero whitespace/conflict-marker issues |

---

## 9. Required Reports Inventory (14 / 14 Verified)

Tracked documentation (`ai/data-pipeline/docs/`):
1. `docs/phase_03_audit_report.md`
2. `docs/phase_03_architecture.md`
3. `docs/preprocessing_contract.md`
4. `docs/phase_03_implementation_report.md`

Generated gitignored reports (`outputs/design-generation-d2/dataset_store/reports/` + mirrored under `silver/`):
5. `phase_03_preprocessing_plan.json` (`1,302` bytes)
6. `phase_03_image_statistics.json` (`1,464` bytes)
7. `phase_03_duplicate_candidates.jsonl` (`534,239` bytes)
8. `phase_03_duplicate_summary.json` (`14,053` bytes)
9. `phase_03_quality_summary.json` (`1,717` bytes)
10. `phase_03_asset_readiness.jsonl` (`1,930,238` bytes)
11. `phase_03_pair_readiness.jsonl` (`1,051,726` bytes)
12. `phase_03_annotation_input_manifest.jsonl` (`878,815` bytes)
13. `phase_03_incremental_benchmark.json` (`11,554` bytes)
14. `phase_03_validation_report.json` (`3,795+` bytes)
+ `10` paginated JPEG contact sheets under `silver/manifests/contact_sheets/` (`duplicates_page_01..05.jpg`, `review_page_01..05.jpg`).

---

## 10. Known Limitations & Phase 4 Handoff

- **No local OCR installed (`VERIFIED`):** `OCR_NOT_AVAILABLE` recorded for all `1,120` assets; promotional overlay & watermark verification are explicitly deferred to Phase 4 VLM annotation.
- **Studio packshot perceptual clustering (`VERIFIED`):** `dHash` (`distance <= 5`) flags `633` cross-SKU reference–reference pairs because white-background studio packshots share low-frequency structure. Consider calibrating a tighter threshold or combining `dHash + pHash` consensus for studio packshots in future calibration, while keeping review non-destructive.
- **SQLite single-task commit latency on Windows NTFS (`VERIFIED`):** Cold run (`699.82 s`) is dominated by sequential Pillow decoding + `6,321` individual atomic file writes + SQLite WAL commits on Windows NTFS. Warm reruns already achieve `28.74x` pipeline speedup (`24.35 s`); bounded batch transactions or read-only parallel decoding can be evaluated in later phases when corpus scale exceeds 10k images.
- **Dependency manifest technical debt (`VERIFIED`):** `pyproject.toml` and `uv.lock` remain untouched per protected-path rules and should be updated under separate lockfile authorization to declare `pydantic`, `PyYAML`, `Pillow`, `numpy`, `scipy`, `psutil`, and `pytest`.
- **Phase 4 Readiness:** `phase_03_annotation_input_manifest.jsonl` provides `720` technically validated candidate pairs (with Bronze/Silver artifact paths, ordered reference lists, provisional producer metadata, quality signals, and explicit unresolved semantic/rights flags) ready for cost-controlled, fingerprint-cached Phase 4 VLM annotation without re-running CPU preprocessing.
