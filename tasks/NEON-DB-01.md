---
task_id: NEON-DB-01
task_type: INTEGRATION
owner: SHARED
feature: Neon shared development Database V1 bootstrap
status: DONE
allowed_paths:
  - tasks/NEON-DB-01.md
  - .agent-runs/neon-db-01/**
  - database/README.md
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/schema/**
  - database/migrations/**
  - database/AGENTS.md
  - tests/**
  - scripts/**
  - package.json
  - package-lock.json
  - compose.yaml
  - drizzle.config.ts
  - tsconfig*.json
  - .env
  - .env.example
  - .env.local-postgres.neon-dev-01.backup
  - .neon
  - .gitignore
  - tasks/NEON-DEV-01.md
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .github/**
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/architecture/api-contract-foundation.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - server/AGENTS.md
  - server/src/AGENTS.md
  - database/AGENTS.md
  - database/README.md
  - database/schema/recut-db-v1.dbml
  - database/migrations/meta/_journal.json
  - drizzle.config.ts
  - server/src/shared/database/config.ts
  - server/src/shared/database/client.ts
  - server/src/shared/database/migrate.ts
  - docs/product/pipeline-contract.md
  - docs/engineering/tech-stack.md
  - docs/engineering/api-contract.md
  - docs/quality/qa-strategy.md
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
  - tasks/NEON-DEV-01.md
referenced_contracts:
  - database/schema/recut-db-v1.dbml
  - database/schema/recut-db-v1.sql
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

## Objective

Initialize the verified empty Neon shared-dev database using the six accepted Database V1 migrations,
then independently verify schema, ledger, vector and unchanged backend/Drizzle read-only integration.
Stop after bootstrap; no feature work, provider activation or deployment.

## Context

Explicit human NEON-DB-01 attachment on 2026-10-08 authorizes controlled initialization exclusively
in project tiny-pond-22967474, branch shared-dev, ID br-sweet-boat-b3p9u3p9. This includes existing
migrations and vector installation (owned by accepted migration 0003_004_pattern_reasoning).
After auto-review rejected the first execution before it ran (prior connection-only authority),
the human directly confirmed: "Xác nhận cho phép bootstrap shared-dev" in response to the exact
six-migration/vector/project/branch approval question. No workaround or database write before that
confirmation; it clarifies the same task's external mutation authority without changing its scope.
Protected source/schema/contracts stay unchanged: this is deployment of existing approved schema,
not a new schema version. Production br-plain-sea-b3v2uva4 stays read-only metadata inspection only.

Initial HEAD: 04dbf67836129ed1a00976d6d804ceea5d9ec78f. Five existing NEON-DEV-01 dirty paths are
preserved: .env.example, .gitignore, development-conventions, current-state and NEON-DEV-01 spec.
Initial status/hashes captured before deriving this spec; immutable checker baseline captured before
implementation, containing those five paths plus this authorized spec. Later doc edits are isolated
against initial content. Existing ignored credentials/context/backup remain byte-identical.

## Audit Before Change

Read required rules and exact migration SQL/journal; trace config/pool/migrator and backend startup.
Audit tests/scripts before any execution. Obtain authoritative project/branch/endpoint/database/role
metadata and reconcile the active pooled URL plus direct migration URL privately. Never infer identity
from filenames, hostname heuristics alone or database name. Review transaction and recovery behavior.

## Scope

Task/docs and ignored evidence/tools only. Explicit external mutation authority is restricted to
empty shared-dev initialization through migrateDatabase and its accepted six SQL files; install no
unrelated extension. A CLI PostgreSQL-only pull into an ignored owner-restricted temporary file may
provide the direct connection; use only a migration-process override and delete credentials afterward.
Keep ordinary pooled .env and original local backup unchanged; never print URLs/passwords/tokens.

## Out of Scope

No production SQL/writes/default changes, reset/drop data, schema push/copy, manual ledger repair,
new/historical migration edits, business/API/AI/UI code changes, paid providers/services, auth/security
changes, app deployment, background workers or mutation-capable shared-DB tests. No commits/pushes.

## Allowed Paths

Exact metadata paths are primary changes. Ignored tools/reports are local operational evidence, not
new application abstractions. Cross-layer flag covers explicit accepted DB/bootstrap and documentation
only. Path scope cannot attest ignored/external effects: manually verify identity, hashes and secrets.

## Protected Paths

All runtime, contracts, schema/history, security/config, dependencies and tests remain unchanged.
Prior NEON-DEV-01 implementation is preserved except updated operating/current-state documentation.
No arbitrary global installation or new Neon service; reuse installed authenticated CLI 8.0.12.

## Implementation Requirements

Create 01-audit through 07-final-report in .agent-runs/neon-db-01. Preflight report must exist before
any database write. Verify empty user schemas/tables, no ledger/data, vector availability, versions,
target endpoint mapping, no competing migration session and unchanged accepted checksums/order.
Use direct verified TLS connection for migration, unchanged repository mechanism and transaction
semantics. Verify the target again immediately before applying; never blind-retry after failure.
Afterward compare actual tables/columns/types/defaults/nullability/PK/FK/uniques/checks/indexes/enums
against approved physical evidence; six ledger hashes/timestamps/order, exactly 23 business tables.
Use typed Drizzle read-only transaction and focused repository reads, not mutating main startup.

## Stop Conditions

HARD_STOP on wrong/unknown project, branch, endpoint/database/role; unexpected schemas/user tables,
pre-existing/partial/conflicting migration ledger; destructive/unapproved SQL; material design/history
drift; vector permission/version incompatibility requiring protected change; competing migration;
production/security/paid-service changes. Inspect safely and report exact evidence; no reset/force PASS.

## Validation Commands

Secret-safe CLI identity and Neon catalog/read-only repository validation; checksums/backup/ACL/ignore
and tracked/staged-secret checks. npm.cmd run contracts:check; boundaries:check; docs:check; db:check;
lint; typecheck; test:governance; test; build. npm.cmd run task:check -- --task NEON-DB-01 --validate;
--baseline .agent-runs/neon-db-01/scope-baseline.json; git diff --check. db:test only after independently
verified isolated Testcontainers target and available Docker; never run ordinary E2E on shared-dev.

## Acceptance Criteria

Authoritative exclusive target verified, preflight PASS, six accepted migrations/ledger applied,
23 tables and relational/column/index/extension verification PASS, read-only backend/Drizzle smoke
PASS, protected source and production unchanged, local .env/backup recoverable/private, required
validation exits 0. Update current-state only after full review/validation. No production readiness claim.

## Final Report Format

Required user table (project/branch/preflight/version/vector/ledger/tables/constraints/Drizzle/backend
smoke/production/local/secrets/scope), exact task-local vs prior files, sanitized external changes,
actual validation and standard task fields. End NEON_DB_01_STATUS, NEON_SHARED_DEV_DB_READY,
PRODUCTION_BRANCH_CHANGED, DATABASE_SCHEMA_SOURCE_CHANGED and BUSINESS_BEHAVIOR_CHANGED.

## Verified Completion

2026-10-08: preflight and unchanged six-migration bootstrap passed on the exclusive authorized target.
Independent expanded catalog verification and unchanged read-only Drizzle/repository/Fastify smoke
passed: 23 tables/275 columns/23 PKs/52 FKs/9 uniques/46 checks/18 explicit (50 total) indexes;
vector 0.8.6; six exact ledger hashes/order; no business rows or PUBLIC grants. No production SQL,
source schema/migration/contract/runtime changes, permanent env override or persistent credentials.
Original local config/backup preserved and recoverable. Required static/governance/unit/build gates
passed; optional isolated db:test unavailable (Docker engine pipe absent), ordinary shared E2E not run.
Owner review approved closure; current-state updated only after verified acceptance. Reports/evidence
under .agent-runs/neon-db-01; scope comparison excludes ignored/external effects, separately reviewed.
