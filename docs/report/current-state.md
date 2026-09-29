# ReCut — Current State

## 1. Current Phase

**PRODUCT PROFILE END-TO-END VERTICAL SLICE**

- **Status:** DONE
- **Last updated:** 2026-09-29
- **Next authorized phase:** Creative Setup (not implemented)

---

## 2. What Is Working Now

- **Frontend Application & Demo:** React 18 / Vite 5 / Tailwind CSS / Zustand interactive demo remains available and intentionally separate from server-backed state.
- **Product Information → Product Profile:** Product input persists through the public API; the generated Profile renders from PostgreSQL, can be confirmed, and restores after refresh by project identity.
- **Frontend Server State:** TanStack Query owns Product/Profile/job queries, mutations, polling, invalidation, retry and refresh recovery. Zustand does not duplicate authoritative Product/Profile state on the integrated route.
- **Contract-First Specifications:** Product/Profile public OpenAPI, internal Product Intelligence schema, Ajv runtime validation and generated TypeScript types are synchronized and drift-checked.
- **Backend Runtime:** Fastify 5 TypeScript modular monolith provides loopback HTTP, bearer ownership checks, 64 KiB body limits, structured errors/Pino logging, graceful shutdown and PostgreSQL-backed Product/Profile routes.
- **PostgreSQL Runtime:** Docker Compose runs PostgreSQL 18.6 with pgvector 0.8.6. Six ordered migrations create exactly 23 business tables.
- **Product Profile Persistence:** Products, versioned source snapshots, Product Profile versions, jobs, AI runs, confirmation and project-stage state are persisted through repository contracts. Profile completion commits AI run, Profile version, Job success and project stage atomically.
- **Job Lifecycle:** QUEUED → RUNNING/ANALYZING → SUCCEEDED, FAILED_RETRYABLE or FAILED_FINAL is persisted. Retry reuses the Job ID; invalid output is final; interrupted work recovers according to the three-attempt budget.
- **AI Boundary:** Deterministic fake Product Intelligence proves the complete workflow offline. An OpenAI Responses structured-output adapter exists behind the same provider interface and is selected only by explicit server configuration.
- **Recovery:** Browser refresh restores Product, latest Profile and active/completed Job snapshots from PostgreSQL. Confirmed state remains authoritative after a second refresh.
- **Automated Coverage:** Node tests, Vitest/React Testing Library, PostgreSQL Testcontainers and Playwright cover the Product/Profile vertical slice, including rejected AI output and refresh recovery.

---

## 3. What Is Not Yet Complete

- **Real Provider Runtime Verification:** The OpenAI adapter is implemented and configuration failure is tested, but no live request was run because `OPENAI_API_KEY` and `RECUT_OPENAI_MODEL` are unavailable.
- **Distributed Job Execution:** The polling dispatcher runs inside the Fastify web process. PostgreSQL stores business Job state, but pg-boss leasing and a separate worker process remain future work.
- **Production Identity / Deployment:** Local bearer identity and loopback server are development-only. Supabase/JWKS identity, rate limiting, production secrets, deployment and observability are not implemented.
- **Later Generation Stages:** Creative Setup and all later Generation stages remain outside this slice. The wider demo remains frontend-local.
- **Production Media Ingestion:** Product URLs are stored as metadata only; there is no scraper, upload, SSRF-sensitive ingestion or production object storage flow.

---

## 4. Current Blockers

None for the deterministic Product Information → Product Profile vertical slice or for beginning Creative Setup.

Live OpenAI adapter verification remains **TODO VERIFY** and requires external credentials/model configuration. This does not block the verified fake-provider architectural proof.

---

## 5. Architecture / Tech Stack Baseline

- **Frontend:** React 18, Vite 5, TypeScript 5, React Router, Tailwind CSS, Zustand for local/demo state, TanStack Query for server state
- **Backend:** Node 22.14 verified locally, TypeScript ESM, Fastify 5 modular monolith, Pino
- **Contracts:** OpenAPI 3.1, JSON Schema 2020-12, Ajv 2020, generated TypeScript DTOs
- **Database:** PostgreSQL 18.6, pgvector 0.8.6, Drizzle ORM/Kit, bounded `node-postgres` Pool
- **Async Work:** PostgreSQL `jobs` business records and an in-process polling dispatcher; pg-boss remains the accepted future distributed executor
- **Storage:** PostgreSQL metadata plus repository-local demo media; S3-compatible object storage remains a future adapter
- **AI Orchestration:** Replaceable TypeScript Product Intelligence provider; deterministic fake verified, optional OpenAI adapter runtime-unverified
- **Testing:** Node test runner via `tsx`, Vitest/React Testing Library, Testcontainers PostgreSQL/pgvector, Playwright, static boundaries and contract drift checks

