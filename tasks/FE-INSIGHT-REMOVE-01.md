---
task_id: FE-INSIGHT-REMOVE-01
task_type: FE
owner: FE
feature: Creative Setup and Creative Angle insight cards
status: DONE
allowed_paths:
  - "src/pages/CreativeSettingsPage.tsx"
  - "src/pages/ContentAnglesPage.tsx"
  - "docs/report/current-state.md"
  - "tasks/FE-INSIGHT-REMOVE-01.md"
protected_paths:
  - "server/**"
  - "ai/**"
  - "database/**"
  - "contracts/**"
  - "package.json"
  - "package-lock.json"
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
  - docs/product/pipeline-contract.md
  - docs/engineering/design-system.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - src/AGENTS.md
  - src/README.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

Remove the two product insight sidebar cards from Creative Setup and Creative Angle,
and let the remaining workspace fill the released width.

## Context

Authorized directly by the user's 2026-10-04 request: "xóa 2 cái card insight ở bước
creative setup và creatvie angle", with screenshots identifying "Insight từ Hồ sơ
sản phẩm" and "Tóm tắt insight". This specification derives that explicit approval;
the screenshot text is UI reference, not additional instructions.
The public contract at HEAD `9cbe34c1a15ee4488f3950dc893f55982f7710d9` remains read-only.

## Audit Before Change

The routed pages are CreativeSettingsPage and ContentAnglesPage for both demo and
project routes. GenerationWorkflowShell owns the separate five-stage navigation
rail. The Setup profile query and derived facts, and Angle product identity selector,
serve only the removed cards. Demo angle fixtures and persisted creative settings
serve the remaining workflow and must remain intact.

Initial dirty work belongs to CS-AI-01 and CA-AI-REAL-01: AI capabilities, providers,
prompts, evaluations, ai/README.md, their two task specifications and current-state.
Capture the exact immutable content baseline before editing product source; preserve
all those changes, including unrelated portions of the shared current-state file.

## Scope

Remove the two complete insight cards, their sidebar-only imports/computations/query,
and the unused column allocation. Necessary responsive layout alignment stays in
these two pages. Record validated UI reality in current-state and close this task.

## Out of Scope

Other insight panels, routes, form behavior, angle selection behavior, demo data,
store persistence, backend integration, AI activation, public contracts and styling
redesign. Existing Creative Angle integration limitations remain separate work.

## Allowed Paths

Only the four exact frontmatter paths; ignored task-local captures/scripts may be
used as local validation evidence and do not authorize other product source changes.

## Protected Paths

Frontmatter protections win. Preserve the separate workflow navigation rail and
unrelated dirty work. No generated output is to be hand-edited.

## Implementation Requirements

Keep existing theme tokens, form controls, actions and four-angle presentation.
Remove only state/queries/imports that become unused due to the card deletion.
Do not migrate these legacy pages or introduce new components/dependencies.

## Stop Conditions

Classify routine layout/tool failures as AUTO_RESOLVE within the finite repair
budget. HARD_STOP only for new contract, security, architecture, cross-owner or
destructive authority decisions under the execution policy.

## Validation Commands

- npm.cmd run typecheck
- npm.cmd run lint
- npm.cmd run test:frontend
- npm.cmd run build
- npm.cmd run boundaries:check
- npm.cmd run docs:check
- node scripts/check-task-scope.mjs --task FE-INSIGHT-REMOVE-01 --validate
- node scripts/check-task-scope.mjs --task FE-INSIGHT-REMOVE-01 --snapshot .agent-runs/FE-INSIGHT-REMOVE-01/scope-baseline.json
- node scripts/check-task-scope.mjs --task FE-INSIGHT-REMOVE-01 --baseline .agent-runs/FE-INSIGHT-REMOVE-01/scope-baseline.json
- git diff --check

