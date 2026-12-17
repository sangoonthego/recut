# Phase 4B Implementation & Preflight Report — Live Multimodal Annotation Pilot & Calibration Preparation (`RECUT-DATA-ENGINEERING-04B`)

## 1. Executive Status

| Gate | Status | Classification |
|---|---|---|
| **Offline Readiness & Preflight** | **`PASS`** | `VERIFIED` |
| **Live Pilot Execution (30 pairs, Joint Pair)** | **`PENDING_AUTHORIZATION`** | `VERIFIED` |
| **Live Connectivity Smoke Test (Step A, 1 pair)** | **`PENDING_AUTHORIZATION`** | `VERIFIED` |
| **Live Cache Replay Validation** | **`PENDING_AUTHORIZATION`** | `VERIFIED` |
| **Human Gold-Label Evaluation** | **`NOT_MEASURED`** | `VERIFIED` |

Per Section 6 ("These are proposed limits, not authorization ... If authorization is missing, complete offline preflight and return `PENDING_AUTHORIZATION`"), **zero live paid API requests** were executed (`\$0.00` spent), no global live settings were enabled, and no silent model switch was performed.

---

## 2. Official Provider & Model Preflight (`VERIFIED` via `ai.google.dev`, `2026-12-16`)

Full machine-readable report: `outputs/design-generation-d2/dataset_store/reports/phase_04b_provider_preflight.json`.

- **Critical Deprecation & Automatic Routing Finding (`VERIFIED`):**
  - Currently configured model in `configs/annotation.yaml`: **`gemini-2.5-flash`**.
  - Official status on `ai.google.dev/gemini-api/docs/deprecations`: **`gemini-2.5-flash` is deprecated effective December 1, 2026**. Requests sent to `gemini-2.5-flash` are **automatically routed** to **`gemini-3.5-flash-lite`** and billed at `gemini-3.5-flash-lite` rates.
  - **No silent switch performed:** `configs/annotation.yaml` was NOT silently altered. Project-owner authorization is required to explicitly authorize **`gemini-3.5-flash-lite`** (recommended replacement; note breaking parameter shift `thinking_level` vs `thinking_budget` if thinking controls are used) and add it to `model_allowlist`.
- **Requested vs. Observed Model Tracking (`VERIFIED`):**
  - `VLMResponse`, `GeminiVLMProvider`, and forensic raw response artifacts now explicitly record both `requested_model` and `observed_model_version` alongside `cache_version` so any server-side routing or alias drift is immediately visible.
- **Verified Capabilities & Paid-Tier Pricing (`VERIFIED`):**
  - SDK: `google-genai 1.68.0` installed.
  - Supports multi-image inputs, structured JSON output, `1,048,576` input context, `65,536` max output tokens; lacks client idempotency key and sync timeout reconciliation.
  - Paid-tier pricing (`gemini-3.5-flash-lite` / routed `gemini-2.5-flash`): **`\$0.30` / 1M input tokens** and **`\$2.50` / 1M output tokens (INCLUDING thinking tokens even when thinking summaries are hidden)**.
- **External Data Processing Terms (`VERIFIED`):**
  - **Free Tier (no billing account linked, outside EEA/UK/CH):** Google MAY use prompts, images, and outputs for model training and human review — **UNACCEPTABLE** for ReCut third-party skincare assets.
  - **Paid Tier (linked Cloud Billing account):** Google does **NOT** use inputs/outputs for model training (Cloud DPA / Paid Services terms). Confirmation of Paid Tier billing is required before submitting the 71 pilot images.
- **Credentials (`VERIFIED`, zero values logged):** `GEMINI_API_KEY` exists non-empty in repo `.env` only (`process_env=False`). `recut_dataset` intentionally reads credentials strictly from the active shell process environment without mutating `.env`.

---

## 3. Thinking-Token-Aware Budget Estimate (`phase_04b_budget_estimate.json`, `VERIFIED`)

For **Joint Pair** strategy (`30` requests, `73` submitted images across `29` SKUs and `71` unique assets; `~41,334` est. input tokens + `30,000` est. JSON output tokens):

