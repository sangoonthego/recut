---
task_id: NEON-DEV-01
task_type: INTEGRATION
owner: SHARED
feature: Neon shared development PostgreSQL connection setup
status: DONE
allowed_paths:
  - tasks/NEON-DEV-01.md
  - .gitignore
  - .env
  - .env.example
  - .env.neon-dev-01.pull
  - .env.local-postgres.neon-dev-01.backup
  - .neon
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
  - .agent-runs/neon-dev-01/**
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - tests/**
  - scripts/**
  - package.json
  - package-lock.json
  - compose.yaml
  - drizzle.config.ts
  - tsconfig*.json
  - '*.tsbuildinfo'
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
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - tasks/README.md
  - server/AGENTS.md
  - server/src/AGENTS.md
  - database/AGENTS.md
  - database/README.md
  - docs/engineering/tech-stack.md
  - docs/engineering/api-contract.md
  - docs/engineering/development-conventions.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

## Objective

Connect the existing ReCut local environment to Neon project tiny-pond-22967474, dedicated shared-dev
branch, and verify read-only PostgreSQL/node-postgres/Drizzle connectivity. Stop after connection setup.

## Context

Explicit human authorization on 2026-10-08: NEON-DEV-01 prompt authorizes current official CLI
installation/authentication, inspection, non-destructive shared-dev branch creation from verified
production parent if absent, explicit link without env pull, safe env pull/merge/backup and read-only
connection checks. This is local operational integration, not business implementation or production.
Initial checkout is clean at 04dbf67836129ed1a00976d6d804ceea5d9ec78f; record immutable content baseline.
No model-switch claim or task/thread delegation.

## Audit Before Change

Read rules/SOTs and trace databaseConfig/createDatabaseContext, Drizzle, Fastify startup/workers,
Compose, npm/db scripts and migration ledger. Inspect env only through secret-safe metadata.
Backend reads DATABASE_URL/DATABASE_POOL_MAX/DATABASE_IDLE_TIMEOUT_MS/
DATABASE_STATEMENT_TIMEOUT_MS; POSTGRES_* remains local Compose config.
Node 22.14.0 available; official neon CLI not initially found. Check official current docs/help.

## Scope

Only local env/ignore/docs/task/evidence changes. Use official CLI, preserve local PostgreSQL in an
ignored owner-restricted backup, pull Neon vars into an ignored temporary file, mechanically replace
only backend DATABASE_URL, preserve all other bytes/keys and verify restore without overwriting .env.
Verify project/branch identity before retrieving/using credentials; TLS verified, SELECT-only checks.
No raw CLI/connection/config dumps or passwords in transcript/evidence; sanitize failure output.

## Out of Scope

No migrations, extension installation, destructive SQL/reset/drizzle push/deploy/config apply.
No production-branch modifications, branch deletion/reset/default change. No Neon Auth/AI Gateway/
Functions/Object Storage setup. No business code, API/AI contracts, schema, dependencies/locks,
runtime app startup, mutating tests, provider calls or feature work. No commits/pushes.

## Allowed Paths

Metadata lists exact primary paths. Cross-layer flag covers operational configuration/tooling/docs
only, not protected product code. Ignored .env/.neon/local evidence are explicitly authorized but
excluded from the path inventory; manually verify exact targets and no tracked/staged secrets.
Install CLI globally only if necessary; project package/lock remains unchanged.
Use apply_patch for non-secret source/docs. Secret-bearing environment merge is a bulk mechanical
rewrite in a local helper, so secrets never enter patch/tool arguments or model-visible output.

## Protected Paths

All business/runtime, contracts, schema/migrations, application/test/config sources protected as
listed. Existing non-database secrets/config remain byte-identical. Production remote branch
read-only. No broad filesystem deletion, no print of complete local/remote environment.

## Implementation Requirements

Audit existing branches; select shared-dev or create from verified production branch ID. Link with
explicit project/branch/context and --no-env-pull, no default/production fallback. Check CLI auth;
request exactly one browser login action if needed and stop/resume safely around it.
Ignore .neon before link. Backups/pull credentials ignored and local ACL-restricted.
Use existing backend config/pool/Drizzle for SELECT 1, version, pgvector availability/install version,
TLS and read-only catalog checks. Do not start Fastify worker/bootstrap or execute migrations.

## Stop Conditions

HARD_STOP for unauthorized production/destructive/billing/new-service/security/runtime changes.
If CLI login required, request the browser authentication action, never ask for tokens/passwords.
If version/SSL/extension incompatibility needs code/schema change, report blocker without refactor.
Use policy recovery budget for routine CLI/local config issues, preserve original env on failure.

## Validation Commands

Secret-safe CLI version/auth/branch/link/env checks; existing databaseConfig and createDatabaseContext
read-only probe; Drizzle SELECT 1; env non-database byte equality and backup/restore parse/hash checks;
git ignored/tracked/staged secret checks; npm.cmd run boundaries:check; npm.cmd run docs:check;
npm.cmd run contracts:check; npm.cmd run db:check; git diff --check;
npm.cmd run task:check -- --task NEON-DEV-01 --validate;
npm.cmd run task:check -- --task NEON-DEV-01 --baseline .agent-runs/neon-dev-01/scope-baseline.json.
No db:migrate/db:test/test:e2e/dev:server against shared DB.

## Acceptance Criteria

Verified dedicated branch, .env uses actual backend connection key, original local config recoverable,
unrelated env unchanged, no secrets tracked/staged/exposed. TLS/PG/version/pgvector and actual Drizzle
connection checks recorded empirically. No runtime/contracts/schema changes. Update current-state only
after verified success; report partial/blocker honestly if unavailable. End READY or BLOCKED.

## Final Report Format

User-required project/branch/target file/connectivity/version/pgvector/Drizzle/backup/secrets/files/
blocker and NEON_SHARED_DEV_CONNECTION. Include standard task fields and current-state update.

## Verified Completion

2026-10-08: official CLI 8.0.12 authenticated without a new browser login. Shared-dev
`br-sweet-boat-b3p9u3p9` created from production `br-plain-sea-b3v2uva4`; production/default unchanged.
Explicit no-env-pull/no-config link and PostgreSQL-only temporary pull completed. Only DATABASE_URL
in ignored .env replaced; local backup is owner-restricted, unrelated bytes preserved and byte-exact
restoration verified in memory. Temporary credential pull removed after validation.

Unchanged backend config/pool and Drizzle passed read-only SQL on actual .env with certificate-verified
TLS 1.3. PostgreSQL 18.6 (c021049); vector 0.8.6 available but not installed; zero public business
tables and no migration ledger. Connection READY, application/schema readiness not claimed. No
production writes, migrations, application startup, mutating tests or runtime/contracts/schema edits.
Static boundaries/docs/contracts/db journal, secret/ignore/ACL checks, diff and immutable-baseline task
scope passed. Global CLI installed outside repository; project dependencies/lock unchanged.
