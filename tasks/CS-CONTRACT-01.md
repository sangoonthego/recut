---
task_id: CS-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Control Script / Storyboard V1
status: FROZEN
allowed_paths:
  - tasks/CS-CONTRACT-01.md
  - tasks/README.md
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
  - contracts/frozen/control-script-v1.json
  - contracts/fixtures/control-script-v1.json
  - contracts/README.md
  - contracts/openapi/README.md
  - contracts/schemas/README.md
  - docs/product/control-script-contract.md
  - docs/architecture/api-contract-foundation.md
  - docs/engineering/api-contract.md
  - docs/index.md
  - docs/report/current-state.md
  - docs/implementation/slices/README.md
  - scripts/contracts.mjs
  - scripts/check-task-scope.mjs
  - tests/governance/api-contracts.test.mjs
  - tests/governance/task-scope.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - .agent-runs/cs-contract-01/**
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
  - contracts/runtime.ts
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
  - .gitignore
  - scripts/check-boundaries.mjs
  - docs/implementation/ownership.md
  - docs/architecture/app-architecture.md
  - tsconfig*.json
  - '*.tsbuildinfo'
contract_mutation: true
cross_layer_mutation: false
generated_paths:
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/code-organization.md
  - docs/architecture/app-architecture.md
  - docs/architecture/api-contract-foundation.md
  - docs/implementation/ownership.md
  - contracts/AGENTS.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/product/pipeline-contract.md
  - docs/implementation/implementation-roadmap.md
  - docs/engineering/api-contract.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

## Objective

Freeze the smallest Control Script / Storyboard V1 public and internal AI contract for independent
BE/FE/AI implementation, without implementing the feature.

## Context

Explicit human authorization: CS-CONTRACT-01 prompt attached on 2026-10-03, automatically derived
under the execution policy. The prompt authorizes additive Control Script contracts, validation,
generation, review, freeze and handoffs; not business/runtime changes. FOUNDATION-02 is the audited
baseline. Exact frozen semantic digests will be recorded in contracts/frozen/control-script-v1.json.
The original 52 dirty paths and staged compiler-cache deletions are unrelated baseline work;
.agent-runs/cs-contract-01/before-edit-manifest.json records their initial bytes and HEAD.

## Audit Before Change

Read required SOTs, scoped rules and module READMEs. Trace Profile/Setup/Angle confirmation,
jobs, provenance, errors, local Script UI, scripts/script_scenes storage and generated consumers.
Record audit and conceptual design before machine contracts.

## Scope

New public Control Script read/generate/edit/confirm/version contracts; provider-neutral AI
snapshots/output; generic Job artifact linkage; deterministic contract fixtures, compatibility
tests, generated DTOs, docs, local evidence and freeze review.

## Out of Scope

No BE routes/services/repositories/jobs, FE UI/client wiring, AI providers, database schema/migrations,
auth/security changes, production operations, variants/retrieval/intervention/media generation.
No Git commit/push or remote approval claims.

## Allowed Paths

Exact primary expected paths in metadata. Governance support is limited to recognizing FROZEN
only for CONTRACT tasks and regression tests. Contract tooling may distinguish exactly five frozen,
unimplemented operations from 21 implemented operations, with digest-bound explicit inventory;
no blanket route-parity bypass. These are directly required consequences of the requested freeze,
not new policy or relaxed ownership/protection.

## Protected Paths

Metadata protections are HARD_PROTECTED. Preserve original work, including overlapping contract,
documentation, checker and governance-test edits. No changes to existing product implementation.

## Implementation Requirements

Domain design before HTTP; one version resource, one ordered scene structure, draft edits and
copy-on-write approved edits. Reuse generic jobs and errors. Authoritative approved context,
immutable approved content/provenance, stale-context guards, exactly one current control baseline.
No speculative scoring/provider/storage fields. Generate types, never hand-edit.
Document shape validation versus future application-level invariants honestly.

## Stop Conditions

HARD_STOP for breaking existing public semantics, destructive DB, auth/security change, unresolved
new product intent, irreversible external actions or unrelated implementation. Classify/repair
routine contract/docs/tool issues within the execution policy budget.

## Validation Commands

npm run contracts:validate; npm run contracts:generate; npm run contracts:check;
npm run boundaries:check; npm run docs:check; npm run test:governance;
npm run lint; npm run typecheck; npm run test; npm run test:frontend;
npm run ai:check; npm run db:check; npm run build; git diff --check;
npm.cmd run task:check -- --task CS-CONTRACT-01 --validate;
npm.cmd run task:check -- --task CS-CONTRACT-01 --baseline .agent-runs/cs-contract-01/scope-baseline.json.
DB runtime, E2E and visual QA are not required for this non-runtime/non-visual CONTRACT task.

## Acceptance Criteria

Required audit/design/endpoint/review/report artifacts exist. New definitions/operations validate;
generated outputs synchronized; existing operation/schema semantic compatibility tested.
Final review APPROVED, frozen manifest and task FROZEN, applicable validations PASS.
Current-state describes contract-only readiness, not runtime completion. Final chat includes every
frozen endpoint, exact DTO/AI names, lifecycle/errors/compatibility, readiness and required footer.

## Final Report Format

Standard tasks/README fields plus prompt-required report and chat endpoint table.
State current-state update, task-local versus pre-existing changes, actual checks/limitations.
