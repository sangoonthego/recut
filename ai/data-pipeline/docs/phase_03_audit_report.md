# Phase 3 Audit Report — RECUT-DATA-ENGINEERING-03

**Status:** VERIFIED (read-only audit completed prior to Phase 3 implementation)
**Audit date (local):** 2026-12-16
**Repository root:** `D:/saves/PBL/PBL6/recut`
**Git HEAD:** `c6a1242e0f73859102676bdc4525b6e26b536984`
**Git branch:** `feat/temp-e2e-integration`
**Dirty paths inside `ai/data-pipeline/`:** None (`0`).

---

## 1. Existing Infrastructure & Storage Audit (VERIFIED)

- **Drive D disk space:** `94.84 GiB` free of `151.37 GiB` total.
- **Registry:** `outputs/design-generation-d2/dataset_store/registry/dataset_registry.sqlite` at schema version `2` (`journal_mode=wal`, `15` tables, `ExecutionLock` active, pre-migration backup mechanism verified).
- **Completed baseline batch:** `codex_snapshot_m2_extended_560_exact` (`ingestion_status='completed'`, `expected_asset_count=1,120`).
- **Registered population joined to Bronze objects:** `1,120` assets (`400` reference, `720` target), `1,120` unique content objects (`0` missing Bronze files), `345` products (`211` serum, `67` moisturizer, `67` sunscreen), `720` pairs (`544` 1-ref, `174` 2-ref, `2` 3-ref), `1,120` provisional producer annotations, `0` training-approved.
- **Live acquisition delta (`128` non-quarantine assets, `8` SKUs, `194` modified pairs):** Confirmed unimported and excluded from Phase 3 scope.

---

## 2. Bronze Baseline Technical Image Profile (VERIFIED)

| Dimension | Observed Distribution across 1,120 Bronze Objects |
| --- | --- |
| Formats | `JPEG: 837`, `PNG: 280`, `WEBP: 3` |
| Color modes | `RGB: 841`, `P` (palette): `195`, `RGBA: 84` |
| EXIF orientation | `{1: 1120}` (zero rotated images in current baseline; EXIF transpose still implemented and unit-tested) |
| Animated / multi-frame | `0` |
| Embedded ICC profiles | `594` total: `c2ci: 554`, `sRGB IEC61966-2.1: 24`, `sRGB: 7`, `GIMP built-in sRGB: 4`, `sRGB IEC61966-2-1 black scaled: 2`, `c2: 1`, **`Adobe RGB (1998): 2`** |
| Alpha channel | `138` total (`135` truly transparent pixels, `3` fully opaque alpha channels) |
| Resolution gate baseline | `reference short_edge < 512`: `0`; `target short_edge < 768`: `0` |

**Key normalization implication:** Because `c2ci`/`c2` and `sRGB*` profiles are standard sRGB, ~839 already-compatible `RGB` images can reuse their immutable Bronze object directly (`reused_original=True`) with zero duplicate storage amplification, while the `2` `Adobe RGB (1998)` images undergo proper `PIL.ImageCms` sRGB conversion and the `195` palette `P` + `84` `RGBA` images normalize deterministically into lossless PNG (preserving true alpha transparency explicitly).

---

## 3. Runtime Dependencies & OCR Audit (VERIFIED)

- **Available (no installs required):** `Pillow 11.2.1` (with `ImageCms`), `numpy 2.2.6`, `scipy 1.15.3` (`scipy.fft.dct`), `psutil 7.0.0`, `pydantic 2.11.7`, `PyYAML 6.0.2`, `pytest 9.0.3`, `ruff 0.12.1`.
- **Perceptual hashing:** `imagehash` is NOT installed; Phase 3 implements clean, deterministic CPU `dhash` and 2D-DCT `phash` directly via `Pillow + numpy + scipy.fft` (zero new dependencies).
- **Local OCR audit:** `pytesseract`, `easyocr`, `rapidocr_onnxruntime`, `paddleocr`, and `tesseract` binary are ALL **NOT_INSTALLED**. Per policy, Phase 3 will report `OCR_NOT_AVAILABLE`, keep promotional-overlay status explicitly `unknown`, and defer semantic overlay checks to Phase 4 without installing heavyweight libraries or calling external APIs.
- **Dependency declaration gap:** `ai/data-pipeline/pyproject.toml` retains `dependencies = []` and `uv.lock` remains untouched under protected-lockfile rules (documented as remaining technical debt).

---

## 4. Producer Near-Duplicate Evidence & Migration Plan (VERIFIED)

- `codex_acquisition_v1/reports/near_duplicates.json` contains `3,003` legacy 64-bit dHash (Hamming <= 5) entries across the `4,495`-asset live pool (including quarantined assets). Phase 3 will compute fresh reproducible multi-level fingerprints (exact SHA-256 + decoded pixel hash + perceptual hash) strictly over the `1,120`-image registered baseline.
- **SQLite forward Migration `0003_preprocessing_tables`** is justified to persist:
  1. `content_fingerprints` (incremental perceptual & decoded-pixel hash index keyed by `(content_sha256, algorithm, hash_size, implementation_version)`).
  2. `duplicate_candidates` (persistent pairwise candidate edges with threshold version, scopes, and non-destructive `is_active` history).
  3. `readiness_decisions` (traceable asset and pair readiness outcomes with config hash and unresolved checks).

