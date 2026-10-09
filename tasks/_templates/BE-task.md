---
task_id: TEMPLATE-BE
task_type: BE
owner: BE
feature: replace-with-approved-feature
status: DRAFT
allowed_paths:
  - "server/src/workflows/creative-angle/**"
  - "tests/creative-angle.test.ts"
protected_paths:
  - "src/**"
  - "ai/**"
  - "contracts/openapi/**"
  - "contracts/schemas/**"
  - "contracts/generated/**"
  - "database/schema/**"
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/quality/backend-test-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

Replace with the approved BE objective and unique task ID. This DRAFT template grants no mutation authority.

## Context

Record user authorization, feature slice, reviewed frozen contract commit/revision, affected owners and dependencies. Use existing canonical documents; do not infer readiness from a directory or current-state.

## Audit Before Change

Follow AGENTS reading order/scoped rules. Inspect actual callers/types/tests and record initial dirty paths before planning. Review the contract and current-state; do not reimplement verified work.

## Scope

Backend application/domain/repository implementation against the approved contract; narrow example paths to the real feature.

## Out of Scope

Frontend integration/UI, AI/model work, contract/source redesign, persistence schema invention or unrelated migrations.

## Allowed Paths

Frontmatter allowed_paths lists primary expected paths. Replace examples with the approved feature scope; record necessary exact support under tasks/README.md and the execution policy. Do not add new product intent.

## Protected Paths

Frontmatter protected_paths defaults to HARD_PROTECTED and wins over expected/support paths. Preserve unrelated edits, secrets, accepted migrations and intentional generated artifacts. Do not silently downgrade protection or product-owner authority.

## Implementation Requirements

Honor approved artifacts, invariants, explicit mapping, safe errors and ownership. Independently repair routine implementation/test/local-tool consequences and document support; do not implement adjacent product layers. Only new semantic/security/destructive authority needs human approval.

## Test Contract

Status: DRAFT. Replace every placeholder before behavioral implementation; this template grants no authority.
Pin approved requirement/feature/frozen-contract references and record the matrix revision or content hash.
Use an inline matrix or link a task-scoped case document. Follow the [testcase SOT](../../docs/quality/backend-test-contract.md).

| Case ID | Source / acceptance criterion | Given / fixture | When | Then: public/domain result + DB effects | Test file/title + level | Baseline |
|---|---|---|---|---|---|---|
| TASK-TC-001 | Approved source section | Isolated valid context | Command/operation | Exact response/state; persisted changes and forbidden changes | Actual case-ID test + unit/HTTP/DB | NOT_RUN |
| TASK-TC-002 | Approved failure/invariant | Invalid/conflicting context | Command/operation | Exact rejection; safe errors; no partial writes | Actual case-ID negative test | NOT_RUN |

Cover relevant happy path, invalid inputs, ownership, prerequisites, revision/stale context,
replay/conflicts, transaction/concurrency and Job retry/cancel/recovery. Mark genuinely irrelevant
dimensions N/A with rationale, not fabricated scenarios. Author/reuse tests and execute the baseline
before product code. Record meaningful RED or existing-behavior GREEN; setup failures are UNAVAILABLE.
Do not weaken assertions/change fixtures to make incorrect behavior pass. Final evidence maps every
required Case ID to PASS/FAIL/NOT_RUN/UNAVAILABLE and its actual command/result.

## Stop Conditions

Classify surprises AUTO_RESOLVE / SELF_EXPAND_WITHIN_TASK / HARD_STOP under the execution SOT. Missing physical spec, unpredicted support or routine red validation is not automatically BLOCKED; diagnose/repair/revalidate within the three-cycle budget.
HARD_STOP for unauthorized hard protection, breaking contracts, destructive data/history, auth/security/secrets, production/billing/irreversible effects or new product/architecture decisions. Use the actionable blocked-report format with affected owners; do not weaken meaningful tests or cross another product layer.

## Validation Commands

npm run typecheck; npm run test; npm run db:test; npm run boundaries:check; npm run docs:check; npm run task:check -- --task TASK-ID; git diff --check.
Select actual affected gates after audit; classify/repair routine failures and revalidate. Report unavailable environment verification as PARTIAL unless an actual HARD_STOP decision remains; never claim unrun gates PASS or fix unrelated features.

## Acceptance Criteria

Replace with observable BE outcomes. Approved contract consumed unchanged except explicitly scoped CONTRACT work; exact permitted delta; no protected modifications; tests pass or report PARTIAL/BLOCKED honestly.
After applicable validation PASS and verified final state, update affected current-state facts as necessary documented support unless hard-protected; do not overwrite unrelated state or mark unverified work DONE.

## Final Report Format

Use every standard field in tasks/README.md: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED.
For behavioral work also report TEST CONTRACT (path/revision), BASELINE, CASE COVERAGE and remaining
NOT_RUN/UNAVAILABLE cases. N/A is valid only for documented non-behavioral work.
