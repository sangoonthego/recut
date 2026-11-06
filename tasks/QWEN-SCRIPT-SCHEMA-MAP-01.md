---
task_id: QWEN-SCRIPT-SCHEMA-MAP-01
task_type: INTEGRATION
owner: SHARED
feature: Correct Qwen Script schema failure mapping across AI and Backend
status: PARTIAL
allowed_paths:
  - tasks/QWEN-SCRIPT-SCHEMA-MAP-01.md
  - ai/capabilities/control-script-generation.ts
  - ai/providers/control-script-qwen.ts
  - server/src/modules/control-script/adapters/outbound/ai/provider.ts
  - tests/backend-qwen-script-provider.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - public/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - server/README.md
  - ai/README.md
  - docs/architecture/app-architecture.md
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
---

## Objective

Correct a concrete P0 Qwen Script error classification defect found during the user's request to separate HTTP 503 from `required/type` invalid output. Frozen Script semantics state schema/shape invalid → AI_SCHEMA_INVALID and semantic/grounding/timing invalid → AI_SCRIPT_OUTPUT_INVALID. Today Qwen's parsed schema-invalid content throws AI `invalid-output`, which the Backend maps to AI_SCRIPT_OUTPUT_INVALID. QCP-007b reproduced the mismatch with synthetic required/type-invalid content before product code. The latest live response was HTTP 503 and had no output; the historical schema-invalid response was discarded, so this task does not claim to repair that content.

## Context

The Qwen adapter validates `ControlScriptContent` before canonical order projection. The Backend wrapper maps AI errors to existing frozen Script error codes. Both codes already exist in the public wire; no schema/API/version change is proposed. QWEN-CHILD-P1-01 owns the test-only diagnostic and live budget evidence, and has no authority to modify AI/BE product sources. This exact cross-owner mapping correction is the user's P0 fix by evidence under the frozen SOT. Preserve all unrelated dirty paths, previous Qwen budgets and child-branch data.

## Audit Before Change

Read frozen Script error semantics, Qwen adapter, AI error union, Backend wrapper, affected providers/callers and current Qwen tests. Record original dirty content hashes and OS-temp task baseline. No paid request or DB worker/test target from `.env`.

## Scope

Add a private AI error kind for parsed frozen-schema-invalid Script content, throw it only from Qwen's schema validation catch, and map that kind to existing AI_SCHEMA_INVALID in the Backend wrapper. Keep malformed JSON, semantic invalid-output, provider HTTP 503 and all other providers' mappings unchanged. Add focused negative tests with synthetic transport.

## Out of Scope

No prompt/schema/validator relaxation, model/provider/timeout/retry change, live Qwen call, new endpoint/error code, DB/migration, Auth, FE, media or data repair. No claim that the old discarded Qwen output is recoverable or that a new request will succeed.

## Allowed Paths

Only exact frontmatter paths. Cross-layer edits are the private AI error kind, Qwen provider catch, Backend mapping and their existing test; no contract source is mutable.

## Protected Paths

All frontmatter protected paths are HARD_PROTECTED. Preserve the original dirty working tree and the already consumed live budgets.

## Implementation Requirements

Use a distinct private AI error kind only for content that parsed as JSON but failed frozen `ControlScriptContent` schema. The Backend maps that kind to existing AI_SCHEMA_INVALID without changing `invalid-output` semantic mapping. Retain the single request/no automatic retry behavior and safe public error envelope. No raw provider value or credential may enter a diagnostic or test failure message.

## Test Contract — revision 1, before product code

Source: `docs/product/control-script-contract.md` Error Codes and frozen `control-script-v1` / MVP v1.2; latest QWEN-CHILD-P1-01 diagnostic evidence. No business DB effects in these injected-transport cases.

