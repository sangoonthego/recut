# Phase 4 Implementation Report — Cost-aware Multimodal Annotation (`RECUT-DATA-ENGINEERING-04`)

## 1. Executive Status & Sub-Phase Statuses

| Sub-Phase | Status | Classification |
|---|---|---|
| **Annotation Infrastructure** | `PASS` | `VERIFIED` |
| **Offline Validation & Benchmarks (Scenarios A–G)** | `PASS` | `VERIFIED` |
| **Live Provider Connectivity** | `NOT_EXECUTED_NO_LIVE_AUTHORIZATION` | `VERIFIED` |
| **Live Pilot Execution (30 pairs)** | `PENDING_AUTHORIZATION` | `VERIFIED` |
| **Gold-Label Evaluation** | `NOT_MEASURED_NO_HUMAN_GOLD_LABELS` | `VERIFIED` |
| **Full-Corpus Annotation (720 pairs)** | `NOT_EXECUTED_PENDING_PILOT_AND_BUDGET` | `VERIFIED` |

Phase 4 infrastructure, offline mock validation, production read-only planning across all 720 baseline pairs, deterministic 30-pair pilot sampling + visual review sheets, Gold-label evaluation utilities, and full 262-test regression verification are complete (`0` unauthorized paid API calls, `$0.00` spent, `0` records marked `training_approved=true`).

---

## 2. Repository Audit Findings (`VERIFIED`)

Full audit recorded in [phase_04_audit_report.md](./phase_04_audit_report.md):
- **Repository:** `d:/saves/PBL/PBL6/recut`, branch `feat/temp-e2e-integration` (`HEAD c6a1242e0f73859102676bdc4525b6e26b536984`), `94.48 GiB` free on Drive D.
- **Installed SDKs:** `google-genai 1.68.0`, `pydantic 2.11.7`, `PyYAML 6.0.2`, `Pillow 11.2.1`, `numpy 2.2.6`, `scipy 1.15.3`, `psutil 7.0.0`, `httpx`, `requests`. (`openai` and `anthropic` not installed.)
- **Existing `ai/` integrations:** `ai/providers/` are TypeScript modules for the Node app; no competing Python VLM provider existed inside `ai/data-pipeline/recut_dataset/`.
- **Credential presence (names checked only, zero values logged):** `GEMINI_API_KEY` and `OPENAI_API_KEY` exist in `.env` only (`process_env=False`), `RECUT_ANNOTATION_LIVE=False`, no authorized spending cap supplied.

---

## 3. Architectural Decisions (`VERIFIED`)

Documented in [phase_04_architecture.md](./phase_04_architecture.md) and [annotation_contract.md](./annotation_contract.md):
- **Provider independence:** `VLMProvider` ABC cleanly isolates `MockVLMProvider` (offline tests/benchmarks) and `GeminiVLMProvider` (`google-genai 1.68.0`), behind allowlists in `configs/annotation.yaml`.
- **Two cost-aware execution strategies:** Supports Strategy A (`joint_pair`: 1 request per pair emitting L1 + L2 + L3) and Strategy B (`hierarchical`: reusable L1 product profile -> L2 image -> L3 pair). Both feed the zero-VLM deterministic `compile_training_instruction` stage.
- **Strict contamination & spend guards:** Paid live calls are disabled by default (`live_execution_enabled: false`, `max_cost_usd: 0.0`). Mock execution against the production store is explicitly forbidden (`--storage-root` required for mock runs).
- **Forward SQLite Migration `0004` (`annotation_ledger_and_semantics`):** Upgraded production registry from schema v3 → v4 (`21` tables) with automatic pre-v3 backup (`dataset_registry_pre_v3_20261216T122955Z.sqlite`), adding `annotation_requests`, `semantic_decisions`, and `gold_labels` without altering Phase 1–3 data.

---

## 4. Actual Final Folder Structure (`ai/data-pipeline/`)

