# ReCut — Current State

## 1. Current Phase

**Generation Phase 3 — Auth C2 Contract Successor FROZEN; Backend Auth DONE with verified runtime/PostgreSQL and documentation gates; Control Script runtime pending; Job P0 VERIFIED**

- **Status:** AUTH-CONTRACT-REPAIR-04 is FROZEN (Auth v1 byte-exact at SHA `e63d3f37...`, Auth v2 successor and active downgrade guard verified). AUTH-BE-02 has focused Auth/config 16/16, full Node 74/74, owned PostgreSQL Auth 5/5 and full DB 38/38 PASS on 2026-10-16. The implicit `NODE_ENV=test` HTTP bypass is removed; Auth DB setup errors now fail instead of being skipped. Backend Auth acceptance is DONE; the packaged feature branch passes docs:check, with local agent copies preserved separately in stash. Job P0 remains verified; Control Script runtime is pending.
- **AUTH_V2_CONTRACT_STATUS = FROZEN** (AUTH-CONTRACT-REPAIR-04; byte-exact v1 restored, successor v2 created with explicit lineage, active downgrade rejected, all 13 independent negative CLI probes PASS)
- **AUTH_CONTRACT_01_STATUS = FROZEN** (historical task report; predecessor manifest preserved byte-for-byte at raw SHA `e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899`)
- **AUTH_CONTRACT_GUARD_02_STATUS = DONE** (historical guard repair; predecessor path and CRLF/LF SHA verification preserved)
- **AUTH_BE_01_STATUS = DONE** (historical task report; predecessor implementation baseline)
- **AUTH_BE_02_STATUS = DONE** (900s JWT lifetime, exact 5s expiry boundary, HTTPS same-origin JWKS and 30s cooldown verified; Supabase mode requires HTTPS even with `NODE_ENV=test` unless an explicit test-only override is injected. Focused Auth/config 16/16, Node 74/74, owned PostgreSQL Auth 5/5 and full DB 38/38 PASS; the feature-branch docs gate now passes after local-only copied artifacts are kept in a separate stash.)
- **AUTH_A0_INDEPENDENT_ACCEPTANCE = PARTIAL** (C2 contract frozen and BE HTTP/PostgreSQL verified; Google sign-in/browser integration remains separate; the BE documentation gate passes)
- **CA_AI_REAL_01_STATUS = PARTIAL** (AI implementation complete; production activation target not achieved)
- **JOB_REGRESSION_BE_02_STATUS = DONE** (cancel/retry eligibility, mapper and all 25 JR/JRR cases verified; isolated PostgreSQL races/history PASS; docs dependency repaired by GOV-LINK-REPAIR-01)
- **CS_AI_01_STATUS = DONE** (AI capability/evaluation only; no Script E2E completion)
- **CS_CONTRACT_01_STATUS = FROZEN**
- **DB_MIGRATION_META_01_STATUS = DONE** (clone-safe migration packaging and local PostgreSQL replay verified)
- **BE_READY = YES**, **FE_READY = YES**, **AI_READY = YES** (frozen contract readiness, not runtime completion)
- **FOUNDATION_02_STATUS = DONE**
- **FOUNDATION_01_STATUS = DONE**
- **FOUNDATION_01_VERIFICATION = PASS**
- **AGENT_EXECUTION_GOVERNANCE_STATUS = DONE** (TASK-GOV01; governance-only)
- **BE_TEST_FIRST_01_STATUS = DONE** (testcase-first workflow/template/skill adoption only)
- **WORKFLOW_UX_STATUS = DONE**
- **FE_INSIGHT_REMOVE_01_STATUS = DONE** (two insight cards removed; frontend/demo layout validated)
- **CREATIVE_ANGLE_STATUS = DONE**
- **CONTROL_SCRIPT_READY = YES**
- **NEON_DB_01_STATUS = DONE** (shared-dev accepted schema bootstrap and read-only smoke only)
- **NEON_SHARED_DEV_CONNECTION = READY**
- **NEON_SHARED_DEV_SCHEMA = READY**
- **NEON_SHARED_DEV_DB_READY = YES** (not staging/production or full workflow E2E)
- **Last updated:** 2026-10-16
- **Next concrete step:** Backend Auth is closed; prepare CS-BE-01 and its testcase agreement as the next BE slice. Google/browser A0 integration remains owner-separated.

Product/UI readiness flags above remain historical upstream acceptance evidence, not newly reapproved
runtime behavior by CS-CONTRACT-01. CONTROL_SCRIPT_READY means prerequisite readiness, not an implemented
Control Script feature.

---

## 2. What Is Working Now

- **Backend Authentication & Identity V1 = runtime/DB/documentation DONE (AUTH-BE-02):**
  - Active [Auth v2](../../contracts/frozen/auth-contract-v2.json) và các predecessor giữ nguyên. [BE handoff](../implementation/auth-be-plan.md) gộp quyết định, config và mapping 14 Case IDs; task report gốc giữ RED/GREEN và scope evidence.
  - Required exp/iat, lifetime <=900s, exact exp + 5s rejection; HTTPS issuer-origin JWKS, 30s cooldown. Explicit AUTH_MODE, không có NODE_ENV=test bypass ngầm, không Supabase-mode dev seed/fallback.
  - Focused Auth/config 16/16, Node 74/74, owned Auth PostgreSQL 5/5 và full DB 38/38 PASS, 0 skipped trong lần retest 2026-10-16. Lock contention, collision/disabled-user, production composition và rejected-request zero writes được kiểm chứng.
  - Tài liệu BE hoàn thành được rút gọn; copied BE-run paperwork được dọn trong BE-DOCS-CLEANUP-01. Các báo cáo/test oracles gốc vẫn nguyên. Trên nhánh feature, docs:check PASS; local agent copies/skill installs được giữ trong stash riêng, không thuộc commit chức năng. Google/browser integration vẫn là handoff riêng.

