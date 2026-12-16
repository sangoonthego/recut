# ReCut Unified Acquisition & Ingestion Bundle Contract (V1)

**Contract Version:** `1.0.0` (`BUNDLE_SCHEMA_VERSION = "1.0.0"`, supported majors: `{1}`)
**Applies to:** Future Google Colab acquisition notebooks, manual datasets, and portable batch transfers into ReCut IDEP (`ai/data-pipeline/recut_dataset/ingestion/`).

---

## 1. Required Bundle Directory Layout (Colab Immutable Bundle)

Future Google Colab notebooks MUST publish completed acquisition batches as immutable local transfer bundles (never mount or write to a live SQLite database on Google Drive):

```text
<acquisition_batch>/
  batch_manifest.json       # Required: versioned batch metadata & manifest checksums
  assets.jsonl              # Required: 1 JSON object per logical asset record
  products.jsonl            # Optional/empty allowed: 1 JSON object per SKU product
  candidate_pairs.jsonl     # Optional/empty allowed: 1 JSON object per reference-target pair
  checksums.sha256          # Required for Colab: `<64-hex-sha256>  <relative_path>` per image
  images/                   # Raw unmodified original image files
    ...
  _SUCCESS                  # Required for Colab: written LAST after all files & checksums are flushed
```

> **Important:** The `_SUCCESS` marker alone is NEVER sufficient for admission. `ColabBundleAdapter` and `IngestionValidator` verify `completion_status == "completed"`, all `manifest_checksums`, `checksums.sha256`, actual streaming SHA-256 bytes, and Pillow image decode/dimensions before staging.

---

## 2. `batch_manifest.json` Schema (`1.0.0`)

```json
{
  "batch_id": "colab_serum_round_01",
  "source_type": "colab_acquisition",
  "source_namespace": "colab_serum_r01",
  "source_identifier": "colab_notebook:serum_acquisition_v1",
  "schema_version": "1.0.0",
  "created_at": "2026-12-16T10:00:00+00:00",
  "completed_at": "2026-12-16T10:15:00+00:00",
  "expected_counts": {
    "assets": 120,
    "products": 35,
    "pairs": 70
  },
  "manifest_checksums": {
    "assets.jsonl": "<64-hex-sha256>",
    "products.jsonl": "<64-hex-sha256>",
    "candidate_pairs.jsonl": "<64-hex-sha256>",
    "checksums.sha256": "<64-hex-sha256>"
  },
  "provenance": {
    "notebook": "recut_colab_acquisition_v1.ipynb",
    "git_commit": "<optional-commit>"
  },
  "completion_status": "completed"
}
```

---

## 3. JSONL Record Schemas

### `assets.jsonl`
Each line describes one logical source record:
- `asset_id` (string, unique within batch & namespace)
- `relative_path` (portable forward-slash relative path inside bundle, e.g. `images/ref_001.jpg`; no `..`, no absolute paths, no symlinks)
- `content_sha256` (64-char lowercase hex SHA-256 of exact image bytes)
- `file_size_bytes` (positive int)
- `width`, `height` (positive ints matching actual decoded image)
- `media_type` (MIME type, e.g. `image/jpeg`, `image/png`, `image/webp`)
- `asset_type` (`reference`, `target`, `unpaired_target`, `quarantine`, `unknown`)
- `sku_id` (`string | null` — keep `null` for unpaired images; never fabricate SKU IDs)
- `quality_status` (`unknown`, `pending`, `eligible`, `visually_eligible`, `quarantined`, `rejected`)
- `training_rights_status` (`unverified`, `unknown`, `confirmed`, `restricted`, `denied` — default `unverified`)
- `training_approved` (`false` unless `training_rights_status == "confirmed"`)
- `acquired_at` (UTC ISO-8601 timestamp)
- `source_provenance` (`provider`, `source_page_url`, `original_asset_url`, `creator`, `declared_license`, `acquisition_agent`)
- Optional provisional hints (`semantic_role`, `primary_theme`) are ingested strictly as `verification_status="provisional"` annotations.

### `products.jsonl` (may be empty)
- `sku_id`, `product_family_id`, `category` (`serum`, `moisturizer`, `sunscreen`, etc.), `brand`, `product_name`
- Optional nullable attributes: `product_subtype`, `formulation`, `volume`, `packaging_version`, `identity_evidence` (list of strings)
- Products from different namespaces sharing `brand` + `product_name` are NEVER auto-merged; IDEP keeps them separate under `<source_namespace>:<sku_id>` and logs a non-blocking `RECONCILIATION_CANDIDATE`.

### `candidate_pairs.jsonl` (may be empty)
- `pair_id`, `sku_id`, `reference_asset_ids` (ordered non-empty unique list), `target_asset_id` (must not be in `reference_asset_ids`)
- Never fabricate pairs for unpaired images.

---

## 4. Colab Publishing Procedure

1. Write original unmodified images under `images/` (no resizing, cropping, or re-encoding).
2. Stream-hash each image to build `checksums.sha256` and `assets.jsonl`.
3. Write `products.jsonl` and `candidate_pairs.jsonl` (empty files are valid when unpaired).
4. Hash the four manifest files and write `batch_manifest.json` with `completion_status: "completed"`.
5. Write `_SUCCESS` LAST.
6. Download/transfer the immutable bundle folder to Drive D locally, then validate and ingest:

```powershell
python -m recut_dataset ingest --source colab --path D:\path\to\colab_batch --dry-run
python -m recut_dataset ingest --source colab --path D:\path\to\colab_batch
```

---

## 5. Manual Dataset Conventions

Manual directories (`--source manual --path <dir>`) require `batch_manifest.json` (or `manual_manifest.json`), `assets.jsonl`, and `images/`. `products.jsonl` and `candidate_pairs.jsonl` are optional. `ManualDatasetAdapter` never infers SKU membership from filenames and keeps missing metadata explicitly `unknown`/`null`.