```text
ai/data-pipeline/
├── README.md
├── configs/
│   ├── annotation.yaml
│   ├── annotation_taxonomy.yaml
│   ├── ingestion.yaml
│   ├── pipeline.yaml
│   └── preprocessing.yaml
├── prompts/
│   └── annotation/
│       ├── image_annotation_v1.md
│       ├── pair_annotation_v1.md
│       └── product_profile_v1.md
├── docs/
│   ├── annotation_contract.md
│   ├── phase_04_architecture.md
│   ├── phase_04_audit_report.md
│   └── phase_04_implementation_report.md
├── recut_dataset/
│   ├── cli.py
│   ├── core/                # Reused unchanged except MIGRATION_0004 + ledger helpers in registry.py
│   ├── storage/             # Reused unchanged
│   ├── ingestion/           # Reused unchanged
│   ├── preprocessing/       # Reused unchanged
│   └── annotation/
│       ├── __init__.py
│       ├── contracts.py
│       ├── planner.py
│       ├── prompt_compiler.py
│       ├── request_ledger.py
│       ├── risk_router.py
│       ├── service.py
│       ├── validator.py
│       ├── providers/
│       │   ├── __init__.py
│       │   ├── base.py
│       │   ├── configured_provider.py
│       │   └── mock.py
│       ├── stages/
│       │   ├── __init__.py
│       │   ├── image.py
│       │   ├── instruction.py
│       │   ├── pair.py
│       │   └── product.py
│       └── evaluation/
│           ├── __init__.py
│           ├── gold_labels.py
│           ├── metrics.py
│           └── sampling.py
└── tests/
    ├── unit/
    │   ├── test_annotation_contracts.py
    │   └── test_annotation_providers_and_compiler.py
    └── integration/
        └── test_annotation_pipeline.py
```

---

## 5. Production Planning Population, Risk Routing & Duplicate Interpretation (`VERIFIED`)

All **`720 / 720`** registered baseline candidate pairs (`345` SKUs, `1,120` unique assets) are accounted for in `phase_04_annotation_plan.json` and `phase_04_risk_distribution.json`:

- **6-Category Risk Router Partition (`219 + 195 + 169 + 70 + 67 + 0 = 720`):**
  - `STANDARD`: `219`
  - `IDENTITY_CONFLICT`: `195` (pairs touching Phase 3 `CROSS_SKU_DUPLICATE_CONFLICT`)
  - `REFERENCE_REVIEW`: `169`
  - `TARGET_REVIEW`: `70`
  - `MULTI_RISK`: `67`
  - `BLOCKED`: `0`
- **4-Stratum Pilot Partition (`219 + 302 + 72 + 127 = 720`):**
  - `READY`: `219`, `REFERENCE_ONLY_REVIEW`: `302`, `TARGET_ONLY_REVIEW`: `72`, `MULTI_RISK`: `127`.
- **Duplicate Candidate Policy:** `397` pairs touch at least one of the `695` Phase 3 `dHash` edges (`633` reference–reference studio packshot similarities). Raw `dHash` edges are NOT spent on with 695 separate API calls (`max_duplicate_edge_api_escalations = 0`); shared asset/product observations and targeted pair visual identity verification run first, and unresolved identity conflicts remain `REVIEW`.

### Preflight Cost Estimate Comparison (`gemini-2.5-flash` Reference Pricing — `ESTIMATED_ONLY`, `pricing_verified_live = false`)

| Scope & Strategy | Planned Requests | Est. Input Images | Est. Input Tokens | Est. Output Tokens | Est. Cost (USD) | Reserved (+15%) |
|---|---:|---:|---:|---:|---:|---:|
| **Full Corpus (720 pairs) — Joint Pair** | `720` | `1,618` | `813,444` | `324,000` | `\$1.0540` | `\$1.2121` |
| **Full Corpus (720 pairs) — Hierarchical** | `2,185` | `3,138` | `2,011,354` | `983,250` | `\$3.0615` | `\$3.5208` |
| **Pilot (30 pairs, 29 SKUs, 71 assets) — Joint Pair** | `30` | `73` | `35,334` | `13,500` | `\$0.0444` | `\$0.0510` |
| **Pilot (30 pairs, 29 SKUs, 71 assets) — Hierarchical** | `130` | `185` | `119,230` | `58,500` | `\$0.1820` | `\$0.2093` |

---

## 6. Deterministic 30-Pair Pilot Sampling (`VERIFIED`)

Published to `phase_04_pilot_manifest.jsonl` (`30` pairs, `seed=42`) and `5` paginated JPEG visual review sheets (`silver/annotation_manifests/pilot_contact_sheets/pilot_page_01..05.jpg`):
- **Strata:** `READY: 10`, `REFERENCE_ONLY_REVIEW: 10`, `TARGET_ONLY_REVIEW: 5`, `MULTI_RISK: 5` (exact targets).
- **Risk categories:** `STANDARD: 10`, `REFERENCE_REVIEW: 7`, `IDENTITY_CONFLICT: 6`, `TARGET_REVIEW: 5`, `MULTI_RISK: 2`.
- **Categories:** `serum: 17`, `sunscreen: 8`, `moisturizer: 5`.
- **All 5 Semantic Roles:** `texture: 12`, `hero: 7`, `artistic: 4`, `packaging: 4`, `human_cameo: 3`.
- **All 8 Themes:** `clinical_science: 9`, `other: 5`, `sculptural_luxury: 4`, `abstract_liquid: 3`, `modern_bold: 3`, `botanical_editorial: 2`, `hybrid: 2`, `optical_art: 2`.
- **Reference counts:** `17` single-reference + `13` two-reference pairs (`29` unique SKUs).

