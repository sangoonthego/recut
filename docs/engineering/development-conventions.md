# Development conventions

> SOT: development workflow, environment and operational limits.
> See [architecture](../architecture/app-architecture.md), [technology stack](tech-stack.md)
> and [API contract](api-contract.md).

## Local work

Node 24 LTS is the selected production-direction baseline; the current Product/Profile slice is
verified on Node 22.14.0. Use the root npm lockfile. `npm install`, then `npm run dev` for the
frontend. API-backed Product/Profile work also requires initialized PostgreSQL (local Compose or
verified Neon shared-dev), migrations,
and the separate Fastify process described in [server setup](../../server/README.md). The existing
broader demo still runs without Docker, a database, or an AI account.

Keep FE local state (dialogs, filters, selection) in existing React/Zustand ownership.
The existing demo deliberately still owns simulated business state. Product/Profile API routes use
TanStack Query and server snapshots as authoritative state; do not mirror them into a competing
Zustand state machine.
Persist job IDs for refresh recovery, not imaginary progress or success.

## Change workflow

1. Resolve an approved [active task](../../tasks/README.md); follow AGENTS reading order,
   ownership, expected/protected paths and audit actual callers/state/fixtures. Derive a missing
   task from sufficient explicit human intent under the [execution policy](../architecture/agent-execution-policy.md).
2. Identify the topic SOT and mark current vs proposed behavior; review the dirty baseline.
3. Shared API/AI contract changes start as CONTRACT tasks: review, validate/generate, freeze.
   Then separate BE/FE/AI tasks implement within their paths; an explicit INTEGRATION task wires
   layers and runs E2E. The sequence does not authorize one ordinary task to change every layer.
4. Before behavioral BE code, complete the [Test Contract](../quality/backend-test-contract.md),
   author/reuse Case-ID automated tests and run the pre-change baseline. Implement against those
   approved expectations; source changes, not implementation convenience, justify oracle updates.
   Map materially different representations explicitly. Avoid passthrough ceremony.
5. Run relevant checks plus task scope validation; classify failures before blocking. Repair
   routine issues and record necessary supporting paths without approval pauses, never invent
   another feature/contract/security decision. After PASS update verified affected current-state.

Use semantic design tokens, generated transport types and structured errors.
Do not hand-edit generated contracts or make a contract looser merely to pass a build.

## Validation

```text
npm run contracts:validate
npm run contracts:check
npm run boundaries:check
npm run docs:check
npm run test:governance
npm run task:check -- --task TASK-ID
npm run lint
npm run typecheck
npm run test
npm run test:frontend
npm run db:check
npm run db:migrate
npm run db:inspect
npm run db:test
npm run ai:check
npm run build
npm run test:e2e
git diff --check
```

`npm run contracts:generate` refreshes generated output after an intentional source change.
`npm run media:download` is an explicit asset maintenance action, not part of validation.

## Environment and storage

Only backend/dev-proxy code reads `RECUT_DEV_TOKEN`, `DATABASE_URL`, `RECUT_AI_PROVIDER`,
`OPENAI_API_KEY`, `RECUT_OPENAI_MODEL` and `PORT`.
Never put secrets in `VITE_*`, source, fixtures, screenshots or generated contracts.
Local token authentication is a development stand-in, not production identity.
The server binds loopback and refuses `NODE_ENV=production`.

### Neon shared development connection

[NEON-DEV-01](../../tasks/NEON-DEV-01.md) connected this working directory's ignored `.env` to
project `tiny-pond-22967474`, branch `shared-dev` (`br-sweet-boat-b3p9u3p9`). `.neon` holds ignored
local branch context. Only `DATABASE_URL` changed; `POSTGRES_*` still configures local Compose.
The backend also reads `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS` and
`DATABASE_STATEMENT_TIMEOUT_MS`; their existing values are preserved. Drizzle CLI reads
`process.env.DATABASE_URL`, so explicitly load the intended environment before any connection check.

The pooled Neon URL uses `sslmode=verify-full`. The unchanged backend pool and Drizzle passed
read-only queries with certificate-verified TLS 1.3. [NEON-DB-01](../../tasks/NEON-DB-01.md) then applied
the six unchanged accepted migrations to the verified empty branch: PostgreSQL 18.6, installed
pgvector 0.8.6, exact six-row ledger and 23-table physical schema verified. Bootstrap used a direct
URL only in process memory; ordinary pooled .env stayed byte-identical. No business data was seeded.
Schema-backed Drizzle/repository reads and Fastify GET injection passed in read-only transactions;
full startup/workflow E2E was not run. Schema readiness does **not** establish production readiness.
Backend main provisions a user and starts recovery/workers, so it is not a read-only validation tool.
Future shared migrations, startup/business writes or data-mutating checks require task authority;
never reset or push schema on shared-dev. Production remains untouched. See
[database operating limits](../../database/README.md#neon-shared-development-database).

The original local `.env` is in the ignored, owner-restricted
`.env.local-postgres.neon-dev-01.backup`; the temporary credential pull was removed after verification.
Restore only `DATABASE_URL` from that backup with a local editor if other settings have since changed.
Restoring the entire backup is safe only when no later unrelated configuration edits would be lost.
The connection task verified byte-exact reconstruction in memory, without switching the active target
back or printing credentials. Keep the backup private; never commit it or paste its contents into logs.

The Product/Profile runtime persists ownership, idempotency commands, jobs, AI runs and versioned
profiles in PostgreSQL transactions. The polling executor currently runs inside the Fastify process;
business Job rows survive restart, and interrupted RUNNING jobs recover as FAILED_RETRYABLE or
FAILED_FINAL according to the attempt budget. This is not a distributed execution lease or pg-boss
worker. The legacy JSON repository remains regression coverage only and is not the integrated path.

Production requires real identity/tenant checks, transactional storage, worker leases,
rate limits, safe ingestion/upload policy, retention, observability and deployment design.
These are not silently implemented by this foundation.
