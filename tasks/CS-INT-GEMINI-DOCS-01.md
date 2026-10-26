---
task_id: CS-INT-GEMINI-DOCS-01
task_type: INTEGRATION
owner: SHARED
feature: Align the Gemini output-mode default documentation with the backend prompt-mode default
status: PARTIAL
allowed_paths:
  - tasks/CS-INT-GEMINI-DOCS-01.md
  - ai/README.md
  - .env.example
protected_paths:
  - src/**
  - server/**
  - tests/**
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
  - tasks/CS-BE-GEMINI-DEFAULT-MODE-01.md
  - tasks/CS-AI-GEMINI-RELIABILITY-01.md
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: Remove the note that ai/README.md and .env.example still state the old default, in place
    intent_preserved: Snapshot update only; no readiness promotion
    validation: docs:check and diff review
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/CS-BE-GEMINI-DEFAULT-MODE-01.md
  - ai/README.md
  - docs/report/current-state.md
  - docs/architecture/app-architecture.md
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

Human authorization 2026-10-26, verbatim: "hãy chỉnh luôn giúp tôi" (in reply to the proposal to fix the two documentation
surfaces left stale by CS-BE-GEMINI-DEFAULT-MODE-01). Update ai/README.md and the .env.example comment so they state the
implemented behavior: the backend composition defaults an explicit Gemini selection to prompt output mode and schema is an
explicit opt-in; the AI adapter's own default (omitted outputMode) is still schema.

## Context

CS-BE-GEMINI-DEFAULT-MODE-01 changed server/src/app/composition/backend.ts and its tests; it could not edit AI-owned
ai/README.md or the .env.example comment under a BE task. This INTEGRATION task is documentation-only across those two owners
and follows the precedent of CS-BE-GEMINI-CONFIG-01 (which had .env.example as an expected path).

## Audit Before Change

Initial dirty paths come from earlier tasks (CLAUDE.md, ai provider/test/runner, ai/README.md with the reliability task's
own earlier edits, current-state, backend.ts, BE9 test, two task files). Capture an immutable baseline before editing.
No test pins the changed sentences (searched tests/, scripts/, server/, docs/).

## Scope

ai/README.md: the outputMode table rows, the "Backend opt-in" sentence and the PowerShell example comment.
.env.example: the two comment lines above RECUT_SCRIPT_PROVIDER. current-state: drop the stale-docs note.

## Out of Scope

Any code, test, prompt, version, contract, DB or variable change; the adapter default; live calls; the .env file.

## Allowed Paths

Frontmatter allowed_paths plus the recorded supporting change.

## Protected Paths

Frontmatter protected_paths win; all source, tests and the two Gemini task records stay byte-identical.

## Implementation Requirements

Documentation text only. No variable name, value or default in .env.example is added or removed; the file stays comment-only
for these lines. Sentences must match backend.ts line 39 and the adapter behavior exactly.

## Test Contract

N/A: documentation and comment text only, no behavior change. Verification is by source cross-check (backend.ts and the
adapter default), docs:check, task scope and diff review.

## Stop Conditions

HARD_STOP for any code, secret, variable or contract change. Classify other surprises under tasks/README.md#execution.

## Validation Commands

```text
npm.cmd run docs:check
npm.cmd run task:check -- --task CS-INT-GEMINI-DOCS-01 --validate
npm.cmd run task:check -- --task CS-INT-GEMINI-DOCS-01 --baseline scope/CS-INT-GEMINI-DOCS-01/baseline.json
git diff --check
```

## Acceptance Criteria

The three ai/README.md sentences and the .env.example comment state the prompt default and the schema opt-in; no other
byte of any protected or pre-existing dirty file changes; docs and scope checks pass.

## Final Report Format

Every tasks/README.md#final-report field; Test Contract N/A with the reason above.

## Active teamwork summary

Single writer; no subagents; no provider or DB calls.

## Final report — 2026-10-26

TASK: CS-INT-GEMINI-DOCS-01 / TYPE: INTEGRATION / STATUS: PARTIAL (deliverables complete, documentation only; DONE recognition needs a GOV lifecycle review).
SUMMARY: ai/README.md and the .env.example comment now state the implemented behavior: an explicit Gemini selection defaults
to prompt mode in the backend, schema is an explicit opt-in, and the adapter's own default (omitted outputMode) is still schema.
FILES CHANGED: ai/README.md (outputMode table rows, "Backend opt-in" sentence, PowerShell example comment), .env.example (two
comment lines, no variable or value touched), docs/report/current-state.md (stale-docs note replaced), this task.
Pre-existing dirty paths (CLAUDE.md, ai provider/test/runner, backend.ts, BE9 test, the two earlier Gemini task files) untouched.
ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE (baseline check:
3 changed paths, PASS).
TEST CONTRACT: N/A, comment and documentation text only. Sentences were cross-checked against backend.ts line 39 and the adapter default.
VALIDATION: docs:check exit0 (68 effective Markdown / budget 32, authorized excess 36); task metadata and baseline scope PASS;
git diff --check exit0; governance docs-layout 23/25 with exactly the two known LF/CRLF lifecycle failures (unchanged). Code,
unit, DB, frontend and build suites NOT_RUN: no executable change.
BLOCKERS: none. FOLLOW-UP TASKS: optional AI task to flip the adapter default (about 25 AI tests rely on schema being the default).
CURRENT-STATE UPDATED: YES.
