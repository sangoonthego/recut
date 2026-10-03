---
task_id: TASK-ARCH01
task_type: INTEGRATION
owner: GOV
feature: architecture-governance
status: BLOCKED
allowed_paths:
  - tasks/TASK-ARCH01.md
  - docs/architecture/code-organization.md
  - docs/architecture/app-architecture.md
  - docs/templates/module-readme.md
  - docs/report/current-state.md
  - AGENTS.md
  - CLAUDE.md
  - src/AGENTS.md
  - server/src/AGENTS.md
  - contracts/AGENTS.md
  - database/AGENTS.md
  - src/README.md
  - server/src/modules/README.md
  - server/src/modules/product-profile/README.md
  - server/src/modules/creative-setup/README.md
  - server/src/modules/creative-angle/README.md
  - scripts/check-boundaries.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - scripts/check-task-scope.mjs
  - tests/governance/task-scope.test.mjs
  - tests/e2e/product-profile.spec.ts
  - tests/e2e/creative-setup.spec.ts
  - tests/e2e/creative-angle.spec.ts
  - tests/e2e/product-flow.ts
  - tests/e2e/README.md
  - .gitignore
  - tsconfig.app.tsbuildinfo
  - tsconfig.node.tsbuildinfo
protected_paths:
  - 'src/**/*.ts'
  - 'src/**/*.tsx'
  - 'src/**/*.css'
  - 'server/**/*.ts'
  - ai/**
  - public/**
  - database/schema/**
  - database/migrations/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - contracts/runtime.ts
  - tests/frontend/**
  - tests/database/**
  - tests/fixtures/**
  - tests/*.test.ts
  - package.json
  - package-lock.json
  - compose.yaml
  - '*.config.*'
  - tsconfig*.json
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
compiler_cache_untrack_paths:
  - tsconfig.app.tsbuildinfo
  - tsconfig.node.tsbuildinfo
required_reading:
  - AGENTS.md
  - docs/architecture/app-architecture.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - src/AGENTS.md
  - server/AGENTS.md
  - database/AGENTS.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

# TASK-ARCH01 — ReCut Code Organization & Architecture Governance

## Status

APPROVED by the human TASK AUTHORIZATION + CONTINUE TASK-ARCH01 attachment on 2026-10-02.
Execution status is tracked in frontmatter; approval is not inferred from passing checks.

### Authorized follow-up TASK-ARCH01.1

The human Architecture Governance Unblock attachment authorizes adapting E2E to the approved
five-step Product UX and untracking audited generated TypeScript compiler caches. The human
subsequently explicitly approved a narrow scope-checker change and regression tests for cache
index removal. This follow-up uses the existing TASK-ARCH01 machine ID, not a new task type.
Business sources, routing and API/DB contracts remain protected. Current-state may be updated
only after every required gate passes; otherwise status remains BLOCKED.

Fresh follow-up verdict: BLOCKED. The stale Product/Profile E2E assumptions and compiler-cache
scope failure are resolved. Final E2E exits 1 (3 passed, 1 failed): the routed Angle workspace
overflows at 375px in both themes, and a real project's continuation renders the local DEMO
Script page rather than the approved unavailable boundary. Trace shows no Angle confirmation
POST. Backend Angle generation/regeneration/ONE confirmation/reload passes separately. These
protected FE integration/routing defects require a new explicitly approved FE task; do not
weaken the tests or change business behavior here. See the ignored follow-up report for evidence.

## Type

ARCHITECTURE_GOVERNANCE. The existing machine task taxonomy represents this explicitly
multi-owner governance wiring as INTEGRATION/GOV. Cross-layer permission covers only the
listed scoped instruction/README documents and the explicit follow-up E2E/governance guards,
not product code. No new task enum or blanket checker exemption is introduced. The narrow
cache index-removal policy is described above. Machine business contracts remain read-only.

## Objective

Formalize code ownership, placement and dependency direction; strengthen executable guards
without changing business behavior. The previously supplied TASK-ARCH01 master prompt and
its explicit authorization define the approved scope.

## Context

Product/Profile, Setup, Angle, persistent jobs, ownership and error hardening must remain intact.
Existing source placement is retained. Initial checkout is clean at
`5c314e297b30f2fef2756e8d60e1d411617bb205`; compare the full task delta to that reviewed base.
Protected contract baseline is that commit, not a new freeze approval.

## Audit Before Change

Read the canonical reading order and scoped rules; inspect real directories, imports, README
files, aliases, configs, contracts, DB and test tooling. Record VERIFIED/TARGET/LEGACY_PLACEMENT/
TODO MIGRATE honestly in ignored `.agent-runs/architecture/01-audit.md` and `02-plan.md`.

## Scope

Architecture SOT, instruction links, module README clarification/template, AST boundary guard,
negative architecture tests and truthful post-validation current-state reporting only.

Follow-up scope: replace stale Product Profile page waits with proof that the UI creates,
persists and confirms the internal Profile before Creative Setup; preserve Setup/Angle and
reload assertions. Do not remove backend assertions to conceal a real integration defect.
The two exact compiler-cache paths are authorized for Git index removal only, preserving
ignored local files. They are not permission to hand-edit compiler output. The checker must
verify staged removal, absence from the index, an ignore rule and a retained regular local
file, and still reject protected paths, cache edits and other generated output.

## Architecture Decision

Business rules point inward. Technology plugs in from the outside. Features own their code.

## Current vs Target Architecture

Current flat frontend and backend modules/workflows/integrations/shared are VERIFIED placements,
not already migrated. Describe target paths and specific legacy mappings separately.

## Frontend Target Architecture

Feature-first / Feature-Sliced-lite: app composition; features with model/api/queries/ui/pages
and intentional index; neutral shared utilities; infrastructure browser adapters. Pure
domain/application layers are optional for complex features, not mandatory React ceremony.

## Backend Target Architecture

Modular Monolith + Clean/Hexagonal: module domain, application/use-cases and ports,
inbound/http and outbound persistence/AI/external adapters; generic infrastructure;
small neutral shared kernel. Do not create empty future modules.

## Dependency Direction

Domain has no framework/transport/generated DTO dependencies. Application depends on domain
and local ports, not concrete adapters. Outer adapters map representations. FE consumes only
public APIs; Query owns server state and Zustand remains local/demo.

## Allowed Paths

Exactly the narrow frontmatter list. Ignored `.agent-runs/architecture/` holds the six requested
reports, baseline evidence and test-only runtime configuration; it is not product source.

## Conditionally Allowed Paths

The human authorized small index/import moves and validation config changes conditionally.
This run elects NONE: they are unnecessary for governance. Package/config files stay protected.
Any future need requires a reviewed scope revision rather than a silent expansion.

## Protected Paths

All listed business sources, UI/routes, schemas, migrations, generated contracts, runtime configs,
providers and business tests outside the exact authorized E2E paths. No API/DB semantics, jobs,
auth, recovery or UX change. Compiler caches have only the audited index-removal permission.

## Out of Scope

Business features, Control Script/Storyboard, retrieval/DNA/priors/interventions/variants,
real Angle provider, Python ML, generation/render/export, queues, auth redesign or mass moves.

## Database Policy

No table/schema/migration changes. Accepted migration history is immutable. STOP if governance
appears to require a migration; report the dependency instead.

## Contract Policy

Public OpenAPI and internal AI schemas retain their existing semantics and generated outputs.
Document sources/mapping and keep drift checks. STOP on any need for actual schema mutation.

## Migration Strategy

New-code-first + gradual migration when materially touched under its own approved task.
No blanket legacy allowlist, automatic barrels or folder migration in this task.

## Required Governance Files

Code-organization SOT; root AGENTS/CLAUDE links; FE/BE/contracts/database scoped instructions;
module README template and only the significant existing module READMEs named above.

## Boundary Enforcement Requirements

Preserve existing FE/BE/AI guards. Use TypeScript AST and resolved local import targets;
enforce canonical pure layers, adapters, neutral shared and public module surfaces.
Legacy paths retain current checks and documented future placements, not false purity claims.
Negative tests include domain/Fastify, application/Drizzle, FE/server and bypass cases.

## Implementation Requirements

Audit → plan → governance → boundary enforcement → validate → review → report. Reuse existing
Node/TypeScript tooling without dependencies or business refactors. Produce requested six
ignored architecture reports. Do not implement adjacent phases.

## Validation Commands

Actual commands: contracts:validate, contracts:check, boundaries:check, docs:check, lint,
typecheck, test:governance, test, test:frontend, ai:check, db:check, db:test, build, test:e2e;
task:check against the reviewed base and git diff --check. Only exit 0 counts as PASS.

## Validation Requirements

Run DB/Testcontainers and E2E when environment is available, with isolated test state/ports.
Report environment failures exactly; do not fix unrelated business code to get green gates.

## Acceptance Criteria

Practical target/current distinction, placement matrix, import/shared/public API/test rules,
future Python port boundary, representative executable negative tests, no business delta,
all applicable gates passing and final architecture review approved. Only then update
current-state with Architecture Governance DONE, leaving unrelated statuses unchanged.

## Stop Conditions

STOP on unapproved paths, protected code/contract/schema changes, authority conflicts,
business refactors, unsupported boundaries or scope expansion. Do not weaken guards or
rebaseline away concurrent changes. Report owner and smallest follow-up.

## Final Report Format

Use the standard task report fields and `.agent-runs/architecture/06-final-report.md` with
the master prompt's 19 sections. State current-state update explicitly. Final verdict:
`ARCHITECTURE_GOVERNANCE_STATUS = DONE|NOT_DONE`.
Record follow-up root causes, changes, fresh validation, business behavior and verdict in
`.agent-runs/architecture/07-unblock-report.md`. Preserve the original baseline; use the
before-follow-up content manifest bound to this human-approved scope revision, plus a full
comparison to the original reviewed Git base, without hiding any pre-existing changes.
