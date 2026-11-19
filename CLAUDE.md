# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Claude adapter

Read [AGENTS.md](AGENTS.md) as the canonical global authority and context router. Resolve an approved task, explicitly load only its applicable skill/SOT route, then expand complete contracts and source as dependencies require. Links alone do not load instructions.

No separate Claude policy or permission: preserve owner boundaries, hard protections, original dirty work, read-only restrictions and honest verification. Follow [task lifecycle and execution](tasks/README.md) and report whether [current-state](docs/report/current-state.md) was updated. Do not load all repository Markdown or skills by default.

Never create or recreate `.recut-data/` or nested repositories/worktrees/source copies inside ReCut. Implement in canonical `src/`, `server/` or `ai/`; use approved OS-managed external temporary evidence. The explicit permanent ban in AGENTS supersedes historical storage instructions. Preserve unmerged work/required evidence and report protected migration blockers instead of bypassing governance or deleting unsafely.

## Commands

Run from the repo root. On Windows PowerShell use `npm.cmd` if `npm.ps1` drops forwarded flags (notably `task:check -- --task ID`).

```bash
npm run dev            # Vite frontend, :5173; proxies /api to :3001 and injects RECUT_DEV_TOKEN
npm run dev:server     # Fastify backend, 127.0.0.1:3001; no file watching, restart after .env changes
npm run db:up          # local Compose PostgreSQL 18 + pgvector (needs Docker)
npm run db:migrate     # apply the reviewed Drizzle migrations to whatever DATABASE_URL points at
npm run lint
npm run typecheck      # tsc on tsconfig.app.json (src/) then tsconfig.foundation.json (server/ai/contracts/tests/scripts/db)
npm run build          # tsc -b && vite build
```

Tests are split across runners, and `npm test` does not run all of them:

| Command | Covers |
|---|---|
| `npm test` | `tsx --test tests/*.test.ts` — Node backend/contract suites only (no `tests/database`, `tests/frontend`, `tests/governance`, `ai/evaluation`) |
| `npm run test:frontend` | Vitest + jsdom, `tests/frontend/**`, single worker, `@` → `src/` |
| `npm run db:test` | `tests/database/*.test.ts` via Testcontainers, concurrency 1 (needs Docker) |
| `npm run test:governance` | `tests/governance/*.test.mjs` (task-scope checker, docs layout, contract guards) |
| `npm run ai:check` | offline smoke of the AI capabilities |
| `node --import tsx --test ai/evaluation/<file>.test.ts` | AI evaluation suites; not discovered by `npm test` |
| `npx --no-install playwright test --config tests/e2e/baseline.config.ts` | frontend-only visual baseline (own server on :4175) |
| `npm run test:e2e` | builds, then starts the real backend + preview; mutation-capable against `DATABASE_URL` |

Single test: `npx tsx --test tests/auth.test.ts` (add `--test-name-pattern "<name>"`), `npx vitest run tests/frontend/app-routing.test.tsx` (add `-t "<name>"`), `node --test tests/governance/<file>.test.mjs`.

Repo-wide gates (also run by task validation): `npm run contracts:validate`, `contracts:check` (drift vs generated types), `boundaries:check` (import/layer rules), `docs:check`, `task:check -- --task <TASK-ID> [--validate]`, `git diff --check`. After an intentional contract source edit run `npm run contracts:generate`; never hand-edit `contracts/generated/`. `media:download` is asset maintenance, not validation.

## Environment gotchas

- The backend refuses to start without an explicit `AUTH_MODE=dev` (or `supabase` with JWT config) and `RECUT_DEV_TOKEN` of at least 24 chars; `.env.example` omits `AUTH_MODE`. Business API calls need `Authorization: Bearer <token>`; `/api/v1/health` is public; Swagger UI is at `/docs`.
- The existing ignored `.env` may point `DATABASE_URL` at the Neon **shared-dev** branch. Never copy `.env.example` over it, and do not run `db:migrate`, `db:reset:local`, `dev:server` (it provisions a user and starts recovery workers) or `test:e2e` against it without confirming the target is local/authorized.
- AI defaults to the offline `fake` provider (`RECUT_AI_PROVIDER`). Real OpenAI/Gemini adapters are mock-verified only; the `--live` runner (`ai/evaluation/control-script-live.ts`) spends money and needs fresh explicit human authorization.
- When searching, exclude `.agent-runs/` (gitignored, holds duplicate source copies), `dist/` and `node_modules/`.

