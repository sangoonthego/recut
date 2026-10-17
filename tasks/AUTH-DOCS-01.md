---
task_id: AUTH-DOCS-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: A0 detailed backend plan and documentation routing
status: DONE
allowed_paths:
  - tasks/AUTH-DOCS-01.md
  - AGENTS.md
  - docs/index.md
  - docs/implementation/auth-be-plan.md
  - docs/implementation/auth-plan.md
  - docs/implementation/backend-plan.md
  - docs/implementation/slices/README.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - tests/**
  - database/**
  - contracts/**
  - scripts/**
  - .agents/**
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
  - server/README.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Complete the detailed A0 backend plan, record selected trade-offs in their existing sources,
and give agents task-based documentation routes without bypassing required reading.

## Context

The user's 2026-10-09 request explicitly authorizes updating necessary direction/decision docs
and documentation guidance. Their earlier explicit choice accepts an old access JWT until a
short expiry while logout blocks refresh. No exact TTL or sign-in method was approved.
Reuse existing plans and registry; this task is documentation/governance only.

## Audit Before Change

HEAD is 81a55b4 on feat/backend-foundation-p0. Six planning paths are already dirty/untracked:
backend-plan, docs/index, auth-plan, auth-be-plan and AUTH-PLAN-02/AUTH-BE-PLAN-01 task records.
Preserve those prior edits and reports; capture a new content baseline before this task's edits.
Auth runtime remains a dev-token map; the public security digest is still frozen.

## Scope

Expand the existing BE plan with ordered work packages, decision status, candidate files, tests,
failure/activation gates and handoffs. Link accepted logout direction from tech-stack, reconcile
planning focus in current-state, and add reading routes to docs/index with a root AGENTS pointer.

## Out of Scope

Runtime, FE forms, auth/DB/environment configuration, credentials, contract freeze, schema,
test implementation, production/external actions, package updates, commit and push.

## Allowed Paths

The nine exact paths above are authorized by this documentation request. Earlier task records
are historical and unchanged. New product policies cannot be approved by editing a plan.

## Protected Paths

All listed protected paths are HARD_PROTECTED for this task. Reading is allowed.

## Implementation Requirements

Keep the BE plan primary and FE as handoff. Distinguish accepted tech choices, human-selected
logout semantics, proposed values and unresolved contract decisions. A proposed 15-minute TTL
is not an approved setting. Reuse AGENTS authority order; the navigation guide must not exempt
task/scoped rules or required contract reading. No new runtime completion claims.

## Test Contract

N/A: docs only. Candidate auth case mapping remains NOT_WRITTEN/NOT_RUN until an authorized
AUTH-BE-01 implements tests and records a real pre-code baseline.

## Stop Conditions

New security/contract decisions or product mutations remain outside this task. Unresolved TTL,
sign-in and provisioning choices are recorded for review, not treated as blockers to this plan.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task AUTH-DOCS-01 --validate
    npm.cmd run task:check -- --task AUTH-DOCS-01 --baseline .agent-runs/auth-docs-01/scope-baseline.json
    git diff --check

## Acceptance Criteria

One primary BE plan shows detailed execution, decision ownership/status and meaningful validation;
entrypoints point to it. Existing tech-stack records the chosen logout trade-off. The registry
routes common tasks to relevant sections without inventing another authority hierarchy. The
living snapshot accurately distinguishes A0 planning from unimplemented auth runtime. Checks PASS.

## Final Report Format

Standard task report with exact local paths, scope mode/limits, checks, decision follow-ups and
current-state update status. No full runtime suite is needed for documentation-only work.

## Execution Report — 2026-10-09

- TASK: AUTH-DOCS-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE (documentation only).
- SUMMARY: Expanded the existing primary BE plan with a decision/trade-off register, B0–B6,
  candidate test mapping, failure/activation gates and handoffs. Recorded the selected logout
  direction in tech-stack §13; numeric 15-minute TTL and local logout remain proposals. Added
  task-based reading routes/bounded lookup to docs/index and one root AGENTS pointer, preserving
  required reading/authority. Aligned A0 planning focus across entrypoints and current-state.
- FILES CHANGED (task-local): tasks/AUTH-DOCS-01.md; AGENTS.md; docs/index.md;
  docs/implementation/auth-be-plan.md; docs/implementation/auth-plan.md;
  docs/implementation/backend-plan.md; docs/implementation/slices/README.md;
  docs/engineering/tech-stack.md; docs/report/current-state.md.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
  OUT-OF-SCOPE CHANGES: NONE task-local. Six prior planning paths and earlier task records were
  preserved; no runtime/configuration/provider/DB mutation.
- VALIDATION: docs:check PASS; task metadata PASS; reviewed baseline scope PASS; git diff --check
  PASS. Reading-route target headings reviewed separately because the existing link checker only
  verifies target files. Runtime/auth tests N/A; proposed auth cases remain NOT_WRITTEN/NOT_RUN.
- SCOPE MODE/LIMITS: reviewed local `.agent-runs/auth-docs-01/scope-baseline.json`, captured before
  edits and bound to HEAD/task/ownership; compares task-local path/content deltas, including edits
  to already-dirty plan files. It does not prove semantic correctness or ignored/external changes.
- BLOCKERS: NONE for this documentation request. FOLLOW-UP TASKS: AUTH-CONTRACT-01 resolves exact
  TTL/tolerance, logout scope, sign-in/provisioning/errors and frozen-auth compatibility; then
  authorized AUTH-BE-01 prepares its own Test Contract and baseline. No runtime task activated.
- CURRENT-STATE UPDATED: YES, planning focus and selected-policy pointers only; auth runtime
  remains unimplemented. No commit or push performed.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
