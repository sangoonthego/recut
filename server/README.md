# ReCut backend

The backend is the authority for projects, ownership, approvals, idempotency, jobs,
experiments, versions and artifact lineage. It validates AI output before persistence and
keeps provider-specific code behind integrations.

## Current implementation

The verified foundation is a TypeScript ESM modular monolith using native Node HTTP. It has
manual routes, Ajv contract validation, a local bearer-token identity map, an exclusive-lock
JSON snapshot repository and an in-process polling worker. This is a tested local adapter,
not production infrastructure; only one process may open the data file.

```text
server/src/
  modules/        domain rules and records
  workflows/      use-case orchestration and job lifecycle
  integrations/   AI/provider adapters
  shared/         HTTP, persistence and cross-cutting utilities
```

## Selected target

- Runtime: Node 24 LTS, TypeScript ESM; `tsx` for development, compiled ESM for production.
- Framework: Fastify 5, adopted before the Product Profile HTTP vertical slice.
- Contracts: existing OpenAPI 3.1/JSON Schema and generated DTOs; Ajv validates envelopes,
  domain code validates business meaning.
- Persistence: PostgreSQL 18 through Drizzle and a bounded `node-postgres` Pool, behind the
  existing repository boundary.
- Jobs: ReCut's `jobs` table remains the business record; pg-boss runs durable work in a
  separate Node worker and enqueues transactionally with business state.
- Auth: Supabase Auth JWT/JWKS verification; backend ownership checks stay authoritative.
- Logging: Fastify/Pino structured JSON with request/job/project/AI-run correlation IDs.

These targets are decisions, not installed dependencies. See the
[technology stack SOT](../docs/engineering/tech-stack.md) before infrastructure changes.

## Run the current local foundation

From the repository root in PowerShell:

```powershell
npm install
$env:RECUT_DEV_TOKEN = '<local-only-random-token-at-least-24-characters>'
npm run dev:server
```

Do not commit the token. The default address is `http://127.0.0.1:3001`.
`GET /api/v1/health` is public; other endpoints require the bearer token. The Vite proxy
forwards `/api` here, and the opt-in frontend client accepts a token in memory — never from a
bundled server secret. Use a unique `Idempotency-Key` for create commands.

Current optional environment variables:

| Variable | Purpose | Default |
|---|---|---|
| `RECUT_DEV_TOKEN` | Required local bearer token, minimum 24 characters | none |
| `PORT` | API port | `3001` |
| `RECUT_DATA_FILE` | Local JSON snapshot path | `.recut-data/foundation.json` |

The server refuses production mode. Hard-kill lock recovery is documented in
[development conventions](../docs/engineering/development-conventions.md).

## Checks

```text
npm run contracts:validate
npm run contracts:check
npm run lint
npm run typecheck
npm run test
npm run ai:check
npm run boundaries:check
```

HTTP behavior, ownership, idempotency, restart durability and worker recovery have Node test
coverage. PostgreSQL, Fastify, Supabase Auth and pg-boss integration tests do not exist yet.

See [architecture](../docs/architecture/app-architecture.md),
[API conventions](../docs/engineering/api-contract.md) and
[backend agent rules](AGENTS.md).
