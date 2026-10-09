---
task_id: JOB-REGRESSION-PLAN-01
task_type: BE
owner: BE
feature: P0 Job regression implementation handoff
status: DONE
allowed_paths:
  - tasks/JOB-REGRESSION-PLAN-01.md
  - tasks/JOB-REGRESSION-BE-01.md
  - docs/quality/job-regression-test-contract.md
  - docs/implementation/job-regression-be-plan.md
  - docs/implementation/backend-plan.md
  - docs/index.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - database/**
  - contracts/**
  - tests/**
  - scripts/**
  - public/**
  - .agents/**
  - AGENTS.md
  - docs/architecture/**
  - docs/engineering/**
  - docs/implementation/ownership.md
  - docs/implementation/implementation-roadmap.md
  - docs/report/current-state.md
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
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
  - tasks/README.md
  - tasks/_templates/BE-task.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/quality/backend-test-contract.md
  - docs/engineering/api-contract.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - docs/implementation/backend-plan.md
  - server/AGENTS.md
  - server/src/AGENTS.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

## Objective

Prepare a precise agent handoff for P0 JOB-REGRESSION-BE-01: testcase agreement, expected paths,
minimal repair sequence, isolated DB proof and acceptance/report gates. Planning only.

## Context

Authorized on 2026-10-08 by "vậy hãy lên kế hoạch cụ thể để agent code giúp tôi", following
the user's discussion of the Profile failed-retryable cancellation bug and testcase-first rule.
The known reproduction is mapper/HTTP injection with fake data (500 after CANCELLED with stale
error); live PostgreSQL baseline for this specific future task has not run.
All existing plan/migration/governance changes are unrelated baseline work and must be preserved.

## Audit Before Change

Read the current frozen Job/Error shapes, cancel/requeue/claim/complete mapping, actual routing,
existing Testcontainers tests, QA rules and ownership. Identify exactly what can change and what
must stay unchanged. Capture a content baseline before handoff edits.

## Scope

Create the implementation task as DRAFT, a fully specified scenario matrix and an agent execution
plan/prompt. Link the P0 handoff from the general plan and registry. Do not start implementation.

## Out of Scope

Writing/executing Job regression code/tests, repairing runtime, shared Neon operations, contract
changes, migrations, Control Script, provider/queue/auth/UI changes and activation of the DRAFT.

## Allowed Paths

Only the six frontmatter paths. The future BE task's runtime paths are not permissions for this planning task.

## Protected Paths

Runtime, test implementations, machine contracts, DB/credentials and current-state are read-only.
No product runtime completion can be recorded by a planning document.

## Implementation Requirements

Specify literal expected outcomes from existing contracts, Case IDs, fixtures and proposed test
mapping. Separate a ready scenario definition from NOT_WRITTEN/NOT_RUN automated evidence.
Preserve cancellation/retry eligibility, success result, failed error and current API validation.
Use isolated Testcontainers instead of DATABASE_URL, which currently references shared Neon.
Include authoritative-state guarding at cancel mutation without distributed-worker redesign.

## Test Contract

N/A for this task: documentation-only planning, no behavior changes. The future task has its own
Test Contract and must write/run automated tests before product edits.

## Stop Conditions

Repair routine document/metadata issues. Do not activate or implement another task, invent
wire behavior, mutate protected sources or claim a future RED/GREEN/DB result.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task JOB-REGRESSION-PLAN-01 --validate
    npm.cmd run task:check -- --task JOB-REGRESSION-PLAN-01 --baseline .agent-runs/job-regression-plan-01/scope-baseline.json
    git diff --check

Parse the future DRAFT metadata and verify scenario IDs/references without activating it.

## Acceptance Criteria

- A DRAFT implementation spec contains exact scope, protections, acceptance and validation.
- Test matrix covers cancel/read/replay/ownership and state-field regressions, with explicit DB effects.
- Concrete steps and copyable agent assignment explain test-before-code and isolated fixture use.
- No runtime/test/contract/DB mutation; no future implementation authority silently activated.
- Documents/metadata/scope/whitespace checks PASS; previous unrelated content preserved.

## Final Report Format

Use standard task report; CURRENT-STATE UPDATED: NO (planning only). Future P0 remains DRAFT.

## Execution Report

- TASK: JOB-REGRESSION-PLAN-01; TYPE: BE; STATUS: DONE (planning only).
- SUMMARY: Prepared DRAFT P0 implementation spec, v1 testcase matrix and execution/agent prompt;
  linked from BE general plan and documentation registry. No runtime authority activated.
- FILES CHANGED: tasks/JOB-REGRESSION-PLAN-01.md; tasks/JOB-REGRESSION-BE-01.md;
  docs/quality/job-regression-test-contract.md; docs/implementation/job-regression-be-plan.md;
  docs/implementation/backend-plan.md; docs/index.md. Parent task was created before baseline;
  final report/status changed afterward. Other pre-existing dirty work preserved.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
  CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.
- VALIDATION: docs:check PASS; parent task metadata PASS; future DRAFT parse/reference checks PASS;
  matrix IDs JR-TC-001..015 unique/ordered PASS; reviewed content-baseline task scope PASS;
  git diff --check PASS. Scope compares this task's content delta, not all historical dirty work,
  and cannot prove future runtime correctness or testcase execution order.
- BASELINE: .agent-runs/job-regression-plan-01/scope-baseline.json. TEST CONTRACT: N/A for
  documentation-only task. Future matrix READY; automation NOT_WRITTEN; baseline/final NOT_RUN.
- BLOCKERS: NONE for planning. FOLLOW-UP TASKS: Explicitly assign JOB-REGRESSION-BE-01 to activate
  its DRAFT, write/run tests first, implement and verify on isolated PostgreSQL.
- CURRENT-STATE UPDATED: NO; planning does not change verified runtime state.
