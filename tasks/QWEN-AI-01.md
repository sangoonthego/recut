---
task_id: QWEN-AI-01
task_type: AI
owner: AI
feature: Qwen generation adapters for Creative Angle and Control Script
status: PARTIAL
allowed_paths:
  - tasks/QWEN-AI-01.md
  - ai/providers/qwen-chat.ts
  - ai/providers/creative-angle-qwen.ts
  - ai/providers/control-script-qwen.ts
  - ai/providers/creative-angle.ts
  - ai/providers/control-script.ts
  - ai/evaluation/qwen-adapters.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - server/**
  - src/**
  - public/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - ai/README.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/product/control-script-contract.md
  - contracts/README.md
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Implement explicit, offline-testable xKiro Qwen Chat Completions adapters for the existing Creative Angle and Control Script internal capabilities. Human authorization: the 2026-10-23 request to use `qwen/qwen3.8-omni-flash:free` for the first five internal Generation stages, with video generation deferred to stage six.

## Context

Read AI guide current capabilities/provider handoff; architecture AI ownership; pipeline Generation stages; complete frozen Script semantics and internal schemas. The xKiro endpoint is `https://api.xkiro.com/v1`, key comes only from `XKIRO_API_KEY` in a later backend task. This task does not read credentials.

## Audit Before Change

Initial checkout has pre-existing dirty landing-language, Magnific, package and current-state paths. Preserve their original content and hashes. Existing Angle and Script OpenAI adapters use Responses; xKiro documents Chat Completions and JSON-object mode. Keep existing fake/OpenAI/Gemini selections unchanged.

## Scope

Add explicit `qwen` selection to the two AI factories, with a shared server-side Chat Completions transport accepting injected fetch for offline tests. Use the supplied model ID and endpoint as explicit configuration, no fallback. Snapshot input and record real provider/model/prompt/config/digest/timestamp provenance. Reject incomplete, malformed, extra-field or schema-invalid outputs through the existing canonical validators. Map retryable transport failures without logging secrets or raw provider payloads.

## Allowed Paths

Only the exact AI adapter/factory/evaluation files and task/current-state paths listed in frontmatter.

## Protected Paths

All paths listed in `protected_paths` are hard protected; existing unrelated dirty files remain untouched.

## Implementation Requirements

Preserve existing internal wire shapes and provider defaults. The model request must be bounded, include no secret in logs or output, and never silently fall back to deterministic results.

## Out of Scope

No backend activation, Product Profile provider, Setup AI endpoint, Script runtime, frontend wiring, live provider call, media generation, contract/schema changes, dependency install or secrets handling. These require their own owner tasks. No change to the established demo or canonical facts.

## Stop Conditions

Stop if the existing internal schema cannot represent a required result, if a frozen semantic change is necessary, or if provider transport cannot be implemented without changing protected paths. Do not simulate a live success.

## Validation Commands

`npm.cmd run typecheck`, `npm.cmd run ai:check`, `npm.cmd run contracts:check`, `npm.cmd run boundaries:check`, focused offline tests, and task scope validation.

## Acceptance Criteria

Offline injected-transport tests prove correct model/endpoint, bounded request, valid structured results, malformed/incomplete rejection, provenance and safe retryable/final errors. Existing AI tests, typecheck, contracts check, boundaries and scope checks pass. No production or live API claim.

## Human revision — 2026-10-31 Script order repair

The user's P0/P1 instruction to repair Script from evidence was resumed after the user clarified the intentional Neon branch addition and asked to continue. The one previously authorized Script-only live diagnostic returned `semantic-invalid: scene-order`: the provider response passed frozen JSON schema but at least one `order` did not equal its zero-based array index. Exact model values were discarded, so a one-based numbering pattern is a hypothesis, not an observed fact. This AI-owned continuation may project only a complete contiguous one-based `1..N` order sequence to the canonical `0..N-1` sequence without reordering scenes or changing any other field. Validate the raw schema first; duplicate, gapped, reversed and arbitrary sequences remain rejected by the unchanged capability/Backend semantic checks. Bump the provider configuration version and add a Case-ID offline RED→GREEN regression. No live request, frozen contract, Backend, FE, DB, Auth or security change is authorized by this revision.

## Final Report Format

Use the standard task report fields in tasks/README.md; distinguish MOCK VERIFIED from LIVE API NOT VERIFIED, list original dirty paths preserved and smallest follow-up owner task.

## Active teamwork summary

Owner: QWEN-AI-01 orchestrator. Status: PARTIAL. Explicit xKiro Qwen Chat Completions adapters for Angle and frozen Script capability were added with no backend activation. Focused offline Qwen tests 3/3 and existing Angle/Script regressions 50/50 pass; typecheck, AI smoke, contracts drift, boundaries and lint (10 pre-existing warnings) pass. Task metadata validates. On 2026-10-23 the user authorized live sample testing with the existing XKIRO_API_KEY. Sanitized observations: initial Angle response had schema-invalid angleType/grounding; shape repair produced a schema-valid response rejected on claim-safety/whyFits; one final constrained retry was invalid-output. A Script response initially resembled an edit request and failed schema; the frozen-schema prompt repair then produced a valid four-scene, 15-second Control Script (simulated=false) from the Mộc moisturizer fixture. No live result was persisted or shown in the product UI; this is capability-level success only. The pre-edit dirty paths were inventoried and hashed before source changes; a task scope snapshot was captured, but the later scope comparison could not find its OS-temp file across sandbox command sessions. Do not recreate or relabel it as an original. Docs checking and the outside-sandbox governance rerun both exit 1 on pre-existing landing-language/TOOL task documentation and retired paths; no unrelated files were repaired. No current-state promotion or BE E2E claim. Next owner work: safe Angle live-output quality repair, BE Product Qwen adapter and Angle activation, then Script BE lifecycle and FE integration under their frozen contracts.

2026-11-01 AI-owner continuation: QAI-TC-004 reproduced rejection of a complete one-based scene order sequence before code (3/4 AI tests passed), then passed after the Qwen-only adapter projected exactly that sequence to canonical zero-based array positions and bumped `configurationVersion` to `control-script-qwen-chat-v3`. Duplicate/gapped/reversed orders remained rejected; the frozen Backend validator and all other providers were untouched. Focused Qwen AI/Backend/diagnostic tests 15/15, typecheck, ai:check, contracts check, boundaries, task metadata and lint exit 0 (10 existing warnings). The original adapter/test hashes were `560C17FA087214E241CDDBB30CCF7B81582B67C7C4B5275B5EDE594FBEBC236A` and `44E8ADAF72A59FD78B67C89F451AF3E5A132AAA6D8B57FFBC1CC08BBA83963C5`; unrelated dirty paths were preserved. A separately authorized QWEN-LIVE-E2E-01 Script-only browser run then succeeded with Qwen and persisted/confirmed/reloaded the approved Script on owned PostgreSQL. Its safe diagnostic category was not retained, so it does not prove the projection was exercised; one success does not establish reliability or the all-live Product/Angle/Script path. No AI-owned live call or shared-dev mutation occurred in this task.
