# ReCut — Current State

## 1. Current Phase

**CREATIVE ANGLE — DONE**

- **Status:** DONE
- **CREATIVE_ANGLE_STATUS = DONE**
- **CONTROL_SCRIPT_READY = YES**
- **Last updated:** 2026-10-01
- **Next authorized phase:** Control Script / Storyboard

---

## 2. What Is Working Now

- **Creative Angle Vertical Slice:**
  - Latest confirmed Product Profile and Creative Setup prerequisites and project ownership are enforced by the backend. Confirmed setup fields are inherited unchanged, not duplicated as editable angle configuration.
  - Contract-first state/generate/confirm APIs use generated public DTOs and validated internal capability input/output. Generation creates exactly three structured, distinct, explainable candidates with Profile/Setup grounding and simulated provenance; no predicted performance or winner ranking.
  - Existing `creative_angles`, `jobs` and `ai_runs` persist candidate identity, batch, context and structured evidence. Project-locked transactions serialize same-key generation, reject different-key active generation, confirm ONE active candidate, preserve historical confirmed references and reject stale context/results.
  - Existing dispatcher runs the deterministic offline Creative Angle provider; schema, provenance, grounding and controlled-template policy validate before atomic candidate/AI-run/Job success. Retry retains Job identity with a three-attempt budget; interrupted runs and cancellation are recoverable.
  - Integrated `/app/projects/:projectId/angles` uses TanStack Query, inherited context, neutral single-selection cards, explicit confirmation and localized safe errors. Hard reload restores the same candidate IDs and confirmed selection from PostgreSQL. Local demo remains separate.
  - `controlScriptReady` is derived from the current approved context and confirmed active candidate. Control Script / Storyboard is NOT implemented or generated. Light/dark responsive QA covers 375×812, 768×1024, 1440×900 and 1920×1080.
- **Creative Setup Vertical Slice:**
  - Product Profile confirmed prerequisite enforced: attempts to read or modify Creative Setup before Product Profile is confirmed yield a typed 409 `PROFILE_NOT_CONFIRMED`.
  - Authoritative backend state: Fastify endpoints (`GET /api/v1/projects/{projectId}/creative-setup`, `PUT /api/v1/projects/{projectId}/creative-setup`, `GET /api/v1/creative-setups/{setupId}`, `POST /api/v1/creative-setups/{setupId}/confirm`) with strict JSON Schema validation, project ownership checks, and structured error responses.
  - PostgreSQL versioned persistence: Uses canonical `creative_setup_versions` table. Draft edits update the active draft in-place; edits after an approved version allocate a new draft version; confirming an approved version atomically marks status `approved`, supersedes prior approved versions, updates project status to `SETUP_READY` and stage to `'3'`, and establishes `creativeAngleReady: true`.
  - Frontend integration & server state: `CreativeSettingsPage` connects to TanStack Query hooks (`useCreativeSetupState`, `useSaveCreativeSetup`, `useConfirmCreativeSetup`). Full bi-directional binding for canonical fields (objective, platform, target duration, aspect ratio, language, tone, CTA, creative constraints, safety constraints, extra notes).
  - Refresh recovery & provenance: All edited setup fields and approved confirmation state survive hard browser reloads and re-render accurately.
  - Gated navigation: `AnalyzePage` provides direct workflow progression to `projects/:projectId/creative-settings` once Product Profile is confirmed.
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
- **Landing Page Responsive Layout Architecture:**
  - Standardized shared container geometry across the entire landing page (`max-w-[1440px] mx-auto px-4 sm:px-6 md:px-8 xl:px-12`) eliminating horizontal zigzag drift between Header, Hero, and lower sections on 1920×1080 and 2560×1440 27-inch / 2K displays.
  - Hero height refactored from brittle fixed-window bounds (`h-[calc(100vh-88px)]` + `min-h-[760px]` + `max-h-[820px]`) to content-driven height with minimum viewport presence (`min-h-[calc(100svh-4rem)]`), eliminating dead space and content clipping.
  - Hero composition unified in a 12-column grid (`col-span-7` copy, `col-span-5` capability rail with `ml-auto max-w-[460px] xl:max-w-[500px]`), preventing the Magnific-style capability rail from detaching or floating toward arbitrary viewport edges.
  - Readability gradient bounded to `max-w-[840px] 2xl:max-w-[960px]`; bottom workflow proof chips placed in natural document flow; fluid headline H1 scales cleanly from 32px up to 58px.
  - All subsequent sections (`OnePlaceShowcase`, `MagnificModels`, `MagnificWorkflow`, `MagnificToolSelector`, `MagnificUseCases`, `MagnificOriginals`, `MagnificPricing`, `MagnificFooter`) converted to the shared container system, ensuring perfect vertical alignment down the entire page.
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
- **Recovery:** Browser refresh restores Product, latest Profile, active/completed Job snapshots, Creative Setup and Creative Angle state from PostgreSQL. Confirmed state remains authoritative after subsequent refreshes.
- **Automated Coverage:** Node tests, Vitest/React Testing Library, PostgreSQL Testcontainers and Playwright cover Product/Profile, Creative Setup and Creative Angle, including rejected AI output, prerequisites, ownership, generations/history, concurrency, interrupted execution and refresh recovery.

