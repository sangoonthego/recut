# ReCut

Creative Performance OS for short-form Beauty/Skincare advertising. ReCut's primary
Generation flow is Product Information → Product Profile → Creative Setup → Creative Angle
→ Control Script/Storyboard → Controlled Video Variants → Review/Export/Test. The Optimizer
demo remains available.

ReCut enforces one hypothesis, one intervention and one changed variable with explicit
locked variables. Correlation and performance priors are evidence, not causal truth or
guaranteed uplift.

## Architecture and selected stack

- `src/`: React 18 + Vite 5 + TypeScript frontend. TanStack Query owns API-backed
  Product/Profile/job state; Zustand retains local UI and the separate legacy demo.
- `server/`: Fastify 5 TypeScript modular monolith with PostgreSQL repositories, Pino logging,
  explicit workflows, and an in-process Product Profile dispatcher.
- `contracts/`: canonical OpenAPI 3.1 and JSON Schema 2020-12, Ajv runtime validation and
  generated TypeScript types.
- `database/`: executable 27-table PostgreSQL 18 + pgvector physical model through Drizzle,
  `node-postgres`, and nine reviewed migrations. pg-boss remains deferred.
- `ai/`: deterministic TypeScript capabilities plus an optional OpenAI adapter behind the same
  provider boundary. Node owns orchestration; future local
  ML/video work uses Python 3.12, PyTorch, Diffusers and PEFT behind an internal boundary.
- Media remains local in development; the target is private S3-compatible object storage.

The authoritative choices, rejected alternatives and staged migration plan are in the
[technology stack](docs/engineering/tech-stack.md). An accepted target is not evidence that
its packages or infrastructure are already installed.

## Repository layout

```text
src/          React frontend and public API client
server/       Backend modules, workflows, integrations and local worker
ai/           Stateless AI capabilities, providers and evaluation
contracts/    OpenAPI/JSON Schema sources and generated types
database/     Logical Database V1; future physical migrations
tests/        Cross-layer Node tests
docs/         Product, architecture, engineering, demo and QA SOTs
scripts/      Contract, boundary, docs and explicit media tooling
```

## Setup and run

Safety: existing .env may target Neon shared-dev. Preserve it; do not copy the example over it, migrate blindly, run workers or mutation-capable E2E against shared data. The steps below target an explicitly verified local Compose database. Use the database guide for shared-dev/restore safety.

Node 24 LTS is the selected next-phase baseline. The current foundation has also been
verified on Node 22.14.0; exact JavaScript packages come from `package-lock.json`.

Run all commands from the repository root. The examples below use PowerShell.
Keep Docker Desktop running for PostgreSQL and API-backed workflows.

### 1. Prepare the local environment

```powershell
npm install
if (-not (Test-Path -LiteralPath .env)) {
  Copy-Item -LiteralPath .env.example -Destination .env
}
```

Edit the local `.env` before starting PostgreSQL or the backend:

- Add `AUTH_MODE=dev` explicitly. Empty/missing values are rejected; the current `.env.example`
  does not include this setting. `supabase` requires its separate JWT configuration.
- Set a local-only `POSTGRES_PASSWORD` and the matching password in `DATABASE_URL`.
- Set a random local-only `RECUT_DEV_TOKEN` of at least 24 characters.
- Leave `RECUT_AI_PROVIDER=fake` for the verified offline workflow; no AI account is needed.

For the default local Compose database, the required settings are:

```dotenv
AUTH_MODE=dev
POSTGRES_USER=recut
POSTGRES_DB=recut_dev
POSTGRES_PORT=5432
POSTGRES_PASSWORD=replace-with-your-local-password
DATABASE_URL=postgresql://recut:replace-with-your-local-password@127.0.0.1:5432/recut_dev
RECUT_DEV_TOKEN=replace-with-a-random-token-at-least-24-characters
RECUT_AI_PROVIDER=fake
```

Replace both password placeholders with matching values and replace the token placeholder.
For an existing local database, use its original credentials. URL-encode special characters
in the password component of `DATABASE_URL`; `POSTGRES_PASSWORD` keeps the raw password.
Generate a token once with PowerShell, then save it in the ignored `.env`:

```powershell
[guid]::NewGuid().ToString('N')
```

Do not overwrite an existing `.env`, commit secrets, or use `VITE_*` names for credentials.
If the existing `DATABASE_URL` points to Neon or another remote host, preserve those settings
and select a local connection before running migrations or the backend dispatcher.
The backend and Vite dev proxy load the same root `.env`; if overriding `RECUT_DEV_TOKEN`
in terminal environments, use the same value in both terminals.
PowerShell `$env:...` values take precedence over `.env` for these processes. Terminal overrides
last only for that terminal; saving the settings in `.env` makes them available on the next run.

### 2. Start PostgreSQL and apply migrations

```powershell
npm run db:up
# Wait for postgres to be healthy; inspect with: docker compose ps
npm run db:migrate
```

