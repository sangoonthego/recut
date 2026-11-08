---
task_id: FE-ANALYZE-METRICS-01
task_type: FE
owner: FE
feature: Product analysis extracted-signal metrics layout
status: PARTIAL
allowed_paths:
  - src/features/product/pages/AnalyzePage.tsx
  - tasks/FE-ANALYZE-METRICS-01.md
protected_paths:
  - server/**
  - ai/**
  - database/**
  - contracts/**
  - src/api/generated/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/report/current-state.md
referenced_contracts: []
---

# FE-ANALYZE-METRICS-01

## Objective

Authorized by the user's 2026-10-23 request and selected browser element at
`AnalyzePage.tsx:457`. Improve readability and alignment of the six extracted-signal
metric cards shown on the demo legacy review route.

## Context

The supplied screenshot shows narrow cards wrapping labels beside numbers at
different heights. Keep the existing ReCut light/dark tokens and metric facts.

## Audit Before Change

Review initial dirty paths and hashes, nearby component markup, affected callers
and tests. Capture an OS-temporary immutable task baseline before source edits.

## Scope

Change only presentation classes/markup of the six metric cards in
`src/features/product/pages/AnalyzePage.tsx` and this task record.

## Out of Scope

No metric values, API, state, navigation, other page sections, contracts,
backend, AI, database, dependencies or theme-policy changes. Frontmatter
protected paths remain read-only.

## Allowed Paths

Only the source file and task record listed in frontmatter.

## Protected Paths

All paths in frontmatter remain read-only.

## Implementation Requirements

Give every metric a consistent icon, number and label alignment. Keep labels
legible at narrow and wide widths, and preserve the existing responsive grid.

## Stop Conditions

Stop for a required contract, cross-owner or product semantics change, or an
unrelated protected-file edit.

## Validation Commands

Run task metadata/scope validation, focused frontend regression, typecheck,
lint, boundaries, diff check and rendered light/dark responsive inspection.

## Acceptance Criteria

At the selected review panel all six values and labels are clear and aligned
without awkward wrapping or overflow at mobile and desktop widths. Existing
metric facts and page behavior remain unchanged; relevant checks pass or any
limits are reported with evidence.

## Final Report Format

Use the standard fields in `tasks/README.md#final-report`, distinguishing this
task's changes from the pre-existing dirty work.

## Active teamwork summary

One FE implementation run, no delegated edits. The six metric cards now use two
columns with consistent height, icon offset, tabular numbers and single-line
labels. The selected legacy review route was visually inspected at 1536×791
and 375×791 in dark mode; no label overflow or number misalignment was visible.
The original source was clean with Git hash
`6be388a54c1ee8b2df588f383a8e97fe8e9d07b8`. All other initially dirty
paths were preserved. Scope snapshot capture succeeded before the source edit,
but the later comparison could not reopen its OS-temporary path across sandbox
sessions. The focused source diff against the original clean file is limited
to the six cards and grid classes.

## Run Evidence and Final Report

TASK: FE-ANALYZE-METRICS-01
TYPE: FE
STATUS: PARTIAL — UI correction and focused checks pass; repository-wide docs
validation still fails on pre-existing landing/tool task records, and light-mode
rendering was not independently inspected.
SUMMARY: Two-column cards keep the icon, metric number and label aligned at
the selected desktop and mobile viewport sizes; metric values are unchanged.
FILES CHANGED: `src/features/product/pages/AnalyzePage.tsx` and this task record.
Initial dirty files in AI, Magnific, package metadata, Vite and current-state
belong to other work and were not modified by this task.
ALLOWED PATH VIOLATIONS: NONE in the focused source diff; immutable baseline
comparison unavailable because the sandbox did not retain its temporary path.
PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE from this task.
VALIDATION: `npm.cmd run typecheck` PASS exit 0; focused
`tests/frontend/generation-workflow.test.tsx` 5/5 PASS exit 0; lint PASS exit 0
with 10 existing Fast Refresh warnings; boundaries PASS exit 0; task metadata
PASS exit 0; focused `git diff --check` PASS exit 0. Full `git diff --check`
fails on pre-existing Magnific trailing whitespace. `npm.cmd run docs:check`
fails on pre-existing landing-language and tooling task records, plus the
initial missing summary in this task (added here). Dark browser rendering
inspected at 1536×791 and 375×791; light browser rendering not run.
BLOCKERS: Repository-wide docs closure needs the owners of pre-existing task
and landing-language records; no blocker to the visual correction itself.
FOLLOW-UP TASKS: Resolve those existing docs records under their own authority;
inspect light mode during that task's regular browser QA if needed.
CURRENT-STATE UPDATED: NO — this is a localized visual layout adjustment with
no material behavior, contract or phase change.
