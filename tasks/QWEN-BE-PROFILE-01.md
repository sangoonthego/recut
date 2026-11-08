---
task_id: QWEN-BE-PROFILE-01
task_type: BE
owner: BE
feature: Qwen Product Intelligence provider for existing Product Profile jobs
status: PARTIAL
allowed_paths:
  - tasks/QWEN-BE-PROFILE-01.md
  - server/src/integrations/ai/qwen-product-intelligence.ts
  - server/src/integrations/ai/provider-factory.ts
  - tests/qwen-product-profile.test.ts
  - docs/report/current-state.md
protected_paths:
  - src/**
  - ai/**
  - contracts/**
  - database/**
  - public/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - database/README.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

## Objective

Connect the already tested xKiro Qwen model to the existing Product Profile provider selection in Backend, as the first incremental real-project AI step. Human authorization: the 2026-10-23 request to connect Qwen correctly to the current ReCut project, following the prior request to connect and test each stage gradually.

## Context

Product Profile already has a durable Job, generated internal IO and server-side schema/evidence validation. QWEN-AI-01 added a Qwen Chat Completions transport under AI ownership and remains PARTIAL; this task consumes its current interface without modifying its files. The existing OpenAI and fake providers, public API, frozen contracts, DB design, frontend routes and demo facts remain unchanged. Pre-existing dirty paths and SHA-256 hashes were captured before this task's product edits; preserve them.

## Audit Before Change

Trace the current provider factory, Product Profile job caller, internal ProductIntelligenceInput/Result, output evidence check, and existing provider tests. Record baseline before implementation. Never load a shared Neon URL for mutation testing.

## Scope

Add an explicit `qwen` provider option in the Backend factory using server-only `XKIRO_API_KEY`, with existing fake default and OpenAI selection unchanged. Adapt Qwen Chat Completions JSON into the frozen ProductIntelligenceResult shape with trusted provenance. Preserve current Job lifecycle and fail closed on malformed, unsupported or incomplete output. Run offline and bounded live synthetic provider tests; no real project data goes to the provider during verification.

## Out of Scope

No Product Link crawling, Creative Setup helper, Creative Angle activation, Script lifecycle/UI, FE changes, new endpoint/schema/migration, provider dependency install, shared-dev DB write, production deployment or edits to QWEN-AI-01. Do not automatically change the ignored local `.env`; qwen activation requires explicit server configuration.

## Allowed Paths

Only frontmatter `allowed_paths`. Current-state may be updated solely for verified Product Profile facts after applicable validation passes.

## Protected Paths

Every `protected_paths` entry is HARD_PROTECTED. Preserve unrelated dirty work byte-for-byte. The Qwen Chat transport and other AI-owner code are dependencies, not edit targets.

## Implementation Requirements

Use the existing internal IO, Qwen client, product provider port and Job error mapping. Snapshot the request before awaiting. Keep credentials and raw provider payloads out of logs/public errors. Record actual provider/model/prompt/config/input digest/time and simulated=false. Reject invalid JSON, wrong shape, truncated output and unsupported facts; no fake fallback. Keep timeout and attempts bounded.

## Test Contract

Revision: this task's pre-implementation matrix. Sources: ProductIntelligenceInput/Result in `contracts/schemas/foundation.json`, Product Profile validation in `server/src/workflows/generate-product-profile/service.ts`, Qwen transport in `ai/providers/qwen-chat.ts`, and existing QA backend testcase workflow. No public or internal contract mutation.

| Case ID | Given / When | Then / DB effect | Test mapping / baseline |
|---|---|---|---|
| QBP-TC-001 | No provider override, or existing `openai` config | Fake default and OpenAI behavior remain; zero new DB effect | `tests/qwen-product-profile.test.ts`; baseline GREEN for existing factory tests |
| QBP-TC-002 | Qwen selected without key | Reject configuration before network/DB/listen; no fallback | `tests/qwen-product-profile.test.ts`; baseline RED |
| QBP-TC-003 | Valid synthetic Product input and injected Qwen JSON response | Exactly one bounded Chat request; canonical result, identity/evidence and trusted non-simulated provenance; no DB effect in provider unit | `tests/qwen-product-profile.test.ts`; baseline RED |
| QBP-TC-004 | Malformed, truncated, extra-field or unsupported result | Reject without Profile artifact; no fake result; existing Job service remains authoritative for final/retryable state | `tests/qwen-product-profile.test.ts` plus existing Product Profile DB/Job regressions; baseline RED/new cases |
| QBP-TC-005 | Classified transient transport failure | Safe error and retryable classification; no silent fallback; no DB effect in provider unit | `tests/qwen-product-profile.test.ts`; baseline RED |
| QBP-TC-006 | Explicit live synthetic sample and existing key | Report provider acceptance and canonical/semantic validity separately; no project/DB write, no DONE claim from HTTP 200 alone | Bounded one-shot provider command; baseline NOT_RUN |

Ownership, retry/recovery, idempotency and transactions remain exercised by the existing Product Profile Job suite; this task does not change those use cases or repositories. A fresh isolated DB regression is required if the provider choice affects persisted Job behavior; unavailable infrastructure is reported, not passed.

## Stop Conditions

HARD_STOP for required frozen schema/public semantics changes, edits to AI-owner or other protected product paths, security/secrets changes beyond using the existing server-only key, production activation, or unresolved material choice. Provider output rejected by existing validation is a test failure to diagnose, not permission to weaken the validator.

## Validation Commands

Focused `node --import tsx --test tests/qwen-product-profile.test.ts tests/product-profile.test.ts`; `npm.cmd run typecheck`; `npm.cmd run test`; `npm.cmd run contracts:validate`; `npm.cmd run contracts:check`; `npm.cmd run boundaries:check`; `npm.cmd run ai:check`; relevant isolated DB tests if available; `npm.cmd run task:check -- --task QWEN-BE-PROFILE-01`; `git diff --check`. Run live synthetic test once only after offline gates.

## Acceptance Criteria

Qwen is an explicit server-side Product Profile option, while default fake/OpenAI remain unchanged. Offline tests cover valid and negative cases with source-bound oracles. A live synthetic request is reported as accepted or rejected by the unchanged canonical and evidence checks. No shared DB, FE, contract, AI-owner, package or unrelated dirty path is changed. Report any unavailable gate and smallest next task honestly.

## Final Report Format

Report TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, TEST CONTRACT, BASELINE, CASE COVERAGE, VALIDATION, BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED with exact exits and limits.

## Active teamwork summary

Owner: QWEN-BE-PROFILE-01 orchestrator. Status: PARTIAL. Initial dirty paths and SHA-256 hashes were recorded before edits; an OS-temp snapshot was captured, but later sandbox sessions could not locate it. Do not recreate or relabel it as the original. Pre-code baseline: existing Product tests 4/4 GREEN; new QBP tests 0/4 RED because the factory rejected `qwen`. Final focused tests 8/8 and full Node 90/90 PASS; typecheck, contract validate/check, boundaries, AI smoke, lint (10 existing warnings), task metadata and task-local diff check exit 0. One bounded live synthetic provider call returned canonical ProductIntelligenceResult with two supplied USP values, xkiro-qwen provenance and simulated=false; no database connection or real project data. Isolated db:test exit 1 because Testcontainers could not find a container runtime; this is UNAVAILABLE, not behavioral RED. docs:check exit 1 on pre-existing landing-language/TOOL task documentation and retired links; full git diff --check exit 1 on pre-existing Magnific whitespace, while task-local diff check passes. Original scope baseline comparison is UNAVAILABLE due ephemeral sandbox temp, so no full scope PASS claim. No protected contract, database, AI-owner, frontend, package or .env file was edited by this task. Current-state was updated only with the qualified Qwen Product Profile fact. Remaining work: isolated PostgreSQL Job proof, reviewed provider activation in the intended local/server environment, and separate Qwen Angle/Script owner tasks after safety/runtime gates.