| Thinking-Token Scenario | Est. Thinking Tokens | Billable Output Tokens | Est. Cost (USD) | Reserved (+15%) | Within Proposed `\$1.00` Cap |
|---|---:|---:|---:|---:|---|
| `0` thinking tok/req | `0` | `30,000` | `\$0.0874` | `\$0.1005` | Yes |
| `1,000` thinking tok/req | `30,000` | `60,000` | `\$0.1624` | `\$0.1868` | Yes |
| `3,000` thinking tok/req | `90,000` | `120,000` | `\$0.3124` | `\$0.3593` | Yes |
| `8,000` thinking tok/req (worst case) | `240,000` | `270,000` | `\$0.6874` | `\$0.7905` | Yes |

- **Actual live spend so far:** `\$0.00` (`0` requests).

---

## 4. Pilot Population, Image Input Audit & Blind Gold Review Prep (`VERIFIED`)

- **Exact Frozen Pilot Preserved (`reports/phase_04_pilot_manifest.jsonl`, `seed=42`, zero substitutions):**
  - `30` pairs (`READY: 10`, `REFERENCE_ONLY_REVIEW: 10`, `TARGET_ONLY_REVIEW: 5`, `MULTI_RISK: 5`), `29` SKUs, `71` unique assets (`73` submitted images in Joint Pair), `17` 1-ref + `13` 2-ref pairs; categories `serum: 17`, `sunscreen: 8`, `moisturizer: 5`; all 5 semantic roles and all 8 themes represented.
  - **Representativeness limitations:** `4.17%` calibration sample; serum intentionally over-represented (`56.7%`); `human_cameo` (`3/30`) and `moisturizer` (`5/30`) have small support; zero 3-reference pairs included (corpus has `2`); all 30 are structural same-SKU positives (independent negative identity pairs needed separately for same-SKU precision/recall — never added to FLUX positive training data).
- **`aspect_preserved_1024_v1@1.0.0` Pilot Asset Audit (`71` unique assets):**
  - `63` downscaled (`sub_min_short = 683 px`), `8` passthrough, originals untouched.
  - **`5 / 71` high-downscale assets (`>= 2.5x`, up to `5.88x` for `4013×6019 → 683×1024`)** flagged in `phase_04b_provider_preflight.json` for label-readability monitoring during Step A/B checkpoints (`escalate_full_res_on_illegible_label` ready).
- **Blind Human Gold Review Package Generated (`VERIFIED`):**
  - `reports/phase_04b_gold_review_template.jsonl` (mirrored to `silver/annotation_manifests/phase_04b_gold_review_template.jsonl`): all `30` pilot pairs with all 11 Section 15 human fields initialized to `null`, ZERO VLM or producer labels exposed.
  - `5` Blind JPEG Contact Sheets (`silver/annotation_manifests/blind_gold_review_sheets/blind_gold_page_01..05.jpg`) showing ONLY Ref(s), Target, and IDs.

---

## 5. Minimal Codebase Enhancements Made (Reusing Phase 4 Architecture, `VERIFIED`)

No subsystem rebuild; 8 surgical edits strictly inside `ai/data-pipeline/`:
- `recut_dataset/annotation/providers/base.py`, `configured_provider.py`, `mock.py`: added `VLMUsage.thinking_tokens` (`thoughts_token_count`) and `VLMResponse.{requested_model, observed_model_version}`.
- `recut_dataset/annotation/request_ledger.py`: included `thinking_tokens` in output-rate spend settlement and raw response artifacts.
- `recut_dataset/annotation/service.py` & `recut_dataset/cli.py`: added `--pilot-manifest <jsonl>` (pins exact frozen manifest order) and `--pair-limit <N>` (supports Step A `1` → Step B `5` → Step C `30` staged execution with automatic cache reuse).
- `recut_dataset/annotation/evaluation/{gold_labels.py, sampling.py, __init__.py}`: added `export_pilot_gold_review_template_jsonl()` and `render_blind_gold_review_sheets()`.
- `tests/unit/test_annotation_providers_and_compiler.py` & `tests/integration/test_annotation_pipeline.py`: added 2 tests verifying thinking-token output-rate billing, blind Gold template isolation, frozen manifest pinning, staged checkpointing (`1 → 2`), and `0`-call cache replay.