- **Product Profile Job Cancellation / Atomic Retry = VERIFIED (JOB-REGRESSION-BE-02):**
  - [Repository](../../server/src/shared/persistence/postgresProductProfileRepository.ts) locks the owned, type-qualified Job before classifying retry/cancel state. Observed real PostgreSQL lock barriers verify both retry/cancel and claim/cancel orders. A stale retry cannot revive CANCELLED; worker-first cancellation returns 409 JOB_NOT_CANCELLABLE. Cancel clears current stage/errors atomically; rejected commands and replay retain input, attempts, timestamps and non-empty AI history.
  - [Mapper](../../server/src/workflows/generate-product-profile/mappers.ts) emits result only for SUCCEEDED and error only for FAILED_RETRYABLE/FAILED_FINAL. Positive cancel returns 200; a separate invalid-DTO guard retains safe 500 validation. Legacy cancelled reads omit stale error without DB writes; corrupted failure records still fail validation.
  - All 15 JR and 10 JRR acceptance IDs are mapped and PASS. Unit/HTTP 13/13 and focused PostgreSQL 17/17 independently reran on 2026-10-09. Source-bound implementation evidence retains full Node 58/58, full PostgreSQL 33/33 and isolated retry lifecycle 1/1 PASS. Before retry repair, PostgreSQL assertions caught resurrection and duplicate replay timestamp writes; no historical baseline is fabricated for BE-01.
  - [GOV-LINK-REPAIR-01](../../tasks/GOV-LINK-REPAIR-01.md) repaired eleven historical teamwork link destinations with non-link bytes preserved; full docs gate PASS. [BE-02 closure](../../tasks/JOB-REGRESSION-BE-02.md) preserves original baseline/report and attributes GOV changes separately. The historical BE-01 PARTIAL report remains unchanged; current P0 proof comes from BE-02.

- **Backend testcase-first acceptance = ADOPTED (BE-TEST-FIRST-01):** [QA workflow](../quality/backend-test-contract.md), root/scoped guidance, [BE task template](../../tasks/_templates/BE-task.md) and backend/testing skills require source-grounded Given/When/Then scenarios, Case-ID automated tests and a pre-code baseline for behavioral BE work. Expected behavior stays subordinate to frozen sources; unavailable infrastructure is not behavioral RED/PASS. The [24-case Control Script checklist](../quality/examples/control-script-testcases.md) is a starter specification only; Script automated-test mapping/execution and BE runtime remain unimplemented. Existing runtime/contracts/DB and prior completed-task evidence are preserved.

- **Neon Shared Dev Database V1 = VERIFIED (NEON-DEV-01 / NEON-DB-01):**
  - Official Neon CLI 8.0.12 authenticated with the existing profile. Project `tiny-pond-22967474`, branch `shared-dev` (`br-sweet-boat-b3p9u3p9`) created non-destructively from `production`; production/default branch unchanged. Explicit local link used `--no-env-pull --no-config`.
  - Only backend `DATABASE_URL` in ignored `.env` changed to the pooled, certificate-verified SSL connection. All unrelated environment bytes/keys and local Compose credentials were preserved; the owner-restricted local backup supports byte-exact restoration. PostgreSQL-only temporary pull was removed after verification; no credentials tracked/staged or exposed.
  - After explicit bootstrap authority and direct human confirmation, authoritative branch/endpoint/database/role and empty preflight passed. Six unchanged accepted migrations applied through the existing Drizzle/node-postgres migrator using a direct URL only in process memory; pooled `.env` and original local backup stayed byte-identical. No production SQL, source/schema-version change or business data seed.
  - Independent read-only catalog verification on 2026-10-08 matched PostgreSQL 18.6, installed pgvector 0.8.6, six ordered ledger hashes, 23 business tables/275 columns, 23 PKs, 52 RESTRICT FKs, nine uniques, 46 checks and 18 explicit indexes (50 including key indexes). Types/nullability/defaults/check-expression structure and vector objects passed; 36 JSONB/one unsized vector column, no ANN index, no extra relations/extensions or PUBLIC business grants. All business tables were empty at verification.
  - Original pooled backend `SELECT 1`, schema-backed Drizzle read-only transaction, foundation/Profile repository reads and Fastify GET injection pass with certificate-authorized TLS 1.3. Health 200 and absent-project 404 are verified; no main startup/user provisioning/job recovery/worker/provider execution. Full application E2E and production readiness are not claimed.
- **Real Creative Angle AI = IMPLEMENTED / mock VALIDATED (CA-AI-REAL-01):**
  - [Isolated installed-SDK adapter](../../ai/providers/creative-angle-openai.ts), [explicit factory](../../ai/providers/creative-angle.ts), [production prompt/exact context](../../ai/prompts/creative-angle.ts) and [candidate-quality/provenance boundary](../../ai/capabilities/creative-angle-real.ts) consume current canonical generated IO. No contract, BE/FE, persistence/lifecycle or existing deterministic-generator edits.
  - Canonical structured three-candidate result; exact grounding, distinct-type/duplicate-hook, concrete-direction, whyFits product/platform/duration/rationale, representative claim-safety and known Setup constraint guards. These are conservative heuristics, not proof of arbitrary semantic safety or real model quality. Model content is not replaced by production templates or a silent fake fallback.
  - [AI evaluation](../../ai/evaluation/creative-angle-real.test.ts) PASS 20/20 using hand-authored mock content for serum, sunscreen without SPF, moisturizer, cosmetics and sparse profiles in vi/en. Tests include malformed/refused/incomplete output, classified errors, actual SDK timeout abort/zero retries, trusted provenance/key order and input snapshot integrity. Existing Node tests 38/38 and unchanged Script AI tests 17/17 PASS; live calls not run.
  - AI-valid free-form output was reproducibly rejected by the unchanged BE validator as AI_ANGLE_GROUNDING_INVALID because its policy requires deep equality to deterministic templates. Fake still passes. Real adapter is not wired into application composition; no production-ready activation claim.