---

## 3. What Is Not Yet Complete

- **Real Provider Runtime Verification:** The Product Intelligence OpenAI adapter is implemented and configuration failure is tested, but no live request was run because `OPENAI_API_KEY` and `RECUT_OPENAI_MODEL` are unavailable. Creative Angle uses deterministic offline reasoning only; a real adapter and evaluated free-form safety policy are not implemented.
- **Distributed Job Execution:** The polling dispatcher runs inside the Fastify web process. PostgreSQL stores business Job state, but pg-boss leasing and a separate worker process remain future work.
- **Production Identity / Deployment:** Local bearer identity and loopback server are development-only. Supabase/JWKS identity, rate limiting, production secrets, deployment and observability are not implemented.
- **Later Generation Stages:** Control Script/Storyboard, Pattern Retrieval, Intervention Selection, Controlled Variant Generation, and Video Render/Export remain outside this slice. The wider demo remains frontend-local.
- **Production Media Ingestion:** Product URLs are stored as metadata only; there is no scraper, upload, SSRF-sensitive ingestion or production object storage flow.

---

## 4. Current Blockers

No blocker remains for offline TASK-CA01 acceptance. Docker startup was restored; PostgreSQL/Testcontainers integration passed 16/16 and Playwright passed 3/3 with clean exit code 0. The occupied frontend port 5173 was handled by the documented optional E2E port override (5174), without stopping the existing session. Creative Angle is complete; the next slice is ready (`CONTROL_SCRIPT_READY = YES`).

Live OpenAI adapter verification remains **TODO VERIFY** and requires external credentials/model configuration. This does not block the verified fake-provider architectural proof.

---

## 5. Architecture / Tech Stack Baseline

- **Frontend:** React 18, Vite 5, TypeScript 5, React Router, Tailwind CSS, Zustand for local/demo state, TanStack Query for server state
- **Backend:** Node 22.14 verified locally, TypeScript ESM, Fastify 5 modular monolith, Pino
- **Contracts:** OpenAPI 3.1, JSON Schema 2020-12, Ajv 2020, generated TypeScript DTOs
- **Database:** PostgreSQL 18.6, pgvector 0.8.6, Drizzle ORM/Kit, bounded `node-postgres` Pool
- **Async Work:** PostgreSQL `jobs` business records and an in-process polling dispatcher; pg-boss remains the accepted future distributed executor
- **Storage:** PostgreSQL metadata plus repository-local demo media; S3-compatible object storage remains a future adapter
- **AI Orchestration:** Replaceable TypeScript Product Intelligence and Creative Angle provider boundaries; deterministic offline paths verified, optional Product Intelligence OpenAI adapter runtime-unverified; no real Creative Angle adapter
- **Testing:** Node test runner via `tsx`, Vitest/React Testing Library, Testcontainers PostgreSQL/pgvector, Playwright, static boundaries and contract drift checks

