---
task_id: FE-GENERATION-ONLY-01
task_type: FE
owner: FE
feature: Temporary Generation-only project library
status: PARTIAL
allowed_paths:
  - tasks/FE-GENERATION-ONLY-01.md
  - src/pages/ProjectsPage.tsx
  - tests/frontend/project-create-entry.test.tsx
  - tests/e2e/project-list.spec.ts
  - docs/report/current-state.md
protected_paths:
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - AGENTS.md
  - .agents/**
  - package.json
  - package-lock.json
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
  - docs/report/current-state.md
  - contracts/README.md
referenced_contracts: []
---

## Objective

User approval 2026-11-06: temporarily hide Optimizer UI and show Generation only, illustrated by the project demo cards. This explicitly revises visible Optimizer retention for this temporary presentation only; pipeline semantics remain retained.

## Context

Home and new-project Optimizer entries are already hidden in pre-existing work. Existing PROJECT-LIST-FE-01 and FE-PROJECT-CREATE-01 retain Optimizer, so this narrower new human revision is recorded independently.

## Audit Before Change

Capture original dirty hashes with the task checker in OS temporary storage, review affected page and callers, preserve all unrelated edits. No .recut-data directory or source copy.

## Scope

Hide Optimizer demo cards and tab; derive counts from visible Generation fixtures and retain real-project creation/resume. Use one reversible local visibility flag. Update stale Optimizer entry expectation and reuse responsive browser acceptance.

## Out of Scope

No route removal, demo fact mutation, Backend/AI/DB/Auth/contracts, installation, deployment or live calls. No landing-page redesign.

## Allowed Paths

Exact frontmatter paths only.

## Protected Paths

Frontmatter protections apply; preserve all inherited dirty content.

## Implementation Requirements

Use current theme/layout. Hidden entries must also disappear from counts, search results and list/mobile layouts. Keep Generation actions intact.

## Stop Conditions

Stop on cross-owner semantics or destructive changes; report unrelated failures separately.

## Validation Commands

Focused frontend tests; typecheck; focused lint; build; boundaries; contracts drift; task metadata/original-baseline scope; diff check; isolated browser project-list test at mobile dark and desktop light, with screenshots.

## Acceptance Criteria

Project page shows only Generation fixtures, one featured demo, no Optimizer tab/menu entry, accurate counts and working real creation/resume; responsive light/dark checks pass without overflow.

## Final Report Format

Use standard task fields in chat; keep one owner summary here. Lifecycle restrictions reported honestly.

## Active teamwork summary

Owner: current orchestrator. Temporary visibility revision implemented with showOptimizer=false; visible Generation fixtures drive featured cards, tabs, counts and grid/list/mobile results. Existing real creation and saved-stage resume preserved. Task-local paths: this task, src/pages/ProjectsPage.tsx, tests/frontend/project-create-entry.test.tsx, tests/e2e/project-list.spec.ts, docs/report/current-state.md. All four non-task paths were already dirty/untracked; inherited changes preserved. Baseline snapshot scope/FE-GENERATION-ONLY-01/baseline.json captured successfully in OS TEMP before source edits; subsequent baseline check exited1 ENOENT under a different sandbox TEMP root, so no baseline-scope PASS is asserted. Focused Vitest 6/6 exit0; Chrome 375-dark/1440-light 2/2 exit0 with screenshots inspected and no overflow; focused ESLint exit0 after removing the inherited unused LayoutTemplate import; boundaries and contracts drift exit0; build exit0 with large-chunk warning; task metadata and source diff whitespace exit0. Typecheck failed on three inherited qwen-live-server.ts errors (XKIRO_API_KEY/object typing); docs exit1 on inherited landing-language/TOOL metadata/links and GROQ owner. Initial sandbox long-running checks were interrupted (exit1); unrestricted rerun supplied the above results. Independent read-only code review: no actionable findings. Current-state updated in place. No protected, contract, out-of-scope or cross-owner edits. PARTIAL reflects repository verification/lifecycle limits; UI acceptance is verified. Smallest follow-up: separately repair existing typecheck/docs failures and recover original TEMP scope evidence if required for closure.
