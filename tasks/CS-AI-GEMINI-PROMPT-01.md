---
task_id: CS-AI-GEMINI-PROMPT-01
task_type: AI
owner: AI
feature: Opt-in Gemini prompt JSON output mode with unchanged schema default
status: PARTIAL
allowed_paths:
  - ai/providers/control-script-gemini.ts
  - ai/prompts/control-script-gemini.ts
  - ai/evaluation/control-script-gemini.test.ts
  - ai/README.md
  - tasks/CS-AI-GEMINI-PROMPT-01.md
protected_paths:
  - server/**
  - src/**
  - contracts/**
  - database/**
  - tests/**
  - scripts/**
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - AGENTS.md
  - CLAUDE.md
  - tasks/CS-AI-GEMINI-01.md
  - tasks/CS-BE-GEMINI-SMOKE-01.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - .agents/skills/ai-pipeline/SKILL.md
  - ai/README.md
  - ai/providers/control-script-gemini.ts
  - ai/prompts/control-script.ts
  - ai/evaluation/control-script-gemini.test.ts
  - contracts/fixtures/control-script-v1.json
  - contracts/schemas/foundation.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/openapi/internal-ai.json
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: AGENTS requires an affected AI implementation snapshot after verified material changes
    intent_preserved: Documentation only; record offline prompt mode and leave BE defaults and live readiness unchanged
    validation: Offline test results plus docs, original-baseline scope and diff checks
---

## Objective

Human approval on 2026-10-26: "Hãy thực hiện bước A" in the supplied three-phase design.
Implement Phase A only: optional Gemini outputMode schema/prompt, default schema unchanged;
prompt mode keeps application/json and max8192 but omits responseJsonSchema, adds a complete
textual output contract and frozen input/output example, and keeps strict parsing/Ajv/provenance.

## Context

The human has already chosen and approved the design. Execute it directly; no Phase B backend
environment selection or Phase C live request is authorized. New prompt/config versions identify
prompt-mode results. Existing schema-mode prompt, descriptor, request and 13 tests stay intact.
The shared base prompt and canonical frozen fixture/contracts are read-only.

## Audit Before Change

Branch feat/control-script-be, initial HEAD 6e2bb8b. Existing dirty paths are
tasks/CS-AI-GEMINI-01.md and tasks/CS-BE-GEMINI-SMOKE-01.md; their original SHA-256 values are
retained under C:\Users\ACER\AppData\Local\Temp\recut-gemini-prompt-phase-a-20261026.
Baseline before any runtime/test edit: four AI suites 58/58 PASS, 0 fail/skip/cancel, exit0,
2242.3317 ms. That includes all 13 existing Gemini cases. No key/.env or live service is loaded.

## Scope

Modify the Gemini adapter, add its dedicated prompt module, append offline fetch-mock tests,
document the explicit AI config option, and maintain this task. A current-state AI-only fact is
declared as neutral support required by AGENTS after verification. No BE behavior is in scope.

## Out of Scope

Phase B/C, live generation, SDK/dependency installation, secret/environment mapping, backend
activation, error/retry/cancel policy changes, output repair, contract/schema/fixture edits,
DB access, Git mutation, worktree/source copies or .recut-data.

## Allowed Paths

Exactly the five frontmatter paths and the declared neutral current-state supporting path.

## Protected Paths

All server/runtime BE, FE, contracts, schema, ordinary tests, tools, dependencies, .env and both
pre-existing dirty task records remain unchanged. Never rewrite the 13 original Gemini tests.

## Implementation Requirements

1. Add outputMode?: 'schema' | 'prompt'; retain schema default and its descriptor/request.
2. Put the new prompt in ai/prompts/control-script-gemini.ts, preserving the shared base prompt.
3. Include the full base rules, precise Content/scene field names, enums/lengths/seconds, no extra
   fields (especially role/expectedRevision), five failure reminders, and the exact frozen
   fixture input/result.content pair labeled MẪU for structure only, never current evidence.
4. Prompt provenance: +gemini-prompt-json-v1 / control-script-gemini-prompt-json-v1.
5. Keep JSON.parse, canonical Ajv and all current validation/error behavior. Never strip fences,
   rename fields, delete extras or otherwise repair outputs. Reject invalid runtime mode config.
6. Add failing offline tests first, implement minimally, rerun default and new-mode coverage.

## Stop Conditions

Stop for required contract/BE/secret/dependency/Job-policy changes, an incorrect existing oracle,
or a failure needing unsafe scope expansion. No live requests even if credentials are available.

## Validation Commands

Baseline/final: node --import tsx --test ai/evaluation/control-script-gemini.test.ts
ai/evaluation/control-script.test.ts ai/evaluation/control-script-live.test.ts
ai/evaluation/creative-angle-real.test.ts. Also npm.cmd run ai:check; npm.cmd run typecheck;
npm.cmd run lint; node scripts/check-boundaries.mjs; contracts validate/check; docs/metadata;
original OS-temp scope snapshot and final --baseline comparison; git diff --check.
Run the ordinary Node suite as regression, honestly reporting any sandbox-only setup/network
failures; no paid API and no shared database. Final independent review covers only this task delta.

## Acceptance Criteria

Unchanged old Gemini tests pass; prompt request omits vendor schema, keeps JSON MIME/max8192,
has the exact example and output specification; mode-specific provenance is correct; malformed
or schema/semantic-invalid output is rejected without repair/retry. Schema default and explicit
schema remain equal. All applicable offline/static gates pass, preserving initial dirty bytes.

## Final Report Format

Report all standard fields, baseline/RED/final counts, exact paths and rulings; label offline
versus live truthfully. Keep PARTIAL until separate lifecycle review; Phase B/C remain unexecuted.

## Active teamwork summary

Phase A implemented and independently reviewed with no findings; baseline58/58, RED18/21,
GREEN66/66 AI offline. No live run. Review covers only the task delta, not older branch work.

## Execution checkpoint — 2026-10-26

Baseline/RED/final results are recorded once below. The first new-test transform syntax error
was corrected before meaningful RED. Raw Git-LF/worktree-CRLF comparison was a format-only
false positive; normalized comparison preserved all13 original Gemini test bodies.

Ruling: Execute the user's already-chosen Phase A design without a second design approval —
the current message explicitly says to implement A — cost if wrong: no alternate approach is
explored, but no Phase B/C or new product semantics are introduced.

Ruling: Use a dedicated Gemini prompt file and leave the shared base prompt untouched — preserves
OpenAI/schema defaults and gives prompt mode explicit version identity — cost if wrong: there is
an extra small AI prompt module to maintain.

Ruling: Keep the frozen example pair byte-equivalent as JSON and clarify its optional camera
omissions — the user requires that exact pair plus all base rules — cost if wrong: a model could
still imitate the example, so current-input grounding and strict validators remain authoritative.

Ruling: Treat the text field list as prompt guidance only, with canonical Ajv enforcing the result —
JSON MIME is not a reason to trust output or repair it — cost if wrong: invalid generations remain
rejected; no automatic recovery is added.

Ruling: Reject unsupported runtime outputMode values (including null/empty) before transport —
the public union has only schema/prompt and no silent mode fallback is allowed — cost if wrong:
untyped clients passing an invalid mode get a safe configuration error rather than schema default.

Ruling: Add only a neutral AI current-state fact after passing targeted verification — AGENTS
requires material AI changes to refresh that snapshot; this support was declared before the scope
baseline — cost if wrong: one documentation file outside ai is touched, with no BE activation.

Ruling: Keep live acceptance/quality and activation explicitly NOT_RUN — they are Phases B/C,
which the human did not approve — cost if wrong: this change is not a live compatibility or UI
success claim; another authorized run is needed.

Ruling: Retain the full root suite as exit1 rather than waive it based on the reviewer's bounded
scope — current EACCES/Docker denial was independently observed and the protected source is
unchanged, but the reviewer did not re-establish historical root-suite proof — cost if wrong:
a functioning-environment root rerun remains necessary for a global regression claim.

Ruling: Review only the Phase A task delta against the initial baseline — the existing branch
and two dirty reports belong to earlier approved work — cost if wrong: earlier branch integration
is not reviewed again by this phase. The final reviewer has no source findings.

## Final report — 2026-10-26

TASK: CS-AI-GEMINI-PROMPT-01 / TYPE: AI / STATUS: PARTIAL.
SUMMARY: Optional prompt JSON mode implemented; schema remains default, strict parser/Ajv/content
checks remain. Prompt uses the exact frozen pair and a separate versioned Gemini specification.
FILES CHANGED: the five allowed_paths plus declared docs/report/current-state.md support.
ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS /
OUT-OF-SCOPE CHANGES: NONE; both originally dirty task files unchanged. No live/env/DB/Git action.
TEST CONTRACT: eight appended cases cover request/example/fields, versions, default equality,
invalid mode, invalid fields, malformed/markdown output, exact valid content and semantic rules.

| Validation | Exit | Result |
|---|---|---|
| Four AI files in Validation Commands, baseline/final |0|58/58 (2242.3317ms) ->66/66 (2265.3252ms) |
| Gemini tests pre-code |1|18 pass/3 behavioral RED of21; original13 unchanged +8 new |
| BE domain+application |0|87/87,2317.8326ms |
| control-script-contract.test.mjs |0|40/40,235974.4626ms |
| ai:check; typecheck; lint; focused eslint; boundaries; contracts validate/check |0 each|Simulation only; lint0 errors/20 old warnings, focused lint no warning |
| npm.cmd test |1|248:166 pass/12 Auth+loopback failures/70 Docker cancellations/0 skip; names below |
| Loopback probe; docker info (sandbox) |1 each|EACCES; named-pipe Access denied; unavailable portions are not PASS |
| Original-test AST/hash audits; metadata; initial snapshot/final baseline scope; docs; diff |0 each|13/13 original tests, two dirty tasks preserved; six task-local paths; docs59/budget32/excess27 |

BASELINE / CASE COVERAGE:58/58 before code; RED18/21; final66/66 AI,87/87 BE,40/40 guard,
zero targeted skip/cancel. All eight new cases use fetch mocks; no automatic repair/retry.
INDEPENDENT REVIEW: fresh read-only review, no Critical/Important/Minor; independently reran21/21
and checked original13, request/provenance/prompt and scoped diff. Reviewer declined live/BE
activation/quality and independent attribution of broad sandbox failures; no broader review claim.
BLOCKERS: no Phase A code finding; live compatibility and global runtime proof were not established.
FOLLOW-UP TASKS: separately authorized B environment activation and C live verification; no policy change.
CURRENT-STATE UPDATED: YES, AI offline facts only at this checkpoint. No commit/push/merge.
Evidence/logs and immutable initial snapshot: OS TEMP recut-gemini-prompt-phase-a-20261026.

### Root Node failure names (environment-limited, not hidden)

The 70 API setup cancellations did not execute. The 12 actual Node failures are:
- AUTH-BE-TC-001: Valid JWT yields verified sub as request.ownerUserId with 200/201 response
- AUTH-BE-TC-002: Invalid, forged, expired, malformed tokens are rejected with 401 UNAUTHORIZED
- AUTH-BE-02-TC-003: Token missing iat, with future iat, exceeding maxTokenAge TTL (900s), or non-finite exp/iat is rejected with 401
- AUTH-BE-02-TC-014: Cross-owner access returns 404 NOT_FOUND, never 403, with zero tenant leakage
- AUTH-BE-TC-006: JWT user_metadata claims are strictly ignored; ownerUserId derived only from sub
- AUTH-BE-02-TC-008: Healthy JWKS with unknown kid returns 401, cold JWKS outage returns 503, and key rotation via HTTP injection returns 201
- AUTH-BE-TC-009: Policy A allows token until exp, and rejects with 401 past exp + clockTolerance
- AUTH-BE-TC-011: Sending an invalid replacement token does not taint or invalidate a valid token
- AUTH-BE-02-TC-012: Error responses contain standard envelope with details: {}, requestId matches X-Request-Id, and secrets/SQL/stack are never logged or leaked across 401, 409, 503, and 500
- AUTH-BE-02-TC-001: Trusted-key JWT without exp claim is rejected with 401 UNAUTHORIZED and details: {}
- AUTH-BE-02-TC-007: Warm cache bounds remote JWKS fetches during cooldown for multiple unknown-kid tokens
- HTTP startup, generated client, errors, authorization and async response contract