---

## 7. Offline Incremental Benchmark Results (Scenarios A–G, `VERIFIED`, `4.30 s`)

Full report: `phase_04_incremental_benchmark.json` (measured on isolated mock fixtures — NOT real paid-provider performance):
- **Scenario A (Cold):** Hierarchical = `8` VLM calls (`2` prod + `4` img + `2` pair) emitting `8` logical annotations; Joint Pair = `2` VLM calls emitting `8` logical annotations (`0` training-approved).
- **Scenario B (Unchanged rerun):** `0` VLM calls, `0` executed tasks, `8/8` (`100%`) cache hits.
- **Scenario C (New target on existing SKU):** `2` VLM calls (`0` product calls, `1` new target image call, `1` new pair call); existing product profile (`2/2`) and existing images (`4/4`) reused.
- **Scenario D (Prompt compiler template v1 → v2):** `0` VLM calls; ONLY `3` deterministic `compile_training_instruction` tasks recomputed.
- **Scenario E (VLM `cache_version` bump `mock-v1` → `mock-v2`):** `10` VLM calls cleanly recomputed (`2` prod + `5` img + `3` pair).
- **Scenario F (Budget exhaustion, `max_requests=3`):** Stopped cleanly after `3` requests (`3` `SUCCEEDED`, `3` `BLOCKED` in ledger), preserving valid artifacts.
- **Scenario G (Timeout `UNKNOWN_OUTCOME` + Corrupt Cache Recovery):** Timed-out request persisted as `UNKNOWN_OUTCOME`, blind automatic retry blocked on Run 2, explicit `--allow-retry-unknown` + injected corrupt product cache file cleanly rebuilt in Run 3 (`status=SUCCESS`, SQLite `integrity_ok=True`).
- **Scenario H (Production Live Pilot):** `PENDING_AUTHORIZATION` (`0` live requests executed).

---

## 8. Validation Commands & Integrity Verification (`VERIFIED`)

- `ruff check` across all Phase 1–4 source & tests: **`exit 0`** (`All checks passed!`)
- `python -m compileall -q recut_dataset`: **`exit 0`**
- `python -m pytest tests/unit tests/integration -q`: **`66 passed, 0 failed, 0 skipped`** (`89.27 s`, `exit 0`)
- `python -m pytest tests -q`: **`262 passed, 85 subtests passed, 0 failed, 0 skipped`** (`229.83 s`, `exit 0`)
- `python -m recut_dataset init`: **`exit 0`** (Migration `4` applied, `schema_version=4`, `21` tables, `pre_v3` backup created)
- `python -m recut_dataset doctor`: **`exit 0`** (`7/7 PASS`)
- `python -m recut_dataset annotate --snapshot m2_extended_560_exact --pilot-count 30 --dry-run --publish-pilot-reports`: **`exit 0`** (`8.89 s`, `0` API calls)
- `python -m recut_dataset annotation-status`: **`exit 0`** (`total_requests=0`, `gold_evaluation_status=NOT_MEASURED`)
- `python -m recut_dataset annotation-evaluate --export-template ...`: **`exit 0`** (`NOT_MEASURED`, template exported)
- **Protected-path & SQLite integrity:** `PRAGMA integrity_check = ["ok"]`, `foreign_key_check = 0`, `1,120/1,120` Bronze objects unchanged (`0` mismatches), `1,120/1,120` raw Codex snapshot files unchanged (`0` mismatches), `0` mock annotations in production DB, `0` training-approved pairs/assets, `git diff --check` (`exit 0`).

---

## 9. Phase 5 Prerequisites (`PROPOSED` / `TODO VERIFY`)

1. Verify live Google AI pricing for `gemini-2.5-flash` and explicitly authorize the 30-pair live pilot (`--live --max-cost-usd <authorized_budget>`).
2. Review the 5 pilot visual contact sheets and live pilot semantic decisions (`PASS`/`REVIEW`/`REJECT`).
3. Populate an independent human-verified Gold Annotation set (~150 images, 50 positive + 50 negative identity pairs using `gold_label_template.json`) and run `annotation-evaluate` to measure true semantic precision/recall/F1.
4. Resolve training-rights verification gates before any Phase 5 Gold split/freeze or FLUX LoRA export.
5. Authorize updating protected `ai/data-pipeline/pyproject.toml` and `uv.lock` to declare `google-genai`, `pydantic`, `PyYAML`, `Pillow`, `numpy`, `scipy`, `psutil`, and `pytest`.