---

## 6. Validation & Protected-Path Verification (`VERIFIED`)

- `ruff check`: `exit 0` (`All checks passed!`)
- `python -m compileall -q recut_dataset`: `exit 0`
- `python -m pytest tests/unit/test_annotation_*.py tests/integration/test_annotation_pipeline.py -q`: `15 passed` (`41.05 s`, `exit 0`)
- `python -m pytest tests -q`: **`264 passed, 85 subtests passed, 0 failed, 0 skipped`** (`274.07 s`, `exit 0`)
- `doctor`, `annotate --help`, `annotation-status`, `annotate --snapshot m2_extended_560_exact --strategy joint_pair --pilot-count 30 --dry-run` (`4.36 s`): all `exit 0`, `0` API calls.
- SQLite `PRAGMA integrity_check = ["ok"]`, `foreign_key_check = 0`, `annotation_requests = 0`, `training_approved = 0`; all protected paths untouched; nothing committed or pushed.

---

## 7. Explicit Project-Owner Authorization Checklist & Exact Live Commands (`PROPOSED`)

To authorize and execute the controlled live 30-pair pilot (Step A → Step B → Step C), confirm all 4 approvals:
1. **Provider & Billing Tier:** `gemini` with **Paid Tier** Cloud Billing linked (so images are NOT used for Google model training).
2. **Explicit Model Authorization:** Approve **`gemini-3.5-flash-lite`** (replacing deprecated `gemini-2.5-flash`) to be added to `configs/annotation.yaml` `model_allowlist`.
3. **Spending & Request Caps:** Approve `max_cost_usd = 1.00`, `max_pairs = 30`, `max_requests = 30`, `concurrency = 1`, `duplicate_edge_api_escalation = 0`, `auto_model_fallback = false`.
4. **External Processing Permission:** Approve submitting the `71` selected pilot images (`29` SKUs, `30` pairs) to Google Paid Tier API for structured annotation only.

Once approved (with `GEMINI_API_KEY` exported in the authorized shell and `gemini-3.5-flash-lite` allowlisted):
```powershell
# Step A — 1-pair connectivity smoke test
python -m recut_dataset annotate --snapshot m2_extended_560_exact --provider gemini --model gemini-3.5-flash-lite --strategy joint_pair --pilot-manifest outputs/design-generation-d2/dataset_store/reports/phase_04_pilot_manifest.jsonl --pair-limit 1 --live --max-cost-usd 1.00 --max-requests 30

# Step B — 5-pair checkpoint (reuses Step A pair #1 from cache -> 4 new calls)
python -m recut_dataset annotate --snapshot m2_extended_560_exact --provider gemini --model gemini-3.5-flash-lite --strategy joint_pair --pilot-manifest outputs/design-generation-d2/dataset_store/reports/phase_04_pilot_manifest.jsonl --pair-limit 5 --live --max-cost-usd 1.00 --max-requests 30

# Step C — Complete 30-pair pilot (reuses cached pairs #1-#5 -> 25 new calls)
python -m recut_dataset annotate --snapshot m2_extended_560_exact --provider gemini --model gemini-3.5-flash-lite --strategy joint_pair --pilot-manifest outputs/design-generation-d2/dataset_store/reports/phase_04_pilot_manifest.jsonl --pair-limit 30 --live --max-cost-usd 1.00 --max-requests 30

# Step D — Cache replay verification (must execute 0 new live requests!)
python -m recut_dataset annotate --snapshot m2_extended_560_exact --provider gemini --model gemini-3.5-flash-lite --strategy joint_pair --pilot-manifest outputs/design-generation-d2/dataset_store/reports/phase_04_pilot_manifest.jsonl --pair-limit 30 --live --max-cost-usd 1.00 --max-requests 30
```
