---
task_id: AUTH-PLAN-01
task_type: BE
owner: BE
feature: Register and login gap in backend delivery plan
status: DONE
allowed_paths:
  - tasks/AUTH-PLAN-01.md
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
  - docs/implementation/implementation-roadmap.md
  - docs/implementation/ownership.md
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
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - docs/engineering/tech-stack.md
  - docs/engineering/api-contract.md
  - docs/product/product-scope.md
  - docs/implementation/backend-plan.md
  - docs/implementation/implementation-roadmap.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

Explain current registration/login reality and add a scoped identity workstream to the BE plan.

## Context

Authorized on 2026-10-09 by the user's question "đăng ký đăng nhập đã ổn chưa tại sao tôi không thấy
trong plan". Investigation confirms /auth is visual-only, Fastify maps one development token to a
fixed local owner, and no public register/login operations exist. Tech-stack accepts Supabase Auth,
backend JWT/JWKS verification and users.id = sub before public FE/BE integration. The BE plan's
post-MVP identity placement is stale. Planning only; no security semantics or implementation added.

## Audit Before Change

Read accepted auth choice, public API/ownership, auth UI behavior, current backend token composition,
current-state, backend plan and dirty baseline. Preserve existing unrelated work and snapshot content.

## Scope

Update backend-plan priority and owner-specific follow-up packages for auth contract, BE verification,
FE login/signup and integration. Correct related registry wording. Clarify that CS-BE-01 can be built
with the existing dev identity while public multi-user integration needs real authentication.

## Out of Scope

Auth UI/API/JWT/session implementation, Supabase project setup, new endpoint or provider scopes,
schema/migration changes, deployment, Control Script code and current-state modification.

## Allowed Paths

Three frontmatter paths. Other paths are read-only evidence; future task names confer no authority.

## Protected Paths

Existing public contract, product code, frozen architecture/tech choice, source tests, DB and secrets
are untouched. This plan cannot decide a security-sensitive sign-in method by itself.

## Implementation Requirements

Distinguish simulated UI, dev bearer token, authoritative owner checks and target real auth. Preserve
accepted Supabase Auth/JWT/JWKS/users.id=sub direction. Put auth before public multi-user FE/BE
integration and release, without inventing a dependency for isolated CS-BE-01 implementation.
Do not infer Google/Apple/SSO support from visual buttons. Require separate scoped CONTRACT/BE/FE/
INTEGRATION tasks, testcase-first BE and multi-user security/recovery acceptance.

## Test Contract

N/A: planning documentation only, no executable behavior changed. Future AUTH-BE implementation
must define and run its own source-grounded Test Contract before code.

## Stop Conditions

HARD_STOP for a new auth/security method or machine-contract revision not approved by the user.
Repair routine document/link issues in scope; do not activate future tasks or mutate protected files.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task AUTH-PLAN-01 --validate
    npm.cmd run task:check -- --task AUTH-PLAN-01 --baseline .agent-runs/auth-plan-01/scope-baseline.json
    git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check

## Acceptance Criteria

Plan explicitly covers real registration/login and security ownership, shows current gap and
prerequisite for public integration, preserves existing frozen/public paths and CS scope, and passes
document/metadata/scope checks. No runtime/current-state claim is changed by planning.

## Final Report Format

Standard task report with exact paths, validation, blockers/follow-ups and CURRENT-STATE UPDATED: NO.

## Execution Report — 2026-10-09

- TASK: AUTH-PLAN-01; TYPE: BE; STATUS: DONE (planning only).
- SUMMARY: Confirmed visual-only /auth and fixed dev-token owner identity. Added A0 auth workstream
  with shared CONTRACT, BE JWT verification, FE real signup/login and INTEGRATION ownership proof.
  Corrected auth priority before public multi-user integration while CS-BE-01 remains independent
  in local development. Updated P0 Job status and registry wording to current verified state.
- FILES CHANGED: tasks/AUTH-PLAN-01.md; docs/implementation/backend-plan.md; docs/index.md.
  Pre-existing dirty content in the two docs was retained; task-specific delta is compared below.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
  OUT-OF-SCOPE CHANGES: NONE. No backend, FE, auth credentials, DB or runtime files changed.
- VALIDATION: docs:check PASS; task metadata PASS; reviewed content-baseline task scope PASS;
  git diff --check PASS. Scope checks changed paths, not future security semantics or implementation.
- TEST CONTRACT: N/A, planning-only. BASELINE: .agent-runs/auth-plan-01/scope-baseline.json.
- BLOCKERS: NONE for the plan. FOLLOW-UP TASKS: Review/freeze AUTH-CONTRACT-01, then scope AUTH-BE-01,
  AUTH-FE-01 and AUTH-INTEGRATION-01 with their own acceptance/ownership; no task activated here.
- CURRENT-STATE UPDATED: NO. Authentication implementation reality is unchanged.
