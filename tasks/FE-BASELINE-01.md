---
task_id: FE-BASELINE-01
task_type: FE
owner: FE
feature: frontend-behavior-baseline
status: DONE
allowed_paths:
  - "tests/frontend/**"
  - "tests/e2e/baseline.config.ts"
  - "tests/e2e/baseline-server.ts"
  - "tests/e2e/frontend-baseline.spec.ts"
  - "tasks/FE-BASELINE-01.md"
protected_paths:
  - "src/**"
  - "server/**"
  - "ai/**"
  - "contracts/**"
  - "database/**"
  - "scripts/check-task-scope.mjs"
  - "tests/fixtures/**"
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes:
  - path: tests/e2e/baseline-teardown.ts
    necessity: The isolated Windows Vite child remained alive after all browser cases completed and runner process-tree shutdown hung. Verify the task-only local identity before terminating precisely that child during global teardown.
    intent_preserved: Only the non-secret FE-BASELINE-01 helper on reserved localhost port 4175 is eligible; no application/backend service or business state is touched.
    validation: Browser gate exit without manual cleanup, isolated-server identity, typecheck, independent source review and scope check.
  - path: vitest.config.ts
    necessity: Default Vite env loading tried to read the protected local .env before existing tests could start (EPERM). Route Vitest env loading to the credential-free tests/frontend directory (Vite 5 honors envFile only for inline configuration).
    intent_preserved: Mocked frontend tests never need database/provider credentials; runtime Vite configuration and application behavior stay unchanged.
    validation: Existing and new frontend tests, typecheck and unchanged production hashes.
  - path: docs/report/current-state.md
    necessity: Record fresh test-only baseline evidence and known defects without promoting runtime feature readiness.
    intent_preserved: Preserve unrelated gates and historical failed E2E acceptance.
    validation: Diff, docs and task scope checks.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/engineering/design-system.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

# FE-BASELINE-01 — Frontend behavior baseline

## Objective

User attachment bdf34fb4-dda5-4760-81c7-11d44b625f4a authorizes tests only: actual App router, five visible Generation steps, Query/demo isolation, submission/recovery, Setup fidelity, lifecycle and responsive visual evidence. No production refactor or bug fix.

## Context

Original branch develop, HEAD 9bf16bcd981d979361b3998a55f1283eb7bce508, clean worktree. Same source as FE-ARCH-AUDIT-01; no source drift. Immutable scope snapshot is ignored local evidence. Existing Vitest startup failed EPERM reading .env: infrastructure failure, not behavioral RED. Test-only env isolation is recorded above.

Reading map: architecture FE placement/ownership/catalog; QA static, demo integrity, E2E, visual and acceptance; design preservation/themes/accessibility. Public foundation definitions are read only for mocked DTO fidelity. Existing shared fixtures are consumed unchanged.

## Audit Before Change

Inspect actual router, public clients, store persistence and existing tests before test design. Original clean baseline and protected content hashes must remain intact.

## Scope

Frontend tests/helpers plus an opt-in API-mocked browser harness. Browser server uses configFile:false and envFile:false, no backend proxy, workers, DB or provider. Artifacts under ignored test-results/fe-baseline-01. Existing DB-backed E2E configuration/specs are not changed or run.

## Allowed Paths

Exact primary paths and neutral support are declared in frontmatter.

## Out of Scope

All production source, contracts, canonical/shared fixtures, backend, AI, DB, dependencies and governance checker are protected. No real Angle activation, mapper/polling/persistence repair, auth or Script implementation; no Git mutation. Stop if a test requires any such change; repair only harness/tests. Never run shared Neon mutations or live AI.

## Protected Paths

Frontmatter protections are hard protections; test helpers may consume existing fixtures read-only.

## Implementation Requirements

