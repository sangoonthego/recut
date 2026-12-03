# Application architecture

**SOT:** Runtime boundaries, FE/BE/AI ownership and placement, module catalog, controlled Generation sequences and the first-match path ownership registry. **Not SOT:** product semantics ([pipeline](../product/pipeline-contract.md)), HTTP/AI wire shapes ([contracts](../../contracts/README.md)), DB schema ([database](../../database/README.md)), current validation status ([current-state](../report/current-state.md)).

## Current vs target

**Existing:** React 18/Vite/TypeScript/Tailwind/shadcn/Radix; local Zustand/deterministic demo; TanStack Query + generated API on integrated Product/Profile, Setup and backend-capable Angle. Backend Fastify 5 + Drizzle/PostgreSQL 18, persistent jobs, in-process dispatcher and provider adapters. App lifecycle/composition/HTTP configuration, infrastructure and Foundation now use the target structure; other business workflows retain explicit legacy exceptions below.

**Boundary:** `FE → generated public API → Fastify HTTP → application workflow → module ports → PostgreSQL adapters`; application → BE-owned AI adapter → stateless `ai/` capability/provider → validated IO → BE-owned transaction. No FE secrets/DB/provider SDK, AI business DB writes or direct DB-row-to-public DTO mapping. Backend owns business state, FE navigation/local drafts, AI proposals only.

**Runtime limitations from supplied source:** Profile and Setup are integrated; backend Angle commands/persistence exist but primary routed Angle page still uses demo candidates in the cited baseline. Script and rendered variants are not demonstrated server-backed; demo keeps Zustand fixtures. Auth is dev-token/demo, not real accounts. These are source-era statements; verify against current code and [current-state](../report/current-state.md) before claims of readiness. Do not interpret URL visits as completion.

## Module boundaries

- **FE:** React pages, UI and queries consume public DTOs only. TanStack Query owns server state; Zustand only local/demo. No server/internal-AI imports.
- **BE HTTP:** validate auth, request, response and safe errors; delegate to use cases.
- **Application:** ownership, idempotency, versioning, lifecycle, trusted output validation, job/AI orchestration; ports decouple technology.
- **Domain:** pure own invariants, errors and value objects; not Fastify/Drizzle/generated DTOs/provider SDK.
- **Adapters:** map transport/persistence/AI data. Provider output is untrusted until backend validates and commits it.
- **AI:** stateless product/angle/script/variant capability; no direct business DB or workflow transition.
- **Generated/contracts:** machine schemas are source of wire truth; generated TS is derived, never hand-edited.

## SEQ-GEN-01 — Product input → profile

Source/brief → persisted Product + `QUEUED` Job → dispatcher → AI Run and structured output → schema/identity/evidence validation → atomic Profile version + successful Job → user confirms → persisted refresh recovery. Product URLs are metadata, not fetched; no scraper or trained product model implied. Fake provider is offline; optional Product OpenAI adapter is not automatically live-verified.

## SEQ-GEN-02 — Creative angle → script

Approved Profile+Setup → context-pinned planning Job → three grounded candidates + AI provenance → transactional persistence → exactly ONE explicit selection; stale context/batch rejected. Primary routed FE may still show demo candidates (TODO VERIFY). Script generation and approval are a **subsequent** runtime boundary under frozen semantics; do not claim a Script exists because Angle was confirmed.

## SEQ-GEN-03 — Controlled variant generation

Existing demo `VariantsPage` displays fixtures; pure backend parameter/lock checks do **not** validate real rendered media. Target: approved Control + evidence-backed one intervention → one-variable A/B/C plan → replaceable video model → structural/perceptual/media checks → deterministic render/export. Later capabilities require approved contracts and distinct provenance.

## SEQ-GEN-04 — Async lifecycle

Job business lifecycle: `QUEUED → RUNNING → SUCCEEDED | FAILED_RETRYABLE | FAILED_FINAL`; cancel eligible queued/retryable, reject RUNNING cancellation in this historical API. Retry uses same Job ID/input, max three attempts for transient providers; interrupted RUNNING jobs recover to retryable/final. Row locks prevent duplicate claims. No invalid output persists; UI stage is not business state.

