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
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

# Unified task template

DRAFT example only. Copy one role metadata block and common body to tasks/<TASK-ID>.md only after sufficient explicit approval. The checker rejects using this template as an active task. Placeholder metadata never grants authority.

## Objective

Replace with the approved owner objective and unique task ID. This DRAFT template grants no mutation authority.

## Context

Record user authorization, feature slice, reviewed frozen contract commit/revision, affected owners and dependencies. Use existing canonical documents; do not infer readiness from a directory or current-state.

## Audit Before Change

Follow the global AGENTS route and explicitly load the applicable skill/catalog. Inspect actual callers/types/tests and record initial dirty paths before planning. Review the contract and current-state; do not reimplement verified work.

## Scope

Use exactly one role example below; replace example paths with approved intent. Backend testcase-first applies to behavior-changing BE work; docs/planning records N/A with a reason.

## Out of Scope

All adjacent owners/product features, frozen semantics, destructive data and paid/production effects outside explicit authorization. Role-specific restrictions below also apply.

## Allowed Paths

Frontmatter allowed_paths lists primary expected paths. Replace examples with the approved feature scope; record necessary exact support under tasks/README.md and the execution policy. Do not add new product intent.

## Protected Paths

Frontmatter protected_paths defaults to HARD_PROTECTED and wins over expected/support paths. Preserve unrelated edits, secrets, accepted migrations and intentional generated artifacts. Do not silently downgrade protection or product-owner authority.

## Implementation Requirements

Honor approved artifacts, invariants, explicit mapping, safe errors and ownership. Independently repair routine implementation/test/local-tool consequences and document support; do not implement adjacent product layers. Only new semantic/security/destructive authority needs human approval.

## Test Contract

Status: DRAFT. Replace every placeholder before behavioral implementation; this template grants no authority.
Pin approved requirement/feature/frozen-contract references and record the matrix revision or content hash.
Use an inline matrix or link a task-scoped case document. Follow the [testcase SOT](../../docs/quality/qa-strategy.md#backend-testcase-workflow).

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

Replace with observable owner outcomes. Approved contract consumed unchanged except explicitly scoped CONTRACT work; exact permitted delta; no protected modifications; tests pass or report PARTIAL/BLOCKED honestly.
After applicable validation PASS and verified final state, update affected current-state facts as necessary documented support unless hard-protected; do not overwrite unrelated state or mark unverified work DONE.

## Final Report Format

Use every standard field in tasks/README.md: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS and CURRENT-STATE UPDATED.
For behavioral work also report TEST CONTRACT (path/revision), BASELINE, CASE COVERAGE and remaining
NOT_RUN/UNAVAILABLE cases. N/A is valid only for documented non-behavioral work.

## Role examples

| Type | Distinct obligations / limits |
|---|---|
| BE | Test Contract before code; source-grounded Case IDs, pre-change baseline, ownership/idempotency/concurrency/recovery; no FE/AI/shared source invention |
| FE | Public generated DTO only, Query/server vs demo/local, preserve theme, responsive rendered/browser acceptance; no BE/AI implementation |
| AI | Stateless structured IO, trusted provider/model/prompt/config/digest/time/simulation provenance and claim safety; no business persistence or paid calls absent authority |
| CONTRACT | Explicit shared-source compatibility/review/freeze authorization, affected consumers and approved generation/drift; no product implementation |
| INTEGRATION | Explicit declared multi-owner existing-layer wiring and affected integration tests; frozen sources stay read-only |
| GOVERNANCE_POLICY | GOV-only docs/policy/tooling, contract_mutation=false and cross_layer_mutation=false; no business source, DB/schema or provider work |

### CONTRACT

~~~yaml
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
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
~~~

### BE

~~~yaml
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
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
~~~

### FE

~~~yaml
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
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
~~~

### AI

~~~yaml
task_id: TEMPLATE-AI
task_type: AI
owner: AI
feature: replace-with-approved-feature
status: DRAFT
allowed_paths:
  - "ai/capabilities/creative-angle-generation.ts"
  - "ai/evaluation/**"
protected_paths:
  - "src/**"
  - "server/**"
  - "database/**"
  - "contracts/openapi/**"
  - "contracts/schemas/**"
  - "contracts/generated/**"
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/internal-ai.json
~~~

### INTEGRATION

~~~yaml
task_id: TEMPLATE-INTEGRATION
task_type: INTEGRATION
owner: SHARED
feature: replace-with-approved-feature
status: DRAFT
allowed_paths:
  - "src/api/creative-angle-hooks.ts"
  - "server/src/integrations/ai/creative-angle.ts"
  - "tests/e2e/creative-angle.spec.ts"
protected_paths:
  - "contracts/openapi/**"
  - "contracts/schemas/**"
  - "contracts/generated/**"
  - "database/schema/**"
  - "database/migrations/**"
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
~~~

### GOVERNANCE_POLICY

~~~yaml
task_id: TEMPLATE-GOVERNANCE-POLICY
task_type: GOVERNANCE_POLICY
owner: GOV
feature: approved-governance-only
status: DRAFT
allowed_paths:
  - tasks/README.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - database/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts: []
~~~
