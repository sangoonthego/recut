# ReCut — Current State

## 1. Current Phase

**ERROR HANDLING HARDENING — PRE-CREATIVE SETUP**

- **Status:** IMPLEMENTED — VERIFICATION BLOCKED
- **Last updated:** 2026-09-29
- **Next authorized phase:** Re-run PostgreSQL/Playwright gates, then Creative Setup (not implemented)

---

## 2. What Is Working Now

- **Platform-Wide Design Token & Theme Migration (Light / Dark System):**
  - Canonical ReCut visual system: Dark Mode (`#0D0D0D` canvas, `#0D0D0D` sidebar, `#141414`–`#353535` surface hierarchy, `#FE2C55` primary brand accent) and Light Mode (`#F5F5F3` warm neutral canvas, `#F5F5F3` sidebar, `#FFFFFF`–`#DFDFDA` surface hierarchy, `#FE2C55` primary brand accent).
  - Platform-wide typography strictly unified on **Geist** (`font-sans`, `font-heading`, `font-body`) via Google Fonts and root CSS custom properties. Times New Roman fallback eradicated.
  - Active navigation items and filter tabs/chips (Inspiration filters, project status pills) utilize ReCut Pink (`bg-primary text-primary-foreground`) for unambiguous active status and high contrast.
  - Interactive Quick Start card hover states fixed with `group-hover:bg-primary group-hover:text-primary-foreground` to prevent icon disappearance.
  - "Selection is not action" invariant enforced: normal selections are neutral grayscale (`#353535` Dark / `#DFDFDA` Light); ReCut Pink is reserved for primary CTAs, active workflow step, ONE Intervention commitment, and final test selection.
  - Production-ready theme engine: `next-themes` with `defaultTheme="system"` and `enableSystem={true}`, zero-FOUC startup script in `index.html`.
  - Global `ThemeToggle` component with dynamic Lucide Sun / Moon icons and accessible ARIA attributes placed in Desktop Sidebar, Mobile Top Header, Landing Navigation, and Settings Page.
  - Shared UI primitives, workflow steppers, and feature pages migrated from legacy/hardcoded colors (`#FF436B`, `#E02047`, `scarlet-*`, `rose-*`, `garnet`, `#ff007a`) to semantic tokens.
  - Canonical design system documentation updated in `docs/engineering/design-system.md`.
- **Error Handling Boundary:** Frontend transport failures are normalized once into stable codes with status, retryability and request ID. Empty, malformed, truncated, HTML/plain-text, aborted, timed-out and offline responses never expose native parser errors to pages.
- **Error UX:** Upload and Product Profile pages use a centralized Vietnamese mapper, explicit retry/recovery actions, secondary support IDs, accessible alerts and accurate update/regeneration partial-success copy. A top-level Error Boundary handles unexpected render failures.
- **Backend Error Safety:** Fastify returns a generated-contract envelope with neutral messages; Ajv/schema, SQL/persistence, provider and stack diagnostics remain in structured server logs. Important 4xx outcomes are warnings, 5xx outcomes are errors, and request IDs are validated/propagated.
- **Operational Reliability:** Vite dev/preview proxy failures return normalizable 503 JSON, PostgreSQL pools own an error listener, Product Profile worker failures use structured Pino logging, and repository job transitions use typed codes instead of message-string control flow.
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
- **Hardening Runtime Re-verification:** The implementation and deterministic suites pass, but the latest PostgreSQL/Testcontainers and Playwright runs are blocked because no container runtime/local PostgreSQL service is available in this environment.

---

## 4. Current Blockers

The latest hardening gate cannot verify PostgreSQL integration or the real browser Product → Profile flow: Testcontainers reports `Could not find a working container runtime strategy`, and Playwright's Fastify web server cannot connect to `127.0.0.1:5432`. This is an environment blocker, not an assertion failure, but Creative Setup readiness remains blocked until both suites are re-run successfully.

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
| `npm run test` | PASS | 26/26 unit/backend/contract/proxy tests |
| `npm run test:frontend` | PASS | 24/24 transport, mapper and Product/Profile hook tests |
| `npm run ai:check` | PASS | Deterministic simulation smoke; no live provider claim |
| `npm run db:check` | PASS | Drizzle migration journal valid |
| `npm run db:test` | BLOCKED | No working container runtime; 10 tests cancelled before execution |
| `npm run build` | PASS | 2635 modules; existing >500 kB chunk and stale caniuse-lite warnings |
| `npm run test:e2e` | BLOCKED | Build passed; Fastify startup failed because PostgreSQL at `127.0.0.1:5432` was unavailable |
| Manual offline proxy/error-state QA | PASS | 1440×900 card shows Vietnamese recovery copy, retry and support ID; no raw transport/parser message |
| `git diff --check` | PASS | No whitespace errors |

---

## 9. Next Concrete Step

**RESTORE RUNTIME VALIDATION, THEN CREATIVE SETUP**

Start a compatible Docker/PostgreSQL runtime and re-run `npm run db:test` plus `npm run test:e2e`. After both pass, freeze the Creative Setup contract and prerequisites before implementation, then extend the same OpenAPI → Fastify workflow → PostgreSQL → TanStack Query pattern. Do not infer later-stage readiness or implement Creative Angle in the same change.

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
