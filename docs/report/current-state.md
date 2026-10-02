# ReCut — Current State

## 1. Current Phase

**FOUNDATION-01 — IMPLEMENTED / VERIFICATION BLOCKED**

- **Status:** IMPLEMENTED; final scope verification BLOCKED by concurrent checkout changes
- **FOUNDATION_01_STATUS = IMPLEMENTED**
- **FOUNDATION_01_VERIFICATION = BLOCKED**
- **WORKFLOW_UX_STATUS = DONE**
- **CREATIVE_ANGLE_STATUS = DONE**
- **CONTROL_SCRIPT_READY = YES**
- **Last updated:** 2026-10-02
- **Next governance phase:** FOUNDATION-02 — Existing API Audit + API/Data Contract Foundation (proposed; not implemented)

---

## 2. What Is Working Now

- **Repository Agent Governance (FOUNDATION-01):**
  - AGENTS is the single global authority/reading order; CLAUDE is a thin adapter. Existing architecture owns explicit module boundaries; ownership uses actual BE/FE/AI/shared/generated/migration/governance paths.
  - Contract lifecycle/review policy, slice registry and five task templates define task-first allowed/protected scope, contract/cross-layer permissions, STOP conditions and standard reporting. Existing machine contracts remain unchanged; historical freeze approvals are not invented.
  - `task:check` detects protected/outside paths, ordinary layer crossing, unauthorized source-contract/generated changes, additions/deletions/rename endpoints and re-edits to initially dirty files. Reviewed local baselines bind HEAD/task authority/ownership. `test:governance` passes 17/17, including negative enforcement and isolated Git fixtures.
  - No product implementation was changed by this task. Final checkout-wide scope acceptance is BLOCKED because concurrent UI/tooling changes appeared after its initial manifest; those changes are preserved, not reset or exempted. No CI/branch protection/CODEOWNERS accounts are configured; maintainer configuration remains TODO.
