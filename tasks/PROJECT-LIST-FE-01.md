---
task_id: PROJECT-LIST-FE-01
task_type: FE
owner: FE
feature: Saved real-project library and resume
status: PARTIAL
allowed_paths:
  - tasks/PROJECT-LIST-FE-01.md
  - src/pages/ProjectsPage.tsx
  - src/api/client.ts
  - src/features/projects/api/project-list.ts
  - src/features/projects/queries/use-project-list.ts
  - src/features/projects/index.ts
  - tests/frontend/project-list.test.tsx
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - server/**
  - ai/**
  - database/**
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
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
  - contracts/README.md
  - contracts/openapi/public.json
  - contracts/frozen/project-list-v1.json
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/project-list-v1.json
supporting_changes:
  - path: tests/frontend/project-create-entry.test.tsx
    necessity: The existing creation-entry test assumes opening the library performs zero requests; the approved saved-project list now reads GET on mount.
    intent_preserved: Keep assertions that navigation creates no project or other mutation; allow only the new read-only project-list GET.
    validation: Run both creation-entry cases with the new real-project library tests and inspect recorded request methods/paths.
  - path: tests/e2e/project-list.spec.ts
    necessity: The saved-project library has responsive cards and real-stage navigation that need rendered browser proof.
    intent_preserved: Exercise the FE against a closed mocked public GET; no DB or provider write.
    validation: Run the isolated baseline Playwright project at mobile light and desktop dark, inspect layout and navigation assertions.
  - path: tests/e2e/baseline.config.ts
    necessity: The existing isolated FE baseline runner explicitly enumerates spec filenames and otherwise excludes the new project-list spec.
    intent_preserved: Add only the new spec filename to testMatch; preserve the server, browser settings, viewports and teardown.
    validation: Run the new spec through the existing baseline config and verify other listed specs remain unchanged.
  - path: tests/e2e/project-list-real.spec.ts
    necessity: UI acceptance requires proof that a created project is fetched from real PostgreSQL and resumed after reload.
    intent_preserved: Use the existing owned Testcontainer and fake providers; no Neon or cloud request.
    validation: Run the spec against the isolated Control Script E2E server and assert API row, UI search and saved-stage navigation.
  - path: tests/e2e/control-script.config.ts
    necessity: The owned PostgreSQL browser runner explicitly admits only its Script spec and would exclude the new project-list acceptance spec.
    intent_preserved: Add only the new spec filename to testMatch; preserve isolated server, fake-provider and teardown settings.
    validation: Run the new spec through the existing owned-container config; do not run it against root .env.
---

## Objective

Make the real project library list owner-owned saved projects from the implemented public API and resume the saved Generation stage. This is the FE portion of the user's P1 project-management request after the approved project-list-v1 wire and BE implementation. The user selected “Đúng giai đoạn đã lưu”.

## Context

The project page currently contains local fixtures. The real create action already opens `/app/projects/new/product`. Backend GET collection is isolated-DB verified but its task lifecycle is PARTIAL because original OS-temp scope evidence could not be reopened; no known runtime contract failure remains. FE consumes only generated public DTOs and bearer transport; no DB or provider access.

## Audit Before Change

Inspect the existing page, route and navigation, API client/Auth/Query patterns, generated list DTO and design system. Capture original dirty path hashes. Preserve unrelated page/demo work and existing visual hierarchy; determine whether a new feature module is needed before source edits. Audit found the typed public client has path parameters but no query-string option; the approved `q`/cursor API cannot be consumed through the required public client without a narrow additive query option in `src/api/client.ts`, now an exact expected path before implementation.

## Scope

Load real projects through GET `/api/v1/projects`, support name search and cursor pagination, show loading/empty/error/retry states, and route Continue to the exact `resumeStep` for the project ID. Keep real and demo data visibly distinct and keep the existing create action working. Use owner-scoped Query cache and existing authenticated API transport.

## Out of Scope

No Backend/Auth/contract/schema/provider changes; no image/price persistence, video/media, archive filters or P2 work. No new Qwen requests or Neon child writes for tests.

## Allowed Paths

Exact frontmatter paths are expected; record any necessary neutral support before editing. Existing dirty work is preserved.

## Protected Paths

Frontmatter paths are HARD_PROTECTED. Frozen contract and Backend semantics stay unchanged.

## Implementation Requirements

Use generated `ProjectListPage`/`ProjectListItem` types, existing public API client and TanStack Query for server state. Route product/creative-setup/creative-angle/control-script to their existing real project pages; never infer stage from UI/demo state. Cursor must remain bound to the current search; search changes reset pagination. Do not display another owner's data after identity changes.

## Stop Conditions

Stop on required frozen wire, Auth policy, BE semantics, schema, or cross-owner source changes. Do not use demo fixtures as real server data.

## Validation Commands

Focused FE tests, typecheck, lint, build, boundaries, contracts check, task metadata/scope, diff and responsive rendered QA as available. Classify pre-existing docs/scope errors separately.

## Acceptance Criteria

From the UI, a user can create a real project, find it by name after reload, and Continue to the saved stage; loading, empty, error and pagination states are usable. No fixture is presented as a saved real project. Applicable tests and rendered checks pass.

## Final Report Format

Use every standard task report field from tasks/README.md, with exact local and inherited dirty paths, actual gates and current-state update.

## Active teamwork summary

Owner: PROJECT-LIST-FE-01 orchestrator. User authorized P1 real project management and exact saved-stage resume. Existing dirty `src/pages/ProjectsPage.tsx` pre-edit SHA-256 `23A590B37466C8341DB21AA41D3AB4B2130DB4E3C4C203A87C30F72FC0CA7005`. Source audit found no query-string transport option; task scope included exact `src/api/client.ts` before FE behavior edits. Pre-code OS-temp snapshot `scope/PROJECT-LIST-FE-01/baseline.json` reopened with zero changes before implementation; final baseline-bound path scope PASS with 13 task-local/support paths including current-state. FE list now consumes generated public types and typed client query parameters, refetches on mount after workflow progress, separates real data from labeled demo fixtures, and routes Continue from `resumeStep`. Focused FE 6/6, affected Product 33/33, isolated responsive browser 2/2 at 375 light/1440 dark (screenshots inspected; no overflow), and owned-PostgreSQL fake-provider create→reload→find→Continue browser 1/1 PASS. Typecheck, focused lint, production build (large-chunk warning), contracts check and boundaries PASS. `docs:check` reports pre-existing landing-language/TOOL-UI-INSPECT link/lifecycle failures and additionally requires a separate lifecycle review before this task may be marked DONE. Task remains PARTIAL for that governance gate, though FE behavior acceptance is verified. No Neon child/shared-dev test write, no cloud provider request, no image/price fabrication. The all-Qwen Script journey remains a separate P0/P1 gate.

2026-11-05 demo rerun. The initial owned Chrome suite exited 1 with 3/4 passing. Both viewports reused the same project name against one Testcontainer, so desktop search hit two records. The existing approved E2E support spec now uses a unique name per execution, asserts the actual search response and scopes Continue to the matched card. Final Chrome suite 4/4 PASS on 375 dark and 1440 light, including Script approval/reload and saved-project resume. Focused lint, contract drift and scope passed. Repository docs still report unrelated Landing Language and TOOL UI Inspect issues. No live Qwen call or Neon write occurred during the demo rerun.
