---
task_id: FOUNDATION-01
task_type: CONTRACT
owner: GOV
feature: repository-agent-governance
status: DONE
allowed_paths:
  - AGENTS.md
  - CLAUDE.md
  - docs/index.md
  - docs/architecture/app-architecture.md
  - docs/engineering/development-conventions.md
  - docs/implementation/ownership.md
  - docs/implementation/slices/README.md
  - contracts/README.md
  - tasks/**
  - scripts/check-task-scope.mjs
  - tests/governance/**
  - package.json
  - docs/report/current-state.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - public/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - contracts/runtime.ts
  - tests/frontend/**
  - tests/e2e/**
  - tests/database/**
  - tests/fixtures/**
  - tests/*.test.ts
  - package-lock.json
  - compose.yaml
  - '*.config.*'
  - tsconfig*.json
  - '*.tsbuildinfo'
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
required_reading:
  - AGENTS.md
  - docs/architecture/app-architecture.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/index.md
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
referenced_contracts: []
---

## Objective

Establish lightweight strict governance for three developers/agents, not a product feature.
This explicit human-requested foundation is typed CONTRACT for shared governance only;
`contract_mutation: false` forbids any actual endpoint/schema change.

## Context

User-authorized FOUNDATION-01 request. Existing architecture/contract registry and scoped AGENTS
remain canonical. Prior dirty UX/README/visual changes are preserved and excluded using the
before-edit content manifest, not reset/stash. No historical contract freeze sign-off is invented.

Verification closed by FOUNDATION-01.1 (`tasks/FOUNDATION-01-1.md`) on 2026-10-02 using the
reviewed isolated manifest and applicable gates; evidence is in
`.agent-runs/foundation-01/03-scope-reconciliation.md`. Original scope authority is unchanged.

## Audit Before Change

Read root/scoped instructions, docs/state/implementation, actual module paths, package/scripts,
task/prompt directories, existing CI/CODEOWNERS and actual boundary imports. Audit/plan evidence
is in `.agent-runs/foundation-01/01-audit-plan.md`.

## Scope

Global rules/thin Claude pointer, ownership, contract lifecycle, slices/tasks/templates, small
scope checker/tests and two isolated npm script entries. Current-state governance snapshot only.

## Out of Scope

All product behavior, endpoint schemas/semantics, DB/AI/frontend/backend implementation, dependency
upgrades, runtime config, Control Script/Storyboard, FOUNDATION-02, GitHub owner invention and CI rollout.

## Allowed Paths

Exactly the frontmatter list. `.agent-runs/foundation-01/` contains ignored audit/baseline/report
evidence only, not implementation; scope checks do not inventory ignored outputs.

## Protected Paths

Exactly the frontmatter list; all existing feature code/tests and machine contracts are read-only.

## Implementation Requirements

Reuse existing architecture/registry rather than duplicate numbered trees. Encode five task types,
task-first authority, STOP rules, frozen boundaries, explicit path scope and truthful final reporting.
Use existing Node/YAML tooling without adding dependencies. Preserve approved product invariants.

## Stop Conditions

STOP on required work outside allowed paths, protected changes, another product layer, unsupported
frozen contract, breaking semantics, architecture violation, conflicting SOTs or scope expansion.
Report blocker, affected owners and smallest follow-up; do not implement the blocked change.

## Validation Commands

`npm run test:governance`, `npm run task:check -- --task FOUNDATION-01 --baseline <reviewed-manifest>`,
docs/boundaries/contracts validate+check/lint/typecheck/unit checks, `git diff --check`.
Product runtime E2E/DB gates are not required for governance-only mutations; do not claim reruns.

## Acceptance Criteria

One canonical reading order; thin adapter; real path ownership; explicit architecture boundaries;
five templates with scope/STOP/reporting; practical negative-tested checker; no product or machine
contract delta against the initial manifest; all relevant gates pass.

## Final Report Format

Use the standard fields in tasks/README.md plus requested audit, canonical structure, reading order,
ownership matrix, exact changes/validation/scope review. Only propose FOUNDATION-02 next.