## Architecture

ReCut is a Beauty/Skincare short-form-ad pipeline: Product Information → Profile → Setup → Angle → Control Script/Storyboard → Controlled Variants → Review/Export/Test. Four owners, each with its own task type, and ordinary FE/BE/AI tasks cannot cross them:

- **`src/` (React 18 + Vite, TanStack Query + Zustand)** — talks only to the public API, never to the DB, internal AI or provider SDKs. Feature-first: `src/features/{product,creative-setup,creative-angle,generation-workflow}/` each with `api/ model/ pages/ queries/ index.ts`, wired through `src/app/` (bootstrap, providers, router). Server state (Product/Profile/Setup/Angle/jobs) lives in TanStack Query; Zustand and `src/data/demo*.ts` back the separate deterministic legacy demo and local UI state. Do not mirror query data into Zustand. The Script editor FE is not implemented yet.
- **`server/` (Fastify 5 modular monolith, Clean/Hexagonal)** — authoritative for ownership, lifecycle, jobs and persistence. `main.ts` → `app/bootstrap` + `app/composition` (the only place concrete implementations are assembled) → HTTP factories. Dependency direction: HTTP adapter → application → domain; outbound adapters implement application ports. Only `modules/admin/`, `modules/ai-credentials/`, `modules/control-script/`, `modules/foundation/`, `modules/generation-context/` and `modules/product-media/` follow the target `domain/ application/ adapters/` layout; Product Profile, Setup, Angle, Job and auth are legacy exceptions still under `workflows/`, `shared/persistence/`, `integrations/ai/` and `fastify-app.ts` — move them only with approval and behavior tests. Jobs run on an in-process polling dispatcher (no pg-boss); supported model is one worker process per database.
- **`ai/`** — stateless structured-IO capabilities (`capabilities/`), provider adapters (`providers/`: fake, OpenAI, Gemini behind one factory per capability), prompts, and offline evaluation. It never reads env vars, writes business tables, or owns jobs; the backend passes explicit provider config, then independently re-validates ownership, claim safety and provenance before anything becomes a business artifact.
- **`contracts/`** — contract-first seam between layers: `openapi/public.json` (FE↔BE) and `openapi/internal-ai.json` (BE↔AI) plus `schemas/`, compiled to types in `generated/` and validated at runtime with Ajv (`runtime.ts`). `frozen/*.json` are digest-pinned manifests (Auth v1/v2, Control Script V1 → v1.1 → v1.2 is the current public head); changing frozen semantics needs a CONTRACT task, never an implementation task. Missing endpoints must not be invented.
- **`database/`** — Drizzle schema (27 tables) and nine accepted, immutable SQL migrations; forward changes only, with `meta/` journals committed. Business tables are written only by the backend.

Product invariants to preserve in code and tests: one hypothesis, ONE intervention, ONE changed variable with explicit locks; approved references and lineage are immutable; performance priors are correlation, never guaranteed uplift; no winner/outcome before completion, and simulation is always disclosed.

## Working rules that are easy to miss

- Every implementation maps to an approved `tasks/<TASK-ID>.md` (frontmatter `allowed_paths` / `protected_paths`; `protected_paths` always win). Capture the dirty baseline before editing, keep unrelated working-tree changes, and end with the standard final report from `tasks/README.md#final-report`.
- Behavior-changing BE work needs a source-grounded Test Contract and Case-ID tests with a pre-code baseline; never rewrite expectations to fit the code, and a build is not feature proof.
- After material behavior/architecture/contract/DB/AI/test changes with passing verification, update the affected facts in `docs/report/current-state.md` in place (a snapshot, not a changelog), and never mark unrun or failed gates done.
