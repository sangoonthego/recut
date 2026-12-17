# Phase 3 Preprocessing & Silver Output Contract (V1)

**Contract Version:** `1.0.0` (`PREPROCESSING_SCHEMA_VERSION = "1.0.0"`)
**Configuration:** [configs/preprocessing.yaml](file:///d:/saves/PBL/PBL6/recut/ai/data-pipeline/configs/preprocessing.yaml)

---

## 1. Non-Destructive Normalization Profile (`srgb_lossless_v1@1.0.0`)

- **Preserves:** Exact aspect ratio, product silhouette/geometry, visible brand labels/typography, and original composition.
- **Applies only when needed:**
  1. `EXIF` orientation transpose (`ImageOps.exif_transpose`) when `exif_orientation != 1`.
  2. `ICC -> sRGB` conversion via `PIL.ImageCms.profileToProfile` when an embedded non-sRGB ICC profile (e.g., `Adobe RGB (1998)`) is detected (`c2ci`/`c2` and `sRGB*` are recognized as standard sRGB).
  3. Lossless mode normalization (`P`/`L`/`CMYK` -> `RGB` PNG; truly transparent alpha preserved as lossless `RGBA` PNG under `alpha_strategy: preserve_rgba_png`, or composited over white under `flatten_white`).
- **Bronze Reuse Rule:** Already-compatible `RGB` (or `RGBA PNG` under `preserve_rgba_png`) images with `exif_orientation == 1` and sRGB/no-ICC reuse the original immutable Bronze object directly (`reused_original: true`) with zero duplicate copy.
- **Prohibited operations:** No stretching, upscaling, auto-cropping, background removal, watermark/overlay removal, sharpening, or aesthetic enhancement.

---

## 2. Multi-Level Deduplication Contract

1. **Level 1 — Exact File (`EXACT_FILE`):** Bronze SHA-256 identity (`content_objects`).
2. **Level 2 — Exact Decoded Pixels (`EXACT_DECODED_PIXEL`):** SHA-256 of canonical `pixel_hash:1.0.0|<RGB|RGBA>|<W>x<H>|` + EXIF-oriented pixel bytes.
3. **Level 3 — Perceptual Near-Duplicates (`PERCEPTUAL_NEAR_DUPLICATE`, `CROSS_SKU_CONFLICT`):** Configurable CPU 64-bit `dhash` or 2D-DCT `phash` with explicit Hamming distance threshold (`near_duplicate_max_distance: 5`). Cross-SKU matches are flagged as conflicts, never auto-merged or deleted.

---

## 3. Readiness Decisions & Safety Boundaries

- `READY_FOR_ANNOTATION`: Passed all hard technical gates with zero soft review flags. **Does NOT mean semantically verified or training-approved.**
- `REVIEW`: Passed hard technical gates, flagged for human or Phase 4 VLM review (e.g., near-duplicate candidate, shallow DOF/low Laplacian variance, dark/high-key exposure, uniform border, failed sibling reference, exact ref-target match).
- `REJECT`: Failed a hard technical gate (corrupt decode, unsupported/animated format, reference short edge `< 512px`, target short edge `< 768px`, or target hard failure).
- `BLOCKED`: Missing Bronze source file or missing required upstream preprocessing artifact.

Every Silver manifest and `phase_03_annotation_input_manifest.jsonl` row carries:
- `training_approved: false`
- `is_training_ready_manifest: false`
- Explicit `unresolved_checks`: `semantic_role_verification`, `creative_theme_verification`, `promotional_overlay_semantic_check`, `watermark_semantic_check`, `product_identity_visual_verification`, `training_rights_verification`.

---

## 4. Silver Directory Layout (`outputs/design-generation-d2/dataset_store/silver/`)

- `silver/image_metadata/image_statistics.json`
- `silver/duplicate_candidates/duplicate_candidates.jsonl` & `duplicate_summary.json`
- `silver/quality_signals/quality_summary.json`
- `silver/pair_readiness/asset_readiness.jsonl` & `pair_readiness.jsonl`
- `silver/manifests/annotation_input_manifest.jsonl`
- `silver/manifests/contact_sheets/{duplicates,review,failures}_page_XX.jpg`
- Normalized image PNGs (only for transformed objects) are stored immutably in `cache/preprocess_normalize/...` and referenced via portable relative paths from Silver manifests.

