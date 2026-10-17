---
task_id: AUTH-BE-PLAN-01
task_type: BE
owner: BE
feature: A0 backend scope and JWT logout decision
status: DONE
allowed_paths:
  - tasks/AUTH-BE-PLAN-01.md
  - docs/implementation/auth-be-plan.md
  - docs/implementation/auth-plan.md
  - docs/implementation/backend-plan.md
  - docs/index.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - tests/**
  - database/**
  - contracts/**
  - scripts/**
  - .agents/**
  - AGENTS.md
  - docs/architecture/**
  - docs/engineering/**
  - docs/report/current-state.md
  - .env*
  - package.json
  - package-lock.json
  - compose.yaml
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/engineering/tech-stack.md
  - tasks/AUTH-PLAN-02.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Correct the A0 planning handoff for a backend owner and explain the JWT logout policy choices.

## Context

The user's 2026-10-09 correction says their work is backend and asks why the A0 plan details FE
forms. They also ask whether issuing or sending a new invalid/expired JWT at logout revokes an
earlier token. This task records that authorization for a narrow planning correction.

## Audit Before Change

Preserve the earlier cross-owner A0 guide and task report. Read current auth composition, Job
ownership and public security contract; inspect the present dirty-worktree baseline before edits.

## Scope

Create a BE-only A0 work plan with contract dependencies, JWT verification, provisioning,
authorization, logout choices, BE testcase gates and exact handoffs. Make it the primary link
from the backend plan/registry. Label the existing cross-owner plan as context.

## Out of Scope

FE forms or session implementation, BE runtime code, new auth endpoints, frozen-contract edits,
DB migrations, credentials, live service setup, commit and push.

## Allowed Paths

Five primary paths are declared in frontmatter. No product implementation scope is granted.

## Protected Paths

All protected paths remain read-only, including runtime, existing machine contracts and state.

## Implementation Requirements

Distinguish a malformed replacement JWT from revocation of a previously issued token. Record
offline-expiry and immediate-revocation alternatives as policy decisions, with a recommendation
that remains provisional until AUTH-CONTRACT-01. Preserve the cross-owner guide for handoff only.

## Test Contract

N/A: planning/documentation only. Future AUTH-BE-01 must pin approved behavior, Case-ID tests and
a pre-change baseline before modifying runtime code.

## Stop Conditions

Do not treat any logout security policy as approved, invent a BE endpoint or edit FE implementation.
Unresolved policy does not block an accurate planning deliverable.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task AUTH-BE-PLAN-01 --validate
    npm.cmd run task:check -- --task AUTH-BE-PLAN-01 --baseline .agent-runs/auth-be-plan-01/scope-baseline.json
    git diff --check

## Acceptance Criteria

The main A0 link for the backend owner points to a BE-only plan; FE appears as a short dependency
handoff. The plan answers why a new bad JWT does not revoke an old valid one, outlines available
policies and tests, and distinguishes proposals from approved security rules. Checks pass.

## Final Report Format

Use the standard task report, exact changed paths, validation, remaining policy decision and
current-state update status.

## Execution Report — 2026-10-09

- TASK: AUTH-BE-PLAN-01; TYPE: BE; STATUS: DONE (planning correction).
- SUMMARY: Created a BE-only A0 plan and made it the primary backend-plan/registry link. The prior
  cross-owner guide remains as a labeled handoff. Explained why a replacement invalid JWT cannot
  revoke an earlier valid JWT. The user chose logout that blocks refresh and accepts the old
  access JWT until a short expiry; AUTH-CONTRACT-01 still must define the exact TTL.
- FILES CHANGED: tasks/AUTH-BE-PLAN-01.md; docs/implementation/auth-be-plan.md;
  docs/implementation/auth-plan.md; docs/implementation/backend-plan.md; docs/index.md.
  The earlier AUTH-PLAN-02 task report and initial dirty work were preserved.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
  OUT-OF-SCOPE CHANGES: NONE. No runtime code, FE forms, auth config, DB, secrets or external service
  changed.
- VALIDATION: docs:check PASS; task metadata PASS; reviewed local baseline scope PASS;
  git diff --check PASS. The baseline `.agent-runs/auth-be-plan-01/scope-baseline.json` captured
  the pre-existing four A0 planning paths and this new task record. Scope check is path/content
  evidence only; auth behavior remains unimplemented. Runtime tests N/A for documentation-only work.
- BLOCKERS: NONE for plan correction. FOLLOW-UP TASKS: AUTH-CONTRACT-01 must freeze exact TTL,
  signup/session/provisioning/error policy, then AUTH-BE-01 maps Case IDs to automated tests and
  runs pre-code baseline. A0 FE/integration remains separate owner work.
- CURRENT-STATE UPDATED: NO; auth implementation reality is unchanged. Commit/push not performed.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