- **Workflow UX Consolidation (TASK-UX01):**
  - Exactly five primary UI steps: **Sản phẩm → Thiết lập creative → Creative Angle → Script & Storyboard → Biến thể**. The seven internal domain responsibilities and backend contracts are unchanged; standalone Review is deferred from primary navigation.
  - Intermediate Product Review screen (`AnalyzePage`) eliminated from primary user flow: filling product info on `UploadPage` auto-confirms profile prerequisites in background and navigates directly to **Thiết lập creative** (`/app/projects/:projectId/creative-settings` and demo). `ProductStagePage` defaults to `UploadPage`.
  - Creative Angle step unified on the canonical 4-card UI (`ContentAnglesPage`, "Chọn góc nội dung" featuring Proof-first Demo, Benefit-first Hook, Problem → Solution, Review-led UGC, and the right-hand Product DNA insight rail). The legacy 3-column screen (`CreativeAnglePage`, "Chọn một hướng sáng tạo") was removed from user routing while preserving unit test suites.
  - Creative Setup has one primary save-current-values → confirm → continue action. Optional draft saving, approved-version semantics and dirty/edit-revision protection remain intact; newer edits during requests prevent stale navigation.
  - Stepper re-architected from clunky center-screen horizontal wizard into an **Editorial Catalogue / Table of Contents right-rail** (`GenerationStepper` inside `GenerationWorkflowShell`): positioned as a sticky right column (`xl:sticky xl:top-4 w-[250px]`) inspired by high-end publication layouts (Substack/Linear/Notion). Features clean typography, stage descriptions (`Product DNA & Phân tích`, `Mục tiêu, nền tảng & CTA`, etc.), left indicator bar for active/confirmed steps, lock states, and full vertical space liberation for the main creative workspace.
  - Verified five-step layout, keyboard accessibility, 5-button contract preservation, no horizontal overflow/sidebar overlap and selected-card secondary text contrast ≥4.5:1 in light/dark at all viewports.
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
- **Workspace Dual-Panel Floating Architecture (Magnific-Inspired):**
  - Full platform workspace (`/app/*`) re-architected into dual floating island panels framed by an exact Magnific outer canvas backdrop (`#F2F3F5` in Light Mode, `#080808` in Dark Mode) eliminating muddy/dark gray undertones.
  - Screen geometry framed with exact 5px outer padding (`p-1 sm:p-[5px]`) and an exact 5px inter-panel channel gap (`gap-[5px]`), matching Magnific's empirical geometry and eliminating detached wide gutters.
  - Left Panel (Navigation Sidebar): Standalone floating card (`h-full rounded-2xl bg-white dark:bg-[#141414] border border-border/70 shadow-xs overflow-hidden`) perfectly matched to Magnific's empirical geometry: 204px expanded width and 58px compact rail. Features compact brand header (h-14, 30px mark, `PanelLeftClose` toggle / click-to-expand), Magnific-style "+ Tạo" action (h-7.5 w-7.5 pink rounded square with plus icon + "Tạo" 13px text), 13px navigation typography with soft neutral active pills (`bg-[#EAEAEA] dark:bg-[#222222]`, no aggressive red/pink fills), strictly click-driven toggle (hover auto-expansion removed to keep collapsed rail stable at 58px), integrated ⌘K search, divider, extra tools, and Magnific 4-icon bottom toolbar (API/Plug with notification dot, GraduationCap tutorials, ThemeToggle, and MoreHorizontal account/settings dropdown).
  - Right Panel (Main Content Workspace): Standalone floating card (`flex-1 min-w-0 h-full rounded-xl sm:rounded-2xl border border-border/70 bg-[#F8F9FA] dark:bg-[#0E0E0E] shadow-xs overflow-hidden relative flex flex-col`) with a distinct soft canvas background that separates it from the pure white `#FFFFFF` Left Sidebar panel. Internal scrolling (`overflow-y-auto scrollbar-thin`) allows pure white `#FFFFFF` project cards and content containers to float with authentic visual depth.
  - Right Panel Persistent Top Bar (`RightPanelHeader`): Matches Magnific explore/app header down to the pixel: `bg-white/95 dark:bg-[#141414]/95 backdrop-blur-md border-b border-border/50`, announcement banner ("25% OFF Tiết kiệm với gói hàng năm", pill "Xem giá", dismissible), and right interactive utilities ("Bảng giá" pink link with pricing modal, "+ Mời" team invite modal, settings shortcut, feedback/message badge, user avatar NT).
  - Mobile responsiveness: Single floating rounded workspace card with integrated top bar (menu drawer trigger, ReCut brand, theme toggle) and 220px slide-in navigation sheet.
- **Magnific-Identical Authentication Experience (`/auth`, `/login`):**
  - Audited live Magnific authentication page via Chrome DevTools Protocol down to exact empirical layout, DOM, and CSS tokens.
  - Outer geometry framed with 8px padding (`p-2`) on canvas (`#F2F3F5` Light, `#080808` Dark), housing two floating rounded-2xl panels.
  - Left showcase panel: Full-bleed media with smooth 5-tab carousel dedicated to Beauty & Skincare Creative OS (`DNA`, `Angles`, `Scripts`, `Variants`, `Memory`), auto-advancing with smooth progress bar fill (5s duration), deep cinematic bottom gradient, title typography, and local high-res beauty assets (`skincare-dna.jpg`, `skincare-angles.jpg`, `skincare-scripts.jpg`, `skincare-ad-poster.jpg`, `skincare-memory.jpg`). The `Variants` slide features a Full HD 1080p cinematic beauty commercial video (`skincare-ad-cinematic.mp4`) with luxury studio lighting, golden serum dropper slow-motion, skin ripple effect, and golden cosmetic bottle ("AURÉLIA D'OR PARIS"), replacing earlier low-res/blurry media.
  - Right auth panel: Pixel-perfect form container (`max-w-[360px]`), centered ReCut coral/pink brand mark, "Welcome to ReCut" heading, "Continue with Google" (official multi-color icon), "Continue with Apple", and "Continue with SSO" buttons, divider, email input with active continue button, sign-up link, gradient triangle "Creative OS for Beauty & Skincare" callout, and reCAPTCHA notice. Seamless dark/light theme toggle and home navigation integrated.
