---
task_id: CS-BE-GEMINI-DEFAULT-MODE-01
task_type: BE
owner: BE
feature: Backend composition defaults Gemini Control Script to prompt (free-text JSON) output mode
status: PARTIAL
allowed_paths:
  - tasks/CS-BE-GEMINI-DEFAULT-MODE-01.md
  - server/src/app/composition/backend.ts
  - tests/backend-control-script-provider.test.ts
protected_paths:
  - src/**
  - ai/providers/**
  - ai/prompts/**
  - ai/capabilities/**
  - ai/evaluation/**
  - contracts/**
  - database/**
  - scripts/**
  - package.json
  - package-lock.json
  - .env
  - AGENTS.md
  - CLAUDE.md
  - tasks/CS-AI-GEMINI-RELIABILITY-01.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: Replace the affected Gemini facts and Next work in place after verification
    intent_preserved: Snapshot update only; no readiness promotion
    validation: docs:check and diff review
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - ai/README.md
  - tasks/CS-AI-GEMINI-RELIABILITY-01.md
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

Human authorization 2026-10-26, verbatim: "với hiện tại hãy chỉnh lại ưu tiên dùng sinh văn bản tự do nhưng theo kiểu json. Hãy chỉnh lại giúp tôi".
Applied reading: when RECUT_SCRIPT_PROVIDER=gemini and RECUT_GEMINI_OUTPUT_MODE is absent or blank, the backend selects
prompt mode (JSON MIME without a vendor schema, strict JSON.parse, canonical validation). Schema mode stays available
only when RECUT_GEMINI_OUTPUT_MODE=schema is set explicitly.

## Context

Branch feat/control-script-be. The reliability task (tasks/CS-AI-GEMINI-RELIABILITY-01.md) verified that the full
vendor schema is rejected with HTTP 400 INVALID_ARGUMENT on gemini-3.5-flash-lite (0/3) while prompt mode was accepted
every time (HTTP 200; one success and one malformed-output rejection). Prompt mode gives no syntax guarantee, so a
malformed response still ends as FAILED_FINAL/AI_SCHEMA_INVALID with no repair or retry; that policy is unchanged.
Composition is the only place that reads the variable and it always passes an explicit mode to the adapter.

## Audit Before Change

Initial dirty paths come from earlier tasks (CLAUDE.md, ai/README.md, ai provider/test/runner, current-state, the
reliability task); capture an immutable baseline before editing and preserve them. Callers of the default:
server/src/app/composition/backend.ts line 39 only. Tests pinning the absent-mode default: tests/backend-control-script-provider.test.ts
CS-GC-006 (loops over undefined and 'schema'). ai/evaluation tests construct the adapter directly and are not affected.

## Scope

Change the composition default from schema to prompt; split CS-GC-006 so explicit schema keeps its old assertions;
add CS-GC-010 for the new default; update the documentation sentences that state the old default.

## Out of Scope

The AI adapter's own default (omitted outputMode still means schema because about 25 AI tests and the isolated live
runner rely on it; flipping it is a separate AI task), prompts, schema projection, provenance versions, retry/repair,
live provider calls, contracts, database, Job semantics, FE, and the .env file. The checker rejects .env.example as a
non-neutral surface, so its comment "default output mode: schema" (line 24) stays stale and is reported as a follow-up
needing separate authority. ai/README.md is AI-owned (the checker reports "Task type cannot mutate this owner" for a BE
task even as a supporting change), so its three sentences that state the old default were edited, flagged by the baseline
check, and reverted to their original bytes; they also stay stale until a task with AI/SHARED authority updates them.

## Allowed Paths

Frontmatter allowed_paths; supporting_changes are recorded in the frontmatter.

## Protected Paths

Frontmatter protected_paths win. The AI adapter, prompts and evaluation tests must stay byte-identical.

## Implementation Requirements

One-line default change in environmentScriptProvider; invalid values still throw the same safe error without echoing the
value; default fake provider and explicit injected provider behavior are unchanged; no startup side effects.

## Test Contract

Revision 1, sources: server/src/app/composition/backend.ts, tests/backend-control-script-provider.test.ts (BE9),
ai/README.md Gemini handoff, human decision above.

| Case ID | Given / when | Expected | Mapping / baseline |
|---|---|---|---|
| CS-GC-010 | gemini selected with key/model; RECUT_GEMINI_OUTPUT_MODE absent, '' or whitespace; compose then generate through the BE boundary with mocked fetch | Prompt-mode request: JSON MIME, max8192, no responseJsonSchema, systemInstruction contains BEGIN_EXAMPLE_JSON; descriptor control-script-openai-v1+gemini-prompt-json-v1 / control-script-gemini-prompt-json-v1; construction makes zero calls; one call per generate | New in BE9; expected RED before the change |
| CS-GC-006 (rev 2) | explicit RECUT_GEMINI_OUTPUT_MODE=schema | Unchanged schema request and old versions (responseJsonSchema present, +gemini-seconds-v1, control-script-gemini-generate-content-v1) | Existing assertions kept; only the absent-mode element moves to CS-GC-010; GREEN before and after |
| CS-GC-001/004/005/007 | fake default, invalid mode, explicit prompt, injected provider | Unchanged | Existing GREEN |

Revision 2 reason: the requirement changed by the human decision above; the old absent-mode expectation described the
superseded default, and explicit schema behavior keeps its original assertions. No DB effects: composition only.

## Stop Conditions

HARD_STOP for any live provider call, contract change, adapter/prompt/version change, retry/repair, or cross-owner source
edit. Classify other surprises under tasks/README.md#execution.

## Validation Commands

```text
node --import tsx --test tests/backend-control-script-provider.test.ts
node --import tsx --test ai/evaluation/control-script-gemini.test.ts ai/evaluation/control-script.test.ts ai/evaluation/control-script-live.test.ts ai/evaluation/creative-angle-real.test.ts tests/backend-control-script-provider.test.ts
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run docs:check
npm.cmd run task:check -- --task CS-BE-GEMINI-DEFAULT-MODE-01 --validate
git diff --check
```

## Acceptance Criteria

CS-GC-010 RED before and GREEN after; all other BE9 cases and the five-file command pass; adapter, prompt, evaluation
and contract bytes unchanged; documentation states the new default and that schema mode is an explicit opt-in with the
recorded HTTP 400 caveat; no live call; reliability is not claimed.

## Final Report Format

Every tasks/README.md#final-report field plus TEST CONTRACT, BASELINE, CASE COVERAGE and CURRENT-STATE UPDATED.

## Active teamwork summary

Single BE writer; no subagents, no live provider calls.

## Final report — 2026-10-26

TASK: CS-BE-GEMINI-DEFAULT-MODE-01 / TYPE: BE / STATUS: PARTIAL (behavior and tests complete; the two documentation blockers were later resolved by CS-INT-GEMINI-DOCS-01; DONE needs a GOV lifecycle review).
SUMMARY: With RECUT_SCRIPT_PROVIDER=gemini and RECUT_GEMINI_OUTPUT_MODE absent or blank, the backend now selects prompt mode.
Explicit schema mode is unchanged; the AI adapter's own default is unchanged; no live call was made.
FILES CHANGED: server/src/app/composition/backend.ts (one-line default), tests/backend-control-script-provider.test.ts
(CS-GC-006 narrowed to explicit schema, CS-GC-010 added), docs/report/current-state.md (support), this task.
Pre-existing dirty paths (CLAUDE.md, ai provider/test/runner, ai/README.md, the reliability task) preserved; ai/README.md edits
made by this task were reverted to the original bytes after the baseline check flagged ownership.
ALLOWED PATH VIOLATIONS: none in the final tree (baseline check: 4 changed paths, PASS).
TEST CONTRACT: revision 2 (CS-GC-010 added; CS-GC-006 narrowed because the requirement changed by human decision).
BASELINE: BE9 9/9 PASS before the change; a first draft named the new case CS-GC-008, which already existed, so it was renamed CS-GC-010.
CASE COVERAGE: CS-GC-010 RED (1 fail / 9 pass) before the change, GREEN after; CS-GC-001..009 unchanged and PASS.
VALIDATION: BE9 10/10; five-file command exit0 82/82 (AI72 + BE10, no skips); npm.cmd test exit0 258/258; typecheck, lint
(0 errors/20 existing warnings), boundaries, contracts validate/check, ai:check, docs (67/32, authorized excess35), task metadata,
baseline scope and git diff --check exit0. DB, frontend, governance and build NOT_RUN (no DB/FE change).
BLOCKERS (RESOLVED by CS-INT-GEMINI-DOCS-01): ai/README.md (AI-owned, three sentences) and .env.example (comment, rejected as non-neutral) stated the old
schema default; the INTEGRATION task above updated both, so no blocker remains.
FOLLOW-UP TASKS: INTEGRATION doc task for ai/README.md + .env.example; optional AI task to flip the adapter default (about 25
tests rely on it). Prompt mode has no syntax guarantee: malformed output still ends FAILED_FINAL/AI_SCHEMA_INVALID, no repair/retry.
CURRENT-STATE UPDATED: YES.
