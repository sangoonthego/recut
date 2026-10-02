---
task_id: TEMPLATE-FE
task_type: FE
owner: FE
feature: replace-with-approved-feature
status: DRAFT
allowed_paths:
  - "src/pages/CreativeAnglePage.tsx"
  - "tests/frontend/creative-angle.test.tsx"
  - "tests/e2e/creative-angle.spec.ts"
protected_paths:
  - "server/**"
  - "ai/**"
  - "database/**"
  - "contracts/openapi/**"
  - "contracts/schemas/**"
  - "contracts/generated/**"
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
required_reading:
  - AGENTS.md
  - docs/architecture/app-architecture.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

Replace with the approved FE objective and unique task ID. This DRAFT template grants no mutation authority.

## Context

Record user authorization, feature slice, reviewed frozen contract commit/revision, affected owners and dependencies. Use existing canonical documents; do not infer readiness from a directory or current-state.

## Audit Before Change

Follow AGENTS reading order/scoped rules. Inspect actual callers/types/tests and record initial dirty paths before planning. Review the contract and current-state; do not reimplement verified work.

## Scope

UI/public client/query integration and affected frontend/E2E coverage; preserve approved UI and backend authority.

## Out of Scope

Backend semantics, invented public fields, DB/schema/migrations, AI/model code, shared contract mutation.

## Allowed Paths

Frontmatter is authoritative. Replace illustrative paths with the smallest approved feature paths; include exact relevant docs/tests. Permission to inspect elsewhere is not permission to edit.

## Protected Paths

Frontmatter protection wins. Preserve unrelated edits, secrets, applied migrations and generated outputs. Ordinary tasks cannot widen protection/ownership to fix tests.

## Implementation Requirements

Honor approved artifacts, domain invariants, explicit DTO mapping, safe errors and task ownership. Do not implement adjacent layers to achieve end-to-end behavior. Review any proposed authority change with the human before work.

## Stop Conditions

STOP on unsupported frozen contracts; required work outside allowed_paths; protected-path changes; unauthorized other-owner work; breaking shared semantics; architecture violation; conflicting SOTs; or scope expansion.
Report blocker, why this task cannot legally fix it, smallest follow-up and affected owners. Do not implement that change. Passing tests does not authorize scope expansion.

## Validation Commands

npm run lint; npm run typecheck; npm run test:frontend; npm run test:e2e; npm run boundaries:check; npm run docs:check; npm run task:check -- --task TASK-ID; git diff --check.
Select actual affected gates after audit; record runtime/environment blockers, never fix unrelated failures.

## Acceptance Criteria

Replace with observable FE outcomes. Approved contract consumed unchanged except explicitly scoped CONTRACT work; exact permitted delta; no protected modifications; tests pass or report PARTIAL/BLOCKED honestly.
Update current-state after material implementation only within declared authority; if a shared update is needed outside scope, request the smallest follow-up.

## Final Report Format

Use every standard field in tasks/README.md: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED.
