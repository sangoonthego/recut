---
task_id: CS-BE-GEMINI-CONFIG-01
task_type: INTEGRATION
owner: SHARED
feature: Explicit backend Gemini selection for Control Script with offline verification
status: PARTIAL
allowed_paths:
  - server/src/app/composition/backend.ts
  - tests/backend-control-script-provider.test.ts
  - .env.example
  - tasks/CS-BE-GEMINI-CONFIG-01.md
protected_paths:
  - ai/**
  - src/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/governance/**
  - tests/fixtures/**
  - server/src/app/bootstrap/**
  - server/src/modules/**
  - server/src/shared/**
  - server/src/workflows/**
  - package.json
  - package-lock.json
  - .env
  - AGENTS.md
  - CLAUDE.md
  - tasks/CS-AI-GEMINI-01.md
  - tasks/CS-AI-GEMINI-PROMPT-01.md
  - tasks/CS-BE-GEMINI-SMOKE-01.md
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - tasks/README.md
  - ai/providers/control-script-gemini.ts
  - server/src/modules/control-script/adapters/outbound/ai/provider.ts
  - tests/backend-architecture.test.ts
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/frozen/control-script-v1.json
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: AGENTS requires affected verified backend activation facts after material integration work
    intent_preserved: Only replace fake-only activation facts and record offline configuration evidence; live generation remains unverified
    validation: Offline tests, docs check, immutable original-scope comparison and diff check
---

## Objective

Human authorization on 2026-10-26, verbatim: "tiếp tục với bước B".
Execute Phase B of the human's supplied A/B/C plan: backend opt-in via
RECUT_SCRIPT_PROVIDER=gemini, GEMINI_API_KEY, RECUT_GEMINI_MODEL and
RECUT_GEMINI_OUTPUT_MODE=prompt. Default remains fake. Missing key for explicit
Gemini selection must fail startup, never fall back. Add variable names without secrets
to .env.example. Phase C live generation is not authorized by this continuation.

## Context

HEAD 6e2bb8b, branch feat/control-script-be. Phase A already adds schema/prompt output
mode and remains uncommitted. Consume it without modifying AI code. Frozen public
MVP v1.2 and internal control-script-v1 stay byte-identical; no endpoint/DTO change.
INTEGRATION covers exactly BE composition and the explicitly approved TOOLING-owned
.env.example; no AI implementation ownership is transferred.

## Audit Before Change

composeBackend currently injects an explicitly supplied provider or always creates fake.
composeApp and startBackend already delegate to it, with startup cleanup before listen.
The existing wrapper translates AI failures and preserves the BE result boundary.
Gemini constructor validates key/model/mode without transport until generate().
BA-TC-003 owns the unchanged three-worker list; existing tests must remain unchanged.
Initial dirty paths: CLAUDE.md; ai/README.md; ai/evaluation/control-script-gemini.test.ts;
ai/providers/control-script-gemini.ts; ai/prompts/control-script-gemini.ts;
docs/report/current-state.md; tasks/CS-AI-GEMINI-01.md;
tasks/CS-AI-GEMINI-PROMPT-01.md; tasks/CS-BE-GEMINI-SMOKE-01.md.
Capture immutable original hashes/scope before new tests/runtime edits; only current-state
may receive the declared additive task-local documentation delta.

## Scope

Construct the real provider only when explicitly selected; pass it through the existing
wrapper. Validate configuration using safe messages. Preserve explicit options-provider
injection, fake defaults, lifecycle/worker rules, upstream providers and routes.

## Out of Scope

Phase C/live calls, reading actual .env or credentials, starting the application/worker,
DB queries/mutations, dependencies, runtime timeout/retry/output-policy changes, contracts,
FE, Git mutation, worktrees/source copies, .recut-data and all pre-existing dirty edits.

## Allowed Paths

Exactly four expected paths and the declared current-state documentation support.

## Protected Paths

Frontmatter protections are hard. No edits to existing tests, AI, schema, shared fixtures,
bootstrap, domain, services or adapters; do not rewrite older task reports or CLAUDE.md.

## Implementation Requirements

1. Default/explicit fake must ignore Gemini-only variables. RECUT_AI_PROVIDER must not
   select Script; its existing Profile behavior is retained.
2. For explicit Gemini, require nonempty key and model; validate model through the existing
   Gemini constructor. Mode defaults to schema, opt-in prompt is explicit. Unsupported provider
   or mode fails closed with safe bounded configuration errors; never echo environment values.
3. Explicit options.controlScript.provider takes precedence over environment configuration.
4. Composition must remain query/network/worker/listener free. Existing SDK timeout/retry
   defaults and BE per-attempt timeout stay unchanged.
5. .env.example adds commented variable names with empty values; actual .env stays untouched.
6. New offline tests use a dummy key and mocked SDK fetch only; no real API/DB access.

## Test Contract

Revision v1, approved Phase B plus existing composeBackend injection seam and Phase A
Gemini constructor/request semantics. All cases are in
tests/backend-control-script-provider.test.ts. No DB effects are allowed in any case.

| Case ID | Given / when | Then / production break caught |
|---|---|---|
| CS-GC-001 | Default or explicit fake; unrelated Gemini settings present | Fake simulated provider, unchanged workers, zero pool queries/network; catches accidental activation |
| CS-GC-002 | Gemini selected; absent/empty/whitespace key | Safe startup configuration throw, no fallback or transport |
| CS-GC-003 | Gemini selected; missing/invalid model | Safe configuration throw; no implicit model/cost choice |
| CS-GC-004 | Unsupported provider or output mode | Safe rejection without echoing arbitrary values |
| CS-GC-005 | Complete Gemini prompt config | Real Gemini descriptor, honest versions, actual mocked SDK JSON request omits responseJsonSchema; validated result unchanged |
| CS-GC-006 | Gemini with absent/explicit schema mode | Original schema request and versions preserved |
| CS-GC-007 | Explicit injected provider with invalid Gemini environment | Injection wins, identity and timeout seam retained |
| CS-GC-008 | Configured Gemini receives malformed/schema-invalid output | Existing BE error mapping rejects without repair/fake fallback; one mocked request |
| CS-GC-009 | Configured Gemini provider returns HTTP 503 | AI_PROVIDER_ERROR from existing wrapper, no automatic fallback/retry |

Ownership/stale/transaction/save/retry/cancel rules are N/A to this configuration change;
existing pure Script suites and architecture regression exercise their unaffected seams.

## Stop Conditions

Stop for required AI/contract/service/Job-policy change, secret exposure, live/paid calls,
shared DB operations, unsafe scope expansion or meaningful regression after three repair
cycles. Sandbox-only gates are UNAVAILABLE, never PASS. Preserve unrelated dirty work.

## Validation Commands

Baseline/final: node --import tsx --test tests/backend-architecture.test.ts
tests/control-script-domain.test.ts tests/control-script-application.test.ts
ai/evaluation/control-script-gemini.test.ts. New tests RED before composition implementation.
Then focused provider tests, full npm.cmd test, four AI offline files, npm.cmd run ai:check,
typecheck, lint, boundaries, contracts validate/check, api-contracts alone, docs/metadata,
original OS-temp snapshot --baseline scope and git diff --check. No DB/live tests.

## Acceptance Criteria

Default fake and existing BA-TC-003 remain unchanged; missing Gemini key fails before any
worker/listener can run; complete config selects Gemini with the requested mode; explicit
provider injection remains authoritative. New tests prove real composition/request/error
behavior offline; applicable gates pass or limitations are precisely reported.

## Final Report Format

Every standard report field plus Test Contract, baseline, RED/GREEN counts, Case coverage,
rulings and exact pre-existing/task-local paths. Keep PARTIAL for separate GOV closure;
Phase C remains unexecuted. No commit/push/merge/PR.

## Active teamwork summary

Phase B implemented and independently reviewed without findings. Baseline120/120;
new configuration tests RED2/9, GREEN9/9; affected regression174/174. Static gates PASS.
Full root suite remains environment-limited; no live request or application startup.

## Execution ledger

Immutable pre-code snapshot: CS-BE-GEMINI-CONFIG-01-initial-20261026.json;
preserved-dirty.sha256 binds eight unrelated paths. Baseline/RED/final are summarized below.

Ruling: Use an INTEGRATION task for BE composition plus the approved .env.example names —
the ownership table classifies the example as TOOLING — a broader task type must not expand
the exact five-path implementation scope.

Ruling: Require RECUT_GEMINI_MODEL for explicit Gemini and default its missing output mode
to schema — avoid an unapproved model/cost choice and preserve Phase A defaults — operators
must explicitly set prompt to use the new mode.

Ruling: Preserve options.controlScript.provider precedence and existing timeout defaults —
the injected seam already supports owned offline tests — an injected provider intentionally
bypasses environment selection checks.

Ruling: Work inline in the canonical checkout with OS-temp evidence and no Git mutation —
the user's repository rules override skill workspace/commit conventions — delivery remains
an uncommitted delta for review.

Ruling: Rerun Foundation with the permitted stable OS TEMP after four rename EPERM failures —
the assigned sandbox package temp blocked otherwise unrelated file transactions — the rerun
does not prove the full root suite passes and its loopback failure remains reported.

Ruling: Leave live credentials/access/quality/cost, Phase C, earlier AI correctness, actual
DB startup/races/recovery and FE/Auth/production readiness unverified — the independent
review explicitly declined these out-of-scope judgments — offline configuration proof
cannot establish a successful real generation or production readiness.

Ruling: Bound review to Phase B and retain parent evidence for baseline/hash/static/broad
gates — reviewer independently reran only nine tests and inspected bootstrap source — no
independent full-suite or original-inventory attestation is claimed. Bootstrap can check
DB/provision the dev user before composeBackend rejects config; only composition is
query-free, and a config failure prevents recovery/dispatcher/listen.

## Usage after handoff

See [Gemini Control Script handoff](../ai/README.md#gemini-control-script-handoff).
At this checkpoint no startup/live command was executed. Explicit provider injection wins;
RECUT_AI_PROVIDER still controls Profile, and only a key never activates Script Gemini.

## Final report — 2026-10-26

TASK: CS-BE-GEMINI-CONFIG-01 / TYPE: INTEGRATION / STATUS: PARTIAL.
SUMMARY: Composition selects Gemini only from explicit Script configuration, fails closed for
missing key/model or unsupported selection, preserves fake/schema defaults and injection priority.
FILES CHANGED: backend.ts composition; new backend-control-script-provider.test.ts; .env.example;
this task; declared current-state support. No existing test assertion or runtime rule changed.
ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS /
OUT-OF-SCOPE CHANGES: NONE. Eight original dirty hashes identical; Phase A/current-state edits retained.

| Validation | Exit | Result |
|---|---|---|
| Baseline four named suites |0|120/120,25534.8139ms |
| New nine cases before/after implementation |1/0|RED2 pass/7 fail (002..006,008..009),2840.5037ms; final9/9,2968.9202ms |
| Affected eight files |0|174/174,12042.7732ms; no skip/cancel |
| Independent read-only task review |0|No findings; fresh9/9,3589ms; source review of bootstrap, no real DB startup proof |
| npm.cmd test |1|257:171 pass/16 fail/70 cancelled/0 skip; failure names below |
| Foundation with stable permitted TEMP |1|6/7; four rename EPERMs resolve, HTTP fetch still fails |
| Owned loopback / docker version diagnostics |0/1|Probe reports EACCES; engine pipe absent, DB portions NOT_RUN |
| typecheck; lint; focused eslint; ai:check; boundaries; contracts validate/check |0 each|Lint0 errors/20 old warnings; focused lint0; smoke simulation only |
| Separate api-contracts |0|11/11,13399.3618ms |
| docs; metadata; initial snapshot/final baseline; dirty hashes; diff |0 each|Docs60/budget32/excess28; exact five task-local paths; hashes8/8 |

TEST CONTRACT / BASELINE / CASE COVERAGE: inline v1 CS-GC-001..009, all9 PASS; pre-code120/120,
new RED2/9, final174/174. Tests inspect real SDK requests through mocked fetch, no network.
BLOCKERS: no task-specific code finding. Full root acceptance remained sandbox-limited; source
bootstrap may check DB/provision a dev user before rejecting config, but never starts workers/listen.
FOLLOW-UP TASKS: separately bounded Phase C; lifecycle review for DONE. No actual key/.env read,
DB mutation, live call, dependencies or Git mutation in this phase.
CURRENT-STATE UPDATED: YES, offline activation/limits. Evidence: OS TEMP
recut-gemini-config-phase-b-20261026; raw per-command logs, original inventory and hashes retained.

## Root regression failures by name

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
- durable commands replay across restart, preserve versions and reject owner/payload conflicts
- retryable failure reuses job; cancellation and restart recovery are durable
- invalid AI output cannot create a business artifact
- transient retry budget is bounded and a second repository owner is rejected
- HTTP startup, generated client, errors, authorization and async response contract
