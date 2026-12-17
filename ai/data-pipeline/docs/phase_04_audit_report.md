# Phase 4 Audit Report — Cost-aware Multimodal Annotation (`RECUT-DATA-ENGINEERING-04`)

## 1. Repository & Environment State (`VERIFIED`)

- **Repository root:** `d:/saves/PBL/PBL6/recut`
- **Branch / HEAD:** `feat/temp-e2e-integration` @ `c6a1242e0f73859102676bdc4525b6e26b536984`
- **Drive D free space:** `94.48 GiB` available / `151.37 GiB` total
- **Python runtime:** `Python 3.13.2`, `SQLite 3.45.3` (registry currently at `schema_version = 3`, `18` tables, WAL mode, FK enforced)
- **Installed Python packages relevant to Phase 4:**
  - `google-genai 1.68.0` (`INSTALLED`)
  - `httpx`, `requests`, `urllib3` (`INSTALLED`)
  - `pydantic 2.11.7`, `PyYAML 6.0.2`, `Pillow 11.2.1`, `numpy 2.2.6`, `scipy 1.15.3`, `psutil 7.0.0` (`INSTALLED`)
  - `openai`, `anthropic` (`NOT_INSTALLED`)
- **Credential & live-execution availability (names checked only; zero secret values logged):**
  - `GEMINI_API_KEY`: `process_env=False`, `dotenv_nonempty=True`
  - `OPENAI_API_KEY`: `process_env=False`, `dotenv_nonempty=True`
  - `GOOGLE_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `RECUT_ANNOTATION_LIVE`, `RECUT_VLM_PROVIDER`, `RECUT_VLM_MODEL`: `False`
  - **Spending authorization:** No live paid budget or `--live` execution authority is granted in this task; live execution remains strictly disabled by default.

## 2. Existing VLM & Core Infrastructure Audit (`VERIFIED`)

- **Other `ai/` VLM integrations:** `ai/providers/` (`control-script-gemini.ts`, `generation-gemini.ts`, etc.) and `ai/capabilities/` are TypeScript modules owned by the Node backend app. No competing Python VLM provider abstraction exists inside `ai/data-pipeline/recut_dataset/`.
- **Reusable Phase 1–3 foundation in `recut_dataset/core/`:**
  - `AnnotationRecord`, `AnnotationLevel` (`level_1_product`, `level_2_image`, `level_3_pair`), `AnnotationEntityType` (`product`, `asset`, `pair`), and `AnnotationTaxonomy` (`configs/annotation_taxonomy.yaml`, v`1.0.0`, 3 levels, 10 groups, explicit `management_fields` vs `conditioning_fields` separation).
  - `AnnotationFingerprintContext` + `compute_stage_fingerprint()` in `core/hashing.py` already support `ordered_reference_hashes`, `target_image_hash`, `provider`, `model_identifier`, `model_revision`, `prompt_template_hash`, `response_schema_version`, and `generation_config`.
  - `ArtifactCache`, `Stage`, `PipelineRunner`, `ExecutionLock`, and `DatasetRegistry` (with checksum-verified migrations and automatic pre-migration SQLite backup).
- **Existing SQLite `annotations` table:** Already contains `1,120` provisional `level_2_image` records from `provider='codex_producer'`, storing `conditioning_fields.group_05_semantic_role` and `conditioning_fields.group_06_creative_theme`.
- **Schema gap requiring Migration `0004`:** Existing v3 tables do not track persistent VLM request lifecycles (`PLANNED`/`SUBMITTED`/`SUCCEEDED`/`FAILED`/`UNKNOWN_OUTCOME`/`BLOCKED`), token/cost ledger entries, semantic readiness decisions separated from Phase 3 technical readiness, or imported human-verified gold labels. A minimal forward Migration `0004` (`annotation_ledger_and_semantics`) will add `annotation_requests`, `semantic_decisions`, and `gold_labels` without altering Phase 1–3 tables or records.

## 3. Authoritative Phase 3 Input Population (`VERIFIED`)

Verified directly from `dataset_store/reports/phase_03_annotation_input_manifest.jsonl`, `phase_03_pair_readiness.jsonl`, `phase_03_asset_readiness.jsonl`, and `dataset_registry.sqlite`:

- **Snapshot:** `m2_extended_560_exact` (`codex_snapshot_m2_extended_560_exact`)
- **Counts:** `1,120` assets (`400` references, `720` targets), `345` SKUs, `720` candidate pairs (`544` 1-ref, `174` 2-ref, `2` 3-ref).
- **Categories across 720 pairs:** `serum: 447`, `moisturizer: 142`, `sunscreen: 131`.
- **Phase 3 pair readiness:** `219` `READY_FOR_ANNOTATION`, `501` `REVIEW`, `0` `REJECT`, `0` `BLOCKED`.
- **Pilot sampling 4-stratum partition (`219 + 302 + 72 + 127 = 720`):**
  - `READY`: `219`
  - `REFERENCE_ONLY_REVIEW`: `302`
  - `TARGET_ONLY_REVIEW`: `72`
  - `MULTI_RISK`: `127`
- **Risk router 6-category partition (`219 + 195 + 169 + 70 + 67 + 0 = 720`):**
  - `STANDARD`: `219`
  - `IDENTITY_CONFLICT`: `195` (pairs where target or any reference carries Phase 3 `CROSS_SKU_DUPLICATE_CONFLICT`)
  - `REFERENCE_REVIEW`: `169` (reference review without cross-SKU conflict)
  - `TARGET_REVIEW`: `70` (target review without cross-SKU conflict)
  - `MULTI_RISK`: `67` (both reference and target review without cross-SKU conflict)
  - `BLOCKED`: `0`
- **Producer provisional target roles (`720` pairs):** `artistic: 194`, `hero: 191`, `texture: 167`, `packaging: 87`, `human_cameo: 81` (all 5 canonical roles present).
- **Producer provisional target themes (`720` pairs):** `other: 237`, `clinical_science: 109`, `modern_bold: 93`, `optical_art: 71`, `abstract_liquid: 69`, `botanical_editorial: 67`, `sculptural_luxury: 44`, `hybrid: 30` (all 6 canonical themes + `other` + `hybrid` present).
- **Duplicate candidate nuance:** Phase 3 recorded `695` `dHash` edges (`distance <= 5`), of which `633` are `reference_to_reference` and `694` are `cross_sku` (with `145` edges at `distance <= 2` marked `CROSS_SKU_CONFLICT`). Studio white-background packshots produce high perceptual similarity across distinct SKUs; therefore Phase 4 must NOT auto-reject `REVIEW` pairs or spend 695 separate API calls on raw `dHash` edges — it uses shared asset/product observations first and flags unresolved identity as `REVIEW` or `UNKNOWN`.
- **Rights & training approval:** `0 / 1,120` assets verified rights, `0 / 720` pairs training-approved.

## 4. Protected Paths & Dependency Technical Debt (`VERIFIED`)

- Protected paths (`codex_acquisition_v1/`, `gemini_acquisition_v1/`, Bronze objects, existing Phase 3 reports/artifacts, `references/`, `.gitignore`, `pyproject.toml`, `uv.lock`, `src/`, `server/`, app DB) will remain strictly read-only.
- `ai/data-pipeline/pyproject.toml` and `uv.lock` remain protected and do not declare `google-genai`, `pydantic`, `PyYAML`, `Pillow`, `numpy`, `scipy`, `psutil`, or `pytest` — carried forward as explicit dependency debt.