## SEQ-GEN-05 — Regeneration

Same approved Control + intervention + experiment → append new VariantVersion with parent provenance; replay same job → same accepted result. New intervention/approved Script/control → new experiment. Pure rules exist; durable public generation and render are separate TODO VERIFY stages.

## Route, persistence and authorization audit

Direct routes, stepper and buttons must respect server prerequisites. Product approval is server state; Optimizer demo has different guards; legacy Script bodies/local state do not guarantee refresh recovery. Real auth/dual-owner sessions, FE Angle route integration and Script/Variant E2E remain independent validations. Preserve relevant API error/empty/retry/stale recovery states. Historical route gaps are not authorization to bypass backend checks.

## Decisions and trade-offs

| Decision | Current evidence/limit |
|---|---|
| Fastify modular monolith + PostgreSQL/Drizzle | Working Product/Profile/Setup/Angle business modules; not whole Generation E2E |
| Contract-first OpenAPI + internal AI schemas | Generate/drift-check; explicit mapping between DB/domain/API/AI |
| In-process job dispatcher | Development-scoped, not distributed leasing/pg-boss |
| Provider boundary | Fake baseline; real provider implementation/live validation must be distinguished |
| FE state | Server snapshots via Query, demo/local via Zustand |
| Production/auth | Dev-token only in audited baseline, production capability TODO VERIFY |

<a id="placement-and-imports"></a>
<a id="frontend-architecture"></a>
<a id="backend-architecture"></a>
<a id="file-placement-matrix"></a>
<a id="import-rules"></a>
<a id="dependency-direction"></a>
<a id="migration-adoption-strategy"></a>
## Placement and imports

**Policy:** Feature-first / Feature-Sliced-lite FE; Modular Monolith + Clean/Hexagonal BE. New code adopts target incrementally; avoid cosmetic mass moves or empty future modules. Import direction is inward; tooling review remains necessary beyond static boundary checks.

**FE target:** `src/app/{router,providers,layouts,bootstrap}`; `src/features/<f>/{model,api,queries,ui,pages,index.ts}`; `src/shared/{ui,lib,config}`; `src/infrastructure/{http,auth,env,telemetry}`. Feature model is pure, `api` maps public DTO, `queries` handles TanStack Query, `ui/pages` presentation. Add optional domain/application only for genuinely complex features.

**BE target:** `server/src/app/{bootstrap,composition,server}`; `modules/<m>/domain`, `application/{use-cases,ports}`, `adapters/inbound/http`, `adapters/outbound/{persistence,ai,external}`, `index.ts`; generic `infrastructure/{database,openai,queue,config,logging,observability}` and neutral `shared/kernel`. Core imports neither framework, generated DTO nor concrete technology. HTTP/adapters map explicitly. No deep/cyclic cross-module imports; intentional public `index.ts` only.

| Responsibility | FE target | BE target |
|---|---|---|
| Pages/components | feature `pages/ui` | HTTP inbound adapter |
| Pure rules | feature `model/domain` | module `domain` |
| Use cases and ports | optional feature application | module `application` |
| API/DTO mapping | feature `api` | inbound HTTP adapters |
| Database/provider implementation | never in FE | outbound persistence/AI adapters |
| Technical clients | infrastructure/http/env | infrastructure/database/openai/config |
| Reused neutral code | shared/ui/lib | shared/kernel |

**Forbidden:** Business rules in controllers; frontend DB/provider calls; Zustand as authoritative cache; raw DB rows as API DTOs; provider types in domain; adapter imports in application; generic shared business rules; deep/cyclic imports; output generated files edited manually; unapproved code moves. Static/dynamic/type imports all obey dependency constraints. `boundaries:check` is static evidence only, not a semantic/security proof.

**Tests:** Existing Node root `tests/*.test.ts`, FE `tests/frontend/`, DB `tests/database/`, Playwright `tests/e2e/`, governance `tests/governance/`. Do not invent colocated discovery without changing runner. Tests prove behavior, not folder aesthetics.