| Case ID | Given / When | Then / effects | Mapping |
|---|---|---|---|
| QSM-001 | Qwen returns HTTP 503 once | AI_PROVIDER_ERROR, retryable=true; one transport call, no fake fallback | Existing QCP-007a in `tests/backend-qwen-script-provider.test.ts` |
| QSM-002 | Qwen returns parsed Content missing `title` and with wrong-typed `voiceOver` | Frozen Ajv has `required` and `type`; Backend emits AI_SCHEMA_INVALID/final, one call, no raw value leakage | Existing QCP-007b in same test; behavioral RED before product code |
| QSM-003 | Qwen returns malformed JSON or schema-valid semantic mismatch | Malformed remains AI_SCHEMA_INVALID; semantic mismatch remains AI_SCRIPT_OUTPUT_INVALID; no automatic retry/fallback | Existing QLE-004a/004c plus added focused assertions |
| QSM-004 | Other providers emit existing `invalid-output` | Existing AI_SCRIPT_OUTPUT_INVALID mapping remains; no adjacent provider behavior change | Focused wrapper test added in same file |

Baseline: QCP-007b `node --import tsx --test --test-name-pattern=QCP-007b tests/backend-qwen-script-provider.test.ts` exited 1: actual AI_SCRIPT_OUTPUT_INVALID, expected frozen AI_SCHEMA_INVALID. Existing QCP-007a and diagnostics passed offline. This is behavioral RED, not setup failure. The QWEN-CHILD test revision and its original untracked test content are preserved as inputs to this task.

## Stop Conditions

HARD_STOP if correcting this mapping requires frozen contract changes, broad provider remapping, retry policy change, or edits to another protected owner. Do not weaken tests to keep the historical wrong code.

## Validation Commands

Focused RED→GREEN Node tests, existing AI/Backend Script regressions, typecheck, ai:check, contracts validate/check, boundaries, focused lint, task metadata/baseline scope and diff. Report unrelated docs gates separately. No live provider or DB mutation.

## Acceptance Criteria

QSM-001–004 pass; parsed required/type-invalid Qwen output is AI_SCHEMA_INVALID while HTTP 503 is AI_PROVIDER_ERROR/retryable and semantic invalid remains AI_SCRIPT_OUTPUT_INVALID. Frozen sources, other provider mappings and data stay unchanged.

## Final Report Format

Every standard field in tasks/README.md, plus Test Contract revision/hash, RED baseline, case coverage and live-provider limit.

## Active teamwork summary

Owner: QWEN-SCRIPT-SCHEMA-MAP-01 orchestrator. Human authorization: user's 2026-11-03 P0 request to distinguish provider HTTP 503 from schema-invalid Script output and fix by evidence. Frozen Script SOT supplies the exact existing error-code distinction. Test Contract revision1 was recorded before source code at task SHA-256 `E3B2758E6CDB601637EE7C8A3DD48651C15D05CC6A991B4C4292D2E55BB2104F`; original source/test SHA values were recorded in the turn. The OS-temp `scope/QWEN-SCRIPT-SCHEMA-MAP-01/baseline.json` snapshot reopened with zero changes before code. QCP-007b was behavioral RED (actual AI_SCRIPT_OUTPUT_INVALID versus frozen AI_SCHEMA_INVALID); QSM-003/004 controls were GREEN. The private AI kind `schema-invalid-output` is now thrown only by Qwen's parsed Content schema catch and maps to existing AI_SCHEMA_INVALID; generic `invalid-output` remains AI_SCRIPT_OUTPUT_INVALID. A pre-existing QLE-004a expectation for `{}` was corrected to the frozen schema code without weakening its no-fallback assertion. Final focused Qwen/diagnostic22/22, broader Script/Gemini/Backend141/141 and isolated PostgreSQL Script28/28 PASS. The first DB attempt had UNAVAILABLE_SETUP with 28 cancelled while Docker was stopped; the exact suite passed after restart. Typecheck, AI smoke, contracts validate/check, boundaries, focused lint and baseline-bound scope PASS. The DB suite verifies generic Job failure persistence; Qwen-specific classification is tested at the Backend provider boundary. `docs:check` exits 1 on pre-existing landing-language/TOOL-UI-INSPECT links/lifecycle issues. Read-only Neon metadata shows all three failed Script AI Runs have `output_snapshot` absent; historical Job codes and business rows were not changed. No live Qwen request, contract/schema change, provider/prompt/validator relaxation or automatic retry. Status PARTIAL because full all-live CeraVe Script acceptance still requires new explicit request budget and docs lifecycle remains outside this task.