- **Control Script AI = IMPLEMENTED / offline VALIDATED (CS-AI-01):**
  - [Stateless capability](../../ai/capabilities/control-script-generation.ts), [explicit factory](../../ai/providers/control-script.ts), [versioned prompt/context](../../ai/prompts/control-script.ts) and [isolated OpenAI adapter](../../ai/providers/control-script-openai.ts) consume the frozen generated IO unchanged. No BE/FE/DB/lifecycle mutation.
  - Offline templates preserve selected directions, supplied identity/angle-grounded benefit copy, Setup language/duration/CTA and contiguous millisecond scenes. Descriptor-matching provenance hashes exact JSON.stringify input order; clock-based execution timestamps remain honest. Conservative vi/en templates reject unsupported configurations explicitly; see [limits and handoff](../../ai/README.md#control-script-handoff).
  - [AI evaluation](../../ai/evaluation/control-script.test.ts) PASS 17/17: serum/demo, sunscreen/problem-solution, moisturizer/routine, missing facts, English/30s/format/tone/voice, CTA/claims, 5–300s timing, long directions, bad shape/provenance and mock SDK request/errors. Existing Node suite 38/38 and Script contract/reference suite 13/13 PASS. No live provider or semantic marketing quality claim from mocks.
  - AI result Ajv/provenance/timeline/setup/CTA/evidence checks are candidate-quality checks. BE still owns authoritative context/ownership, claim safety, jobs and artifact validation/persistence. Script E2E remains NOT DONE.

- **Control Script / Storyboard V1 Contract = FROZEN (CS-CONTRACT-01):**
  - [Semantic SOT and BE/FE/AI handoffs](../product/control-script-contract.md), [frozen semantic revision](../../contracts/frozen/control-script-v1.json), generated DTOs and contract fixtures are verified. Five public Script operations remain contract-only: totals 26 public operations (21 implemented), 49 shared definitions, four implemented in-process AI capabilities; Script capability added by CS-AI-01, no public activation.
  - Draft editing, approved copy-on-write, immutable version/control lineage, explicit confirmation, stale-context guards, ordered timed scenes and reused Job linkage are defined. Existing Angle readiness, Error/Provenance and old operations keep their meanings. CONTROL_SCRIPT result kind requires regenerated closed consumers before future activation.
  - Applicable contract/generation/drift/type/unit/frontend/AI smoke/database journal/build/docs/boundary/scope gates PASS; governance 104/104. No FE/BE/AI runtime, database schema/migration, provider, auth/security or media implementation changed. Semantic/concurrency/safety behavior remains future BE/AI validation, not a claim from contract fixture tests.
  - Initial 52 dirty status entries preserved; exact task-local comparison uses the original before-edit manifest. Local audit/design/matrix/change/review/report/evidence are under `.agent-runs/cs-contract-01/`; no fabricated independent owner signatures or Git revision.

- **API / Data Contract Foundation = DONE (FOUNDATION-02):**
  - [Canonical foundation](../architecture/api-contract-foundation.md) verifies 21 public operations, 36 shared definitions and three in-process AI capabilities, with owner/consumer/service/persistence/test tracing. Public OpenAPI and internal capability schemas remain distinct authorities; no historical freeze approval invented.
  - Transport/application/domain/DB/AI/UI mapping boundaries, compatibility/versioning, real error envelopes and operation-specific jobs/retry/idempotency are documented. Existing DTO-coupled ports and lossy views remain explicit legacy, not mass-refactored.
  - Existing contract tooling eagerly compiles shared and inline/component schemas with Ajv alongside OpenAPI structure/ref checks. 11 new governance regressions bring the suite to 90/90, covering invalid unused schemas, generated drift, actual registration/auth, same-name DTO duplication and inward domain imports.
  - Public spec description and stale contract-path prose corrected only; generated byte hashes, internal spec, shared schema and runtime validator unchanged. No API semantics, FE/BE/AI runtime, database, migration, auth or business behavior changed. Reviewed initial dirty scope preserved; DB runtime/E2E/visual results below remain historical, not rerun here.
- **Agent Execution Governance = DONE (TASK-GOV01):**
  - Canonical [execution policy](../architecture/agent-execution-policy.md): pre-authorized autonomy inside approved task intent, never autonomous product-intent changes. Root/Claude/scoped guidance and five task templates are aligned; explicit prompts can automatically become concise READY/ACTIVE specs.
  - Routine blockers are self-resolved within a three-cycle repair budget; necessary support is recorded with exact path, necessity, preserved intent and validation. HARD_STOP remains for destructive/security/product-intent/contract-breaking/production/billing/external irreversible decisions and unauthorized hard boundaries.
  - `GOVERNANCE_POLICY` permits governance/docs/tooling, no business implementation. Scope tooling accepts narrowly recorded neutral support while retaining protected paths, product ownership, contract/generated guards and immutable initial-manifest evidence. Existing INTEGRATION/GOV compiler-cache untracking restriction is unchanged; no blanket generated exemption.
  - Applicable docs/boundary/lint/type/unit/contract/governance/scope/diff checks pass. No business source, API/schema/migration, provider, auth or product flow changed; unrelated product validation/readiness below was not rerun or amended by TASK-GOV01.
- **Repository Agent Governance (FOUNDATION-01):**
  - AGENTS is the single global authority/reading order; CLAUDE is a thin adapter. Existing architecture owns explicit module boundaries; ownership uses actual BE/FE/AI/shared/generated/migration/governance paths.
  - Contract lifecycle/review policy, slice registry and five task templates establish layer roles, hard protections and standard reporting; execution/support/recovery now follows TASK-GOV01. Existing machine contracts remain unchanged; historical freeze approvals are not invented.
  - `task:check` detects protected/unrecorded outside paths, ordinary layer crossing, unauthorized source-contract/generated changes, additions/deletions/rename endpoints and re-edits to initially dirty files. Reviewed local baselines bind HEAD/task authority/ownership. The original FOUNDATION-01 run passed 17/17 governance tests; current coverage is recorded below.
  - FOUNDATION-01.1 resolved scope isolation using the existing reviewed-manifest mode: all 19 original-owned path deltas retain original pre-edit hashes/presence, while 72 historical foreign deltas are recorded separately and frozen at the follow-up's initial state. Original evidence/authority/protection remain intact; a simulated later protected UI re-edit still fails. This is local isolated path-scope verification, not whole-checkout cleanliness or line-level attribution of later governance overlays. No product implementation changed. No CI/branch protection/CODEOWNERS accounts are configured; maintainer configuration remains TODO.
- **Workflow UX Consolidation (TASK-UX01):**
  - Exactly five primary UI steps: **Sản phẩm → Thiết lập creative → Creative Angle → Script & Storyboard → Biến thể**. The seven internal domain responsibilities and backend contracts are unchanged; standalone Review is deferred from primary navigation.
  - Intermediate Product Review screen (`AnalyzePage`) eliminated from primary user flow: filling product info on `UploadPage` auto-confirms profile prerequisites in background and navigates directly to **Thiết lập creative** (`/app/projects/:projectId/creative-settings` and demo). `ProductStagePage` defaults to `UploadPage`.
  - Creative Angle uses the canonical 4-card UI (`ContentAnglesPage`, "Chọn góc nội dung" featuring Proof-first Demo, Benefit-first Hook, Problem → Solution and Review-led UGC). Its recommendation grid fills the main workspace; the product insight summary card is absent. Footer actions stack on mobile and retain a row from the sm breakpoint. The legacy 3-column screen (`CreativeAnglePage`, "Chọn một hướng sáng tạo") remains outside user routing with its unit tests preserved.
  - Creative Setup configuration fills the main workspace without the "Insight từ Hồ sơ sản phẩm" card or its sidebar-only profile query. It has one primary save-current-values → confirm → continue action. Optional draft saving, approved-version semantics and dirty/edit-revision protection remain intact; newer edits during requests prevent stale navigation. FE-INSIGHT-REMOVE-01 verified both demo pages in light/dark at four viewports, remaining selection/navigation actions and the separate five-stage rail.
  - Stepper re-architected from clunky center-screen horizontal wizard into an **Editorial Catalogue / Table of Contents right-rail** (`GenerationStepper` inside `GenerationWorkflowShell`): positioned as a sticky right column (`xl:sticky xl:top-4 w-[250px]`) inspired by high-end publication layouts (Substack/Linear/Notion). Features clean typography, stage descriptions (`Product DNA & Phân tích`, `Mục tiêu, nền tảng & CTA`, etc.), left indicator bar for active/confirmed steps, lock states, and full vertical space liberation for the main creative workspace.
  - Verified five-step layout, keyboard accessibility, 5-button contract preservation, no horizontal overflow/sidebar overlap and selected-card secondary text contrast ≥4.5:1 in light/dark at all viewports.
- **Creative Angle Vertical Slice:**
  - Latest confirmed Product Profile and Creative Setup prerequisites and project ownership are enforced by the backend. Confirmed setup fields are inherited unchanged, not duplicated as editable angle configuration.
  - Contract-first state/generate/confirm APIs use generated public DTOs and validated internal capability input/output. Generation creates exactly three structured, distinct, explainable candidates with Profile/Setup grounding and simulated provenance; no predicted performance or winner ranking.
  - Existing `creative_angles`, `jobs` and `ai_runs` persist candidate identity, batch, context and structured evidence. Project-locked transactions serialize same-key generation, reject different-key active generation, confirm ONE active candidate, preserve historical confirmed references and reject stale context/results.
  - Existing dispatcher runs the deterministic offline Creative Angle provider; schema, provenance, grounding and controlled-template policy validate before atomic candidate/AI-run/Job success. Retry retains Job identity with a three-attempt budget; interrupted runs and cancellation are recoverable.
  - Current routing audit: both demo and project `/angles` routes render `ContentAnglesPage`, which uses demo candidates and local selection. The API-backed `CreativeAnglePage` has TanStack Query/explicit confirmation/recovery unit coverage but is not routed. Persisted backend Angle behavior retains prior evidence; server-backed approval through the currently routed UI needs separate integration verification. FE-INSIGHT-REMOVE-01 changes presentation only.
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
- **PostgreSQL Runtime:** Local Compose acceptance retains PostgreSQL 18.6, pgvector 0.8.6 and six migrations/23 tables. Active `.env` now targets independently verified, initialized Neon shared-dev with the same accepted physical schema; no business rows seeded.
- **Product Profile Persistence:** Products, versioned source snapshots, Product Profile versions, jobs, AI runs, confirmation and project-stage state are persisted through repository contracts. Profile completion commits AI run, Profile version, Job success and project stage atomically.
- **Job Lifecycle:** QUEUED → RUNNING/ANALYZING → SUCCEEDED, FAILED_RETRYABLE or FAILED_FINAL is persisted. Retry reuses the Job ID; invalid output is final; interrupted work recovers according to the three-attempt budget.
- **AI Boundary:** Deterministic fake Product Intelligence proves the complete workflow offline. An OpenAI Responses structured-output adapter exists behind the same provider interface and is selected only by explicit server configuration.
- **Recovery:** Browser refresh restores Product, latest Profile, active/completed Job snapshots, Creative Setup and Creative Angle state from PostgreSQL. Confirmed state remains authoritative after subsequent refreshes.
- **Automated Coverage:** Node tests, Vitest/React Testing Library, PostgreSQL Testcontainers and Playwright cover Product/Profile, Creative Setup and Creative Angle, including rejected AI output, prerequisites, ownership, generations/history, concurrency, interrupted execution and refresh recovery.

---

## 3. What Is Not Yet Complete

- **Shared-dev application acceptance:** Connection/schema bootstrap and read-only backend smoke are complete; full worker/bootstrap/generation/UI E2E against shared-dev was not run. No data was seeded during NEON-DB-01. Existing local workflow acceptance remains separate; future shared-data writes need scoped authority, and production identity/deployment remains unimplemented.
- **API Legacy Follow-ups:** Job cancel/retry and PostgreSQL verification are complete in BE-02. Legacy compatibility-wrapper validation/atomicity, ASCII Id vs UUID storage, Profile current-input retry, Setup duration/tone/voiceConfig round-trip and existing-Profile regeneration polling limits remain separate findings; BE-02 did not repair them.
- **Real Provider Runtime Verification:** Product Intelligence, Control Script and Creative Angle OpenAI adapters are implemented. Script/Angle SDK request/output/error behavior is mock-validated only; live execution and creative/language/claim-safety quality remain TODO VERIFY. Creative Angle application still selects deterministic reasoning and its BE policy rejects free-form output; real activation and authoritative free-form safety acceptance are not implemented. No paid call was run.
- **Distributed Job Execution:** The polling dispatcher runs inside the Fastify web process. PostgreSQL stores business Job state, but pg-boss leasing and a separate worker process remain future work.
- **Production Identity / Deployment:** Backend Auth is DONE; real-browser/production integration acceptance remains PARTIAL as above. Frontend Auth, real Supabase browser sessions, rate limiting, production secrets, deployment and observability remain future work.
- **Later Generation Stages:** Control Script/Storyboard V1 contract is FROZEN and AI capability is implemented/offline validated; its routes, persistence/worker and frontend integration are not implemented. Pattern Retrieval, Intervention Selection, Controlled Variant Generation and Video Render/Export remain outside this slice. The wider demo remains frontend-local.
- **Production Media Ingestion:** Product URLs are stored as metadata only; there is no scraper, upload, SSRF-sensitive ingestion or production object storage flow.

---

## 4. Current Blockers

AUTH-BE-02 negative paths pass focused Auth/config 16/16 and owned PostgreSQL 5/5, with full Node 74/74 and DB 38/38 PASS on 2026-10-16. Auth v2 is FROZEN under AUTH-CONTRACT-REPAIR-04 with a 900s maximum token lifetime, required `iat`, exact 5s expiry tolerance, HTTPS same-origin JWKS and 30s cooldown. The packaged feature branch passes docs:check; untracked local agent copies are recoverable in a separate stash. BE Auth has no remaining gate blocker; live Google OAuth integration is separate from BE acceptance. A0 independent acceptance remains PARTIAL, not DONE.

No Neon connection/schema bootstrap blocker remains. NEON-DB-01 independently verified the accepted
physical schema and read-only backend integration. The merged checkout also passes isolated
Testcontainers acceptance (33/33) on 2026-10-09 after Docker recovery. No shared-dev business-write
or ordinary E2E validation was run; original local configuration remains recoverable and production
readiness is not claimed.

Real Creative Angle production activation is blocked by BE-owned exact-template acceptance in
[validator](../../server/src/integrations/ai/creative-angle.ts), fake-only [composition](../../server/src/main.ts)
and missing private-error classification in [workflow](../../server/src/workflows/creative-angle/service.ts).
CA-AI-REAL-01 finishes its safe AI implementation/evaluation, but cannot achieve READY FOR PRODUCTION
ACTIVATION without separately authorized BE/INTEGRATION work and reviewed safety acceptance. The
blocker is reproduced offline with valid AI output, not inferred from a folder name. No contract gap.

No CS-AI-01 offline acceptance blocker remains; the frozen contract is unchanged. BE and FE Script
runtime remain separate unimplemented owner work. AI mocks do not prove live model quality,
application/DB/UX behavior or claim-safety acceptance. FOUNDATION-02, FOUNDATION-01/01.1 and TASK-GOV01
retain their prior DONE evidence. Product Profile cancel/retry, mapper isolation and real PostgreSQL concurrency/history are verified by JOB-REGRESSION-BE-02; its docs dependency is resolved. No Job P0 acceptance blocker remains.

The routed Creative Angle page currently uses local demo candidates/selection even for project
routes; reconnecting persisted server-backed approval is separate FE/INTEGRATION work. The
FE-INSIGHT-REMOVE-01 card removal is complete and does not establish that integration or rerun DB E2E.

Historical offline TASK-UX01 acceptance: PostgreSQL/Testcontainers integration passed 16/16 and Playwright passed 3/3 with clean exit code 0. Existing development sessions on 3001/5173 were preserved; ignored test-only configuration isolated backend 3002 and frontend preview 5174 without changing tracked runtime configuration. Workflow UX/Creative Angle and `CONTROL_SCRIPT_READY = YES` remain prior product state; FOUNDATION-02 did not rerun or grant implementation authority from those gates.

Live OpenAI adapter verification remains **TODO VERIFY** and requires external credentials/model configuration. This does not block the verified fake-provider architectural proof.

---

## 5. Architecture / Tech Stack Baseline

- **Frontend:** React 18, Vite 5, TypeScript 5, React Router, Tailwind CSS, Zustand for local/demo state, TanStack Query for server state
- **Backend:** Node 22.14 verified locally, TypeScript ESM, Fastify 5 modular monolith, Pino
- **Contracts:** OpenAPI 3.1, JSON Schema 2020-12, Ajv 2020, generated TypeScript DTOs
- **Database:** PostgreSQL 18.6, pgvector 0.8.6, Drizzle ORM/Kit, bounded `node-postgres` Pool
- **Async Work:** PostgreSQL `jobs` business records and an in-process polling dispatcher; pg-boss remains the accepted future distributed executor
- **Storage:** PostgreSQL metadata plus repository-local demo media; S3-compatible object storage remains a future adapter
- **AI Orchestration:** Four deterministic capabilities verified; Product Intelligence/Script/Creative Angle OpenAI adapters implemented, live runtime/quality TODO VERIFY. Angle and Script factories remain AI-owned, awaiting authorized BE composition; Angle additionally needs approved free-form acceptance/error mapping.
- **Testing:** Node test runner via `tsx`, Vitest/React Testing Library, Testcontainers PostgreSQL/pgvector, Playwright, static boundaries and contract drift checks

> See canonical SOT: [`docs/engineering/tech-stack.md`](../engineering/tech-stack.md).

---

## 6. Database State

Business-slice database claims below retain prior evidence. DB-MIGRATION-META-01 reverified migration
packaging, local PostgreSQL setup/repeat and isolated legacy/partial-history compatibility on 2026-10-08.
CS-CONTRACT-01 itself reran only `db:check`; existing SQL/schema are unchanged. Script/scene JSONB
mapping is audited contract design; Script persistence/concurrency is not yet implemented or verified.
NEON-DB-01 separately initialized the empty shared-dev branch from the six accepted migrations and
verified its catalog/ledger/vector plus read-only backend adapters on 2026-10-08. Historical local
and Testcontainers acceptance does not establish full shared-dev workflow acceptance.

- **Logical DB:** VERIFIED — 23 tables in [`database/schema/recut-db-v1.dbml`](../../database/schema/recut-db-v1.dbml) and the SQL reference.
- **Physical Drizzle schema:** VERIFIED — [`server/src/shared/database/schema.ts`](../../server/src/shared/database/schema.ts).
- **Migrations:** VERIFIED — six unchanged SQL migrations apply from a fresh clone; required [journal](../../database/migrations/meta/_journal.json) and generated latest schema snapshot are now included rather than ignored. The original ignored metadata was never tracked; see [restoration/compatibility policy](../../database/README.md#required-migration-metadata). Applied hashes/timestamps remain intact; unknown/reordered history is rejected.
- **Active Neon shared-dev:** VERIFIED on 2026-10-08 — project `tiny-pond-22967474`, branch `shared-dev` (`br-sweet-boat-b3p9u3p9`), endpoint `ep-noisy-snow-b36io6e9`, database `neondb`, PostgreSQL 18.6 (c021049), installed vector 0.8.6, client TLS 1.3. Exact six-row Drizzle ledger/hash/order and 23-table/275-column catalog matched accepted V1: 23 PKs, 52 RESTRICT FKs, nine uniques, 46 checks, 18 explicit/50 total indexes, 36 JSONB and one unsized vector. Only public/drizzle user schemas and expected relations; zero business rows at verification, no PUBLIC business-table grants. No production SQL executed.
- **Backend/Drizzle smoke:** VERIFIED — original pooled config, schema-backed READ ONLY transactions, foundation/Profile repository reads and Fastify health/DB-backed absent-project GET injection; no startup/worker/provider or business-write execution. Direct migration URL was process-only; ordinary `.env`/backup unchanged.
- **Local PostgreSQL baseline:** VERIFIED (historical) — PostgreSQL 18.6, installed pgvector 0.8.6 and exactly 23 public business tables. Original local `.env` securely backed up and byte-exact restoration verified in memory during NEON-DEV-01; local Compose variables unchanged.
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

NEON-DB-01 verified its empty preflight, six accepted migrations, physical catalog/ledger/vector,
read-only Drizzle/repository/Fastify smoke, secrets/restore and scoped static/governance/unit/build
gates on 2026-10-08. It did not run full backend startup or shared-data E2E; Docker was unavailable
for its isolated db:test then. BE-02 and this merge review independently ran isolated PostgreSQL
tests on 2026-10-09.
FE-INSIGHT-REMOVE-01 verified typecheck, lint, 37 frontend tests, production build, boundaries, docs,
task scope and a browser matrix for the two demo pages. Other rows retain prior task evidence:
CA-AI-REAL-01 verified contract drift, Node tests, offline factory/capability smoke and targeted
real-Angle/Script AI evaluation. DB/full E2E and live model quality were not rerun for this UI task.

| Command | Status | Notes |
|---|---|---|
| `node --import tsx --test tests/auth.test.ts tests/auth-config.test.ts` | PASS | AUTH-BE-02: 16/16 focused unit/HTTP/config tests; includes a RED→GREEN regression showing `NODE_ENV=test` alone cannot bypass HTTPS in Supabase mode. This test count is not the number of Case IDs. |
| `node --import tsx --test --test-concurrency=1 tests/database/auth.test.ts` | PASS | AUTH-BE-02: 5/5 on owned PostgreSQL Testcontainers, 0 skipped on 2026-10-16; observed Fastify lock contention, production `composeApp` dev-seed isolation and rejected-request 0-write assertions. Migration/setup failures are no longer classified as unavailable runtime. |
| AUTH-CONTRACT-REPAIR-04 / AUTH-BE-02 scope | PASS (local comparison) | AUTH-CONTRACT-REPAIR-04 has its own pre-repair baseline; the BE continuation's reviewed `review-fix-20261016-baseline.json` sees only three BE-owned path deltas. The local path checker does not attest semantic correctness or historical chronology. |
| Independent Auth negative probes / hardening | PARTIAL A0 acceptance | Active Auth v2 downgrade guard and BE negative paths verified; BE documentation passes on the feature branch; real Google/browser acceptance remains outside this BE task. |
| `npm run docs:check` (packaged A0 feature branch) | PASS | Local agent artifacts/skill installs are preserved separately in stash; the historical audit reference now points to durable task evidence. No validator or CONTRACT/GOV copy was modified. |
| A0 plan / documentation routing | PASS (docs only) | AUTH-DOCS-01: docs links, task metadata, reviewed baseline scope and diff checks; no auth runtime tests or new runtime acceptance claim |
| `node --import tsx --test tests/job-regression.test.ts` | PASS | BE-02: 13/13, independently rerun 2026-10-09; positive cancel and negative validator guard separated |
| `node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts` | PASS | BE-02: 17/17, independently rerun 2026-10-09; owned Testcontainers, observed race orderings, history and full retry replay |
| Server non-regression suites | PASS | JOB-REGRESSION-BE-01: `tests/product-profile.test.ts` 4/4 PASS, `tests/error-handling.test.ts` 12/12 PASS |
| Neon bootstrap / physical verification | PASS | NEON-DB-01: verified empty shared-dev, six unchanged accepted migrations/ledger hashes; vector 0.8.6, exact 23 tables/275 columns, 23 PKs/52 FKs/9 uniques/46 checks/50 indexes, no business rows or PUBLIC grants |
| Neon backend/Drizzle read-only smoke | PASS | NEON-DB-01: original pooled config and TLS 1.3, schema-backed READ ONLY selects/repository reads; Fastify inject health 200 and DB-backed absent-project 404; no workers/listener/provider |
| Neon env/backup/secret checks | PASS | NEON-DB-01: .env/backup unchanged, original local restoration byte-exact in memory, secrets ignored/untracked/unstaged and private ACLs; direct credentials memory-only, no temporary credential file |
| NEON-DB-01 task scope | PASS | Immutable reviewed content baseline preserves five initial NEON-DEV-01 dirty paths; exact task-local doc/spec deltas, including overlays on two prior docs. Ignored tools and external DB writes separately reviewed, not attested by path checker |
| NEON-DEV-01 task scope | PASS | Clean checkout before deriving task; immutable baseline includes only the authorized spec. HEAD/authority-bound content comparison; ignored credentials/local tools and external actions separately reviewed, not attested by path checker |
| `npm run contracts:validate` | PASS | Rerun 2026-10-16: public/internal schemas and the active Auth v2 successor lineage validate; prior Control Script freeze evidence remains. |
| `npm run contracts:generate` | PASS | Public/internal DTOs regenerated from canonical sources only |
| `npm run contracts:check` | PASS | Rerun 2026-10-16: generated public/internal types synchronized with Auth v2 active security. |
| `npm run boundaries:check` | PASS | Rerun 2026-10-16: FE/BE/AI static import boundaries passed. |
| Job P0 task scopes | PASS | GOV original content baseline: 3 paths; BE-02 closure baseline: task/current-state only. Original BE manifest retained, with separately authorized GOV changes attributed by owner; excludes ignored/external writes |
| Real Angle AI evaluation | PASS | CA-AI-REAL-01: `node --import tsx --test ai/evaluation/creative-angle-real.test.ts`, 20/20 offline SDK + hand-authored mock quality fixtures |
| Real Angle activation probe | BLOCKED (verified) | AI-valid free-form mock output fails existing BE exact-template policy; fake still passes, no network/DB |
| CA-AI-REAL-01 task scope | PASS | Immutable before-edit content baseline binds HEAD/authority and preserves ten prior CS-AI-01 dirty files. Task-local paths only; not semantic/ignored/external attestation |
| FE-INSIGHT-REMOVE-01 task scope | PASS | Immutable before-source-edit baseline preserves 17 prior CS/Angle AI dirty paths; exact task-local content deltas only. Path comparison excludes ignored captures/scripts and is not whole-tree/semantic attestation |
| Script AI evaluation | PASS | CA-AI-REAL-01 reran unchanged suite: `node --import tsx --test ai/evaluation/control-script.test.ts`, 17/17 offline + mock SDK |
| Script contract/reference tests | PASS | CS-AI-01: `node --test tests/governance/control-script-contract.test.mjs`, 13/13 |
| CS-AI-01 task scope | PASS | Clean checkout before deriving task; immutable baseline contains only the new authorized spec. HEAD/authority-bound content comparison; exact paths only, not semantic/ignored/external attestation |
| `npm.cmd run test:governance -- --test-concurrency=1` | PASS | Rerun 2026-10-16 with TEMP/TMP inside workspace: 115/115, 0 skipped; the default sandbox Temp path first caused ten fixture Git permission failures unrelated to contract behavior. |
| AUTH-CONTRACT-GUARD-02 task scope | PASS | Reviewed local before-edit content baseline: validator, governance test, task spec and recorded documentation support only; initial mixed dirty work preserved. Scope checker does not attest semantics or ignored files |
| Backend/testing skill validation | PASS | BE-TEST-FIRST-01: skill-creator quick_validate.py accepts both existing skills after workflow alignment |
| CS-CONTRACT-01 task scope | PASS | Original before-edit hashes/HEAD/authority/ownership; initial 52 dirty entries preserved; 23 task-local non-ignored paths, local path-only evidence, not whole-tree/ignored-file attestation |
| FOUNDATION-02 task scope | PASS | Reviewed immutable original before-edit manifest; HEAD/task/ownership binding, initial 42 dirty paths preserved; path-only local evidence, not CI/whole-tree cleanliness |
| TASK-GOV01 task scope | PASS | Reviewed original before-edit manifest, bound to explicitly authorized governance metadata/ownership; unrelated initial dirty work excluded, not discarded |
| FOUNDATION-01 task scope | PASS | Reviewed reconciled local manifest: final 20 paths = 19 original-owned deltas + separately attributed follow-up spec status; 72 foreign historical deltas preserved, original authority unchanged, no expansion/bypass; not a CI/full-tree attestation |
| FOUNDATION-01.1 task scope | PASS | Machine ID FOUNDATION-01-1; immutable mini-task before-edit manifest detects exactly task spec, original task closure and current-state; protected UI re-edit negative probe also passes |
| `npm run lint` | PASS | Rerun 2026-10-16: 0 errors, 10 existing FE Fast Refresh warnings. |
| `npm run typecheck` | PASS | Rerun 2026-10-16: application and foundation TypeScript configs. |
| `npm run test` | PASS | 74/74 rerun on 2026-10-16 with loopback access; the earlier 58/58 merge and 38/38 NEON-DB-01 results remain historical. |
| `npm run test:frontend` | PASS | FE-INSIGHT-REMOVE-01: 37/37 transport, mapper, Product/Profile, Setup, Angle and workflow tests; includes concurrent-edit navigation protection |
| `npm run ai:check` | PASS | CA-AI-REAL-01: four deterministic capabilities plus explicit Angle factory's fake mode; no live provider claim |
| `npm run db:check` | PASS | Rerun 2026-10-16: migration metadata check; no schema or migration edits in AUTH-BE-02. |
| Local migration setup / inspect / repeat | PASS | DB-MIGRATION-META-01: PostgreSQL 18.6, pgvector 0.8.6, 23 tables and six unique applied migrations in recut_dev |
| Local migration compatibility checks | PASS | DB-MIGRATION-META-01: four focused PostgreSQL scenarios in isolated task-created databases: fresh/repeat, complete legacy history, partial legacy history plus pending SQL, unknown-history rejection; temporary databases removed |
| `npm run db:test` | PASS | Owned Testcontainers 38/38, 0 skipped on 2026-10-16, including Auth 5/5 and Job regression 17/17; the earlier 33/33 result belongs to the 2026-10-09 checkout. No shared Neon mutation. |
| `npm run build` | PASS | Rerun 2026-10-16: 2643 modules; existing >500 kB chunk and stale caniuse-lite warnings. |
| `npm run test:e2e` | PASS (historical); NOT RUN (NEON-DB-01) | Prior isolated 3/3 on backend 3002/frontend 5174; shared-dev E2E not run because ordinary E2E starts mutation-capable workers |
| Workflow visual QA | PASS | FE-INSIGHT-REMOVE-01: 16 demo Setup/Angle route/theme/viewport combinations and 32 captures at 375×812, 768×1024, 1440×900, 1920×1080. Both cards absent, main content fills released width, no horizontal overflow/sidebar overlap, remaining actions and selection work in both themes, zero page errors. Prior Product/contrast evidence retained; no new server/DB integration claim |
| Manual offline proxy/error-state QA | PASS | 1440×900 card shows Vietnamese recovery copy, retry and support ID; no raw transport/parser message |
| `git diff --check` | PASS | Rerun 2026-10-16: no whitespace errors; Git newline-conversion warnings only. |

---

## 9. Next Concrete Step

**Complete independent A0 acceptance after verified BE handoff**

Auth v2 is frozen by AUTH-CONTRACT-REPAIR-04 and AUTH-BE-02 is DONE: fresh Node 74/74, owned PostgreSQL 38/38, governance 115/115 and feature-branch documentation gates pass. Separate Google/browser sign-in integration acceptance is still required before calling all A0 complete. Backend closure grants no authority to change another owner's implementation.

In parallel, CS-BE-01 remains the next Generation slice under the frozen Control Script contract:
five routes plus reused Job orchestration, transactional scene versioning, and testcase-first acceptance.
Shared-dev connection and Database V1 bootstrap remain verified for read-only use. Real Angle activation
remains separate BE/INTEGRATION work requiring reviewed free-form grounding/claim-safety acceptance.
Shared-data writes, startup, paid providers or production deployment are not inferred from READY
flags. Use an owned isolated database for mutation tests.

Real Angle adapter/factory and mock evaluation are available. A separate BE/INTEGRATION task must
review free-form grounding/claim-safety acceptance alongside the retained deterministic policy,
map private AI error/transient classifications into existing failure semantics, and compose explicit
provider selection using existing configuration conventions. Preserve ownership, atomic persistence,
three-attempt retries and offline CI; verify negative outputs and recovery before live activation.
Live model access and actual creative/language/safety quality require separate verification.

The existing Control Script AI handoff also remains available for its separate BE task:

CS-CONTRACT-01 is FROZEN and CS-AI-01 supplies a callable AI handoff against
[the pinned contract](../../contracts/frozen/control-script-v1.json) and
[handoffs](../product/control-script-contract.md). BE needs five routes, Job dispatch, transactional
version/confirmation/context guards and PostgreSQL evidence; FE needs editor/polling/recovery and safe
errors. BE must call the explicit AI provider/capability boundary and independently validate context,
ownership, semantic/claim safety and trusted provenance before atomic persistence. Consumer upgrades
precede activation of new CONTROL_SCRIPT Job results. No BE/FE runtime is implemented by CS-AI-01.
Product Profile cancel/retry and SQL proof are complete in JOB-REGRESSION-BE-02; original BE-01
history remains unchanged. Remaining foundation legacy findings retain separate follow-ups.
Retrieval, variants/video and deployment remain outside the completed AI task.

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
- **API / Data Foundation:** [`api-contract-foundation.md`](../architecture/api-contract-foundation.md)