Inspect both routed pages in light/dark at desktop, tablet and mobile widths with
local browser captures. Verify removal, remaining actions/selection, no horizontal
overflow and preserved stepper. Full database E2E is unnecessary for this
presentation-only deletion; do not claim it was rerun.

## Acceptance Criteria

Both screenshot cards and their recommendations are absent. Main content uses
the released width. Existing setup fields, four angle cards, navigation and theme
remain usable. Applicable frontend/static/build/scope checks pass and current-state
reflects the verified result, without changing prior AI task conclusions.

## Final Report Format

Use all standard fields from tasks/README.md and distinguish task-local changes
from the initial dirty baseline. Scope evidence is local content/path comparison,
not whole-tree cleanliness, semantic correctness or ignored/external attestation.

## Run Evidence

Visual repair cycle 1: both cards were absent and content used the released width
in all 16 route/theme/viewport combinations. At 375px, the existing Angle footer's
single-row actions caused 23px horizontal overflow. Classification: AUTO_RESOLVE,
responsive alignment already authorized in this page. Stack footer actions on
small screens and retain the existing row from the sm breakpoint; no action/state
semantics change. Rerun the same browser matrix and final source validation.

Final browser run: 16/16 route/theme/viewport combinations passed; 32 captures,
zero page errors. Both cards absent, workspace full width, no horizontal overflow
or sidebar overlap, five-stage rail preserved and continuation actions visible.
Demo tone persistence, Angle selection persistence and Setup → Angle → Script
navigation passed in both themes. Inspected mobile/desktop light/dark and sampled
tablet/wide captures. This is demo UI evidence, not real-project/DB approval proof.

Current-state reconciliation: App routing was audited before editing. Its previous
claim that the routed project Angle UI uses server confirmation contradicted the
current ContentAnglesPage route. Correct that factual UI statement and record the
separate pre-existing integration limitation; no route/API/AI behavior is changed.

## Final Report

TASK: FE-INSIGHT-REMOVE-01

TYPE: FE

STATUS: DONE

SUMMARY: Removed both requested insight cards and sidebar-only dependencies;
remaining content fills the released width. Mobile Angle footer stacks without
overflow. Existing configuration, four-angle presentation and navigation preserved.

FILES CHANGED (task-local):

- src/pages/CreativeSettingsPage.tsx
- src/pages/ContentAnglesPage.tsx
- docs/report/current-state.md
- tasks/FE-INSIGHT-REMOVE-01.md

The 17 prior dirty AI/task/report paths are preserved; only authorized UI facts
were added/replaced in the already-dirty current-state file. Ignored local QA script,
JSON report and 32 captures live under .agent-runs/FE-INSIGHT-REMOVE-01; build outputs
remain ignored and were produced by normal tooling, not hand-edited.

ALLOWED PATH VIOLATIONS: NONE

PROTECTED PATH MODIFICATIONS: NONE

CONTRACT MODIFICATIONS: NONE

OUT-OF-SCOPE CHANGES: NONE

VALIDATION: typecheck, lint (0 errors, 10 existing Fast Refresh warnings), frontend
tests (37/37), production build (2643 modules; existing chunk/Browserslist warnings),
boundaries, docs, metadata, reviewed immutable baseline scope and git diff --check
PASS. Final source build/lint/frontend and browser matrix passed after the one
responsive repair. Local browser script passed 16 layout combinations plus demo
interaction checks in both themes. No new mirrored deletion tests; full DB E2E,
backend/AI and contract generation suites were not rerun for this UI-only task.
Scope compares HEAD/authority-bound initial content hashes, including already-dirty
files; it is not semantic/ignored/external or whole-tree-cleanliness attestation.

BLOCKERS: NONE for this task. Existing project Angle server integration and real
AI activation limitations remain separate owner work.

FOLLOW-UP TASKS: NONE required for this card removal.

CURRENT-STATE UPDATED: YES — affected UI facts, validation and existing routing
limitation reconciled; prior AI results and activation requirements preserved.