PostgreSQL uses port `5432` by default (`POSTGRES_PORT` in `.env`). Run migrations after
initial setup or when new reviewed migrations are added. Existing data is not reset by
these commands. Never run `npm run db:migrate` while `DATABASE_URL` points to Neon shared-dev:
it would apply pending migrations outside the approved process. See the
[database guide](database/README.md#neon-shared-development-database).

### 3. Start the backend — terminal 1

```powershell
npm run dev:server
```

Fastify listens at `http://127.0.0.1:3001`. Keep this terminal running. The backend also
runs the existing local job dispatcher and AI capabilities; no separate worker or AI
server needs to be started.

From another terminal, check the public health endpoint:

```powershell
Invoke-RestMethod -Uri 'http://127.0.0.1:3001/api/v1/health'
```

If `PORT` is changed, use that port for the health request and adjust the frontend proxy.
Business API requests require `Authorization: Bearer <RECUT_DEV_TOKEN>` in dev mode.

### Backend startup troubleshooting

| Error | What to check |
|---|---|
| `AUTH_MODE is required...` | Set exactly `AUTH_MODE=dev` in the root `.env`; empty values and other spellings are invalid. |
| `Set RECUT_DEV_TOKEN (at least 24 characters)` | Generate and save a random token of at least 24 characters; check for a stale terminal override. |
| `ECONNREFUSED` / connection failure | Start Docker Desktop and `npm run db:up`; wait for a healthy database and match `POSTGRES_PORT` with `DATABASE_URL`. |
| PostgreSQL password authentication failed | Use the credentials with which the local volume was initialized; changing `.env` does not change an existing database password. |
| Business API returns `401` | Send the dev token in the Bearer header; health is public. |

To override an empty auth mode for the current PowerShell session, after verifying the DB is local:

```powershell
$env:AUTH_MODE = 'dev'
npm.cmd run dev:server
```

If an old `$env:AUTH_MODE` masks a corrected `.env`, remove that terminal override with
`Remove-Item Env:AUTH_MODE -ErrorAction SilentlyContinue`, then restart the backend.
Restart after changing `.env`; `dev:server` does not watch configuration files.

### 4. Start the frontend — terminal 2

```powershell
npm run dev
```

Open `http://localhost:5173`, or the URL Vite prints if that port is occupied. The `/api`
proxy forwards requests to the backend on port `3001`.

For Supabase sign-in, use [http://localhost:5173](http://localhost:5173) in the same
regular browser profile and run `npm.cmd run dev -- --strictPort` to keep that origin stable.
The SDK stores its session in that origin's browser storage. Switching to `127.0.0.1`,
another port, incognito, or a fresh Playwright profile requires its own sign-in. If your
only session was stored in a tab by the previous version, sign in once after updating.

The legacy UI remains a deterministic local demo. Integrated Product Information →
Product Profile → Creative Setup → Creative Angle requires PostgreSQL and the backend.
See [server setup](docs/engineering/tech-stack.md#backend-run) for runtime details.

### 5. Check AI capabilities

AI currently runs inside the backend process. This command is a smoke check, not a
long-running AI service:

```powershell
npm run ai:check
```

Creative Angle uses deterministic simulated reasoning only. The optional real OpenAI
adapter applies to Product Intelligence, is not live-verified, and is not required for
local startup. See the [AI guide](ai/README.md).

### 6. View and inspect the database

To browse tables and rows in Drizzle Studio, open another terminal:

```powershell
node --env-file=.env .\node_modules\drizzle-kit\bin.cjs studio --config=drizzle.config.ts --host=127.0.0.1
```

Open [Drizzle Studio](https://local.drizzle.studio) and keep the terminal running.
This explicitly loads `DATABASE_URL` from `.env` and binds the local Studio service to
loopback (default port `4983`). Studio can edit/delete data; use read-only inspection
when checking existing records.

Useful tables: `projects`, `products`, `product_profile_versions`,
`creative_setup_versions`, `creative_angles`, `jobs`, and `ai_runs`.

For a terminal-only connection, PostgreSQL/pgvector version and table inventory check:

```powershell
npm run db:inspect
```

Other database commands:

```powershell
npm run db:logs  # Follow PostgreSQL logs; Ctrl+C stops following
npm run db:down  # Stop Compose services; retained database volume is not deleted
```

See the [database guide](database/README.md). Use Ctrl+C in the FE, BE and Studio terminals
to stop those processes; PostgreSQL remains running until `npm run db:down`.

## Validate

Use the human prompt as the task specification. Check the relevant owner boundaries and run focused local tests, then record evidence and remaining risks in the PR. `npm run task:check` reviews Git-visible paths without a task file. Use `--base <ref>` for the PR diff and `--task <ID>` only for an existing historical record.

```text
npm run task:check
npm run lint
npm run typecheck
npm run test
npm run build
npm run contracts:validate
npm run contracts:check
npm run boundaries:check
npm run docs:check
npm run ai:check
```

The [ReCut quality gates](.github/workflows/quality.yml) PR workflow uses Ubuntu 24.04, Node 24, locked dependencies and an owned PostgreSQL container for integration tests. It verifies both parents of the PR merge commit before reviewing the diff. Checks run against the proposed code, so changes to workflows, checkers, package scripts or test assertions require independent review. Maintainers should protect those paths through `CODEOWNERS` on the base branch and require review of the latest push. Verify the hosted check before requiring its status and preserve existing required checks during rollout.

Authorized isolated FE, BE and AI work can use a pinned contract candidate. Follow the
[contract lifecycle](contracts/README.md#lifecycle-and-mutation-policy) for review, integration and activation.
After an intentional contract-source change, run `npm run contracts:generate` and commit the
generated result. `npm run media:download` is only for an intentional asset refresh.

## Canonical documentation

Start at the [documentation registry](AGENTS.md#context-routes), then read the
[architecture](docs/architecture/app-architecture.md),
[technology stack](docs/engineering/tech-stack.md),
[pipeline contract](docs/product/pipeline-contract.md) and
[development conventions](docs/engineering/tech-stack.md#development).

The Product Profile vertical slice is production-shaped but local-development scoped. Production
identity, a durable external dispatcher, object storage, deployed real-provider validation, and
video generation remain staged work.
