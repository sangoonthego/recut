---
task_id: FE-PROJECT-CREATE-01
task_type: FE
owner: FE
feature: Real Generation project entry from the project library
status: PARTIAL
allowed_paths:
  - tasks/FE-PROJECT-CREATE-01.md
  - src/pages/ProjectsPage.tsx
  - tests/frontend/project-create-entry.test.tsx
  - docs/report/current-state.md
protected_paths:
  - server/**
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
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/product/pipeline-contract.md
  - contracts/README.md
  - contracts/openapi/public.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

The user's P1 instruction asks for a working real-project creation entry. This FE slice corrects the project library's Generation action to open the existing real Product form rather than the demo. The original request was paused during branch-creation guidance and resumed when the user asked to continue P0/P1 after checking the child branch.

## Context

The frozen public API already has POST `/api/v1/projects` and GET by ID, and the real Product form at `/app/projects/new/product` creates a Project only when the user submits. The project library itself still uses fixture data; there is no list-projects public operation, so discovery/resume requires a separate CONTRACT task. The source file was clean before this task at SHA-256 `1D225A4E72A317FA352233576CE35D3CF393083738D27A045105A92F8CB0EB23`.

## Audit Before Change

Check dirty paths and original hashes, project-library click handlers, router, real Product submission and actual-App test harness. Preserve unrelated work and the Optimizer demo action.

## Scope

Change only the Generation item under “Dự án mới” to open `/app/projects/new/product`. Add an actual-App regression proving navigation and no API write before Product submission. Keep Optimizer demo entry unchanged.

## Out of Scope

No project-list API, Backend/AI/DB/Auth/contract change, shared-dev write, demo redesign, image/price persistence or live Qwen call.

## Allowed Paths

Only frontmatter expected paths; any necessary neutral support must be recorded before mutation.

## Protected Paths

All frontmatter protected paths are HARD_PROTECTED. Preserve all original dirty work.

## Implementation Requirements

Use existing routes and public Product workflow. Navigation does not imply Project persistence. Keep current accessibility and styling.

## Test Contract

| Case | Given / when | Required result |
|---|---|---|
| FE-PC-001 | Choose “Dự án mới → Generation” | Real Product form at `/app/projects/new/product`; no API write on navigation. |
| FE-PC-002 | Choose “Dự án mới → Optimizer” | Existing demo Product route, no API write. |

Capture a pre-code baseline. FE-PC-001 should RED on the old demo route; FE-PC-002 is a GREEN control.

## Stop Conditions

Stop if the fix needs a new public API, cross-owner business change, Auth/security change or shared-dev write. Keep the project-list contract gap separate.

## Validation Commands

Focused actual-App tests, typecheck, lint, build, contracts check, boundaries, task metadata, task-local diff and docs check. Report pre-existing failures separately.

## Acceptance Criteria

Generation enters the real Project creation flow without immediate write; Optimizer demo remains unchanged; affected tests and static checks pass. Finding saved projects from the library remains separate.

## Final Report Format

Use every standard field from tasks/README.md, including baseline/final cases, exact paths, dirty preservation, current-state update and smallest follow-up.

## Active teamwork summary

Owner: FE-PROJECT-CREATE-01 orchestrator. Status: PARTIAL. The project library's Generation action now opens `/app/projects/new/product`, the existing real Product form, without issuing an API write on navigation. Optimizer keeps its demo route. FE-PC-001 was behavioral RED on `/app/projects/demo/product` before source change while FE-PC-002 was GREEN; after the one-line fix the cases passed 2/2. The affected actual-App route suite passed 51 with 2 existing TODOs in a serial rerun. An earlier concurrent run failed 1 Angle readiness case under heavy build/typecheck load; that exact case passed in isolation and the unchanged full affected suite then passed, without weakening assertions or timeouts. Typecheck, production build, lint (10 pre-existing Fast Refresh warnings), contracts check, boundaries and task metadata passed, exit 0; build reported the existing large-chunk warning. The source file was clean before edit at SHA-256 `1D225A4E72A317FA352233576CE35D3CF393083738D27A045105A92F8CB0EB23`. Task-local tracked diff check passed; other pre-existing dirty work was not edited by this task. No Backend, AI, contract, database, environment or package file changed here, and no live provider or DB write was made. The existing docs gate still fails on unrelated landing-language/TOOL metadata and links. The library remains fixture-driven because the frozen public API has create/get-by-ID only; a separate reviewed CONTRACT and BE/FE integration are required to find and resume saved projects from that page.
