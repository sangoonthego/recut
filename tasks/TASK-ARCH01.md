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
  - contracts/README.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/backend/SKILL.md
  - database/README.md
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
TODO MIGRATE honestly in the single Active teamwork summary, not separate audit/plan files.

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

Exactly the narrow frontmatter list. The single task summary replaces the historical six requested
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

Architecture/placement SOT; root AGENTS/CLAUDE routing; applicable role skills and DB safety;
module catalog template and the significant module entries now consolidated into the architecture SOT.

## Boundary Enforcement Requirements

Preserve existing FE/BE/AI guards. Use TypeScript AST and resolved local import targets;
enforce canonical pure layers, adapters, neutral shared and public module surfaces.
Legacy paths retain current checks and documented future placements, not false purity claims.
Negative tests include domain/Fastify, application/Drizzle, FE/server and bypass cases.

## Implementation Requirements

Audit → plan → governance → boundary enforcement → validate → review → report. Reuse existing
Node/TypeScript tooling without dependencies or business refactors. Preserve the originally requested nineteen report fields in the single Active teamwork summary; no ignored report family. Do not implement adjacent phases.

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

Use the standard task report fields in the single Active teamwork summary with
the master prompt's 19 sections. State current-state update explicitly. Final verdict:
`ARCHITECTURE_GOVERNANCE_STATUS = DONE|NOT_DONE`.
Record follow-up root causes, changes, fresh validation, business behavior and verdict in
the same Active teamwork summary. Preserve the original baseline; use the
before-follow-up content manifest bound to this human-approved scope revision, plus a full
comparison to the original reviewed Git base, without hiding any pre-existing changes.

## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/TASK-ARCH01.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: BLOCKED: historical acceptance 3 passed/1 failed with 375px overflow/demo Script transition and no routed POST Angle confirmation. No business/UI fixes authorized by documentation migration. Preserve original cache/unblock authority and E2E obligations.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/TASK-ARCH01.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.

### Preserved unblock evidence

Source: original .agent-runs/architecture/07-unblock-report.md, SHA-256 d8124b7d543de9d863bc8c6d801bb0cde0061b38c24dba30a31453e5974208f3. Historical follow-up adapted tests to approved five-step UX and safely untracked compiler caches. Original baseline/scope failed on cache; approved follow-up scope passed (27 reviewed-base paths, 11 closure deltas) with no business changes. Final browser result was 3 passed/1 failed, both-theme inner width 395 > 365 and real Script route showing demo; extracted confirm count 0. DB 16/16 and static/unit/frontend gates passed historically, not in this migration. User services/credentials remained untouched; isolated Testcontainers stopped. Original 17 dirty paths/baselines and original HEAD authority were not rewritten. FE follow-up must reconcile approved four-card presentation with frozen three backend candidates, reconnect current project confirmation and unavailable-stage boundary, then fix mobile overflow and rerun E2E. This summary preserves the blocker; no new FE authority or task DONE claim.

Documentation migration protection transfer: retired exact protected paths remain historical guards and their consolidated destinations are additionally HARD_PROTECTED (whole-file, conservatively). No allowed product path was widened; a shared destination conflict requires separately reviewed scope, not a bypass. Original authority hashes are retained and direct old-baseline comparison must reject these explicit reading/protection revisions.
