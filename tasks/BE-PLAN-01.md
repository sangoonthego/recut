---
task_id: BE-PLAN-01
task_type: BE
owner: BE
feature: Generation backend delivery planning
status: DONE
allowed_paths:
  - tasks/BE-PLAN-01.md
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
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - docs/architecture/**
  - docs/engineering/**
  - docs/product/**
  - docs/implementation/implementation-roadmap.md
  - docs/implementation/ownership.md
  - docs/report/current-state.md
  - tasks/CS-CONTRACT-01.md
  - tasks/CS-AI-01.md
  - package.json
  - package-lock.json
  - compose.yaml
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - docs/index.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - tasks/README.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/product/control-script-contract.md
  - docs/implementation/implementation-roadmap.md
  - docs/engineering/api-contract.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - server/AGENTS.md
  - server/src/AGENTS.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Create a practical overall backend delivery plan for the remaining Generation MVP, with ordered
outputs, dependencies, ownership, validation and exit gates. Planning documentation only.

## Context

Authorized by the user's 2026-10-08 request: "vậy tiếp theo hãy lên plan tổng quát cho BE".
The conversation also explicitly selects separate BE/AI servers for media execution, temporary
media and stopping an in-flight render when its browser session ends. Record those requirements
as inputs to future contract work; do not mutate the current frozen transport or Job lifecycle.
Audited baseline: develop at ff3a94a; initial tracked/non-ignored worktree was clean.

## Audit Before Change

Read the registered SOTs, frozen Control Script handoff, task templates, current-state and roadmap.
Trace implemented Profile/Setup/Angle routes, existing Job dispatch/repositories, Script storage
mapping and AI handoff. Identify verified gaps without reimplementing completed slices.

## Scope

Add the backend planning document and a discoverable registry link. Distinguish implemented work,
frozen contract dependencies, proposed follow-up tasks and future cross-owner integration.
Define observable backend completion gates; do not claim runtime validation from historical reports.

## Out of Scope

Executing proposed tasks; backend/frontend/AI implementation; contract/codegen/schema changes;
new migrations, infrastructure, providers, paid calls or permanent current-state runtime claims.

## Allowed Paths

The three exact frontmatter paths. Future task identifiers in the plan are proposals, not authority
to create READY implementation specifications or mutate their product paths.

## Protected Paths

All runtime, machine contracts, DB design/migrations, canonical architecture/roadmap and living
runtime state remain hard-protected for this planning task.

## Implementation Requirements

Use the canonical roadmap as the implementation order and the frozen Script semantics unchanged.
Include Control Script work packages, existing Job regression, real Angle activation as an independent
track, subsequent contract gates and the confirmed temporary-media/cancellation requirements.
Preserve owner boundaries; document UI integration prerequisites separately from backend completion.

## Stop Conditions

Read-only investigation and planning can resolve missing detail as explicit future decision gates.
Do not invent a frozen API, approved schema migration, provider choice or evidence of live execution.
Routine documentation/checker errors are diagnosed and repaired within this task.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task BE-PLAN-01 --validate
    npm.cmd run task:check -- --task BE-PLAN-01
    git diff --check

Inspect actual changed paths and compare the protected contract/runtime paths with the clean baseline.
No application/DB/browser tests are needed for documentation-only output.

## Acceptance Criteria

- A Vietnamese plan covers Control Script through a controlled creative export package.
- Each stage has dependencies, BE outputs, contract/AI/FE handoffs and observable exit criteria.
- Confirmed session/media requirements and current contract differences are explicit.
- Existing frozen endpoints and Script JSONB mapping remain authoritative.
- The plan is discoverable from docs/index.md; only the three authorized files change.
- Current-state is not promoted or rewritten for a planning-only task.

## Final Report Format

Report task/type/status, exact files, scope/protected/contract violations, actual validation,
remaining dependencies and CURRENT-STATE UPDATED: NO (planning-only).

## Delivery Report

- TASK: BE-PLAN-01; TYPE: BE; STATUS: DONE (planning output only).
- SUMMARY: Vietnamese delivery plan with P0–P6 outputs, dependencies, Script work packages,
  cross-owner gates and the user-confirmed temporary-media/render-cancellation requirements.
- FILES CHANGED: tasks/BE-PLAN-01.md; docs/implementation/backend-plan.md; docs/index.md.
- ALLOWED PATH VIOLATIONS: NONE. Initial worktree was clean; path scope compares HEAD to
  tracked changes and non-ignored untracked files, with exactly these three paths.
- PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.
- VALIDATION: docs:check PASS; task metadata PASS; task path-scope PASS; git diff --check PASS.
  Initial scope invocations failed on sandbox Git ownership; rerun PASS with an exact workspace
  safe.directory supplied only to the check process, without changing global Git configuration.
  Git warned that the sandbox cannot read the user's global ignore file; all expected paths
  were nevertheless enumerated and checked. No runtime/DB/E2E test result is claimed.
- BLOCKERS: NONE for planning. Future feature contract/AI/FE dependencies are recorded in the plan.
- FOLLOW-UP TASKS: JOB-REGRESSION-BE-01 and CS-BE-01 proposed; implementation scope is not activated here.
- CURRENT-STATE UPDATED: NO; no runtime capability was implemented by this task.