- **Creative Workflow Visual & UX Refinements (Interactive Pipeline):**
  - **Dropdown Menu Hover Legibility:** Replaced `--accent` (ReCut Hot Pink) highlight on `DropdownMenuItem` focus in `dropdown-menu.tsx` and `ProjectsPage.tsx` with refined neutral hover tokens (`focus:bg-muted focus:text-foreground`), eliminating the unreadable black-on-pink hover bug.
  - **Product Image Local File Upload (`UploadPage.tsx`):** Added native computer upload button (`Tải ảnh từ máy tính`) with hidden file input, format check (PNG, JPG, WebP), 10MB file limit enforcement, `URL.createObjectURL` generation, and preview thumbnail with removal trigger alongside existing online URL input.
  - **Creative Setup Clean CTA (`CreativeSettingsPage.tsx`):** Removed duplicate suggestion chips below the Call-To-Action input field, restoring clean layout and visual breathing room while preserving canonical form bindings and tests.
  - **Content Angle Card Contrast & Harmony (`ContentAnglesPage.tsx`):** Removed muddy gray backgrounds and illegible white text on active cards in Light Mode. Implemented high-contrast `border-2 border-primary bg-primary/[0.03] dark:bg-primary/[0.08]` card container, bold dark titles, primary rank badges, and crisp recommendation pills.
  - **Script & Storyboard Visual Hierarchy & Typography (`ScriptPage.tsx`):** Overhauled script evaluation view:
    - Fixed left script selector cards to eliminate washed-out white text in Light Mode.
    - Upgraded detail header with glowing AI badge, Geist heading typography, and colored metadata chips.
    - Introduced dual-track Scene Timeline with semantic phase nodes (`HOOK` rose, `REVEAL` indigo, `DEMO` amber, `CTA` emerald), quote-styled Voice-over dialogue, and previously omitted Visual Cue camera direction prompts.
    - Added interactive audio demo player with playback simulation, digital timer, and animated equalizer waves.
    - Polished strategic reasoning cards, reference tags, and multi-colored pacing distribution bar.
