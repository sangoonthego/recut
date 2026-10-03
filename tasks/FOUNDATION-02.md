---
task_id: FOUNDATION-02
task_type: CONTRACT
owner: SHARED
feature: api-data-contract-foundation
status: DONE
allowed_paths:
  - tasks/FOUNDATION-02.md
  - docs/architecture/api-contract-foundation.md
  - docs/engineering/api-contract.md
  - docs/engineering/tech-stack.md
  - docs/index.md
  - docs/report/current-state.md
  - contracts/README.md
  - contracts/openapi/README.md
  - contracts/schemas/README.md
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/runtime.ts
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
  - scripts/contracts.mjs
  - tests/governance/api-contracts.test.mjs
  - .agent-runs/foundation-02/**
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - public/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/database/**
  - tests/fixtures/**
  - tests/*.test.ts
  - scripts/check-task-scope.mjs
  - scripts/check-boundaries.mjs
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .gitignore
  - .env
  - .env.*
  - compose.yaml
  - '*.config.*'
  - tsconfig*.json
  - '*.tsbuildinfo'
contract_mutation: true
cross_layer_mutation: false
generated_paths:
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - contracts/AGENTS.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/engineering/api-contract.md
  - docs/engineering/tech-stack.md
  - docs/engineering/development-conventions.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

# FOUNDATION-02 — Existing API Audit + API/Data Contract Foundation

## Objective

Inventory all actual public routes and establish one verified transport/application/domain/DB/AI
boundary foundation. Explicit approval: human FOUNDATION-02 attachment, 2026-10-03. Automatically
derived specification under the current execution policy; no feature implementation authority.

## Context

FOUNDATION-01 and agent governance are DONE. Existing Product/Profile, Setup and Angle contracts
are protected established baselines, not greenfield design or invented historical freeze approval.
Initial HEAD: `5c314e297b30f2fef2756e8d60e1d411617bb205`; 42 dirty paths preserved in the
immutable `.agent-runs/foundation-02/before-edit-manifest.json`. Pin machine inputs by manifest
hashes. Registry and new foundation have distinct authority: lifecycle vs audited boundary guidance.

## Audit Before Change

Read root/scoped rules and relevant READMEs before source inspection. Trace Fastify registration,
OpenAPI/schema/generation/runtime validators, generated clients, query/forms/view models, application
and repositories, DB mapping, AI capability validation, errors/jobs/idempotency and actual tests.
Produce `01-api-audit.md` and `02-plan.md` before implementation beyond this task specification.

## Scope

Canonical API foundation document, registry/convention links, verified route/error/job/type mapping
inventories, accurate legacy/TODO records and narrow existing contract-tool/drift regressions.
Machine contract policy is NON_BREAKING_ONLY: correct proven stale descriptions/consistent schemas
only with runtime evidence, regeneration and affected-consumer tests. Prefer no wire changes.
`contract_mutation: true` permits this explicit conditional policy, never arbitrary schema redesign.

## Out of Scope

No new features/endpoints, Control Script/Storyboard, retrieval, Variants/video generation, provider
behavior, performance/research fields, production ingestion, auth changes, DB/migrations, dependencies,
frameworks, API renames, repository-wide mapper migration, external paid calls or commit/push.

## Allowed Paths

Frontmatter is primary expected scope. Necessary neutral support follows recorded support policy.
Generated outputs are regenerated only after an approved source edit, never manually patched.

## Protected Paths

Hard-protected paths above remain read-only. The human prompt conditionally permits low-risk
FE/BE alignment, but none is presently necessary/selected; this task does not authorize product
implementation or mass-refactoring. If evidence requires a new cross-owner implementation decision,
document the smallest follow-up rather than widening scope. Auth/security semantics, secrets,
production effects and all accepted migrations remain HARD_PROTECTED.

## Implementation Requirements

Audit first; classify SOURCE/GENERATED/RUNTIME_VALIDATION/DOCUMENTATION/LEGACY/DUPLICATE_RISK.
Inventory each endpoint method/path/module/auth/params/body/results/errors/async/idempotency,
client/consumer/use-case/DB/tests/SOT. Distinguish VERIFIED, INFERRED, LEGACY_PLACEMENT and TODO.
Use existing tools and exact schemas. No invented fields, enums, retry semantics or future routes.
Document compatibility/versioning/nullability/IDs/time and future module checklists, not new APIs.
Retain original dirty work and detect subsequent protected re-edits with an original-entry manifest.
Create the six requested audit/plan/summary/validation/review/final artifacts under local evidence.

## Stop Conditions

HARD_STOP for breaking wire/auth/security/identity/error meaning, destructive DB/history changes,
secrets/production/billing/external effects or new product/architecture intent. Classify routine
tool/test/doc failures and repair within the finite budget. Never weaken tests/contracts to pass.

## Validation Commands

Discover and run contracts:validate, contracts:check, boundaries:check, docs:check,
test:governance, lint, typecheck, test, test:frontend, db:check, build and git diff --check.
Run ai:check for internal capability verification. Reviewed baseline task:check and metadata validation.
DB runtime tests required only if backend mapping/persistence changes; E2E required if public behavior,
generated clients, FE integration or routing changes. For docs/tooling-only work record skips honestly.

## Acceptance Criteria

Source-backed complete inventory, distinct layer authorities and explicit mapping/legacy records;
real errors/jobs/retry/idempotency; single source per public/internal transport; generated drift and
negative guards proven; no DB/schema/business/breaking behavior change; applicable checks/build/scope
PASS; final review APPROVED before updating current-state in place. No adjacent implementation.

## Final Report Format

Standard task report plus requested sections in `.agent-runs/foundation-02/06-final-report.md`.
Report exact local files, validation exits/warnings/skips, scope mode/limits and compatibility.
Finish with FOUNDATION_02_STATUS, PUBLIC_API_BREAKING_CHANGE, DATABASE_SCHEMA_CHANGED and
BUSINESS_BEHAVIOR_CHANGED; stop after this task.