**Legacy adoption:** Flat FE pages/hooks/store/api and BE workflows/modules/shared persistence/integrations remain LEGACY_PLACEMENT. Split into pure domain/application/ports/adapters only when touched in approved feature tasks; preserve generated mapping/version/recovery semantics. Reused neutral shared requires multiple consumers, no feature business rules.

<a id="path-ownership"></a>
## Path ownership

Developer 1 = BE; Developer 2 = FE; Developer 3 = AI/Data. SHARED requires affected owners' review. GOV governs policy/tools; DOCS preserves documents, not a new product developer. TOOLING requires explicit task scope. **First matching path row wins**, exact patterns and `*`/`**` wildcards; uncovered paths fail closed. This table is machine-read by `scripts/check-task-scope.mjs`: do not reorder, remove, abbreviate or alter its headers/rules without GOVERNANCE authorization.

### Ownership matrix

| Path | Primary Owner | Secondary Reviewer | Mutation Rule |
|---|---|---|---|
| `contracts/README.md` | GOV | BE + FE + AI | Contract governance only; no field authority |
| `contracts/AGENTS.md` | GOV | BE + FE + AI | Scoped guidance, not wire semantics |
| `contracts/openapi/**` | SHARED | Public: BE + FE; internal: BE + AI | CONTRACT task only |
| `contracts/schemas/**` | SHARED | Affected BE + FE + AI | CONTRACT task only |
| `contracts/generated/**` | GENERATED | Affected consumers | Authorized CONTRACT generation only; never hand-edit |
| `contracts/runtime.ts` | SHARED | BE + AI | Explicit CONTRACT or INTEGRATION validator/tooling work |
| `contracts/**` | SHARED | Affected consumers | Shared review and explicit task |
| `database/schema/**` | SHARED | BE + affected AI/FE | Approved persistence design; CONTRACT task only |
| `database/AGENTS.md` | GOV | BE + affected owners | Scoped governance, not DB design |
| `database/migrations/**` | BE | BE/domain + affected owners | Explicit forward migration; applied history immutable |
| `database/**` | BE | AI for vector/model implications | Approved DB design; no schema invention |
| `server/src/integrations/ai/**` | BE | AI | Application-side provider interface/adapter; no DB writes in providers |
| `server/src/shared/database/**` | BE | BE/domain | Physical mappings/config; approved logical design |
| `server/src/shared/persistence/**` | BE | BE/domain | Transactional repository implementations |
| `server/src/modules/**` | BE | Affected FE/AI boundary consumers | Domain, repository interfaces and explicit mapping |
| `server/src/workflows/**` | BE | AI/FE when affected | Application orchestration/jobs/lifecycle |
| `server/README.md` | DOCS | BE + GOV | Backend quick guide only; no runtime or task authority |
| `server/AGENTS.md` | GOV | BE | Scoped governance, not backend behavior |
| `server/src/AGENTS.md` | GOV | BE | Scoped source guidance, not backend behavior |
| `server/**` | BE | Affected boundary consumers | Backend/runtime only |
| `src/AGENTS.md` | GOV | FE | Scoped guidance, not UI behavior |
| `src/**` | FE | BE for public integration | UI, client/query/view state; no DB/provider access |
| `public/**` | FE | AI for actual generated-media provenance | Licensed demo/frontend assets only |
| `ai/**` | AI | BE for capability IO | Stateless capability/provider/data/model work; no app persistence |
| `tests/governance/**` | GOV | BE + FE + AI | Scope enforcement tests, not business fixtures |
| `tests/frontend/**` | FE | BE for transport semantics | Frontend tests |
| `tests/e2e/**` | FE | BE + AI for runtime integration | Browser tests; cross-layer fixes need INTEGRATION |
| `tests/database/**` | BE | BE/domain | Isolated persistence tests |
| `tests/fixtures/**` | SHARED | Affected test consumers | Explicit CONTRACT or INTEGRATION shared fixture change |
| `tests/*.test.ts` | BE | AI for capability policy tests | Existing backend/domain/contract regression tests |
| `tests/README.md` | DOCS | BE + FE + AI | Test documentation |
| `scripts/check-task-scope.mjs` | GOV | BE + FE + AI | Governance enforcement |
| `scripts/check-boundaries.mjs` | GOV | BE + FE + AI | Architecture guard; never weaken to pass product work |
| `scripts/check-docs.mjs` | GOV | Documentation maintainers | Documentation guard |
| `scripts/contracts.mjs` | SHARED | BE + FE + AI | Contract validation/generation; explicit task |
| `scripts/db/**` | BE | BE/domain | Explicit local/test database operations |
| `scripts/capture*.py` | FE | UX | Visual QA tooling |
| `scripts/download*` | FE | Licensing/provenance reviewer | Explicit asset maintenance |
| `scripts/**` | TOOLING | Affected developers | Explicit shared tooling scope; no incidental upgrades |
| `tasks/**` | GOV | Task owner + affected reviewers | Derive explicit approved intent; record necessary support, no new objective |
| `AGENTS.md` | GOV | BE + FE + AI | Canonical global governance |
| `CLAUDE.md` | GOV | BE + FE + AI | Thin tool adapter only |
| `.agents/**` | GOV | BE + FE + AI | Skills cannot expand task permission |
| `.bolt/**` | GOV | FE + governance | Legacy tool guidance, subordinate to AGENTS |
| `.github/**` | GOV | Affected developers | Explicit CI/governance configuration |
| `docs/**` | DOCS | Relevant SOT owner | Exact topic docs only; governance/architecture approval still required |
| `README.md` | DOCS | BE + FE + AI | Shared entrypoint; preserve unrelated edits |
| `package.json` | TOOLING | Affected developers | Shared scripts/dependencies; explicit authority |
| `package-lock.json` | TOOLING | Affected developers | Explicit dependency change only |
| `compose.yaml` | TOOLING | BE + DevOps | Explicit runtime/infrastructure task |
| `.env.example` | TOOLING | BE + security | Safe example only, never secrets |
| `.gitignore` | TOOLING | Affected developers | Shared tracked/ignored policy |
| `*.tsbuildinfo` | GENERATED | Build maintainers | Compiler output; never hand-edit |
| `dist/**` | GENERATED | Build maintainers | Build output; never hand-edit |
| `*.config.*` | TOOLING | Affected developers | Explicit shared build/test/tool config |
| `tsconfig*.json` | TOOLING | Affected developers | Explicit shared typecheck/build config |
| `index.html` | FE | BE for browser-safe runtime config | Frontend entrypoint |
| `components.json` | FE | UX | Existing UI tooling configuration |

