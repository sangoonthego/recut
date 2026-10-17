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
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/product/control-script-contract.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - .agents/skills/ai-pipeline/SKILL.md
  - ai/README.md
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
- node scripts/check-task-scope.mjs --task CS-AI-LIVE-01 --snapshot .recut-data/governance/CS-AI-LIVE-01/scope-baseline.json
- node scripts/check-task-scope.mjs --task CS-AI-LIVE-01 --baseline .recut-data/governance/CS-AI-LIVE-01/scope-baseline.json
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


## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CS-AI-LIVE-01.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: PARTIAL: offline runner checks pass; one live OpenAI HTTP 429, no output/retry. Exact quota/rate cause and cost unknown; no LIVE VERIFIED or BE E2E claim.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CS-AI-LIVE-01.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.
