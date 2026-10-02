---
task_id: TEMPLATE-CONTRACT
task_type: CONTRACT
owner: SHARED
feature: replace-with-approved-feature
status: DRAFT
allowed_paths:
  - "contracts/openapi/public.json"
  - "contracts/schemas/foundation.json"
protected_paths:
  - "src/**"
  - "server/**"
  - "ai/**"
  - "database/migrations/**"
  - "contracts/generated/**"
contract_mutation: true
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

Replace with the approved CONTRACT objective and unique task ID. This DRAFT template grants no mutation authority.

## Context

Record user authorization, feature slice, reviewed frozen contract commit/revision, affected owners and dependencies. Use existing canonical documents; do not infer readiness from a directory or current-state.

## Audit Before Change

Follow AGENTS reading order/scoped rules. Inspect actual callers/types/tests and record initial dirty paths before planning. Review the contract and current-state; do not reimplement verified work.

## Scope

Shared contract source evolution only; no product implementation. Pin the approved predecessor, review compatibility and record affected-owner sign-off/freeze.

## Out of Scope

Unrelated endpoint design, product implementation, migration execution, manual generated edits. Add generated_paths and exact allowed output paths only when regeneration is authorized.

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

npm run contracts:validate; npm run contracts:check; npm run typecheck; npm run boundaries:check; npm run docs:check; npm run task:check -- --task TASK-ID; git diff --check.
Select actual affected gates after audit; record runtime/environment blockers, never fix unrelated failures.

## Acceptance Criteria

Replace with observable CONTRACT outcomes. Approved contract consumed unchanged except explicitly scoped CONTRACT work; exact permitted delta; no protected modifications; tests pass or report PARTIAL/BLOCKED honestly.
Update current-state after material implementation only within declared authority; if a shared update is needed outside scope, request the smallest follow-up.

## Final Report Format

Use every standard field in tasks/README.md: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED.