> See canonical SOT: [`docs/engineering/tech-stack.md`](../engineering/tech-stack.md).

---

## 6. Database State

- **Logical DB:** VERIFIED — 23 tables in [`database/schema/recut-db-v1.dbml`](../../database/schema/recut-db-v1.dbml) and the SQL reference.
- **Physical Drizzle schema:** VERIFIED — [`server/src/shared/database/schema.ts`](../../server/src/shared/database/schema.ts).
- **Migrations:** VERIFIED — six migrations apply from empty PostgreSQL; the ledger remains immutable and valid.
- **Live PostgreSQL:** VERIFIED — PostgreSQL 18.6, pgvector 0.8.6 and exactly 23 public business tables.
- **Product/Profile audit:** VERIFIED MATCH — `products`, `product_sources`, `product_media`, `product_profile_versions`, `jobs` and `ai_runs` match Drizzle, migration and runtime definitions. See [`product-profile-schema-audit.md`](product-profile-schema-audit.md).
- **Persistence/recovery:** VERIFIED — Product/Profile workflow, provenance, failure rollback, confirmation, pool restart and refresh state pass integration tests.
- **Schema change for this slice:** None; Database V1 already supported the required workflow.

---

## 7. Active Product Scope

- **Primary Mode:** Generation Mode for Beauty/Skincare short-form creative generation.
- **Pipeline:** Product Information → Product Profile → Creative Setup → Creative Angle → Control Script/Storyboard → Controlled Video Variants → Review/Export/Test.
- **Invariant:** Hypothesis → **ONE Intervention** → **ONE Changed Variable** → Locked Variables → Controlled Variants.
- **Completed server-backed scope:** Product Information → Product Profile only.

---

## 8. Current Validation Status

| Command | Status | Notes |
|---|---|---|
| `npm run contracts:validate` | PASS | Public and Internal AI specifications |
| `npm run contracts:check` | PASS | Generated public/internal types synchronized |
| `npm run boundaries:check` | PASS | FE/BE/AI static import boundaries |
| `npm run docs:check` | PASS | Local Markdown links |
| `npm run lint` | PASS | 0 errors; 10 existing Fast Refresh warnings |
| `npm run typecheck` | PASS | Application and foundation TypeScript configs |
| `npm run test` | PASS | 13/13 non-database tests |
| `npm run test:frontend` | PASS | 2/2 Product/Profile hook tests |
| `npm run ai:check` | PASS | Deterministic simulation smoke; no live provider claim |
| `npm run db:check` | PASS | Drizzle migration journal valid |
| `npm run db:migrate` | PASS | Six migrations applied to local PostgreSQL |
| `npm run db:inspect` | PASS | PostgreSQL 18.6, pgvector 0.8.6, exactly 23 tables |
| `node --import tsx --test --test-concurrency=1 tests/database/foundation.test.ts` | PASS | 10/10 PostgreSQL/Testcontainers tests; no skips |
| `npm run dev:server` + health request | PASS | `GET /api/v1/health` returned `{"status":"ok","mode":"postgresql"}` |
| `GOMAXPROCS=2 npm run build` | PASS | 2632 modules; existing >500 kB chunk and stale caniuse-lite warnings |
| `npx playwright test` | PASS | 1/1 Product → Profile → refresh → confirm → refresh E2E |
| Visual QA | PASS | Inspected 375×812, 768×1024, 1440×900 and 1920×1080 screenshots |

The direct Node database-test invocation avoids a transient Windows `tsx` child-process spawn failure under the elevated Docker shell; it executes the same test file and all ten tests pass. The build used `GOMAXPROCS=2` after Windows pagefile pressure caused an esbuild allocation failure at default concurrency.

---

## 9. Next Concrete Step

**CREATIVE SETUP VERTICAL SLICE**

Freeze the Creative Setup contract and prerequisites before implementation, then extend the same OpenAPI → Fastify workflow → PostgreSQL → TanStack Query pattern. Do not infer later-stage readiness or implement Creative Angle in the same change.

---

## 10. Canonical References

- **Agent Contract:** [`AGENTS.md`](../../AGENTS.md)
- **Documentation Registry:** [`docs/index.md`](../index.md)
- **Technology Stack:** [`docs/engineering/tech-stack.md`](../engineering/tech-stack.md)
- **Pipeline Semantics:** [`docs/product/pipeline-contract.md`](../product/pipeline-contract.md)
- **Architecture:** [`docs/architecture/app-architecture.md`](../architecture/app-architecture.md)
- **Database Guide:** [`database/README.md`](../../database/README.md)
- **Product/Profile Schema Audit:** [`product-profile-schema-audit.md`](product-profile-schema-audit.md)
- **Contracts:** [`contracts/README.md`](../../contracts/README.md)