- **Beauty Intelligence Projects Page Redesign (`/app/projects`):**
  - Re-architected from clunky single-column horizontal banner stacks (~300px each) into a modern creative studio gallery aligned with Magnific standards and dedicated to Beauty & Skincare short-form video advertising.
  - "Tiếp tục công việc" section featured cards (`FeaturedProjectCard`) enhanced with spacious luxury dimensions (`min-h-[260px] sm:min-h-[275px]`, `p-3 sm:p-4`, `gap-4 sm:gap-5`): vertical 9:14 short-form video thumbnail previews (`min-h-[220px] sm:min-h-[245px]`), spacious insight diagnostic panels, and prominent uncompressed `h-10 px-4` action buttons with generous breathing room (`pt-3.5 pb-0.5 border-t border-border/60`).
  - Replaced all non-beauty mock assets (e.g. cat statue in Glow Serum) with high-aesthetic cosmetic & skincare video frames (`serum-application.jpg`, `botanical-set.jpg`, `clay-mask-routine.jpg`).
  - Project Cards (`ProjectGridCard`, `ProjectListCard`, `ProjectMobileCard`) engineered for Beauty Intelligence:
    - Mode badge: `✨ Generation` (subtle pink/rose glass) vs `⚡ Optimizer` (indigo/slate glass).
    - Platform chip (`TikTok`, `Meta Reels`, `YouTube Shorts`), duration, and aspect ratio (`9:16`).
    - Beauty Intelligence diagnostic pills: Drop-off hook retention alerts, creative angles ("Glow-first transformation"), single interventions, and experiment learnings with validation confidence.
    - Compact pipeline steppers (`Bước 4/7 · Strategy`) and positive/weak-toned metric chips (CTR, CPA, Purchases).
    - Smooth hover micro-interactions: media zoom, center play trigger, 3-dots action menu, and primary continuation link.
  - Dual view modes: Standard responsive 3-column Grid view (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5`) and sleek horizontal List view with synchronized filter tabs (`Tất cả`, `Generation`, `Optimizer`), category dropdowns, platform filters, and search.
  - Project details modal dialog (`Dialog`) for instant inspection, pipeline continuation, and project templating.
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

FOUNDATION-01's final scope check exits 1 because concurrent changes after the reviewed baseline include protected `src/index.css`, `src/layout/AppShell.tsx`, `src/layout/RightPanelHeader.tsx`, `src/pages/HomePage.tsx` and unrelated visual tooling. These are not FOUNDATION-01 edits and were not modified/reverted by it. Governance tests and applicable static/unit gates pass; final acceptance needs an isolated/reconciled task checkout. Do not overwrite the baseline or widen allowed paths to hide this conflict.

No blocker remains for offline TASK-UX01 acceptance. PostgreSQL/Testcontainers integration passed 16/16 and Playwright passed 3/3 with clean exit code 0. Existing development sessions on 3001/5173 were preserved; ignored test-only configuration isolated backend 3002 and frontend preview 5174 without changing tracked runtime configuration. Workflow UX and Creative Angle are complete; the next slice is ready (`CONTROL_SCRIPT_READY = YES`).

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
- **Internal pipeline:** Product Information → Product Profile → Creative Setup → Creative Angle → Control Script/Storyboard → Controlled Video Variants → Review/Export/Test.
- **Primary UI:** Sản phẩm → Thiết lập creative → Creative Angle → Script & Storyboard → Biến thể. Profile review is inline in Sản phẩm; standalone Review is deferred.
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
| `npm run test:governance` | PASS | 17/17 scope/template/ownership/negative-path tests; isolated temporary Git fixtures |
| FOUNDATION-01 task scope | BLOCKED | Checker exits 1 on concurrent protected UI/tooling deltas after the original before-edit manifest; no task scope expansion |
| `npm run lint` | PASS | 0 errors; 10 existing Fast Refresh warnings |
| `npm run typecheck` | PASS | Application and foundation TypeScript configs |
| `npm run test` | PASS | 38/38 unit/backend/contract/proxy/API tests |
| `npm run test:frontend` | PASS | 37/37 transport, mapper, Product/Profile, Setup, Angle and workflow tests; includes concurrent-edit navigation protection |
| `npm run ai:check` | PASS | Deterministic simulation smoke; no live provider claim |
| `npm run db:check` | PASS | Drizzle migration journal valid |
| `npm run db:test` | PASS | 16/16 PostgreSQL 18 + pgvector Testcontainers integration tests; clean exit code 0 |
| `npm run build` | PASS | 2644 modules; existing >500 kB chunk and stale caniuse-lite warnings |
| `npm run test:e2e` | PASS | 3/3 Playwright tests; clean exit code 0; isolated backend 3002/frontend 5174; merged Product → Setup → Angle, regeneration, explicit ONE confirmation and hard-reload recovery |
| Workflow visual QA | PASS | 56 viewport captures across Product/Setup/Angle in light/dark at 375×812, 768×1024, 1440×900, 1920×1080; Angle cards visually inspected in all eight combinations; no horizontal overflow/sidebar overlap; selected secondary text ≥4.5:1 |
| Manual offline proxy/error-state QA | PASS | 1440×900 card shows Vietnamese recovery copy, retry and support ID; no raw transport/parser message |
| `git diff --check` | PASS | No whitespace errors |

---

## 9. Next Concrete Step

**Resolve FOUNDATION-01 scope isolation; then propose FOUNDATION-02**

An isolated/reconciled checkout is needed to complete FOUNDATION-01 acceptance without attributing other tasks' changes to governance. The next proposed governance task is FOUNDATION-02 — Existing API Audit + API/Data Contract Foundation; it is not implemented here. Product readiness remains `CREATIVE_ANGLE_STATUS = DONE` and `CONTROL_SCRIPT_READY = YES`, but does not authorize this governance task to implement Script/Storyboard or any other feature.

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
