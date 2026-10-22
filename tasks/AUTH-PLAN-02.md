---
task_id: AUTH-PLAN-02
task_type: BE
owner: BE
feature: A0 authentication delivery planning
status: DONE
allowed_paths:
  - tasks/AUTH-PLAN-02.md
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
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Produce an actionable A0 plan covering contract decisions, BE/FE work, guard tooling,
configuration readiness and multi-user integration acceptance.

## Context

Authorized by the user's 2026-10-09 request, "hãy lên kế hoạch với task A0". Planning only;
new auth/security choices remain proposals until reviewed in AUTH-CONTRACT-01.
AUTH-PLAN-01 remains completed history. This task expands its delivery detail without activating
runtime work or changing the accepted Supabase Auth/JWT/JWKS direction.

## Audit Before Change

Initial checkout is clean at 81a55b4 on feat/backend-foundation-p0. Audit AuthPage, route guard,
API token/proxy, session/cache consumers, Fastify token map, users persistence and the existing
Supabase import guard. Capture a local content baseline before plan edits.

## Scope

Write docs/implementation/auth-plan.md and add discovery links in the backend plan/registry.
Document dependencies, decisions, owner boundaries, candidate paths and acceptance scenarios.

## Out of Scope

Auth implementation, machine-contract changes, live account setup, email sending, provisioning
Supabase resources, shared Neon writes, secret access, package changes, commit and push.

## Allowed Paths

Only the four frontmatter paths. Future path proposals in the plan grant no mutation permission.

## Protected Paths

All listed protected paths remain read-only, including historical contracts and current-state.

## Implementation Requirements

Separate verified code facts from proposals; explain Supabase identity versus Neon business data,
closed auth modes, identity provisioning, cache isolation and frozen-contract compatibility.
Preserve existing plan content and link to the detailed plan instead of duplicating it.

## Test Contract

N/A for documentation-only work. The plan supplies candidate Case IDs; AUTH-BE-01 must pin the
approved contract, map automated assertions and run its baseline before behavioral edits.

## Stop Conditions

Do not select unresolved security policy as approved or activate another owner's implementation.
Unresolved policy does not block completion of this planning deliverable.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task AUTH-PLAN-02 --validate
    npm.cmd run task:check -- --task AUTH-PLAN-02 --baseline .agent-runs/auth-plan-02/scope-baseline.json
    git diff --check

## Acceptance Criteria

The plan defines A0's deliverables, execution order, exact decision gates, owner-specific scope,
source-grounded risks, test strategy and DONE criteria. Links/metadata/scope checks pass.
No runtime/security/DB state is changed or falsely reported as implemented.

## Final Report Format

Standard task fields, exact changed paths, validation, remaining decisions and current-state status.

## Execution Report — 2026-10-09

- TASK: AUTH-PLAN-02; TYPE: BE; STATUS: DONE (planning only).
- SUMMARY: Wrote the A0 delivery plan from current auth/proxy/identity/persistence/cache/guard code.
  It records ten decision gates, four principal owner tasks plus AUTH-GUARD-01 support,
  Supabase identity versus Neon business data, frozen-auth compatibility and 17 test groups.
  Email/password with verification/recovery remains a proposal pending the user's method choice.
- FILES CHANGED: tasks/AUTH-PLAN-02.md; docs/implementation/auth-plan.md;
  docs/implementation/backend-plan.md; docs/index.md.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
  OUT-OF-SCOPE CHANGES: NONE. No runtime, credentials or external service was changed.
- VALIDATION: docs:check PASS; task metadata PASS; reviewed local baseline scope PASS;
  git diff --check PASS. Baseline at .agent-runs/auth-plan-02/scope-baseline.json records the clean
  checkout plus new task spec before plan edits; comparison is path/content evidence only.
  Runtime tests are N/A for this documentation-only change; all proposed auth cases remain NOT_RUN.
- BLOCKERS: NONE for the plan. FOLLOW-UP TASKS: review D1–D10 through AUTH-CONTRACT-01, then scope
  AUTH-GUARD-01, AUTH-BE-01, AUTH-FE-01 and AUTH-INTEGRATION-01. No implementation task activated.
- CURRENT-STATE UPDATED: NO; auth implementation reality is unchanged. Commit/push not performed.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
