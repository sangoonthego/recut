# ReCut backend

The backend is authoritative for ownership, Product input, Product Profile versions, confirmation,
jobs, AI-run provenance, and workflow state. Fastify handlers validate transport and delegate to
application workflows; PostgreSQL repositories own atomic persistence.

## Product Profile runtime

```text
Fastify → ProductProfileApplicationService → repository contracts → PostgreSQL
                                      ↘ ProductIntelligenceProvider → fake/OpenAI adapter
```

The fake provider is deterministic and default. `ai_runs`, Profile version, Job success, and Project
stage are committed atomically after schema/evidence validation. A polling dispatcher runs in the
web process; durable execution leasing/pg-boss is not implemented, although Job records survive
restart and interrupted `RUNNING` work becomes retryable/final according to its attempt budget.

## Local run

Start PostgreSQL and apply migrations, then provide a local-only bearer token:

```powershell
npm run db:up
npm run db:migrate
$env:RECUT_DEV_TOKEN = '<local-only-random-token-at-least-24-characters>'
npm run dev:server
```

The API binds `127.0.0.1:3001`. Vite injects the same token server-side into local `/api` proxy
requests; it is never included in the browser bundle.

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection | required |
| `RECUT_DEV_TOKEN` | local bearer token, minimum 24 chars | required |
| `PORT` | Fastify port | `3001` |
| `RECUT_AI_PROVIDER` | `fake` or `openai` | `fake` |
| `OPENAI_API_KEY` | server-only real-provider credential | required only for `openai` |
| `RECUT_OPENAI_MODEL` | explicit real-provider model | required only for `openai` |

## Boundaries and checks

HTTP → workflow → module/repository contracts. Provider adapters and persistence do not depend on
each other; AI never writes business tables. Generated DTOs are mapped explicitly and database rows
never leave the backend.

Run contracts, lint, typecheck, tests, `db:test`, `test:frontend`, `test:e2e`, `ai:check`, build,
boundaries, and docs checks from the repository root. See [backend rules](AGENTS.md) and the
[Product Profile workflow](src/workflows/generate-product-profile/README.md).
