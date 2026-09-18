# Backend foundation

Local TypeScript modular monolith. Owns projects, profile versions, ownership,
idempotency and durable asynchronous jobs. It calls validated deterministic AI
capabilities; the frontend demo is not switched to this service.

## Run (PowerShell, repository root)

```powershell
npm install
$env:RECUT_DEV_TOKEN = '<local-only-random-token-at-least-24-characters>'
npm run dev:server
```

Do not commit the token. Default address: `http://127.0.0.1:3001`.
`GET /api/v1/health` is public. Other endpoints require the Bearer token.
The Vite dev proxy forwards `/api` here; the client accepts its token in memory,
not from a bundled VITE secret. Use a unique Idempotency-Key for create commands.

Optional `PORT` and `RECUT_DATA_FILE` select the listener and JSON snapshot
(default `.recut-data/foundation.json`, gitignored). No production identity or DB
is implied. The server refuses production mode, and only one process may open a file.
Hard-kill lock recovery is described in [development conventions](../docs/engineering/development-conventions.md).

## Checks and boundaries

`npm run test`, `npm run typecheck`, `npm run boundaries:check`.
HTTP factory/worker and restart durability are covered by tests.

See [architecture/sequences](../docs/architecture/app-architecture.md),
[contract rules](../docs/engineering/api-contract.md) and [scoped agent rules](AGENTS.md).
Pure controlled-variant rules are tested but not exposed as generation endpoints.
No video model, renderer, production queue or business database is installed.

