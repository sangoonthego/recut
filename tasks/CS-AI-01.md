---
task_id: CS-AI-01
task_type: AI
owner: AI
feature: Control Script / Storyboard
status: DONE
allowed_paths:
  - ai/capabilities/control-script-generation.ts
  - ai/providers/control-script.ts
  - ai/providers/control-script-openai.ts
  - ai/prompts/control-script.ts
  - ai/evaluation/control-script-fixtures.ts
  - ai/evaluation/control-script.test.ts
  - ai/evaluation/smoke.ts
  - ai/README.md
  - docs/report/current-state.md
  - tasks/CS-AI-01.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - server/**
  - tests/**
  - package.json
  - package-lock.json
  - .github/**
  - .env*
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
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
referenced_contracts:
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/generated/internal-ai.ts
  - contracts/frozen/control-script-v1.json
---

## Objective

Implement stateless ControlScriptGenerationInput → ControlScriptGenerationResult, an
input-sensitive offline provider, the existing OpenAI SDK adapter, prompt/context,
consistent provenance and representative AI evaluation. Stop at the AI handoff.

## Context

Explicit human CS-AI-01 attachment supplied objective, scope, non-goals and AC-01–20
on 2026-10-04; this specification records that authorization without additional approval.
Dependency: CS-CONTRACT-01 FROZEN, control-script-v1 semantic SHA-256 manifest at
contracts/frozen/control-script-v1.json. Its input digest is
d295e37e3c97e5933df3018d5f20d6104d75203693e6e3ec37f6a4b6a5250fd2;
result digest fe8394a1b69ad7aec47144c8b17f41e37639c9880a145bbbacf6dc2ee0bd8f31.
These semantic digests pin the definitions, not a fictitious Git approval.

## Audit Before Change

Initial git status was clean. Read root/scoped rules, contract semantics and existing
Product Intelligence/Angle implementations. Existing server adapters are BE-owned;
new Script adapters/factory remain AI-owned and receive explicit configuration, never
environment reads or application state. Current OpenAI dependency permits implementation;
no live call is authorized or needed. No Script capability or matching task existed.

## Scope

AI capability, provider-neutral port/errors, conservative deterministic storyboard,
versioned prompt/context, isolated OpenAI adapter and explicitly configured factory.
AI-owned fixtures and tests are explicitly invoked by Node/tsx and ai:check; no shared
test discovery/config mutation. Update AI README and affected living-state facts after PASS.

## Out of Scope

BE routes, jobs, persistence, approvals, FE, contracts/codegen, DB, media/TTS/video,
variants, training, new SDK/dependencies, paid calls and unrelated audit repairs.

## Allowed Paths

Exact primary paths are listed in frontmatter. No server seam is necessary. Evaluation
is inside ai/ and its command is documented rather than changing shared tooling.

## Protected Paths

Frontmatter protections are HARD_PROTECTED. Preserve all unrelated and frozen sources.

## Implementation Requirements

Use generated frozen types and Ajv without coercion; selected angle and setup control
the storyboard. Do not invent product facts or convert assertions into clinical proof.
Construct a contiguous millisecond timeline and exact CTA/evidence references. Respect
constraints conservatively or reject unsupported deterministic configurations explicitly.
Use SHA256(JSON.stringify(input)) without key sorting, descriptor-matching provenance and
honest execution timestamp. Reproducible content/digest; clock injectable for evaluation.
OpenAI uses Responses structured JSON, 30-second default timeout, SDK retries disabled,
no fallback and no vendor types exposed in the capability port. AI quality checks do not
replace BE ownership/context/semantic acceptance or claim-safety validation.

## Stop Conditions

HARD_STOP for required frozen mutation, BE/FE/DB edits, new provider architecture,
secrets, production/external actions or cross-owner authority. Routine code/test/tool
failures are AUTO_RESOLVE within the execution policy's three repair cycles.

## Validation Commands

- npm.cmd run contracts:check
- npm.cmd run boundaries:check
- npm.cmd run docs:check
- npm.cmd run typecheck
- npm.cmd run ai:check
- node --import tsx --test ai/evaluation/control-script.test.ts
- npm.cmd run test
- node --test tests/governance/control-script-contract.test.mjs
- npm.cmd run lint
- node scripts/check-task-scope.mjs --task CS-AI-01 --validate
- node scripts/check-task-scope.mjs --task CS-AI-01 --snapshot .agent-runs/CS-AI-01/scope-baseline.json
- node scripts/check-task-scope.mjs --task CS-AI-01 --baseline .agent-runs/CS-AI-01/scope-baseline.json
- git diff --check; final status/stat/name-only review

## Acceptance Criteria

Human AC-01–20: exact frozen IO; no mutation; stateless/offline/input-sensitive generation;
angle/facts/safety/setup/timing/CTA adherence; schema validity; implemented OpenAI adapter
with live TODO VERIFY; no business lifecycle; consistent provenance; serum/demo,
sunscreen/problem-solution, moisturizer/routine, missing facts, duration/language/tone,
malformed output and provenance tests; applicable gates PASS; no scope violations or
unrelated refactor; callable handoff ready for independent BE integration.

## Final Report Format

Use all fields from tasks/README.md and the human request: audit, implementation/data
flow, exact files, BE/FE/contract NONE, actual checks, deterministic/real coverage,
AC-01–20, limits, minimal BE follow-up, current-state update and pipeline handoff.

## Completion evidence

TASK: CS-AI-01; TYPE: AI; STATUS: DONE (offline capability scope).
AUDIT VERIFIED: frozen V1 IO, existing OpenAI SDK/Responses architecture, stateless
AI ownership and clean initial checkout. MISSING: Script BE/FE runtime and live model
verification; neither is an offline task blocker.

IMPLEMENTATION: callable capability/default offline provider, explicit factory,
exact-input context/versioned prompt, derived strict OpenAI schema, consistent
descriptor/provenance, candidate-quality checks and private classified errors.
DATA FLOW: frozen input → input Ajv → explicit provider → result Ajv → provenance/
candidate checks → frozen result → separate BE validation/persistence → separate FE.

FILES CHANGED (all task-local; no pre-existing dirty work):

- ai/capabilities/control-script-generation.ts
- ai/providers/control-script.ts
- ai/providers/control-script-openai.ts
- ai/prompts/control-script.ts
- ai/evaluation/control-script-fixtures.ts
- ai/evaluation/control-script.test.ts
- ai/evaluation/smoke.ts
- ai/README.md
- docs/report/current-state.md
- tasks/CS-AI-01.md

CONTRACT MODIFICATIONS: NONE. BE CHANGES: NONE. FE CHANGES: NONE.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES, affected AI facts only.
The baseline was captured after creating this authorized specification and before
implementation; original checkout was clean. Baseline delta plus default HEAD comparison
cover exact task paths; these checks do not attest ignored/external writes or semantics.

VALIDATION: contracts:check, boundaries:check, docs:check, typecheck, ai:check,
lint, metadata/scope baseline/default checks and diff check PASS. Targeted AI suite
17/17; existing Node suite 38/38 (includes Angle/Product AI); Script contract/reference
suite 13/13. Lint: zero errors, ten existing Fast Refresh warnings. Git CRLF conversion
notices are existing checkout policy, not whitespace failures. No codegen, DB/migrations,
FE/E2E/build or paid calls run. The targeted AI suite has an explicit command and is
not included in the legacy root test glob.

DETERMINISTIC PROVIDER: PASS. REAL PROVIDER: IMPLEMENTED + TODO VERIFY live;
SDK request/parsing/config/error behavior verified offline via injected transport.

| Acceptance | Result/evidence |
|---|---|
| AC-01 | PASS: frozen generated input/result aliases and canonical Ajv |
| AC-02 | PASS: contracts unchanged; drift/freeze tests |
| AC-03 | PASS: stateless generateControlScript |
| AC-04 | PASS: offline provider, no credentials/network |
| AC-05 | PASS: three input-sensitive product/angle fixtures |
| AC-06 | PASS: selected directions retained; unsafe/unsupported offline directions fail explicitly |
| AC-07 | PASS: exact supplied identity and angle-grounded benefit copy/evidence |
| AC-08 | PASS: missing facts/unsafe claims omitted, no invented SPF/ingredient/offer in fixtures |
| AC-09 | PASS: tested Setup format/language/tone/voice/constraints/CTA; offline limits disclosed |
| AC-10 | PASS: contiguous indexed millisecond scenes, 5–300s |
| AC-11 | PASS: canonical result schema and candidate checks |
| AC-12 | PASS: isolated installed-SDK OpenAI adapter |
| AC-13 | PASS: live TODO VERIFY explicit; no model quality claimed |
| AC-14 | PASS: no business state/job/DB dependency |
| AC-15 | PASS: trusted descriptor equality + exact input digest + execution clock |
| AC-16 | PASS: representative AI evaluation 17/17 |
| AC-17 | PASS: relevant existing checks and suites |
| AC-18 | PASS: no BE/FE/persistence/public mutation |
| AC-19 | PASS: exact task delta, no unrelated refactor |
| AC-20 | PASS: callable frozen-input/result handoff and explicit factory |

KNOWN LIMITATIONS: conservative offline vi/en template/brief bounds and lexical safety
guard (see AI README); arbitrary natural-language constraint solving and live creative/
language/claim-safety quality are not proven by mocks. Timestamp varies with actual
execution while content/digest are stable. No asset/audio/video generated.
BLOCKERS: NONE for approved offline scope.
FOLLOW-UP: smallest BE task to compose this provider, independently validate current
context/ownership/semantics/provenance and wire existing jobs with atomic Script
version/persistence/confirmation. FE integration requires its separate task.