> See canonical SOT: [`docs/engineering/tech-stack.md`](../engineering/tech-stack.md).

---

## 6. Database State

- **Logical DB:** VERIFIED — 23 tables in [`database/schema/recut-db-v1.dbml`](../../database/schema/recut-db-v1.dbml) and the SQL reference.
- **Physical Drizzle schema:** VERIFIED — [`server/src/shared/database/schema.ts`](../../server/src/shared/database/schema.ts).
- **Migrations:** VERIFIED — six migrations apply from empty PostgreSQL; the ledger remains immutable and valid.
- **Live PostgreSQL:** VERIFIED — PostgreSQL 18.6, pgvector 0.8.6 and exactly 23 public business tables.
- **Product/Profile audit:** VERIFIED MATCH — `products`, `product_sources`, `product_media`, `product_profile_versions`, `jobs` and `ai_runs` match Drizzle, migration and runtime definitions. See [`product-profile-schema-audit.md`](product-profile-schema-audit.md).
- **Creative Setup audit:** VERIFIED MATCH — `creative_setup_versions` matches Drizzle, migration and runtime definitions.
- **Creative Angle audit:** VERIFIED MATCH — Database V1 `creative_angles` batch/rank/setup/AI-run references and structured `jobs`/`ai_runs` snapshots match the implemented mapping. Rank is display order; Profile context and rich candidate content come from validated immutable snapshots.
- **Persistence/recovery:** VERIFIED — Product/Profile, Creative Setup and Creative Angle persistence, prerequisites, ownership, confirmation, history, transaction concurrency and refresh recovery pass integration tests.
- **Schema change for this slice:** None; existing Database V1 tables safely represent the workflow; all historical migrations remain unchanged.

---

## 7. Active Product Scope

- **Primary Mode:** Generation Mode for Beauty/Skincare short-form creative generation.
- **Pipeline:** Product Information → Product Profile → Creative Setup → Creative Angle → Control Script/Storyboard → Controlled Video Variants → Review/Export/Test.
- **Invariant:** Hypothesis → **ONE Intervention** → **ONE Changed Variable** → Locked Variables → Controlled Variants.
- **Completed server-backed scope:** Product Information → Product Profile → Creative Setup → Creative Angle.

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
| `npm run test` | PASS | 38/38 unit/backend/contract/proxy/API tests |
| `npm run test:frontend` | PASS | 31/31 transport, mapper, Product/Profile, Setup and Angle tests |
| `npm run ai:check` | PASS | Deterministic simulation smoke; no live provider claim |
| `npm run db:check` | PASS | Drizzle migration journal valid |
| `npm run db:test` | PASS | 16/16 PostgreSQL 18 + pgvector Testcontainers integration tests; clean exit code 0 |
| `npm run build` | PASS | 2639 modules; existing >500 kB chunk and stale caniuse-lite warnings |
| `npm run test:e2e` | PASS | 3/3 Playwright tests; clean exit code 0; isolated frontend 5174; Product/Profile, Setup and Angle hard-reload recovery |
| Creative Angle visual QA | PASS | Eight light/dark screenshots at 375×812, 768×1024, 1440×900, 1920×1080; no horizontal overflow/clipped text; selected-card secondary contrast strengthened |
| Manual offline proxy/error-state QA | PASS | 1440×900 card shows Vietnamese recovery copy, retry and support ID; no raw transport/parser message |
| `git diff --check` | PASS | No whitespace errors |

---

## 9. Next Concrete Step

**CONTROL SCRIPT / STORYBOARD**

`CREATIVE_ANGLE_STATUS = DONE` and `CONTROL_SCRIPT_READY = YES`. The next slice consumes the confirmed current Creative Angle together with Profile/Setup references. This readiness update does not implement Script/Storyboard or authorize this task to continue into later capabilities.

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
