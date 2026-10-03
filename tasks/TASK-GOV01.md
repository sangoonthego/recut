---
task_id: TASK-GOV01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: autonomous-agent-execution
status: DONE
allowed_paths:
  - tasks/TASK-GOV01.md
  - tasks/README.md
  - tasks/_templates/CONTRACT-task.md
  - tasks/_templates/BE-task.md
  - tasks/_templates/FE-task.md
  - tasks/_templates/AI-task.md
  - tasks/_templates/INTEGRATION-task.md
  - AGENTS.md
  - CLAUDE.md
  - src/AGENTS.md
  - server/AGENTS.md
  - server/src/AGENTS.md
  - contracts/AGENTS.md
  - database/AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - docs/engineering/development-conventions.md
  - docs/index.md
  - docs/report/current-state.md
  - scripts/check-task-scope.mjs
  - tests/governance/task-scope.test.mjs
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
  - tests/e2e/**
  - tests/frontend/**
  - tests/database/**
  - tests/fixtures/**
  - tests/*.test.ts
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
  - '*.config.*'
  - tsconfig*.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - tasks/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

# TASK-GOV01 — Autonomous Agent Execution Governance

## Objective

Enable end-to-end execution inside approved intent, without routine approval pauses; retain
hard safety/product boundaries. Human authorization: TASK-GOV01 attachment on 2026-10-02.
This concise specification is automatically derived from that explicit approved prompt.

## Context

Governance-only revision, not architecture reopening. Keep FE Feature-first/FSL-lite, BE
Modular Monolith + Clean/Hexagonal and new-code-first gradual adoption. The initial checkout
has 27 pre-existing changed paths at `5c314e297b30f2fef2756e8d60e1d411617bb205`.
Ignored governance evidence records the before-edit manifest; preserve ARCH01 work and findings.

## Audit Before Change

Read root/scoped rules, ownership, contract registry, task lifecycle, code organization,
current-state, QA and actual checker/tests. Audit unconditional missing-spec/path/test STOP rules.

## Scope

Canonical execution SOT, adapters/scoped guidance, task metadata/templates, narrow scope-tool
supporting-change evidence and negative regression tests. Ignored `.agent-runs/governance/`
holds audit, plan, change summary, validation, final review and final report.

## Out of Scope

ALL business source/flow/provider/job/auth/API/schema changes, ARCH01 business follow-up,
Control Script, retrieval, variants, deployment, dependency upgrades and commit/push.

## Allowed Paths

Frontmatter lists primary expected paths. Necessary governance support follows the execution
policy; record exact path, necessity, preserved intent and validation before editing.

## Protected Paths

Frontmatter `protected_paths` are HARD_PROTECTED. No business source, machine contract, migration,
secret or production configuration mutation. A supporting-change record never overrides them.

## Implementation Requirements

Classify unexpected issues AUTO_RESOLVE / SELF_EXPAND_WITHIN_TASK / HARD_STOP. Create sufficiently
explicit missing task specs automatically. Permit documented support, finite three-cycle repair,
approved stale-test alignment and safe generated hygiene. Preserve task/layer/contract protections,
baseline integrity and initial dirty files. Do not build a product-intent inference engine.

## Stop Conditions

Only defined HARD_STOP decisions need human authority. Ordinary doc/tool/test failures are repaired
and revalidated. Do not broaden product scope or resume any earlier feature task after completion.

## Validation Commands

`npm run docs:check`, `npm run boundaries:check`, `npm run lint`, `npm run typecheck`,
`npm run test`, `npm run test:governance`, `npm run contracts:validate`, `npm run contracts:check`,
`npm run task:check -- --task TASK-GOV01 --validate`, reviewed local baseline scope check,
`git diff --check` and `git diff --cached --check`.
No business E2E/DB/visual rerun: no runtime/UI/persistence changed; QA change-type rules apply.

## Acceptance Criteria

One linked SOT; root/Claude/scoped/template guidance consistent; seven requested decision examples;
supporting paths actionable without weakening hard boundaries; governance regressions and all
applicable gates pass; zero business changes; current-state governance updated only after PASS.

## Final Report Format

Standard fields in tasks/README.md plus the requested governance final report in
`.agent-runs/governance/06-final-report.md`; finish with
`AGENT_AUTONOMY_GOVERNANCE_STATUS = DONE|NOT_DONE` and stop.