### Mutation permission

Use the human-approved prompt scope and the ownership table. Historical records keep their existing path protections. Routine BE/FE/AI work stays within its owner. Integration needs explicit cross-owner scope. Governance work owns policy/docs/tooling only. Isolated work may use a versioned candidate under the [contract lifecycle](../../contracts/README.md#lifecycle-and-mutation-policy). The diff check reports changed owners and safeguards Git-visible paths. Prompt scope, tool permissions and runtime authorization remain separate. Maintainers configure required checks and owner review in repository settings.

<a id="vocabulary"></a>
## Vocabulary

**Representation boundaries:** DB row ≠ domain entity ≠ public DTO ≠ internal AI schema. Project/Product/Profile/Setup/Angle/Script/Scene/Control/Variant/Job each retain distinct identity/version semantics. Important mismatches:

| Concept | Current vs target distinction |
|---|---|
| Product/Profile | Product brief ≠ immutable, approved ProductProfileVersion; FE demo type ≠ public DTO |
| Setup/Angle | Approved version/context and ONE batch selection ≠ local form/demo candidate |
| Script/Scene | Page-local demo bodies ≠ approved Control Script persistence |
| Experiment/VariantVersion | Pure planning checks ≠ persisted experiment/rendered video |
| Job | Private record lifecycle ≠ public snapshot/UI progress |
| Asset/Export | Local mock URLs ≠ durable upload/export service |

<a id="server-src-integrations-ai"></a>
## server/src/integrations/ai

BE-owned provider seam: Product Intelligence fake/optional OpenAI; Angle fake deterministic and its real-provider activation **TODO VERIFY** against current repo. Adapters return untrusted structured results, no DB writes; provenance/context/claim safety verified by workflow. Preserve server-only secrets and no invisible real→fake fallback.

<a id="server-src-modules"></a>
## server/src/modules

Foundation has pure domain records/errors, an application repository port and PostgreSQL outbound adapter behind an intentional core-only index. Other modules retain legacy repository interfaces and DTO snapshot mappings, not pure target domain. Inbound HTTP invokes workflows; persistence implements ports. No framework/provider types in canonical domain. Tests: ownership, idempotency, legal transitions, versions and error mapping.

<a id="server-src-modules-creative-angle"></a>
## server/src/modules/creative-angle

`CreativeAngleRepository` and job/state errors own context-pinned generations, immutable three-candidate batches, rank as display order, exactly ONE active confirmation, retained historical selections and atomic version/job lineage. Generated DTO snapshot coupling is LEGACY_PLACEMENT; do not move to pure domain without explicit mapping. Provider calls/UI/Script/outcomes are outside this module; tests include stale context, concurrency, cross-owner and recovery.

<a id="server-src-modules-creative-setup"></a>
## server/src/modules/creative-setup

`CreativeSetupRepository` owns approved-Profile prerequisite, versioned `creative_setup_versions`, immutable approval and new drafts on edits; confirmation unlocks Angle readiness. No LLM or Script responsibility. Current generated/public typing is legacy; migrate when materially touched and tested.

<a id="server-src-modules-product-profile"></a>
## server/src/modules/product-profile

`ProductProfileRepository` owns source/brief persistence, durable Profile jobs, AI-run provenance and atomic immutable version + Job completion. Not provider inference/HTTP/AI business DB writes; tests cover owner, failure/retry, validation and persisted refresh.

<a id="server-src-workflows"></a>
## server/src/workflows

Use cases orchestrate `HTTP → workflow → module ports → persistence/provider adapters`, not SQL/SDK/UI. They validate prerequisites/ownership, context, lifecycle, safe errors and atomic commits.

<a id="server-src-workflows-creative-angle"></a>
## server/src/workflows/creative-angle

Service `getState/generate/confirm/getJob/retryJob/cancelJob/processNext/recoverInterruptedJobs`. Accepted Job/input exists before `202`; context checked again before commit/confirmation, max 3 attempts, malformed/ungrounded output final, no candidates; one explicit selection. BE owns worker/DB, never local Zustand.

<a id="server-src-workflows-creative-setup"></a>
## server/src/workflows/creative-setup

Verify approved Profile → save/edit Setup drafts → confirm immutable version and `SETUP_READY`; expose persisted recovery snapshot and Angle readiness.

<a id="server-src-workflows-generate-product-profile"></a>
## server/src/workflows/generate-product-profile

Product identity + evidence/schema/provider validation outside commit → atomically persist AI Run, Profile version, Job result and project progression. Explicit retryable/final failures never produce approved Profile. Core service/mapper remains legacy placement.

<a id="src"></a>
## src

FE uses generated public API; TanStack Query holds server state, React local form drafts, Zustand intentionally separate demo. No backend/internal-AI imports or secrets. Legacy flat pages/components are migrated only in approved active slices.

<a id="module-catalog-template"></a>
## Module catalog template

Module catalog entries specify purpose, responsibilities/non-responsibilities, current vs target layout, public surface, dependencies, SOT, invariants, tests and forbidden shortcuts. Template is not an implementation permission; add an entry for significant modules only, not every folder.

## Job transaction boundary

Cancel/retry serializes on the type-qualified Job row lock against claim and competing transitions. Cancel atomically clears stage/error; replay leaves input/attempt/timestamp/history unchanged. Mapper exposes result only for SUCCEEDED and error only for FAILED_RETRYABLE/FAILED_FINAL; stale legacy errors omitted without hidden DB repair. Corrupt failure missing error code must fail output validation, not fabricate it. JR/JRR QA scenarios own observable acceptance.

<a id="module-catalog"></a>
## Frontend Generation core catalog

FE-REMEDIATION-ARCH-01 migrates the actual routed Product/Setup/Angle responsibilities, not a parallel source tree. `main.tsx → app/bootstrap/start-frontend.tsx` mounts once through Query/theme/error providers; `App.tsx → app/router/AppRouter.tsx` composes actual real/demo routes and `app/layouts` composes the existing sidebar/workflow UI. Generic components, theme, canonical demo/store and unrelated Optimizer pages stay in their existing locations.

| Capability | Current placement / public surface | Responsibility and retained limit |
|---|---|---|
| Product | `features/product/{model,api,queries,pages,index.ts}` | Pure input/review UI models; public DTO mapping/readiness; Query snapshot/submission/review/recovery controllers; input/review presentation. Real facts never fall back to demo; URL input is metadata, not scraping. |
| Creative Setup | `features/creative-setup/{model,api,queries,pages,index.ts}` | Pure editable UI shape; lossless public mapping and identity guards; draft/revision/save/confirm controller; existing controls. No invented public Profile-lineage field. |
| Creative Angle | `features/creative-angle/{model,api,queries,pages,index.ts}` | Pure JSON comparison; owned batch/readiness; Query generation/selection/ONE-confirm/Job controller; actual three-card presentation. URL Job IDs deny stale snapshots, never authorize artifacts. |
| Generation workflow | `features/generation-workflow/{pages,index.ts}`, `app/layouts/GenerationWorkflowShell.tsx` | Honest real Script/Variants unavailability and public feature readiness composition. Five visible stages/seven internal stages and explicit local demo retained; no Script runtime/rendering implementation. |
| HTTP | `infrastructure/http/{transport,errors}.ts`; typed `api/client.ts`, localized `api/errors.ts` facades | One fetch/timeout/cancellation/parser and error-class owner. Generated public contracts remain authoritative; neutral infrastructure does not import feature/demo/UI business code. |

State ownership: TanStack Query owns persisted Product/Profile/Setup/Angle/Jobs under unchanged project-scoped keys. React controllers own local drafts/revisions, transient selection and command lifetime. Zustand remains the explicit demo/local store; real readiness never derives from it. Pure models import neither React, Query, generated DTOs nor demo fixtures. Feature callers use intentional public indices; no feature cycles or empty future modules.

Two named mapper compatibility facades (`api/product-profile.ts`, `api/creative-setup.ts`) remain because existing root Node contract tests consume them without browser aliases. They re-export the actual feature adapters, not duplicate implementations. Remove only when those real callers migrate under approved scope. Legacy generic UI/components, demo ContentAngles/Script/Variants, Optimizer, auth and store remain intentionally outside this migration. Behavioral actual-App, lifecycle/identity, public mapper and HTTP regressions are required alongside static architecture tests; folder/string checks alone do not prove behavior. Current-state owns actual validation and remaining defects.

## Backend foundation and module catalog

BE-ARCH-SCAFFOLD-01 implements `main.ts → app/bootstrap/start-backend.ts`; composition is explicit in `app/composition/backend.ts`, HTTP/auth/error configuration in `app/server/http.ts`. Importing factories does not connect, seed, recover, dispatch or listen. Explicit bootstrap retains one pool, dev-owner provisioning, sequential Profile/Angle/Script recovery, parallel guarded 250ms dispatch and loopback binding. Close cancels scheduling, closes HTTP, drains actors and closes the pool; startup failure also releases owned resources. No distributed queue or live-provider default: the Control Script worker runs the fake provider unless `RECUT_SCRIPT_PROVIDER=gemini` is set explicitly.

| Capability / responsibility | Current placement and disposition | Evidence / retained limit |
|---|---|---|
| Foundation | `modules/foundation/{domain,application/ports,adapters/outbound/persistence,index.ts}` — MIGRATED_AND_VALIDATED | Original class/SQL body preserved; core index excludes concrete adapter; existing port's unknown row typing remains, not invented domain entities |
| Product | Existing HTTP/Product Profile use cases and `modules/product/mappers.ts` — LEGACY_RETAINED_WITH_EVIDENCE | Product CRUD/ownership tests; separating generated DTOs requires material feature work, not empty folders |
| Product Profile | `workflows/generate-product-profile`, existing repository port and shared persistence — LEGACY_RETAINED_WITH_EVIDENCE | Atomic version/AI Run/Job completion, recovery and rejection tests; generated IO/evidence validation stays authoritative |
| Creative Setup | Existing workflow/port/shared persistence — LEGACY_RETAINED_WITH_EVIDENCE | Approved immutability/prerequisite/version/recovery DB tests; no new DTO/domain semantics |
| Creative Angle | Existing workflow/port/shared persistence and BE AI integration — LEGACY_RETAINED_WITH_EVIDENCE | Exactly three/ONE confirm, stale/concurrency/history tests; fake-only activation unchanged; shared Profile/Setup mapping deliberately retained |
| Control Script | `modules/control-script/{domain,application/{use-cases,ports},adapters/{inbound/http,outbound/{persistence,ai}},index.ts}` — IMPLEMENTED (new target-layout module, MVP) | Five routes plus shared Job routes; worker `CONTROL_SCRIPT` (120 s attempt timeout, max 3 attempts, restart closure); upstream gate injected by composition inside the project lock; fake provider default, opt-in Gemini; Script domain/application/API suites and owned-PostgreSQL suite; one worker process per database; consent, replay and multi-instance takeover deferred |
| Job | Durable Profile/Angle/Script adapters; existing file-backed `modules/job/repository.ts` for legacy tests — LEGACY_RETAINED_WITH_EVIDENCE | JR/JRR row-lock, replay and recovery tests; dispatcher only schedules actors, never decides business transitions |
| Experiment | Existing `modules/experiment/controlled-variant.ts` — LEGACY_RETAINED_WITH_EVIDENCE | Pure controlled planning regression only, not durable/rendered media or new endpoints |
| Technical clients/config | `infrastructure/database/{client,config}.ts`, `infrastructure/config/runtime.ts`, `infrastructure/queue/dispatcher.ts` | Physical schema/migrator stay in legacy authoritative paths consumed by protected Drizzle config; no duplicate pools |
| Shared kernel | `shared/kernel/canonical-json.ts` | Exact previous canonical serialization shared by Foundation/Profile adapters; no business/framework/generated dependencies |
| HTTP registration | `fastify-app.ts` — LEGACY_RETAINED_WITH_EVIDENCE | All 21 route bodies remain for protected governance source inventory; server factory delegates common HTTP setup; the five Script routes are registered by `modules/control-script/adapters/inbound/http` (`registerControlScriptRoutes`), not in this file; their frozen contract-only tag is historical metadata |

Four compatibility surfaces are re-exports only: `modules/foundation/repository.ts`, `shared/persistence/postgresFoundationRepository.ts`, `shared/database/{client,config}.ts`. Existing workflows/tests and DB scripts consume them; remove each only when those actual consumers migrate under approved work. `shared/errors.ts` remains a legacy HTTP/generated-DTO boundary, not kernel. Legacy Node HTTP/file Generation harness remains test-only and is not composed by main. Conditional external/OpenAI/observability and variant modules remain unscaffolded.

Control Video candidate `modules/control-video/` owns snapshot acceptance and Job status, attempt authority and reconciliation. `app/composition/control-video-candidate.ts` binds the contract-ready context reads to the acceptance transaction. The project lock serializes creative approval and Video commands, and the product and asset locks protect media reads. Only the isolated test harness registers candidate routes and injects execution and artifact adapters. Main and the active Admin contract remain unchanged.

Verification: architecture tests exercise configuration/import purity/composition/dispatcher/startup cleanup and constructor identity. Owned PostgreSQL bootstrap smoke uses an ephemeral loopback port, fake provider and owned Testcontainers URI, then drains/closes runtime; it never loads shared Neon configuration. Current-state owns actual gate results and the separate GOV closure limitation.
