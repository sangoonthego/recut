---
task_id: FE-CONTROL-SCRIPT-01
task_type: FE
owner: FE
feature: Real-project Control Script editor and recovery
status: PARTIAL
allowed_paths:
  - tasks/FE-CONTROL-SCRIPT-01.md
  - src/features/control-script/**
  - src/app/router/AppRouter.tsx
  - src/app/layouts/GenerationWorkflowShell.tsx
  - src/features/generation-workflow/pages/GenerationUnavailablePage.tsx
  - tests/frontend/control-script.test.tsx
  - tests/frontend/app-routing.test.tsx
  - tests/frontend/angle-integration.test.tsx
  - tests/frontend/architecture-core.test.ts
  - tests/frontend/baseline-fixtures.ts
  - tests/e2e/control-script.spec.ts
  - tests/e2e/control-script.config.ts
  - tests/e2e/control-script-server.ts
  - tests/e2e/creative-angle.spec.ts
  - tests/e2e/frontend-baseline.spec.ts
  - tests/e2e/remediation.spec.ts
  - docs/report/current-state.md
protected_paths:
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - public/**
  - tests/database/**
  - tests/governance/**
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
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - database/README.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-mvp-v1.2.json
supporting_changes:
  - path: tests/e2e/baseline-server.ts
    necessity: The existing frontend-only browser harness cannot mount the app after explicit Auth mode was introduced; affected Script route browser tests stop before their first assertion.
    intent_preserved: Test-only Vite define selects the existing local dev Auth mode without a backend, database, key or production behavior change.
    validation: Rerun the affected mocked browser specs in both viewports and verify no unexpected API calls or demo leakage.
  - path: tests/e2e/control-script-teardown.ts
    necessity: Playwright force-stops web servers on Windows, leaving the isolated production bundle in OS temporary storage after browser tests.
    intent_preserved: Test-only teardown requests shutdown of the owned loopback harness and waits for its exact bundle to be removed; it does not alter product or database behavior.
    validation: Rerun isolated browser E2E and verify the owned container, listener and bundle are gone after completion.
---

## Objective

Connect the real-project Script & Storyboard page to the five existing Control Script public APIs, including durable Job state, draft editing, explicit confirmation and reload recovery. Human authority: the 2026-10-28 instruction “làm cho tôi” on the selected recommendation to perform this exact FE integration and run isolated-PostgreSQL fake-provider E2E.

## Context

The Backend MVP and frozen public wire v1.2 already own Script lifecycle, versioning, revision conflicts, context, jobs and persistence. The real route currently renders GenerationUnavailablePage; demo Script remains local. This task consumes generated public types only. Existing unrelated dirty work was inventoried and SHA-256 hashed before this task; no existing FE Script task covers this objective.

## Audit Before Change

Trace AppRouter, GenerationWorkflowShell, Angle confirmation/navigation, public client, generated ControlScript/Job DTOs, existing FE Query conventions and E2E harness. Review original dirty paths and task-specific clean paths before edits. Baseline affected FE tests before implementation. No shared Neon mutation or worker startup.

## Scope

Add a feature-first FE Script workspace for real project URLs. Read server state, display current/historical/stale Job and Script honestly, generate with a retained idempotency key, poll/recover accepted Job, edit title/scenes with expectedRevision, save, and explicitly confirm. Refetch after commands; never infer approval from navigation or local state. Keep demo route/fixtures unchanged. Extend real Script stepper readiness from server state. Add actual-App tests for success, error, revision conflict, stale context, retry/cancel, navigation and refresh. Add a rerunnable browser E2E using an owned PostgreSQL container and fake provider, without loading the shared `.env` database target.

## Out of Scope

No Backend/AI/contract/schema/migration changes; no Gemini/Qwen activation, media/video/Variant implementation, new authentication policy, shared-dev mutation, production deployment or unrelated UI redesign. Preserve the existing demo and frozen v1.2 semantics, including no save idempotency key or consent cancellation.

## Allowed Paths

Only frontmatter expected paths. Record exact neutral support before any unexpected path; no other owner product edits.

## Protected Paths

All frontmatter protected paths are HARD_PROTECTED. Original dirty work and immutable approvals remain untouched.

## Implementation Requirements

Use `src/api/client.ts` and generated public DTOs. Query owns server snapshots; React owns transient edits. The UI must distinguish QUEUED/RUNNING/FAILED_RETRYABLE/FAILED_FINAL/CANCELLED/SUCCEEDED, bind actions to the owned/current context and latest revision, and recover after reload without duplicate Job/artifact. Approved content is immutable; saving a changed approved version creates a draft fork through the existing API. The Variants route remains unavailable until separately implemented. No raw provider/SQL errors in UI.

## Stop Conditions

HARD_STOP for missing or incompatible frozen public semantics, required Backend/contract/security changes, shared-dev writes or destructive user data effects. Routine test/harness issues stay within task repair policy.

## Validation Commands

Focused FE tests, typecheck, lint, build, contracts validate/check, boundaries, docs, task metadata/scope, task-local diff. Browser E2E must own PostgreSQL/Testcontainers and use the fake provider; verify DB/Job/resource identities and reload. Run responsive light/dark checks on the meaningful Script UI. Do not claim a failed/unavailable gate as PASS.

## Acceptance Criteria

From an owned real project with approved Profile/Setup/ONE Angle, the user can generate a persisted Script Job, observe terminal state and draft, edit and save current content, explicitly confirm the current revision, and reload to the same approved Script/readiness. Negative/stale/retryable states remain safe and recoverable. The demo Script is unchanged, Variants stay unavailable, and isolated-PostgreSQL browser E2E plus affected FE/static checks pass or are reported honestly as unavailable.

## Final Report Format

All fields in tasks/README.md#final-report, exact task-local/pre-existing paths, actual exits/warnings, original scope comparison and current-state update YES/NO. Distinguish FE test, browser/DB E2E and live AI claims.

## Active teamwork summary

Owner: FE-CONTROL-SCRIPT-01 orchestrator. Status: PARTIAL. The user-selected Script milestone is implemented on the real project route with a generated-public-DTO feature slice: GET state; accepted Job generation with retained key and URL reference; GET saved version by ID for read-only history; polling, retry and cancel under the existing Job rules; scene field editing, split/move/remove; save/fork using expectedRevision and no save key; explicit confirmation; safe stale/revision/error states; server-derived stepper completion. Unsaved edits block regeneration and late responses from project A cannot replace project B's editor. Demo Script remains separate and real Variants remain unavailable.

New FE cases were RED 3/3 against the unavailable route before source changes. Final focused FE: 21/21 PASS, exit 0; the preceding full FE run passed 309 with 8 existing TODOs before the last focused cases were added. Affected route/Angle/architecture tests passed 88 with 2 existing TODOs. Mock browser Angle→Script and Script edit/confirm/reload passed 4/4 across 375px dark and 1440px light. App and foundation TypeScript, focused lint, Vite build, contracts validation/check, boundaries, task metadata and task-local tracked diff check passed; Vite warned about a large chunk. On 2026-10-29 the dedicated Playwright harness built the app, created and migrated an owned PostgreSQL Testcontainer and composed fake-only Backend plus dev-auth browser proxy without reading `.env`: 2/2 browser scenarios passed, exit 0, at 375px dark and 1440px light. The scenarios exercise all five public Script operations, Job identity and persistence, scene editing, save, explicit confirmation and reload; responsive captures were inspected. The owned container and bundle were removed and ports 3001/4177 had no listeners after teardown. Two older stopped PostgreSQL containers were preserved. A prior rerun exited 1 during setup while Docker was stopped; the final rerun passed after the user restarted Docker. The only deployed database available is shared-dev; mutation-capable tests/workers were not run there. No live AI call was made in this task.

Task-local files: `src/features/control-script/index.ts`, `src/features/control-script/api/script-errors.ts`, `src/features/control-script/api/script-readiness.ts`, `src/features/control-script/model/json-equality.ts`, `src/features/control-script/model/scene-operations.ts`, `src/features/control-script/pages/ControlScriptPage.tsx`, `src/features/control-script/queries/control-script-hooks.ts`, `src/features/control-script/queries/use-control-script-workspace.ts`, `src/app/router/AppRouter.tsx`, `src/app/layouts/GenerationWorkflowShell.tsx`, `src/features/generation-workflow/pages/GenerationUnavailablePage.tsx`, `tests/frontend/control-script.test.tsx`, `tests/frontend/app-routing.test.tsx`, `tests/frontend/architecture-core.test.ts`, `tests/frontend/baseline-fixtures.ts`, `tests/e2e/control-script.config.ts`, `tests/e2e/control-script-server.ts`, `tests/e2e/control-script-teardown.ts`, `tests/e2e/control-script.spec.ts`, `tests/e2e/baseline-server.ts`, `tests/e2e/creative-angle.spec.ts`, `tests/e2e/frontend-baseline.spec.ts`, `tests/e2e/remediation.spec.ts`, `tasks/FE-CONTROL-SCRIPT-01.md`, and `docs/report/current-state.md`. The two test-harness support files are recorded above. No Backend, AI, contract, database, package or environment file was edited by this task.

The original dirty paths/hashes were captured in initial tool output and a pre-source OS-temp scope snapshot was captured, but the later baseline comparison exited 1 because that sandbox TEMP path was inaccessible; it was not recreated as original evidence. Unrelated pre-existing dirty work remains in the workspace, including AI/Backend provider files, product pages, Magnific/Sidebar files, package files and other tasks. Existing landing-language/TOOL docs links and task lifecycle failures and unrelated Magnific/Sidebar whitespace remain outside this task. Current-state records this qualified FE delivery. Smallest follow-up: resolve the original scope-evidence limitation and existing documentation gates for lifecycle closure; live-provider testing requires a separate approved scope and cost authority.