| Cases | Given / When / Then | Evidence owner |
|---|---|---|
| R01–R08 | Actual App (its own BrowserRouter), public fetch mocked; visit real/demo/invalid/Optimizer routes; assert rendered page, URL, requests and readiness | app-routing tests |
| S01–S09 | Fresh QueryClient/storage/store per case; switch IDs, edit/refetch, rehydrate/loadDemo, complete simulation; assert isolation and actual partialization | routing/state tests + existing workflow/Angle regressions |
| P01–P10 | Real Upload handlers/client with mocked HTTP and controlled timers; submit link/manual, poll terminal states, fail/retry/unmount; capture payload/counts/navigation | product-submission + hooks tests |
| CS01–CS07 | Contract-valid Setup DTO including 60s/voice/tone; read/edit/save/refetch/switch; assert accepted guards and characterize lossy mapping | mapping + routing/workflow tests |
| A01–A08 | Separate routed fixture page from direct API workspace; generate/poll/confirm/recover/stale context | actual-router + existing creative-angle tests |
| V01 | Actual frontend entry, all API traffic intercepted; five viewports × light/dark; capture source-preserving screenshots/layout measurements, interactions/loading/error/empty | opt-in frontend-baseline browser spec |
| L01–L09 | Mount/unmount/timer/listener/object URL lifecycle on affected components; no runtime fixes | lifecycle tests |

Names distinguish VERIFIED_PASS, CURRENT_BEHAVIOR and KNOWN_DEFECT; skipped desired-acceptance entries reference defect IDs and explicit future tasks. Green characterization is not corrected product acceptance. No synthetic replacement route table, publicClient/Query/store mocks or test-only runtime hacks.

## Stop Conditions

Stop at baseline completion or any required protected-source, credential or shared database change. No functional refactor follows this task.

## Validation Commands

npm run test:frontend; npm run lint; npm run typecheck; npm run boundaries:check; npm run contracts:check; npm run test:governance; npm run task:check -- --task FE-BASELINE-01 --baseline .recut-data/governance/FE-BASELINE-01/scope-baseline.json; git diff --check.

Browser: npx --no-install playwright test --config tests/e2e/baseline.config.ts. No npm run test:e2e (starts backend). Fresh totals, skipped future acceptance, known defects and rendered QA limits must be reported; all src/backend/AI/contracts/DB hashes unchanged. Read-only independent review before closure.

## Acceptance Criteria

Executed actual-router/state/submission/mapper/lifecycle tests; isolated browser evidence at five viewports in two themes; known defects distinct from accepted regressions; independent read-only review and truthful gate totals. Missing coverage is PARTIAL, not DONE.

## Final Report Format

Final chat follows user sections A–I and standard fields, exact paths, exits/counts, protected hash/scope results, current-state YES/NO and smallest follow-up. Stop after baseline; do not implement any recorded defect.

## Active teamwork summary

Orchestrator implements tests and owns execution evidence. Independent read-only reviewer baseline_review approved source/safety boundaries and narrowly verified Windows helper teardown; an Embla false positive was removed. No implementation delegation. Test-only support uses credential-free Vitest envDir and one worker for deterministic whole-App harness resource isolation. Pre-code baseline37/37; executed frontend118 PASS plus20 desired-acceptance TODOs (not product acceptance), both normal order and shuffled seed12610, exit0. New executed cases81:35 accepted regressions,18 current-behavior and28 known-defect characterizations;20 distinct defects include two measured mobile overflow defects. Final mocked browser20/20, exit0 with automatic teardown;160 PNG +160 durable layout JSON artifacts across five viewports/light-dark. No golden auto-update. Body width fits;375px inner workspace Script435/365px, Variants392/365px. External fonts blocked, canonical Geist NOT VERIFIED;12 representative rendered captures inspected, not all160. Scope/protected-content comparison275 files unchanged; independent review PASS. No production/contract/canonical fixture edits, DB mutations or live AI.

Closure reviewed by the separately authorized GOV-FE-BASELINE-CLOSE-01. That task reproduced all eight failures (114/122), proved raw CRLF template extraction was the cause, and repaired GOV-owned fixture readers without changing this FE task's protected files or authority. Final GOV validation136/136 and frontend118 PASS/20 TODO, exit0; docs, original-snapshot scope, lint (10 pre-existing warnings), typecheck, boundaries and contracts validate/check PASS. Tests-only acceptance is complete; known defects and fallback-font/visual limits above remain open. Independent reviewer baseline_review approved newline/guard preservation, runner portability, actual retained DONE records and the narrowly evidence-bound lifecycle review. Complete retained specifications are reviewed digest records, not automatic approval from status/prose. No production readiness promotion; historical build/browser results are not fresh reruns by GOV. Windows browser startup/path, public error-envelope and scheduling issues were test-harness repairs, not production defects. Normal backend E2E remains intentionally unrun.
