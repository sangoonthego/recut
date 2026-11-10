---
task_id: ADMIN-MERGE-DEVELOP-01
task_type: INTEGRATION
owner: SHARED
feature: Merge current develop into feat/admin-p0 while preserving both contract validators
status: ACTIVE
allowed_paths:
  - tasks/ADMIN-MERGE-DEVELOP-01.md
  - contracts/runtime.ts
  - scripts/contracts.mjs
  - package-lock.json
protected_paths:
  - contracts/frozen/**
  - contracts/schemas/**
  - contracts/openapi/**
  - contracts/generated/**
  - database/**
  - .env
  - .env.*
  - CLAUDE.md
  - AGENTS.md
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/api-contract/SKILL.md
  - .agents/skills/testing/SKILL.md
  - contracts/README.md
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
referenced_contracts:
  - contracts/frozen/admin-contract-v1.json
  - contracts/schemas/generation-context-v1.json
---

## Objective

Owner explicitly requested switching to develop, pulling its latest commits, returning to the working branch, merging develop, resolving conflicts, then pushing the updated working branch. Preserve feat/admin-p0, all committed Admin behavior and incoming approved AI work. On 2026-10-31 the owner additionally authorized installing dependencies from the lockfile for verification.

## Audit Before Change

Feature baseline a9423f9; local develop 17802f8 fast-forwarded to origin/develop 26a640e. Only CLAUDE.md was dirty, SHA-256 fcc0d792a2c24ce2ccef4c67c60586bbd7b870957c63ac68443bd7d0fd65f8a7. Preserved in OS TEMP and stash ed3f4d987e7a63ffd4efacffa366c4ed13713e7c. Merge --no-commit identified conflicts only in contracts/runtime.ts and scripts/contracts.mjs. Incoming committed files are integrated by Git, not new hand-authored schema authority. Exact initial refs and hashes are in OS TEMP recut-admin-develop-sync-20261031/baseline.json.

## Context

Admin consumes FROZEN admin-contract-v1-r1. Incoming GenerationContextV1 is governed by FROZEN RECUT-P0-B-GENERATION-CONTEXT; this merge combines registration/tooling without changing either schema or their semantics. Applicable ownership: SHARED runtime/contract tooling, TOOLING lockfile, GOV task record.

## Scope

Resolve validator registration so Foundation, Admin and GenerationContextV1 all remain available. Preserve both validateJsonSchemas calling conventions (Admin schema third argument, standalone schema array third argument). Frozen schemas, digests and generated files are not hand-edited. Repair lockfile packaging only if required to install the already approved locked dependencies; preserve every existing package version/integrity. Keep all other merge output byte-identical to Git's automatic result. Commit the merge and push feat/admin-p0 only, with no force push.

## Out of Scope

New feature behavior, schema evolution, dependency upgrades, DB queries/migrations/workers, live AI, deployment, changing shared develop remotely, modifying or committing CLAUDE.md, fixing historical current-state conflict markers, creating a worktree/source copy.

## Allowed Paths

Frontmatter lists exact manual resolution/support paths. Git integrates the already committed develop tree as the separately reviewed automatic-merge baseline.

## Protected Paths

Frontmatter protection applies to manual changes; incoming committed schema files retain their exact develop bytes. The pre-existing dirty CLAUDE.md is restored without staging.

## Implementation Requirements

This task record is required by AGENTS task authority for manual conflict resolution; no extra plan/report Markdown is created. Existing conflict markers cause syntax/import failures, not behavioral TDD RED. Reuse both branches' validator and contract regression suites; do not weaken their expectations. Retain a separate immutable scope snapshot after automatic merge and before hand edits, binding incoming changes as the reviewed Git baseline. Record all failed and successful validation commands.

## Stop Conditions

Stop for a new product/contract/security decision, accepted migration rewrite, destructive history operation, lost dirty work, or a required dependency upgrade. Diagnose routine merge/build/test problems within approved intent. Never force push or run shared DB mutation-capable processes.

## Validation Commands

Install exactly locked dependencies; run contracts:validate, contracts:check, npm test, typecheck, lint, boundaries:check, docs:check, affected governance/AI/CLI suites and isolated db:test as applicable. Run task:check --validate and --baseline for manual deltas, git diff --check, verify no unmerged index paths, preserve dirty hash, verify develop ancestry and remote HEAD after push.

## Acceptance Criteria

Both contract families pass validation and regression checks. develop 26a640e is an ancestor of the updated feat/admin-p0. Frozen schemas and migration files are unchanged by conflict resolution. CLAUDE.md is restored byte-for-byte and excluded from commits. Normal push of feat/admin-p0 succeeds and remote HEAD matches local.

## Final Report Format

Use tasks/README.md final report fields with conflict paths, merge commit, remote verification, actual test exits/warnings and any deferred checks. No feature acceptance or production readiness is inferred from this synchronization.

## Active teamwork summary

- 2026-10-31: Conflict resolution VERIFIED: Foundation/Admin/GenerationContextV1 share the canonical Ajv base, Admin duplicate-definition checks remain; validateJsonSchemas accepts both original Admin-schema argument and develop standalone-schema array. No schema, generated contract, frozen manifest or migration was manually changed. Independent read-only review found no actionable issues.
- 2026-10-31: Lockfile packaging AUTO_RESOLVE: initial npm ci exit 1 (missing platform optional entries); package-lock-only repair and subsequent npm ci both exit 0. Independently verified all 849 original package objects and top-level metadata unchanged; 142 added entries are optional. No existing version/resolved/integrity changed, no package removed. npm ci installed 823 packages. Node 22.17.1 produces engine warnings for testcontainers >=22.22 and undici >=22.19.0; no Node upgrade performed.
- 2026-10-31: Verification exit 0: npm test 334/334, db:test 130/130 (owned Testcontainers), test:governance 323/323, AI/CLI retry 232/232, test:frontend 288 PASS with 8 pre-existing TODO across 20 files, contracts:validate, contracts:check, typecheck, lint, boundaries:check, docs:check, ai:check, build and task:check --validate. AI/CLI first run exit 1 (231/232) only because sandbox denied junction creation; retry outside sandbox passed unchanged tests. Lint 21 warnings, build warns about chunks over 500 kB; frontend emits existing dialog-description and chart-size warnings.
- 2026-10-31: Scope baseline scope/ADMIN-MERGE-DEVELOP-01/automatic-merge-20261031.json is preserved under stable OS TEMP, captured before manual edits. Scope replay exit 0 for resolution paths. Initial metadata snapshot attempt exit 1 due missing Context section; completed required task sections before successful snapshot, no code edited before it. Scoped diff check passes. Full staged diff check reports three pre-existing incoming blank EOF lines in GOV-P0-D-BOUNDARY-01, RECUT-GOLDEN-V2-ENRICHMENT and RECUT-P0-D-LOCAL-FOUNDATION; retain approved records byte-for-byte. Historical current-state markers predate this merge and are not a new Git conflict.
- 2026-10-31: FILES CHANGED by manual integration: contracts/runtime.ts, scripts/contracts.mjs, package-lock.json, tasks/ADMIN-MERGE-DEVELOP-01.md. Other 57 paths are Git's automatic develop integration, reviewed separately by the baseline. ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT SEMANTIC MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE for manual delta. No DB/shared-dev/provider/deployment operations. CURRENT-STATE UPDATED: YES through the already committed develop update only, no manual feature-readiness promotion. Technical verification complete; commit the prepared merge, restore CLAUDE.md byte-for-byte and normally push only feat/admin-p0 under the owner's explicit authorization. Final chat records the actual merge SHA and remote result; this active record does not fabricate a reviewed DONE lifecycle closure.
- 2026-10-31: ACTIVE from explicit owner Git integration request; develop pull exit 0, merge exit 1 due two content conflicts. Dependency installation approved; npm ci exit 1 because incoming lockfile omits optional platform packages, with Node engine warnings. No dependency version upgrade authorized. Owner dirty work remains preserved and uncommitted.
