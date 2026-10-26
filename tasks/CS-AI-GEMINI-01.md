---
task_id: CS-AI-GEMINI-01
task_type: INTEGRATION
owner: SHARED
feature: Control Script Gemini provider and isolated live verification
status: PARTIAL
allowed_paths:
  - package.json
  - package-lock.json
  - ai/providers/control-script-gemini.ts
  - ai/providers/control-script.ts
  - ai/evaluation/control-script-gemini.test.ts
  - ai/evaluation/control-script-live.ts
  - ai/evaluation/control-script-live.test.ts
  - ai/evaluation/control-script-gemini-report.md
  - ai/evaluation/control-script-gemini-report.json
  - ai/README.md
  - tasks/CS-AI-GEMINI-01.md
protected_paths:
  - server/**
  - src/**
  - public/**
  - contracts/**
  - database/**
  - tests/**
  - docs/report/current-state.md
  - .env
  - .env.*
  - .github/**
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - .agents/skills/api-contract/SKILL.md
  - docs/product/control-script-contract.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - tasks/CS-AI-LIVE-01.md
  - docs/report/current-state.md
  - .agents/skills/ai-pipeline/SKILL.md
  - ai/README.md
referenced_contracts:
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
  - contracts/generated/internal-ai.ts
  - contracts/frozen/control-script-v1.json
---

## Objective

Add a stateless official-SDK Gemini Control Script adapter to the existing provider factory,
retain deterministic/OpenAI behavior, and verify real structured output where API access permits.
Use frozen input/result contracts and canonical Ajv; hand off AI evidence without BE activation.

## Context

Authorization: explicit human CS-AI-GEMINI-01 attachment on 2026-10-08. This specification
derives its objective, non-goals, acceptance and stop rules from that request. The user previously
selected `develop` as the Git comparison branch, retaining `feat/test_ai_script_provider`.
Read-only audit and task-local documentation are authorized; shared dependencies are not silently
included: request section 12 explicitly requires stopping to report the smallest scope expansion.

Scope extension APPROVED by the human on 2026-10-09: add exactly `@google/genai@2.28.0`
through npm, allowing package.json/package-lock.json only for that dependency and its required
lock entries. No unrelated dependency/config/product changes. Approval explicitly resumes this
AI task and permits <=3 Gemini requests, stopping on the first error without retry.
Metadata classification is INTEGRATION/SHARED solely for the approved AI + shared TOOLING paths:
the current checker cannot admit TOOLING dependency files in an ordinary AI task. Work remains
Dev 3 AI/Data, with no BE/FE/DB integration authority; all those paths remain HARD_PROTECTED.
This is an AUTO_RESOLVE metadata alignment to explicit approval, not a governance guard change.

Frozen `control-script-v1` manifest (CS-CONTRACT-01): input semantic digest
`d295e37e3c97e5933df3018d5f20d6104d75203693e6e3ec37f6a4b6a5250fd2`, result digest
`fe8394a1b69ad7aec47144c8b17f41e37639c9880a145bbbacf6dc2ee0bd8f31`.
BE Job/Script work is separately launched; no completion, integration or E2E status is inferred.
The user explicitly protects current-state from concurrent edits; any proposed update belongs here
or in the task-local report until a separately authorized owner integrates it.

## Audit Before Change

Follow root/scoped reading order, inspect canonical schemas, factory, prompt/context/provenance,
old adapter, fixtures and explicit live runner. Inspect declared/installed SDK and `.env` loading
without printing secret values or making generation calls. Review current-state as evidence only.
Capture an immutable local dirty baseline before source changes; keep all CS-AI-LIVE-01 work.

Initial branch/HEAD: `feat/test_ai_script_provider` /
`4de7709ec7b550ccebb0a2e7a8a369f1c0bc19d0`. Remote `develop` verified at
`c6d458cc71ecdc9783942605c4ac42b0a5a76988`; no remote `shared-dev` or task branch was returned.
HEAD is six commits behind develop, with identical committed file trees. No checkout/merge/push.

Initial dirty paths, owned by CS-AI-LIVE-01 and preserved:

- `ai/README.md` (modified).
- `ai/evaluation/control-script-live.ts` (untracked).
- `ai/evaluation/control-script-live.test.ts` (untracked).
- `ai/evaluation/control-script-live-report.json` (untracked).
- `ai/evaluation/control-script-live-report.md` (untracked).
- `tasks/CS-AI-LIVE-01.md` (untracked).

## Scope

AI adapter, explicit factory option, private schema projection, safe diagnostic metadata, mocked
SDK/transport evaluation, and extension of the existing opt-in live runner. The approved request
allows at most one initial serum/Texture Demo/15s/Vietnamese generation, then only after PASS
the sunscreen/problem-solution and moisturizer/routine cases, at most three requests total.
Stop at the first error; no retries, fallback, media endpoints or arbitrary benchmarking.

## Out of Scope

BE/FE/DB/Job/workflow/persistence, public or frozen contract changes, production provider activation,
Creative Angle Gemini, Control Video/Controlled Variants, unrelated refactors and current-state edits.
Only the two package paths for the approved pinned SDK are additionally authorized; other
shared config/dependency changes remain outside this task.

## Allowed Paths

Frontmatter lists expected AI source/evaluation/docs paths. Reuse the existing live runner rather
than creating another runner. Preserve previous OpenAI capture/report files and unrelated AI code.
package.json/package-lock.json are authorized only for the approved SDK. No other config path
is authorized. The task title/AI objective and all existing provider behavior remain unchanged.

## Protected Paths

Frontmatter paths are HARD_PROTECTED. The 2026-10-09 human approval specifically removes the
two package paths from protection for the pinned SDK addition only. Never print/commit
credentials or raw vendor errors/headers/payloads.
Canonical schemas and generated types remain read-only.

## Implementation Requirements

- Use `@google/genai` if compatible; no custom HTTP client to bypass the dependency stop rule.
- Implement existing `ControlScriptProvider`, explicit `gemini` selection, no silent fallback;
  retain existing `fake` selection and OpenAI behavior. Keep configuration outside the capability.
- Reuse complete frozen input snapshot, prompt and context builder; record actual prompt/config
  version, provider `gemini`, configured modelVersion, simulated=false and accepted-input digest.
- Request only Content from the model; assemble identity/provenance locally and validate canonical
  Content and Result. Enforce candidate timing/CTA/context/evidence via the existing capability.
- Derive vendor schema from canonical definitions; record unsupported keywords and leave canonical
  Ajv authoritative. Timings are seconds with integer-millisecond precision, never millisecond units.
- Distinguish auth, permission, unavailable model, quota, rate, ambiguous 429, timeout, malformed,
  safety-blocked, incomplete/empty, schema rejection and invalid canonical output. Mark retryability
  only when justified and never perform live retries in this task. Keep only sanitized diagnostics.
- Mock SDK/transport coverage must prove full context, projection, timing, safety detection, errors
  and provenance plus existing deterministic/OpenAI regressions; ordinary CI remains offline.
- Explicit opt-in runner, no BE/PostgreSQL/Testcontainers calls. Record real request count, model,
  latency and API-reported usage; estimate cost only with adequate pricing/model/usage evidence.
- Distinguish MOCK VERIFIED, LIVE API VERIFIED, CONTENT QUALITY REVIEWED and BE E2E NOT VERIFIED.

## Stop Conditions

The missing-SDK stop was resolved by the 2026-10-09 explicit human approval above. Stop for any
additional shared dependency/config mutation beyond the pinned SDK and required lock entries.
Do not weaken the task checker or broaden BE/FE/DB authority to make scope checks pass.

Also stop for required frozen/public contract, BE/FE/DB, security or product-semantic changes.
Routine own-scope implementation/test issues follow the finite repair policy once dependencies
are authorized. A live error stops this verification run without retry or provider fallback.

## Validation Commands

Actual repository commands: `npm run contracts:check`, `npm run boundaries:check`,
`npm run typecheck`, `npm run ai:check`, `npm test`, `npm run lint`, `npm run docs:check`.
Targeted tests: existing `ai/evaluation/control-script.test.ts`,
`ai/evaluation/control-script-live.test.ts`, `ai/evaluation/creative-angle-real.test.ts`, plus
new `ai/evaluation/control-script-gemini.test.ts` once implemented. Contract regression:
`tests/governance/control-script-contract.test.mjs`.

Task metadata/scope: `node scripts/check-task-scope.mjs --task CS-AI-GEMINI-01 --validate`,
original immutable `.recut-data/governance/CS-AI-GEMINI-01/scope-baseline.json` retained; approval permits
an amended `--snapshot .recut-data/governance/CS-AI-GEMINI-01/scope-approved-baseline.json`, then `--baseline`
that new file. Record old/new authority and review the original deltas; never erase prior evidence.
Review Git status, diff/stat/name-only and whitespace. Compare task-local delta against the initial
dirty baseline; develop comparison includes earlier task edits and must be reported separately.
No runtime test gate can pass for an unimplemented Gemini adapter; existing checks are baseline only.

## Acceptance Criteria

AC-01–AC-20 from the human request: existing provider port; unchanged contracts; retained
deterministic/OpenAI; explicit Gemini; canonical structured mapping/Ajv; Profile/Angle/Setup and
seconds/timing preservation; no unsupported evaluated claims; correct provenance/errors;
no fallback; offline CI; regression PASS; controlled <=3 live requests; sanitized report;
no BE/FE/DB/unrelated changes; honest AI handoff. Implementation resumes under the approved
dependency extension; API access/quota/model/billing and live-quality claims remain TODO VERIFY.
No production-quality or BE E2E claim from mock tests or one schema-valid response.

## Final Report Format

Use standard TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS,
PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, actual VALIDATION,
BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED. Include VERIFIED/MISSING/CONFLICT/TODO,
implementation/provider statuses and actual live evidence. For the dependency gate include the
execution-policy actionable blocked decision and link the task-local audit/proposal report.


## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CS-AI-GEMINI-01.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: PARTIAL: official SDK adapter and 13 offline Gemini cases implemented; one live HTTP 503/UNAVAILABLE, no output or retry. Cost/usage/access unknown; fresh authorized live smoke and BE integration remain separate.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CS-AI-GEMINI-01.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.

## Authorized live smoke retry — 2026-10-25

Fresh human request: "tôi đã thêm GEMINI_API_KEY vào env, bạn hãy test thử tính năng tạo control script"

Baseline: feat/control-script-be, HEAD 6e2bb8b; initial tree clean. This authorizes one fresh
Gemini generation through the existing isolated runner, stopping on the first error without retry.
Use the repository-documented gemini-3.8-flash model because RECUT_GEMINI_MODEL is absent; case
serum / Texture Demo / vi / 15s; timeout 60000 ms; max one request in this run, no continuation.
Read the key only in process from .env; never print credentials, headers or raw vendor errors.
No dependency/source/.env/BE wiring change, DB/Testcontainers/shared-Neon execution, fallback,
branch/Git mutation, push or merge. The backend default remains fake; this tests the real adapter
and its capability checks, not API persistence/E2E. Preserve all older tracked live reports.
New sanitized evidence is kept under OS TEMP:
C:\Users\ACER\AppData\Local\Temp\recut-gemini-control-script-20261025-6e2bb8b

### Live smoke result — 2026-10-25

TASK: CS-AI-GEMINI-01 / TYPE: INTEGRATION / STATUS: PARTIAL; documentation-only continuation.
SUMMARY: From a clean6e2bb8b tree, one serum/Texture Demo/vi/15s request using the documented
explicit gemini-3.8-flash (model env absent),60000ms deadline, returned503/UNAVAILABLE after11770ms.
Retryable metadata did not authorize retry; no continuation/fallback/DB or generated content.
FILES CHANGED: this appendix only; original reports/runtime/env unchanged, initial dirty NONE.
ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS /
OUT-OF-SCOPE CHANGES: NONE.
VALIDATION: three named AI files in Validation Commands exit0,38/38,2274.1796ms,no skips;
existing live runner --live --provider gemini --model gemini-3.8-flash --cases serum --timeout-ms60000
exit1 via official escalation,requestCount1/retries0; canonical/content checks NOT_RUN.
CASE COVERAGE: one failed serum attempt; sunscreen/moisturizer NOT_RUN. MOCK verified; live API,
content quality and BE E2E not verified. Runner supports3 but this authorization was narrower:1.
BLOCKERS:503 proves no successful model/schema/quality/billing/quota result; usage/cost unknown.
At this checkpoint a key alone did not activate backend Gemini. FOLLOW-UP TASKS: separate bounded
retry/activation authority. CURRENT-STATE UPDATED: NO; this task protects it and no success promoted.
Evidence: OS TEMP recut-gemini-control-script-20261025-6e2bb8b, live-report.json,
live-checkpoints.log/offline.tap; key never printed. No Git mutation.

Ruling: Treat the current user request as fresh authorization for one bounded real Gemini smoke —
the previous failed run did not grant automatic future retries, while this message expressly asks
to test the newly supplied key — cost if wrong: one billable request may have been attempted;
actual usage/cost is unavailable and is not claimed to be zero.

Ruling: Use the existing documented gemini-3.8-flash model because the model environment variable
is absent — this avoids silently changing the repository's configured test model — cost if wrong:
the smoke does not test another model the user might intend.

Ruling: Keep this run isolated from backend persistence and preserve the fake default — the
existing Gemini task permits adapter verification but no BE activation, and adding a key does
not change current composition — cost if wrong: this result is not an end-to-end feature test.

Ruling: Stop on the 503 even though retryable metadata is true — the authorized runner/task
requires no retry on a live error — cost if wrong: transient recovery is not probed in this run.
