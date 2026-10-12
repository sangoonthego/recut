---
task_id: CS-AI-LIVE-01
task_type: AI
owner: AI
feature: Control Script live Responses provider verification
status: PARTIAL
allowed_paths:
  - ai/evaluation/control-script-live.ts
  - ai/evaluation/control-script-live.test.ts
  - ai/evaluation/control-script-live-report.json
  - ai/evaluation/control-script-live-report.md
  - ai/providers/control-script-openai.ts
  - ai/evaluation/control-script.test.ts
  - ai/README.md
  - tasks/CS-AI-LIVE-01.md
protected_paths:
  - server/**
  - src/**
  - database/**
  - contracts/**
  - tests/**
  - docs/report/current-state.md
  - .env*
  - package.json
  - package-lock.json
  - .github/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/product/control-script-contract.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - ai/AGENTS.md
  - ai/README.md
  - tasks/CS-AI-01.md
referenced_contracts:
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/generated/internal-ai.ts
  - contracts/frozen/control-script-v1.json
---

## Objective

Verify frozen ControlScriptGenerationInput → real OpenAI Responses API → canonical
ControlScriptGenerationResult, reusing OpenAiControlScriptProvider. Deliver an explicit
live runner, offline regression coverage and sanitized integration evidence.

## Context

The user's explicit CS-AI-LIVE-01 prompt on 2026-10-08 authorizes AI-only implementation,
up to three paid Responses requests, no automatic retries and no further live calls after
any failure. Serum / Texture Demo / 15 seconds goes first; optional sunscreen/moisturizer
follow only after success. No Images/TTS/Video, BE/DB/Testcontainers or public contract work.
JOB-REGRESSION-BE-01 is externally LAUNCHED, not assumed DONE. Do not depend on its changes.
User explicitly protects current-state during concurrent BE work; record proposed updates
in this task's report instead. This instruction takes precedence over routine snapshot updates.

Branch: feat/test_ai_script_provider. Audit HEAD: 4de7709ec7b550ccebb0a2e7a8a369f1c0bc19d0.
Remote: origin, https://github.com/sangoonthego/recut.git. Initial checkout is clean.
origin/shared-dev does not exist (successful remote head lookup returned no match).
The user subsequently authorized develop as comparison base. Fetched origin/develop:
c6d458cc71ecdc9783942605c4ac42b0a5a76988; HEAD is its ancestor, six commits behind.
No checkout/merge/pull/rebase of the external work is part of this task.

Frozen control-script-v1 manifest pins input semantic digest
d295e37e3c97e5933df3018d5f20d6104d75203693e6e3ec37f6a4b6a5250fd2 and result
fe8394a1b69ad7aec47144c8b17f41e37639c9880a145bbbacf6dc2ee0bd8f31.

## Audit Before Change

Root/scoped governance, existing capability/factory/provider/prompt/tests/fixtures and
canonical Ajv reviewed. Existing SDK adapter has maxRetries=0, store=false and 30-second
timeout; it currently discards usage and vendor error detail. Reuse its fetch injection
only to observe safe response metadata and enforce the request budget/endpoint boundary.
No existing live runner. Use current serum/sunscreen/moisturizer synthetic fixtures unchanged.

Sanitized environment audit: ignored/untracked .env exists; Node 22.14 --env-file-if-exists
loads a non-placeholder OPENAI_API_KEY matching the file. No model configured. Use explicit
gpt-4.1-mini-2025-04-14 for this smoke, documented Responses/Structured Outputs support.
Never write .env, log the credential or retain headers/raw SDK errors. Disable SDK debug
logging in the evaluation process; reject non-official Responses endpoints before network.
Audit makes zero OpenAI API requests. Sandbox-limited reads/network were retried using
narrowly approved escalation, still no provider call during audit.

## Scope

Frontmatter is the exact primary expected scope. New evaluation runner/test/reports and
README handoff only. Existing adapter/test may receive a minimal AI-owned repair if
verification exposes a defect, with regression proof. Preserve the frozen schemas.
Capture immutable before-source-edit baseline; use it for task-local content comparison
rather than treating incoming develop changes as this task's work.

## Out of Scope

All frontmatter protections are hard. No Script BE workflow, jobs, persistence, frontend,
Control Video Generation, contract changes, provider replacement, dependency changes,
production activation, secret writes or merge/push. No BE E2E completion claim.

## Allowed Paths

Exact frontmatter paths only; conditional adapter repair must remain minimal and evaluated.

## Protected Paths

Exact frontmatter protections win, including current-state and every BE product file.

## Implementation Requirements

Explicit CLI opt-in; imports/offline test discovery never call a live API. Validate frozen
input/result with canonical Ajv and the existing capability's candidate/provenance gates.
Count transport attempts, cap at three, stop on first failure and never retry/fallback.
Capture model, sanitized failure category, latency, token usage, schema/grounding/angle/
timing/CTA/claim/language/provenance review and cost only where trustworthy data exist.
Store only synthetic inputs, generated content and explicitly allowlisted metadata;
never credentials, headers, raw vendor payload/error logs or environment dumps.
Distinguish MOCK VERIFIED, LIVE API VERIFIED, CONTENT QUALITY REVIEWED and BE E2E NOT VERIFIED.

## Stop Conditions

Any live failure immediately ends this verification run's paid requests. Classify configuration,
authentication, billing/model access, strict schema, timeout, transport or invalid output.
An AI-owned defect may be repaired/tested offline within the three-cycle recovery budget;
a later paid rerun requires a fresh user-authorized verification turn. HARD_STOP for required
BE/DB/public/frozen contract/security changes. Do not weaken validation to claim PASS.

## Validation Commands

- node --import tsx --test ai/evaluation/control-script.test.ts ai/evaluation/control-script-live.test.ts
- node --import tsx --test ai/evaluation/creative-angle-real.test.ts
- node --test tests/governance/control-script-contract.test.mjs
- npm.cmd run contracts:validate
- npm.cmd run contracts:check
- npm.cmd run boundaries:check
- npm.cmd run typecheck
- npm.cmd run ai:check
- npm.cmd run test
- npm.cmd run lint
- npm.cmd run docs:check
- node scripts/check-task-scope.mjs --task CS-AI-LIVE-01 --validate
- node scripts/check-task-scope.mjs --task CS-AI-LIVE-01 --snapshot .agent-runs/CS-AI-LIVE-01/scope-baseline.json
- node scripts/check-task-scope.mjs --task CS-AI-LIVE-01 --baseline .agent-runs/CS-AI-LIVE-01/scope-baseline.json
- git diff --check

Explicit live CLI documented after implementation. Maximum three calls in this turn;
no live API in normal test scripts. Do not regenerate unchanged contracts.

## Acceptance Criteria

At least the first real serum/Texture Demo/15-second request passes canonical and candidate
validation, with human creative review and honest provenance. Optional cases retain the
same success gate/budget. Offline regressions/static/scope gates pass; report actual failures
and unresolved merge/integration limits honestly. Sanitary artifacts are reviewable by BE,
without credentials or implicit dependency on its concurrent job task.

## Final Report Format

Use all standard fields from tasks/README.md. current-state is deliberately NOT UPDATED
under direct user instruction; include proposed factual update in the task-local report.
Task scope is local content/path evidence, not semantic/ignored/external or merge attestation.

## Run Evidence

AUTO_RESOLVE: task section titles aligned with the scope checker before baseline capture.
Offline runner mocks initially omitted the Responses object discriminator required for SDK
output_text assembly; corrected the mock envelope, not production parsing. The meaningful
canonical/semantic assertions remain intact (25/25 targeted tests then passed).
The AI boundary guard rejects node:fs even in evaluation code. Removed filesystem imports;
runner now emits sanitized JSON to stdout, accepts a prior successful smoke report on stdin
for optional continuation, and emits safe attempt counts to stderr before dispatch. Explicit
developer shell redirection owns task-local artifact saving. No guard was changed/weakened,
no new provider or business persistence and no cross-layer supporting file required.

Live run: exactly one POST Responses attempt with the configured snapshot and serum fixture;
HTTP 429 after 8290ms, no recognized retained vendor error code, output/usage unavailable.
Immediately stopped; sunscreen/moisturizer and any retry were NOT RUN. Input Ajv PASS;
no live output means output validation/content review/READY FOR BE INTEGRATION not established.
Sanitized original capture plus hash/review saved in the task-local JSON/Markdown report.

Small reporting repairs only: transport rejection now records output validation NOT_RUN;
unrecognized 429 remains rate-limit-or-quota unresolved. Official documented credit/spend/
usage/slow-down codes are allowlisted/classified for future reports. They were not retained
by the first run's older allowlist; raw errors were intentionally not saved, so exact cause
cannot be recovered without a future separately authorized call. No provider/core/contract
changes and no further live request after these offline improvements.

## Final Report

TASK: CS-AI-LIVE-01

TYPE: AI

STATUS: PARTIAL

SUMMARY: Explicit isolated live runner, mock regressions and sanitized handoff report
implemented. Real serum/Texture Demo/15s request was rejected with HTTP 429; run stopped
after one attempt with no retry/fallback. LIVE VERIFIED + READY FOR BE INTEGRATION not achieved.

FILES CHANGED (task-local):

- ai/evaluation/control-script-live.ts
- ai/evaluation/control-script-live.test.ts
- ai/evaluation/control-script-live-report.json
- ai/evaluation/control-script-live-report.md
- ai/README.md
- tasks/CS-AI-LIVE-01.md

Initial checkout clean; baseline contained only the new authorized spec. Existing provider,
factory, prompt, capability, fixtures and every protected source remain unchanged. Ignored
baseline/original sanitized capture under .agent-runs/CS-AI-LIVE-01 are local evidence,
not tracked product/contract artifacts. No credentials, headers or raw SDK error saved.

ALLOWED PATH VIOLATIONS: NONE

PROTECTED PATH MODIFICATIONS: NONE

CONTRACT MODIFICATIONS: NONE

OUT-OF-SCOPE CHANGES: NONE

VALIDATION: Existing Script 17/17 + runner 8/8 + Angle AI 20/20 (45/45) PASS; frozen
Script regressions 13/13 and existing Node regressions 38/38 PASS. Contracts validate/check,
canonical input, typecheck, AI smoke, boundaries, docs, lint and whitespace PASS. Lint has
10 existing Fast Refresh warnings. Metadata/scope PASS with immutable before-source-edit
content baseline and approved origin/develop Git-base mode, six task-local paths. Both
comparisons include non-ignored untracked files; neither proves semantic correctness,
ignored/external writes, production execution or BE E2E. HEAD is six merge commits behind
develop with identical initial file trees; no merge/push. No contract regeneration or DB/
Testcontainers/UI/media/full BE E2E gate was run. Actual live smoke FAIL/exit 1: one HTTP 429
attempt, no output or token/cost data; no additional paid call. Final runner regressions,
typecheck, lint and guards rerun after reporting repairs.

BLOCKERS: External HTTP 429, quota/rate/limit cause unresolved from captured allowlisted
metadata. This AI task cannot change account billing/limits or infer successful schema,
model access/content validation. BE job work remains separately LAUNCHED, not assumed DONE.

FOLLOW-UP TASKS: Account owner identifies/resolves 429, then explicitly authorizes a fresh
CS-AI live verification turn, starting with serum and retaining max three requests/no retries.
Do not resume the failed report. BE integration/E2E stays separate after successful live evidence.

CURRENT-STATE UPDATED: NO — explicit user protection during concurrent BE work. Proposed
factual update is in ai/evaluation/control-script-live-report.md for later owner reconciliation.
