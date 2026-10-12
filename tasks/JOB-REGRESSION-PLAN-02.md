---
task_id: JOB-REGRESSION-PLAN-02
task_type: BE
owner: BE
feature: Job regression remediation planning after independent review
status: PARTIAL
allowed_paths:
  - tasks/JOB-REGRESSION-PLAN-02.md
  - tasks/JOB-REGRESSION-BE-02.md
  - docs/quality/job-regression-remediation-test-contract.md
  - docs/implementation/job-regression-remediation-plan.md
  - docs/implementation/job-regression-be-plan.md
  - docs/implementation/backend-plan.md
  - docs/index.md
protected_paths:
  - server/**
  - tests/**
  - src/**
  - ai/**
  - database/**
  - contracts/**
  - scripts/**
  - .agents/**
  - AGENTS.md
  - tasks/JOB-REGRESSION-BE-01.md
  - tasks/JOB-REGRESSION-PLAN-01.md
  - docs/quality/job-regression-test-contract.md
  - docs/report/current-state.md
  - docs/architecture/**
  - docs/engineering/**
  - docs/implementation/ownership.md
  - docs/implementation/implementation-roadmap.md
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
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - tasks/JOB-REGRESSION-BE-01.md
  - docs/engineering/api-contract.md
  - docs/quality/backend-test-contract.md
  - docs/quality/job-regression-test-contract.md
  - docs/report/current-state.md
  - docs/implementation/job-regression-be-plan.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

## Objective

Prepare a precise follow-up handoff for unfinished Job verification and the existing retry/cancel race.
Planning only; preserve original task/matrix/report and current implementation.

## Context

Authorized 2026-10-08 by "bạn hãy lên kế hoạch chi tiết", following read-only review confirming
the three test gaps and simulating stale retry overwriting CANCELLED as QUEUED. Latest review ran
57/57 root tests with isolated workspace TEMP and host loopback access; PostgreSQL remained unavailable.
This evidence does not prove DB persistence/locking. All pre-existing dirty work is baseline.

## Audit Before Change

Read governance/ownership/frozen Job contract and existing task/matrix. Review actual retry/cancel/
claim and tests from the preceding audit; distinguish observed runs, simulated defect and proposed
DB barrier protocols. Capture a new content baseline before document changes.

## Scope

Create a DRAFT BE-02 task, additive testcase agreement and detailed plan/prompt. Correct stale
DRAFT pointers in the old execution plan/general plan/registry without rewriting historical evidence.

## Out of Scope

Runtime/test implementation, task activation, original matrix mutation, shared Neon/Docker mutation,
contract/schema/migration changes, Control Script and changes to verified current-state.

## Allowed Paths

Only seven frontmatter paths; future task paths grant no implementation authority here.

## Protected Paths

Original BE-01 evidence and v1 acceptance matrix remain intact. Runtime/tests/contracts/DB/secrets
and current-state are read-only. No permanent runtime DONE claims from planning.

## Implementation Requirements

Specify test-first baseline, per-case isolation, positive cancel evidence, deterministic real-DB
barriers and atomic retry eligibility. Keep existing API/state/replay/budget semantics. Record
PostgreSQL UNAVAILABLE honestly; root suite PASS is not DB proof. Use isolated Testcontainers only.

## Test Contract

N/A: documentation-only planning. Future task references both original v1 cases and additive
remediation cases with independent baseline/final evidence; no retroactive RED claims.

## Stop Conditions

Resolve routine documentation issues. Do not implement/activate BE-02 or modify protected files,
invent product semantics or claim proposed concurrency tests have run.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task JOB-REGRESSION-PLAN-02 --validate
    npm.cmd run task:check -- --task JOB-REGRESSION-PLAN-02 --baseline .agent-runs/job-regression-plan-02/scope-baseline.json
    git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check

Parse DRAFT metadata/required references and verify additive case IDs without activation.

## Acceptance Criteria

Detailed handoff covers each reviewed gap, expected scope, ordered steps and final proof. Future
task remains DRAFT, baseline NOT_RUN, protected/original evidence unchanged. Doc/metadata/scope
and whitespace validation PASS; report exact planning delta and current-state not updated.

## Final Report Format

Standard task report; planning DONE and future runtime DRAFT distinguished. CURRENT-STATE UPDATED: NO.

## Execution Report

- TASK: JOB-REGRESSION-PLAN-02; TYPE: BE; STATUS: PARTIAL (planning outputs complete;
  repository-wide documentation gate fails on pre-existing protected artifacts).
- SUMMARY: Prepared BE-02 DRAFT, original-plus-additive acceptance, observed-lock race protocols,
  test-first sequence, minimum retry repair and copyable agent assignment. Corrected stale plan links.
- FILES CHANGED: tasks/JOB-REGRESSION-PLAN-02.md; tasks/JOB-REGRESSION-BE-02.md;
  docs/quality/job-regression-remediation-test-contract.md;
  docs/implementation/job-regression-remediation-plan.md;
  docs/implementation/job-regression-be-plan.md; docs/implementation/backend-plan.md; docs/index.md.
  Parent spec was created before snapshot; report/status changed afterward. All prior dirty work preserved.
- ALLOWED PATH VIOLATIONS: NONE; PROTECTED PATH MODIFICATIONS: NONE;
  CONTRACT MODIFICATIONS: NONE; OUT-OF-SCOPE CHANGES: NONE.
- VALIDATION: task metadata PASS; future DRAFT/reference parsing PASS; ten unique ordered JRR IDs PASS;
  task-local Markdown links PASS; content-baseline scope PASS; git diff --check PASS.
  npm.cmd run docs:check FAIL: eleven links in two pre-existing .agents/teamwork files, outside scope.
  No runtime/tests/DB checks run for this planning task; earlier review evidence is explicitly historical.
- TEST CONTRACT: N/A for docs-only task. New cases scenario READY, new automation NOT_WRITTEN,
  baseline/final NOT_RUN. BE-01 historical evidence and original matrix unchanged.
- BLOCKERS: Full docs gate requires separate authorized GOV link repair for
  .agents/teamwork/ORIGINAL_REQUEST.md and .agents/teamwork/tester_verify_1/skills/testing/SKILL.md.
- FOLLOW-UP TASKS: Narrow GOV documentation-link repair; explicitly assign BE-02 to activate and
  execute testcase-first isolated PostgreSQL remediation. Neither follow-up was activated here.
- CURRENT-STATE UPDATED: NO (planning only). Scope uses reviewed local content baseline and proves
  path delta only, not semantic correctness or future tests-before-code execution order.
