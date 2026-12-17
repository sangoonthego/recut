# Phase 4 Architecture — Cost-aware Multimodal Annotation (`RECUT-DATA-ENGINEERING-04`)

## 1. Architectural Overview

Phase 4 extends the Phase 1–3 ReCut IDEP package (`recut_dataset`) with a provider-independent, cost-aware multimodal annotation subsystem (`recut_dataset/annotation/`).

Core architectural boundaries:
- **`cli.py`**: Parses `annotate`, `annotation-status`, and `annotation-evaluate` arguments and delegates strictly to `AnnotationService`.
- **`annotation/service.py`**: Coordinates registry reads, read-only planning, pilot sampling, `ExecutionLock`-guarded recovery, DAG construction, `PipelineRunner` execution, Silver annotation publication, and Gold-label evaluation.
- **`annotation/providers/`**:
  - `base.py`: `VLMProvider` ABC, `ProviderCapabilities`, `VLMRequest`/`VLMResponse`/`VLMUsage`, `VLMProviderError` (classified by `ProviderErrorKind`), and aspect-preserving `prepare_api_image_input()` (`aspect_preserved_1024_v1@1.0.0`) with full-resolution escalation support.
  - `mock.py`: Deterministic zero-cost offline `MockVLMProvider` with programmable fault-injection hooks for tests and isolated benchmarks. Never permitted against the production dataset store.
  - `configured_provider.py`: `GeminiVLMProvider` built on `google-genai 1.68.0` using documented `types.Part.from_bytes(...)` and `GenerateContentConfig(response_mime_type="application/json", response_schema=...)`, plus `build_provider()` allowlist factory.
- **`annotation/risk_router.py`**: Classifies every candidate pair from Phase 3 readiness and duplicate candidate signals into 6 `RiskCategory` classes (`STANDARD`, `REFERENCE_REVIEW`, `TARGET_REVIEW`, `MULTI_RISK`, `IDENTITY_CONFLICT`, `BLOCKED`) and 4 pilot strata without burning separate API calls on raw `dHash` edges.
- **`annotation/planner.py`**: Read-only planner comparing Strategy A (`joint_pair`) vs. Strategy B (`hierarchical`), inspecting `ArtifactCache` with `record_invalidation=False`, and outputting `BudgetEstimate` with zero external calls.
- **`annotation/request_ledger.py`**: Persistent SQLite `annotation_requests` lifecycle tracker (`PLANNED`/`SUBMITTED`/`SUCCEEDED`/`FAILED`/`UNKNOWN_OUTCOME`/`BLOCKED`), `BudgetEnforcer` (pre-request spend reservation + hard caps), live authorization gating, and `execute_tracked_vlm_request()` (raw response artifact capture BEFORE schema validation, bounded retries for retryable errors ONLY, strict non-resubmission guard for `UNKNOWN_OUTCOME`).
- **`annotation/validator.py`**: Strict Pydantic + entity-alignment + `AnnotationTaxonomy V1` validation and conservative `evaluate_pair_semantic_decision()` (decoupled from `training_approved=False`).
- **`annotation/prompt_compiler.py`**: Zero-VLM deterministic `TrainingInstructionCompiler` generating versioned FLUX Klein instructions separated from descriptive `target_caption`.
- **`annotation/stages/`**: Four `Stage` subclasses (`annotate_product_profile`, `annotate_image`, `annotate_pair`/`annotate_joint_pair`, `compile_training_instruction`) integrated with Phase 1 `PipelineRunner`, `AnnotationFingerprintContext`, and `ArtifactCache`.
- **`annotation/evaluation/`**: Seeded stratified pilot sampling + JPEG review contact sheets (`sampling.py`), human-only Gold label import + template export (`gold_labels.py`), and classification/multi-label/count-MAE evaluation (`metrics.py`).
- **`core/registry.py`**: Owns SQLite persistence and forward Migration `0004` (`annotation_requests`, `semantic_decisions`, `gold_labels`). Core modules never import `annotation.*`.

## 2. Two Supported Execution Strategies

```text
Strategy A — Joint Pair (minimizes cold-run requests):
  annotate_joint_pair (1 VLM call/pair -> L1 + L2 + L3)
      └──► compile_training_instruction (0 VLM calls -> instruction + semantic decision)

Strategy B — Hierarchical (maximizes incremental reuse when new targets join existing SKUs):
  annotate_product_profile (PER_PRODUCT) ─┐
  annotate_image (PER_ASSET)             ─┼──► annotate_pair (PER_PAIR) ──► compile_training_instruction (0 VLM calls)
```

## 3. Caching & Selective Invalidation

Every VLM stage computes its cache key via Phase 1 `AnnotationFingerprintContext` + `compute_stage_fingerprint()`:
- Includes: stage name/version, ordered reference image hashes, target image hash, provider, model identifier, model revision (or explicit `cache_version` for non-immutable model aliases), prompt template SHA-256, response schema version, API image input profile, and generation/risk-routing config.
- Excludes: volatile timestamps, absolute paths, and unrelated compiler settings.
- Consequently:
  - Unchanged reruns execute `0` VLM calls (`100%` cache reuse).
  - Adding a target to an existing SKU reuses its Level 1 product profile and reference Level 2 image annotations.
  - Bumping `prompt_compiler.template_version` recomputes ONLY `compile_training_instruction` with `0` VLM calls.
  - Bumping `cache_version` or prompt template invalidates only affected VLM stages and downstream outputs.

## 4. Storage Layout (Drive D `dataset_store/`)

```text
dataset_store/
├── bronze/                        # Immutable raw objects (read-only)
├── silver/
│   ├── annotations/
│   │   ├── products/
│   │   ├── images/
│   │   ├── pairs/
│   │   └── instructions/
│   ├── semantic_decisions/
│   └── annotation_manifests/
│       ├── pilot_manifest.jsonl
│       ├── gold_label_template.json
│       └── pilot_contact_sheets/pilot_page_01..05.jpg
├── cache/
│   ├── vlm_raw_responses/         # Forensic raw provider responses (preserved even on schema failure)
│   └── annotate_*/                # Validated parsed stage artifacts
├── registry/
│   ├── dataset_registry.sqlite    # Schema v4 (21 tables, WAL, FK enforced)
│   └── backups/                   # Automatic pre-v1, pre-v2, pre-v3 backups
└── reports/
    ├── phase_04_annotation_plan.json
    ├── phase_04_risk_distribution.json
    ├── phase_04_pilot_manifest.jsonl
    ├── phase_04_budget_estimate.json
    ├── phase_04_incremental_benchmark.json
    └── phase_04_validation_report.json
```
