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
  - docs/quality/qa-strategy.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - tasks/JOB-REGRESSION-BE-01.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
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
    npm.cmd run task:check -- --task JOB-REGRESSION-PLAN-02 --baseline .recut-data/governance/job-regression-plan-02/scope-baseline.json
    git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check

Parse DRAFT metadata/required references and verify additive case IDs without activation.

## Acceptance Criteria

Detailed handoff covers each reviewed gap, expected scope, ordered steps and final proof. Future
task remains DRAFT, baseline NOT_RUN, protected/original evidence unchanged. Doc/metadata/scope
and whitespace validation PASS; report exact planning delta and current-state not updated.

## Final Report Format

Standard task report; planning DONE and future runtime DRAFT distinguished. CURRENT-STATE UPDATED: NO.


## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/JOB-REGRESSION-PLAN-02.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: PARTIAL original planning/handoff retained historically; BE-02 later closed acceptance. QA job-remediation-cases preserves oracle/concurrency/evidence requirements. Original run directory was missing before migration.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/JOB-REGRESSION-PLAN-02.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.

Documentation migration protection transfer: retired exact protected paths remain historical guards and their consolidated destinations are additionally HARD_PROTECTED (whole-file, conservatively). No allowed product path was widened; a shared destination conflict requires separately reviewed scope, not a bypass. Original authority hashes are retained and direct old-baseline comparison must reject these explicit reading/protection revisions.
