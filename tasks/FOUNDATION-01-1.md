---
task_id: FOUNDATION-01-1
task_type: GOVERNANCE_POLICY
owner: GOV
feature: foundation-scope-reconciliation
status: DONE
allowed_paths:
  - tasks/FOUNDATION-01-1.md
  - tasks/FOUNDATION-01.md
  - docs/report/current-state.md
  - .agent-runs/foundation-01/**
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - public/**
  - contracts/**
  - scripts/**
  - tests/**
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - tasks/_templates/**
  - package.json
  - package-lock.json
  - .gitignore
  - .env
  - .env.*
  - compose.yaml
  - '*.config.*'
  - tsconfig*.json
  - '*.tsbuildinfo'
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - tasks/FOUNDATION-01.md
  - docs/quality/qa-strategy.md
  - docs/engineering/tech-stack.md
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
  - scripts/check-task-scope.mjs
referenced_contracts: []
---

# FOUNDATION-01.1 — Scope Isolation Reconciliation

## Objective

Close FOUNDATION-01 verification using an evidence-backed isolated manifest; do not reimplement
governance or change business behavior. Explicit human authorization: FOUNDATION-01.1 attachment,
2026-10-02. The checker-compatible ID FOUNDATION-01-1 aliases the human label FOUNDATION-01.1;
no checker syntax change is authorized or necessary.

## Context

FOUNDATION-01 is implemented but scope-blocked. Its original manifest and reports are immutable.
HEAD is `5c314e297b30f2fef2756e8d60e1d411617bb205`, with 40 pre-existing dirty paths;
the before-edit inventory and staged deletion evidence are saved under `.agent-runs/foundation-01/`.
Later UI, architecture and TASK-GOV01 work is separate, including overlaps in governance files.

## Audit Before Change

Read the required sources, original reports/manifest, actual checker and related task manifests.
Review original-to-current hashes and Git provenance; classify ownership by the original report's
exact 19 files, never by broad task globs or commit titles alone.

## Scope

Verification-only governance follow-up: derive this specification, preserve original evidence,
document foreign changes, produce a reconciled manifest through the existing baseline mechanism,
run all applicable FOUNDATION-01 gates and update task/current-state only after they pass.

## Out of Scope

No product/source/tool/test/config/contract changes, index mutation, reset, scope-check bypass,
FOUNDATION-02 implementation, ARCH01 product fixes, provider calls, Script, retrieval or variants.

## Allowed Paths

Only the exact task/state files and ignored local evidence listed in frontmatter. New report:
`.agent-runs/foundation-01/03-scope-reconciliation.md`. Original reports/manifest remain immutable.

## Protected Paths

Frontmatter protection is HARD_PROTECTED. Original FOUNDATION-01 protections and authority are
unchanged; this follow-up cannot absorb foreign work or widen the original task's paths.

## Implementation Requirements

Keep an immutable mini-task before-edit inventory. In a separate reviewed baseline, retain the
original pre-edit hashes/presence of all 19 FOUNDATION-01-owned paths; freeze reviewed foreign
paths at this mini-task's initial state and list their historical deltas explicitly. Account for
this new follow-up specification separately, not as original FOUNDATION-01 implementation.
Bind reviewed current HEAD/ownership; preserve original task authority. Retain all original
evidence and full historical delta ledger. Prove a later protected-source re-edit still fails
using an in-memory negative probe. Verify preservation and mini-task scope independently.
This is local path-scope evidence, not full-tree cleanliness, historical line attribution or CI.

## Stop Conditions

Apply current execution-policy classifications. HARD_STOP if destructive recovery, protected
source modification, frozen-contract changes or new product intent would be necessary. Do not
weaken checker guards to close verification. Report genuine unresolved failures honestly.

## Validation Commands

`npm run test:governance`, `npm run boundaries:check`, `npm run docs:check`,
`npm run contracts:validate`, `npm run contracts:check`, `npm run lint`, `npm run typecheck`,
`npm run test`, `git diff --check`, `git diff --cached --check`, metadata validation and original
FOUNDATION-01/reconciliation-task scope checks against their reviewed local manifests.
DB/E2E are explicitly not required by FOUNDATION-01 for governance-only work; do not claim reruns.

## Acceptance Criteria

All applicable gates pass; original 19 paths remain visible to the scope check; foreign changes
are preserved without FOUNDATION ownership; original evidence/task authority remain unchanged;
zero protected-source/business changes; update FOUNDATION-01 and current-state to DONE/PASS only
after validation. FOUNDATION-02 remains proposed only.

## Final Report Format

Standard task report plus requested sections in `03-scope-reconciliation.md`. On success finish
with FOUNDATION_01_STATUS = DONE, FOUNDATION_01_VERIFICATION = PASS and
BUSINESS_BEHAVIOR_CHANGED = NO. Stop after this follow-up.
