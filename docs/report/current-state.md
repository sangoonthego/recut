# ReCut — Current State

## 1. Current Phase

**POSTGRESQL PHYSICAL FOUNDATION**

- **Status:** DONE
- **Last updated:** 2026-09-28

---

## 2. What Is Working Now

- **Frontend Application & Demo:** React 18 / Vite 5 / Tailwind CSS / Zustand interactive workflow remains local and unchanged.
- **Contract-First Specifications:** Public and Internal AI OpenAPI 3.1 contracts, JSON Schema 2020-12, Ajv runtime validation, and generated TypeScript types are validated and synchronized.
- **Backend Foundation:** TypeScript ESM modular monolith with native Node HTTP, bearer authorization, the existing JSON fallback adapter, and in-process job worker.
- **PostgreSQL Runtime:** Docker Compose runs a healthy loopback-only PostgreSQL 18.6 service with pgvector 0.8.6 and the persistent `recut_postgres_data` volume.
- **Physical Database V1:** Six ordered Drizzle migrations apply from an empty database and create exactly 23 ReCut business tables; the migration ledger remains six unique entries on repeat execution.
- **Relational Enforcement:** 52 live foreign keys use `ON DELETE RESTRICT`; required one-to-one, version, idempotency, scene-order, and variant-version uniqueness constraints are verified.
- **Persistence Adapters:** PostgreSQL repositories for User, Project, Product, Product Profile, Job, and AI Run execute against real PostgreSQL.
- **Recovery:** Repository state survives client/pool reconnect, and committed state survives PostgreSQL container restart with the named volume preserved.
- **Database Integration Tests:** `npm run db:test` executes against isolated PostgreSQL 18 + pgvector and passes all 8 test groups with no skips.
- **Deterministic AI Capabilities:** Stateless Product Profile and Variant capabilities pass `npm run ai:check`; no AI provider mutates business persistence directly.

---

## 3. What Is Not Yet Complete

- **Runtime Adapter Switch:** Existing HTTP workflows still use the JSON repository fallback; PostgreSQL becomes the application path in the next vertical slice.
- **Frontend/Backend Integration:** The frontend demo is intentionally not connected to backend PostgreSQL state.
- **Durable Queue Execution:** pg-boss worker integration remains deferred to its dedicated async phase; ReCut `jobs` remains the business job model.
- **Product Profile Vertical Slice:** End-to-end FE → API → Job → AI capability → PostgreSQL → refresh recovery has not started.

---

## 4. Current Blockers

None for the PostgreSQL Physical Foundation.

---

## 5. Architecture / Tech Stack Baseline

- **Frontend:** React 18, Vite 5, TypeScript 5, Tailwind CSS, Zustand
- **Backend:** Node 22/24 LTS direction, TypeScript ESM modular monolith, native Node HTTP (target: Fastify 5)
- **Contracts:** OpenAPI 3.1, JSON Schema 2020-12, Ajv 2020, generated TypeScript DTOs
- **Database:** PostgreSQL 18.6, pgvector 0.8.6, Drizzle ORM, Drizzle Kit, bounded `node-postgres` Pool
- **Async Work:** ReCut `jobs` table and local polling worker; pg-boss remains the accepted future execution mechanism
- **Storage:** Local filesystem in development; S3-compatible object storage remains a future adapter
- **AI Orchestration:** In-process stateless TypeScript capabilities; Python service remains future scope
- **Testing:** Node test runner via `tsx`, Testcontainers PostgreSQL/pgvector, static boundaries, contract drift checks

> See canonical SOT: [`docs/engineering/tech-stack.md`](../engineering/tech-stack.md).

---

## 6. Database State

- **Logical DB:** VERIFIED — 23 tables in [`database/schema/recut-db-v1.dbml`](../../database/schema/recut-db-v1.dbml) and the SQL reference.
- **Physical Drizzle schema:** VERIFIED — [`server/src/shared/database/schema.ts`](../../server/src/shared/database/schema.ts).
- **Migrations:** VERIFIED — six migrations apply from empty PostgreSQL and remain idempotent at six unique ledger hashes.
- **Live PostgreSQL:** VERIFIED — PostgreSQL 18.6, pgvector 0.8.6, 23 public business tables.
- **Relationships:** VERIFIED — 52 foreign keys, all `ON DELETE RESTRICT`; required self-references and composite uniqueness constraints exist.
- **Vector policy:** VERIFIED — unsized `vector` plus row dimension validation; no HNSW/IVFFlat index and no invented model dimension.
- **Persistence/recovery:** VERIFIED — repository operations, rollback, reconnect, and named-volume container restart pass.

---

## 7. Active Product Scope

- **Primary Mode:** Generation Mode for Beauty/Skincare short-form creative generation.
- **Pipeline:** Product Information → Product Profile → Creative Setup → Creative Angle → Control Script/Storyboard → Controlled Video Variants → Review/Export/Test.
- **Invariant:** Hypothesis → **ONE Intervention** → **ONE Changed Variable** → Locked Variables → Controlled Variants.

---

## 8. Current Validation Status

| Command | Status | Notes |
|---|---|---|
| `docker compose config --quiet` | PASS | Pinned pgvector/PostgreSQL image, loopback port, healthcheck, named volume |
| `docker compose up -d postgres` | PASS | Service healthy on `127.0.0.1:5432` |
| `npm run db:migrate` | PASS | Six migrations applied; repeat run retained six unique ledger entries |
| `npm run db:inspect` | PASS | PostgreSQL 18.6, pgvector 0.8.6, exactly 23 tables |
| `npm run db:check` | PASS | Drizzle migration journal valid |
| `npm run db:test` | PASS | 8/8 PostgreSQL integration test groups; no skip/cancel |
| `npm run lint` | PASS | 0 errors; 10 existing Fast Refresh warnings |
| `npm run typecheck` | PASS | Application and foundation TypeScript configs |
| `npm run test` | PASS | 9/9 non-database tests |
| `npm run build` | PASS | Production build; existing large-chunk warning |
| `npm run contracts:validate` | PASS | Public and Internal AI specifications |
| `npm run contracts:check` | PASS | Generated types synchronized; cross-platform newline-safe check |
| `npm run ai:check` | PASS | Deterministic simulation smoke test |
| `npm run boundaries:check` | PASS | FE/BE/AI import boundaries |
| `npm run docs:check` | PASS | Local Markdown links |
| `git diff --check` | PASS | No whitespace errors; Windows CRLF notices only |

---

## 9. Next Concrete Step

**PRODUCT PROFILE END-TO-END VERTICAL SLICE**

Connect the existing public API and validated Product Profile capability to the PostgreSQL repositories, durable job flow, frontend refresh/polling recovery, and ownership checks without changing the deterministic demo until integration is explicit.

---

## 10. Canonical References

- **Agent Contract:** [`AGENTS.md`](../../AGENTS.md)
- **Documentation Registry:** [`docs/index.md`](../index.md)
- **Technology Stack:** [`docs/engineering/tech-stack.md`](../engineering/tech-stack.md)
- **Pipeline Semantics:** [`docs/product/pipeline-contract.md`](../product/pipeline-contract.md)
- **Architecture:** [`docs/architecture/app-architecture.md`](../architecture/app-architecture.md)
- **Database Guide:** [`database/README.md`](../../database/README.md)
- **Logical Schema:** [`database/schema/recut-db-v1.dbml`](../../database/schema/recut-db-v1.dbml)
- **Contracts:** [`contracts/README.md`](../../contracts/README.md)
