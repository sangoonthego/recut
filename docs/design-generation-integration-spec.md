# ReCut Design Generation — Technical Architecture, API Contracts & Integration Handoff Specification

Audit baseline: 2026-12-15, `feat/design-gen-v1` at `eb4695aa663fc5734b8005e4a58640fb5da9cc0e`. This document is the proposed implementation handoff. Public OpenAPI, internal AI schemas, approved database design and their recorded approvals retain authority. The proposal requires a versioned candidate and owner review before rollout.

## 1. Executive Summary

**VERIFIED.** ReCut ships a navigable, Vietnamese-first Design studio with static themes, browser-local references, staged fixture delivery, selective mock regeneration, image lightbox, social preview and local downloads. No Design HTTP routes, server-side Design campaign lifecycle, image-conditioned analysis or FLUX worker are wired at this baseline.

**PROPOSED.** Keep the existing studio and reuse project/product identity, authenticated product-media transport and the supported job scheduler pattern. Validate Design-specific structured results at the server boundary. A Design campaign freezes one confirmed product, one theme and an ordered set of semantic image roles. The server runs a planner, then coordinates image generation and Vietnamese copy independently. The image path uses a deterministic compiler, an authenticated FLUX worker and versioned artifacts. Successful results survive a sibling failure.

**Evidence vocabulary.** VERIFIED denotes inspected source, assets or executed checks. REPORTED denotes historical claims without rerun evidence. INFERRED denotes an implication of source inspection. PROPOSED denotes future behavior. ASSUMED denotes a provisional dependency or product decision. TODO VERIFY denotes an open verification. BLOCKED denotes missing evidence or authority that prevents a particular verification or rollout.

## 2. Product Definition

Design Generation serves beauty and skincare marketers, small brands and content creators. One product and one creative theme yield distinct photographs and compatible marketing copy for one campaign.

| Studio step | User actions retained | Production completion condition |
| --- | --- | --- |
| Product Information | Upload, preview, select primary, remove, analyze, review and confirm. Show original filenames. | Current product facts and selected reference set have a confirmed revision. Inferred values retain their source until confirmed. |
| Creative Direction | Browse six static moodboards, select one theme, configure roles and optional content, start generation. | Server accepts an immutable generation request and returns a job identity. Theme browsing and count changes are local. |
| Campaign Delivery | Observe progress, open lightbox, regenerate a slot, edit or regenerate copy, preview and export. | Approved image versions and eligible copy are independently deliverable. Pending review, failures and omissions are explicit. |

Vietnamese stays the default UI and copy language. Theme illustrations and IDs stay stable. Design photography has its own campaign lifecycle. Video Generation retains its five-step control/variant workflow. Optimizer retains its eight-stage workflow and simulation disclosure. Controlled video experiments still enforce one hypothesis and one intervention with locks and immutable lineage. Neither image quality nor generated copy establishes ad performance. [Pipeline and evidence rules](product/pipeline-contract.md) · [Approved UI rules](engineering/design-system.md)

## 3. Repository Audit Findings

| Surface | VERIFIED implementation and evidence |
| --- | --- |
| Dependency and build | One root npm package with `package.json` and `package-lock.json`. React 18, React Router 7, Vite 7, TypeScript, Tailwind, shadcn/Radix, Framer Motion and Sonner. Query v5 owns integrated server state. Zustand v5 owns local/demo state. Vite proxies the application API in dev. [Package](../package.json) · [Vite](../vite.config.ts) |
| HTTP and validation | Fastify 5 modular monolith, Swagger projection, versioned REST and shared request IDs. OpenAPI 3.1/JSON Schema generate TypeScript and Ajv enforces boundary IO. Zod also appears in frontend and AI/workflow code. [HTTP factory](../server/src/app/server/http.ts) · [Contract runtime](../contracts/runtime.ts) |
| Identity and authorization | Server chooses an explicit dev verifier or Supabase JWT verifier. Bearer validation establishes actor identity. Application and repositories scope business resources to owner/project, with separate admin routes. `src/api/client.ts` handles the app token and JSON, multipart and binary transport. [Auth](../server/src/modules/auth/index.ts) · [Browser transport](../src/api/client.ts) |
| Database and jobs | PostgreSQL with Drizzle/pg and accepted migrations 0000–0008. Production-pattern job persistence is PostgreSQL. `startDispatcher` runs composed workers in process and prevents overlapping ticks. Per-job lifecycle, retries and recovery live with feature repositories. `FileRepository` is a local/test seam. [Schema](../server/src/shared/database/schema.ts) · [Dispatcher](../server/src/infrastructure/queue/dispatcher.ts) · [Job repository](../server/src/modules/job/repository.ts) |
| Upload and storage | Multipart, Sharp image inspection, raw bytes plus checksum and metadata, dedicated product-media/Postgres relationship, memory or authenticated Cloudinary blob adapter. Authorized binary reads and reconciliation of orphaned product-media assets exist. [Product Media module](../server/src/modules/product-media/index.ts) · [Composition](../server/src/app/composition/product-media.ts) |
| AI and runtime | In-process TypeScript capability calls for product facts, creative direction/script and controlled variant planning with provider adapters and fake paths. BE resolves credentials and validates output before persistence. Python/ComfyUI video research and a gated Control Video candidate are distinct. [AI guide](../ai/README.md) · [Provider composition](../server/src/integrations/ai/provider-sources.ts) · [Control Video candidate](../server/src/app/composition/control-video-candidate.ts) |
| Verification and operations | ESLint, tsc, Vitest/jsdom/Testing Library, Node/tsx tests, Playwright, isolated Testcontainers, governance checks and k6 workloads. Env configuration is composed on the server with nonsecret browser configuration and explicit local modes. No Design production deployment or service SLO was established. [QA](quality/qa-strategy.md) · [Tech stack](engineering/tech-stack.md) · [Env template](../.env.example) |

Source precedence and discrepancies:

- **VERIFIED.** The generic Upload chapter in the contract guide still says upload/storage are absent and describes Product Media as planned. The active delivery registry, public operations, runtime routes and persistence are more specific. Product media accepts JPEG/PNG/WebP, up to 10 MiB per image and ten per product. Confirm runtime composition and current storage mode before use. [Contract guide](../contracts/README.md#12-asset--upload-contract) · [Delivery registry](../contracts/delivery-registry.json) · [Media routes](../server/src/modules/product-media/adapters/inbound/http/routes.ts) · [Media limits](../server/src/modules/product-media/domain/model.ts)
- **VERIFIED.** The current-state report and pipeline documentation are largely video-focused. Design entry and delivery are established by the branch's router, store, fixtures and tests. The exact status of deployed resources is TODO VERIFY. Control Video routes appearing in OpenAPI and candidate tests do not establish default runtime activation. Accepted DB migrations and the Control Video candidate migration are separately located. [Current-state gates](report/current-state.md) · [Control Video contract governance](../contracts/README.md#control-video-v1--registered-for-review) · [Database source hierarchy](../database/README.md#source-hierarchy)
- **VERIFIED.** Product Intelligence OpenAI requests serialize product text into the user message. The Qwen product adapter also operates on the typed product input. Product-media upload existing alongside that path supplies storage infrastructure, but no image bytes are sent by that capability. [Internal AI OpenAPI](../contracts/openapi/internal-ai.json) · [OpenAI Product Intelligence](../server/src/integrations/ai/openai-product-intelligence.ts) · [Qwen Product Intelligence](../server/src/integrations/ai/qwen-product-intelligence.ts)
- **REPORTED.** Fixture comments identify historical Cell 13 and campaign `7103a042274d`. The five result images are available, while the underlying run manifest, notebook, prompts and GPU measurements could not be linked to that run. The tracked Kaggle notebooks cover video research. See §12. [Design fixtures](../src/features/design-generation/model/fixtures.ts) · [Video T4 task](../tasks/RECUT-P0-F-T4-RUNTIME-01.md)

## 4. AS-IS Architecture

```mermaid
flowchart LR
  NAV["Sidebar and Home"] --> ROUTER["AppRouter /app/design-generation/:step"]
  ROUTER --> PAGE["DesignGenerationPage + workspace shell"]
  PAGE --> STEPS["Reference / Direction / Production"]
  STEPS --> Z["Zustand local draft"]
  Z --> LS["Partial browser-local persistence"]
  Z --> PLAN["Planner + static registry"]
  Z --> MOCK["Mock timers and fixture lookup"]
  MOCK --> PUB["Bundled reference/output media"]
  STEPS --> DL["Browser downloads and clipboard"]
```

| Area | VERIFIED mapping |
| --- | --- |
| Entry, routing, prerequisites | `AppRouter` mounts both base and parameter routes under the authenticated app shell. `DesignGenerationPage` accepts `product/direction/campaign`, normalizes invalid steps, allows direction through `validateProductStep` and delivery when there is also a snapshot with assets. Sidebar and Home link to the base route. The Step 01 action confirms locally and navigates. Generate also sets a local confirmation. [Router](../src/app/router/AppRouter.tsx) · [Sidebar](../src/layout/Sidebar.tsx) · [Home](../src/pages/HomePage.tsx) · [Page](../src/features/design-generation/pages/DesignGenerationPage.tsx) |
| Step 01 and shell | `DesignWorkspaceShell` supplies progress navigation and the sticky action area. `ProductReferenceStep` manages drag/drop, input, filename presentation, primary selection, removal, preview dialog, editable Vietnamese fields, validation and mock analyze notices. New files are unclassified. The store retains unused-facing role/rename actions without a manual role dropdown in this surface. `validateReferenceFile` uses MIME, size and a file-metadata fingerprint. `validateProductStep` checks required information and a reference. [Shell](../src/features/design-generation/ui/DesignWorkspaceShell.tsx) · [Step 01](../src/features/design-generation/ui/ProductReferenceStep.tsx) · [Planner](../src/features/design-generation/model/planner.ts) |
| Step 02 | `ArtDirectionStep` shows static moodboard/detail, collection presets 1/3/5, custom role options and content inclusion. Theme metadata is authored registry data. Default is Botanical Editorial, five roles, 1024×1024 and copy enabled. Role selection and eligibility are deterministic. Without packaging coverage the planner can substitute an alternate hero. [Step 02](../src/features/design-generation/ui/ArtDirectionStep.tsx) · [Registry](../src/features/design-generation/model/theme-registry.ts) · [Planner](../src/features/design-generation/model/planner.ts) |
| Start and progress | `startCampaignGeneration` stores snapshot, queued assets, selection and default Gallery synchronously. The page immediately routes to `/campaign` on its `true` return. Mock service advances individual assets with sequential timers. `deriveGenerationProgress` counts actual local states. Cancellation uses abort handles. A failure fixture or absent eligible fixture surfaces an asset failure. [Page](../src/features/design-generation/pages/DesignGenerationPage.tsx) · [Store](../src/features/design-generation/store/useDesignGenerationStore.ts) · [Mock service](../src/features/design-generation/services/mock-generation-service.ts) |
| Step 03 | `CampaignProductionStep` owns gallery/progress, retry, per-asset regenerate action, copy draft inputs, clipboard and export modal. `CampaignImageLightbox` shows successful images with navigation, zoom/pan and fixture provenance. `SocialPostPreview` has post-like carousel/dots, handle derived from brand and local slide state. Most copy is inline Vietnamese with English domain names. Former Focus View normalizes to Gallery. ZIP is disabled by capability and other downloads are local. [Production](../src/features/design-generation/ui/CampaignProductionStep.tsx) · [Lightbox](../src/features/design-generation/ui/CampaignImageLightbox.tsx) · [Post Preview](../src/features/design-generation/ui/SocialPostPreview.tsx) · [Export](../src/features/design-generation/services/export-service.ts) |

### State and consistency audit

| State | Authoritative today | Implication for integration |
| --- | --- | --- |
| Product and reference library | Local editable `DesignProductProfile` and `ProductReference[]`; blob URLs and AbortControllers are module-scoped. Demo references are persisted. Primary and library selection can change separately. | Original uploaded bytes disappear on reload. Blob revocation on removal/reset can invalidate a captured local snapshot. User edits do not consistently clear `confirmed`, and delayed analysis can replace a more recent edit. Bind confirmation to input revision and reference hashes. |
| Draft/theme/configuration | Local title, selected theme, `CampaignSpec` and optional custom roles. Roles/count/coverage derive from the planner. | Preset count can differ from count of custom roles. A production job accepts ordered effective roles; draft UI may keep the preset locally. |
| Campaign snapshot and assets | In-memory snapshot plus per-asset state and selected asset. Draft can change while a prior snapshot supplies the campaign title and theme. `activeRunId` fences mock image callbacks. | When reload clears the snapshot and assets, the router sends the user backward. Some delivery behavior still reads live `spec.includeMarketingContent`. Use revision-bound snapshots and query keys for all delivery decisions. |
| Progress and content | Stored campaign status plus progress derived from asset states. Copy fields and selection are separate, with asynchronous copy regeneration and local editor state. | Sources can diverge, and live inputs can affect operations on a prior run. Job stage and counts must originate from server state. Content has a separate version and progress state. |
| Export and preview | Inclusion flags live on local assets. Lightbox selection, editor, tab, carousel position and modal are ephemeral. | Keep these UI choices local and keyed by result revision. Avoid exporting stale versions by resolving selection to immutable version IDs. |
| Persistence and navigation | `recut-design-generation-draft` v4 persists title, product, demo references, theme, spec and marketing content. Migration from earlier drafts keeps title/theme and resets other fields. Route parameter drives step. | Persist server identifiers instead of draft copies in integrated mode. Keep demo state explicit and isolated from persisted accounts. [Store partialization and guards](../src/features/design-generation/store/useDesignGenerationStore.ts) |

### Mock and placeholder inventory

| Source, symbols and shape | Current consumers and behavior | Production mapping and fixture disposition |
| --- | --- | --- |
| `model/fixtures.ts`: `DEMO_PRODUCT_PROFILE`, `DEMO_PRODUCT_REFERENCES`, `createInitialDesignDraft` | Good Molecules facts, swatches, seven authored reference records and bundle paths. Draft seed and restore action. | Existing Product/Profile plus owned Media and revisioned Visual Profile. Keep explicit demo and deterministic provider fixture. |
| `model/theme-registry.ts`: six `CreativeTheme` records with image URLs, copy and authored design attributes; `public/theme/` | Live direction UI and setup hints. This registry is an implemented static feature. | Preserve assets and IDs. Add versioned machine-facing constraints validated against FE IDs and localized catalog. |
| `model/fixtures.ts`: `DEFAULT_CAMPAIGN_SPEC`, `MOCK_CAMPAIGN_ASSET_FIXTURES`, `BOTANICAL_EXPERIMENT_ID`; `model/planner.ts`: `resolveMockAssetFixture` | Five PNGs reused for the known demo product across theme selections with a provenance disclosure. Alternate hero uses a source JPEG. For other products the resolver marks the slot unavailable; the mock produces a failure. | Per-role worker job with durable artifact DTO. Keep genuine demo art, source paths and provenance in offline fixtures. |
| `mock-generation-service.ts`: `runMockProductAnalysis` | Delay then return seeded or supplied facts plus notice. No pixels enter analysis. | Design VLM returns evidence-bound candidates. Keep canned match/unknown/error fixtures and mocked time. |
| Same service: `runMockCampaignGeneration`, `runMockSingleAssetRegeneration`, default delays and forced failure flags | Sequential timer lifecycle and reuse of fixed fixture bytes; output carries fixture source and simulation notes. | Mock worker implements identical ticket, status, artifact and failure contract as the real adapter. Keep deterministic cancellation/retry scenarios. |
| `fixtures.ts`: `DEMO_MARKETING_CONTENT`, `THEME_COPY_OPENERS`; planner `buildGroundedMarketingContent`; service `runMockMarketingRegeneration` | Authored Vietnamese copy plus deterministic text templates and simulated version changes. | Server copy compiler plus structured LLM output and versioned edits. Keep text fixture and fake adapter for contract tests. |
| `export-service.ts`: `ZIP_EXPORT_CAPABILITY`, local slugs/manifest and delayed repeated download calls; `SocialPostPreview` inferred account handle | Live browser behavior with placeholder metadata and unsupported ZIP. | Keep limited per-file export and preview. Use server manifest for version selection. A durable ZIP capability needs separate approval. |

## 5. Gap Analysis

| Capability | Status | Source / production gap |
| --- | --- | --- |
| App route, steps, static themes, local image viewer and preview | IMPLEMENTED | `AppRouter`, `DesignGenerationPage`, `CampaignImageLightbox`, `SocialPostPreview`, `theme-registry.ts`. |
| Browser-only upload, version 4 draft, asset selection, client export | PARTIALLY IMPLEMENTED | `addReferenceFiles`, `partialize`, `getExportableAssets`, `ZIP_EXPORT_CAPABILITY`. Durable bytes, server state and reliable download outcomes are pending. |
| Analysis, generation, per-asset regeneration, initial copy and copy regeneration | MOCKED | `runMockProductAnalysis`, `runMockCampaignGeneration`, `runMockSingleAssetRegeneration`, `buildGroundedMarketingContent`. |
| Authenticated uploads and media retrieval, user-scoped projects, Query polling and server-side credential resolution | REUSABLE | `ProductMediaService`, `createHttpServer` boundary, `useProductProfileState`, `ProviderKeyResolver`. See §6 for qualifications. |
| Design API, multimodal facts, semantic plan/compiler, durable campaign jobs/artifacts, quality and result revision history | NOT IMPLEMENTED | Scoped Design FE sources only. Public/internal OpenAPI and accepted migrations contain no Design resource. |
| Reproduction of historical FLUX run | BLOCKED | Fixture media and repository comments are available. Checkpoint manifest, prompts, worker graph and comparable measurement logs are missing. |
| Production provider access, Colab tunnel behavior and actual FLUX T4/L4 capacity | UNKNOWN | No live inference, entitlement probe or runtime test during this task. Offline video research is separate. |

## 6. Cross-Module Reusability

Classifications specify the decision for a future authorized implementation. Use documented module exports and adapters. Keep current Video consumers on their existing contracts.

| Existing path and interface · consumers | Classification and compatibility | Proposed work, regression check and owner |
| --- | --- | --- |
| [Foundation schemas](../contracts/schemas/foundation.json) `Product`, `ProductProfile`, fact/provenance schemas · public Profile flow and BE persistence | REUSE DIRECTLY for canonical identity/facts/provenance | Reference typed profile ID/version. Visual identity is an addendum. Verify Video DTO digest, mapping and confirmation remain compatible. BE/contract. |
| [Product profile workflow](../server/src/workflows/generate-product-profile/service.ts), [repository](../server/src/shared/persistence/postgresProductProfileRepository.ts) · legacy Product flow | EXTEND SAFELY for a transaction-aware Profile write/confirm port | Reuse canonical profile validation and versioning under an approved dedicated project. Current text-only analysis API and mutable acceptance context are unsuitable for Design admission. Verify supersede/latest guards and restart behavior. BE. |
| [Product forms and upload](../src/features/product/pages/ProductStagePage.tsx), [Product draft](../src/features/product/model/product-draft.ts) · Video workspace | DO NOT REUSE whole form | Preserve Design's authored layout and reference interactions. Reuse neutral validation fields and shared input/dialog components in place. Check both form flows in light/dark. FE. |
| [Product Media](../server/src/modules/product-media/index.ts) and [media HTTP client](../src/api/product-media.ts) · Product Stage and Generation Context | REUSE DIRECTLY for byte ownership, list, upload, primary role and binary reads | Keep existing MIME/byte/image count, deduplication and original filename rules. `hero` upload role means selected primary, and does not imply any inferred camera view. Active snapshot requires its own byte retention. Test replay, deletion and cross-owner denial. BE/FE. |
| [Sharp inspector](../server/src/modules/product-media/adapters/outbound/image/sharp-image-inspector.ts), [blob port](../server/src/modules/product-media/application/ports/media-blob-store.ts) · Product Media | EXTEND SAFELY | Reuse decoder/inspection principles, blob port and private object access. Add normalized analysis derivatives and a campaign-specific publication path. Test chunk/decoded pixels, EXIF stripping, object cleanup and retention. BE. |
| [Provider sources](../server/src/integrations/ai/provider-sources.ts), [observed fetch](../server/src/modules/ai-credentials/adapters/outbound/http/observed-fetch.ts), [key resolver](../server/src/modules/ai-credentials/application/provider-key-resolver.ts) · Product/Angle/Script and admin health | EXTEND SAFELY | Resolve DB key then configured env fallback where available. Share normalized low-cardinality events and timeout/retry mechanics. A Design capability router must check vision and structured-output support independently. Preserve precedence and redaction tests. BE. |
| [Qwen Chat](../ai/providers/qwen-chat.ts), [OpenAI Angle](../ai/providers/creative-angle-openai.ts), [Qwen Angle](../ai/providers/creative-angle-qwen.ts) · text planning and repair | EXTEND SAFELY for transport mechanics and schema discipline | Conditional transport reuse after capability tests. Introduce typed multimodal messages, service-specific projections and measured usage. Avoid separate SDK wrappers per service. Test 429, cancellation, malformed responses, timeout and missing usage. Dev FE contributes server-side adapter code under AI/BE ownership. |
| [Product Intelligence](../ai/capabilities/product-intelligence.ts) and [current AI IO](../contracts/openapi/internal-ai.json) | DO NOT REUSE as image classifier | Add Design Product Understanding IO. Preserve grounded extraction and post-projection canonical validation pattern. Confirm fallback never silently changes a live path to fake. AI/BE. |
| [Generation preparation](../ai/src/generation-preparation/generation-spec.ts), [prompt compiler](../ai/src/generation-preparation/prompt-compiler.ts), [adapter](../ai/src/generation-preparation/model-adapter.ts), [adaptive compiler](../ai/src/generation-preparation/adaptive-compiler.ts) · video research/Control Video preparation | DO NOT REUSE video IO and compiler | Preserve video shots, FPS, motion, timing and audio semantics. Mirror validation, ordered identity anchors, capability allowlists, version and digest tests. Define Design image spec and compiler independently. AI. |
| [Comfy client](../ai/src/generation-preparation/comfyui-client.ts), [preflight](../ai/src/generation-preparation/workflow-preflight.ts), [Control Video Comfy adapter](../server/src/modules/control-video/adapters/outbound/ai/comfy-provider.ts) | EXTRACT SHARED ABSTRACTION only when both callers pass parity | Candidate common seams are a bounded response reader, API graph structure checker and node introspection. Current `BoundWorkflow`, video outputs and guarded loopback/mock modes remain video-owned. Keep health/capabilities and artifact correlation, use separate image adapter. Verify pinned video behavior and route activation. AI/BE. |
| [Dispatcher](../server/src/infrastructure/queue/dispatcher.ts), [composition](../server/src/app/composition/backend.ts), [Video execution](../server/src/modules/control-video/application/execution.ts) · app workers/candidate | EXTEND SAFELY | Add worker registration only through composition after approved activation. Borrow durable intent/receipt, leases and result publication pattern. Existing generic Job result types and cancellation stay stable. Verify worker overlap, admission during active parent work, fencing and restart. BE. |
| [Canonical JSON](../server/src/shared/kernel/canonical-json.ts), [API errors](../src/api/errors.ts), [shared server errors](../server/src/shared/errors.ts) | REUSE DIRECTLY | Reuse canonical input hashing, application error envelope and client feedback boundary. Verify redaction and normalization. BE/FE. |
| [Product query hooks](../src/features/product/queries/product-profile-hooks.ts), [Auth app route](../src/app/router/AppRouter.tsx), [Browser transport](../src/api/client.ts) | REUSE DIRECTLY for transport and poll orchestration patterns | Feature keys include principal/project/campaign/job. Add Design polling and invalidations. Preserve token scoping, request cancellation and route guards. FE. |
| [Design export](../src/features/design-generation/services/export-service.ts), [workspace UI](../src/features/design-generation/ui/DesignWorkspaceShell.tsx) · Design local flow | IMPLEMENT DESIGN-SPECIFIC | Reuse neutral slug/TXT/clipboard and existing UI, map result data to new per-file export. Keep image quality, role selection, copy and manifest ownership in Design. Test stale selections and restricted artifacts. FE/BE. |
| [Video Optimizer pipeline](product/pipeline-contract.md#optimizer--retained-eight-stage-pipeline), [video workflow route](../src/features/generation-workflow/pages/GenerationUnavailablePage.tsx) | DO NOT REUSE | Keep experiment roles, render history, performance data and control requirements within Video. Compare existing navigability and demo behavior in regression. FE/BE. |

## 7. TO-BE Architecture

**PROPOSED.** Add a Design module inside the Fastify process. Use one Design campaign shell per dedicated, user-owned project in v1 (D1). The project holds its existing Product, Profile history and media. The shell holds a mutable draft and points to append-only generations. Application ports bind Product, Profile and Media to Design. App composition supplies concrete persistence, scheduler and provider adapters.

```mermaid
flowchart LR
  F["React studio + Query"] --> H["Fastify public API"]
  H --> B["Design application use cases"]
  B --> P["Owned Product / Profile / Media"]
  B --> DB[("PostgreSQL jobs, drafts, revisions")]
  B --> S[("Private durable blobs")]
  B --> A["Dispatcher actor"]
  A --> AI["Stateless Design AI capabilities"]
  AI --> API["External VLM/LLM APIs"]
  AI --> C["Local selector and compilers"]
  A --> W["Authenticated worker facade"]
  W --> GPU["Private ComfyUI + pinned FLUX"]
  GPU --> W
  W --> A
  A --> S
```

| Boundary | Proposed files and ownership |
| --- | --- |
| Browser | Existing `src/features/design-generation/` UI, local view model and Query hooks. Calls public operations through `src/api/` with generated types. Explicit demo retains its store. |
| Business runtime | `server/src/modules/design-generation/` domain, use cases and ports, inbound HTTP and outbound persistence/AI/worker adapters. BE owns revisions, admission, job state, commands and artifact publication. Keep composition in `server/src/app/`. |
| Deterministic and provider code | `ai/capabilities/design-generation/` for validated IO, reference selection and compilers, `ai/providers/` for approved external adapters, `ai/` worker runtime path after review. AI receives explicit config/data and returns results. BE owns durable rows and credentials. |
| GPU worker | Service identity, staged bytes and attempt IDs. AI owns graph and lifecycle of the GPU service. BE owns ticketing, transport reconciliation and blob promotion. The worker cannot query business data. |

## 8. End-to-End Data Flow

```mermaid
sequenceDiagram
  actor U as User
  participant F as Studio
  participant B as ReCut API
  participant A as Server actor
  participant V as Vision API
  U->>F: Upload and choose primary
  F->>B: Upload through Product Media
  B-->>F: Owned IDs, filenames and hashes
  F->>B: Save reference selection at draft revision
  U->>F: Analyze
  F->>B: Accept analysis with revision and replay key
  B-->>F: 202 with job identity
  A->>V: Normalized owned references and product facts
  V-->>A: Structured candidates with evidence
  A->>B: Persist validated result at input revision
  F->>B: Poll job and reload campaign
  B-->>F: Analysis candidates and eligibility
  U->>F: Review and confirm
  F->>B: Confirm analysis with accepted edits
  B-->>F: Approved Profile and new draft revision
```

```mermaid
sequenceDiagram
  actor U as User
  participant F as Studio
  participant B as ReCut API
  participant A as Server actor
  participant L as Planning and Copy API
  participant W as FLUX worker
  U->>F: Configure static theme and roles
  F->>B: Save draft settings
  U->>F: Generate
  F->>B: Accept generation with revision and replay key
  B-->>F: 202 and job location
  Note over F,B: Navigate to delivery after acceptance
  A->>L: Plan on frozen context
  L-->>A: Validated theme adaptation and role plan
  par Image branch
    A->>A: Select references and compile each role
    A->>W: Submit durable attempt identity
    W-->>A: Receipt, status and image
    A->>A: Verify and publish a version
  and Optional content branch
    A->>L: Write Vietnamese copy from shared plan
    L-->>A: Structured copy with fact IDs
    A->>A: Validate and publish copy
  end
  F->>B: Poll and refresh for result revisions
  B-->>F: Progress, deliverables and failure summaries
```

| Trigger | Input → processor → output | Execution, persistence, failure and retry |
| --- | --- | --- |
| Upload / primary / remove | Owned product and file → Product Media → media ID; draft saves selection and primary. | BE validation and private storage with existing byte dedup. Use draft detach for Design removal. Permanent product media deletion remains distinct (§16). FE/BE. |
| Analyze | Current product and selected hashes → local preprocessing + VLM → candidates and classified references. | Actor stores derivatives and result at immutable input digest. Retry transient failure. Stale results are historical and cannot be confirmed. Dev FE builds AI adapter under AI ownership; BE orchestrates. |
| Continue | Analysis ID, draft revision and explicit edits → BE validates current inputs → approved Profile and visual addendum. | Single BE transaction; 409 for stale base product/references. Requires user review after staleness. No inference. |
| Choose theme and roles | Static registry/configuration → local moodboard and revisioned save. | Browser and draft write only. FE restores saved settings on refresh. Unknown registry IDs fail validation. |
| Generate | Confirmed inputs + draft revision → atomic acceptance → frozen input, queued job, slots. | BE. Immediate recovery by same replay key after response loss. FE navigates to delivery after 202, where planning starts with fixed placeholders. |
| Plan and compile | Frozen inputs → LLM plan → select references and compile each slot. | BE stores validated plan before releasing both branches. Retry failed planner stage within budget. Deterministic compile failure is scoped to the slot. AI/BE. |
| Generate and assess images | Compiled spec → worker → technical check + quality gate → immutable image version. | Worker with durable BE receipt. Register each successful result progressively. Resume transfer by attempt. Preserve sibling successes and old published versions. AI/BE. |
| Write copy | Frozen facts and persisted plan → content compiler + LLM → grounded revision. | No dependency on image bytes or image success. Store independently. Dev FE integrates adapter, BE owns persistence. |
| Review/regenerate/export | Current target versions → scoped commands → candidate or review update → exact-version manifest. | BE guards revisions, ownership and eligibility. FE keeps selection, preview and existing download interaction. |

## 9. External AI Integration

| Proposed capability | Request/result | Validation and fallback |
| --- | --- | --- |
| A. Product Understanding (VLM) | Normalized owned images with IDs plus base product. Return label/packaging observations, recognized identity, quality and private roles. | Return missing when unreadable. Require evidence references to matching submitted IDs and distinguish observations from inferred fields. Manual fallback requires D2. |
| B. Campaign Planner (LLM) | Confirmed facts, Visual Profile, theme constraints, exact role IDs and known reference coverage. Return one cohesive concept, adapted theme and role-specific plan. | Validate role coverage, counts, grounding and restrictions. At most one bounded structured repair within total stage budget. |
| C. Marketing Content (LLM) | Confirmed facts and plan, selected roles, platform, intent and Vietnamese locale. Return copy and fact IDs. | Check shape, lengths, cited claims and policy. Keep image branch intact on failure. |
| D. Quality Gate (VLM) | Candidate image, ordered reference slots and declared product/asset constraints. Return evidence and recommendation. | Check slot membership and structured response. An inconclusive or unavailable service sends readable output to human review. |

```typescript
interface StructuredProvider {
  invoke(request: {
    service: 'product-understanding' | 'campaign-planner' | 'marketing-content' | 'creative-quality';
    inputDigest: string; schemaId: string; promptVersion: string; input: unknown;
    images: readonly { id: string; mime: 'image/jpeg' | 'image/png'; bytes: Uint8Array }[];
    deadlineMs: number; signal: AbortSignal;
  }): Promise<{
    payload: unknown; modelRevision: string; providerRequestId?: string;
    usage?: { inputTokens?: number; outputTokens?: number; estimatedCostMinor?: number; currency?: string };
  }>;
}
```

- Capability selection uses explicit server configuration and the approved credential resolver. Match image support, constrained JSON, context, image count, data handling, pricing and enabled model revision per logical service. Share a credential only when authorized. Candidate configuration names are `RECUT_DESIGN_AI_CONFIG`, `RECUT_DESIGN_AI_MODE` and `RECUT_DESIGN_WORKER_URL`. Existing names include `AUTH_MODE`, `RECUT_AI_PROVIDER`, `RECUT_OPENAI_MODEL`, `RECUT_CREDENTIAL_KEY`, `RECUT_MEDIA_STORAGE` and the Cloudinary credential names. Runtime passes resolved credentials to adapters. No secret values enter UI, outputs or traces.
- Initial proposed call budgets 30 seconds for planner/copy, 45 seconds for vision, at most two provider invocations per failed logical stage including any repair or alternate. Disable SDK retries. Retry transport timeout, throttling and transient upstream errors using a due-at timestamp, bounded jitter and capped `Retry-After` within a total budget. Normalize error categories (§13). Configuration and authority errors need operator action. Semantic policy failures are final for that input.
- Proposed analysis supports up to ten images, 1536px longest edge, 2 MiB per derivative and 12 MiB aggregate before encoding overhead. Choose only a profile that can process the validated payload or return a clear limit, without silently omitting evidence. Lock provider schema projection, canonical validation, size limits, request cancellation and malformed output cases before enablement.
- Cache validated successes for 24 hours initially. Key by owner, capability, ordered hashes, model revision, prompt/schema/config and preprocessing versions. Honor delete/revocation; skip cache for user-requested copy regeneration. Keep fake and live data separate. Capture usage when supplied and omit missing values, cost estimates require both versioned rate and currency. An approved alternate must meet the same capability and data policy, with actual provenance surfaced. Contract tests run fake transport, without paid requests.

## 10. Dynamic Prompt Architecture

**PROPOSED.** Inputs are ProductProfile, Visual Profile, ThemeSpec, CampaignSpec, one AssetSpec, ordered ReferenceBinding list and global constraint revision. The LLM proposes structured art direction. The deterministic Image Prompt Compiler validates and emits blocks in this order: asset composition, campaign art direction, identity, reference-specific instructions and global constraints. The worker compiler is a separate graph boundary.

Use evidenced container, cap, label geometry, material and color. Missing information is omitted and required missing inputs return a typed error. Derive theme palette, lighting and materials from the product and the authored theme. Keep identity constraints above aesthetic preferences. Require an explicit camera/framing, object counts and required product placement per role. Prevent unsupported packaging and texture, extra units and overlays. Brand accuracy requires visual review. Serialize field values into delimited, bounded templates. Treat OCR as data. Initial limit is 2800 UTF-8 bytes plus the model-profile token cap. Trim optional props first and fail `COMPILER_LIMIT` if required constraints still exceed limits. Record input/text digest, exact reference hashes, compiler/template/registry versions and resolved workflow/model/seed/settings. Reproduction pins inputs and runtime rather than promising identical pixels.

### Worked prompt examples

**PROPOSED examples**, written for this handoff. Good Molecules identity cues come from the demo fixture. Herbivore is an illustrative profile with assumed appearance pending actual references. These are not recovered historical prompts.

| Product + theme + role · ordered binding | Compiled prompt |
| --- | --- |
| Good Molecules · Botanical Editorial · `hero` · A front, B angle | Photograph one amber glass Discoloration Correcting Serum bottle upright at center on cream stone, from slightly above eye level. Preserve its white dropper, yellow label and multicolored accents. Light it from the side through soft morning foliage, keeping the label clear. Image 1 anchors label and image 2 anchors the silhouette. Omit added typography and extra products. |
| Good Molecules · Botanical Editorial · `packaging` · A front, C verified carton | Place one amber bottle at left in the foreground and its matching yellow carton behind on a shallow riser. Use soft botanical shadows and a three-quarter view of both packages. Image 1 anchors the bottle and white dropper. Image 2 anchors the carton geometry and artwork. Keep both fronts distinct and omit advertising overlays. |
| Good Molecules · Botanical Editorial · `lifestyle` · A front, D verified scale | Place one natural hand holding one amber bottle above a pale shelf, with diffuse morning light and blurry foliage. The fingers stay below the yellow label and the white cap remains visible. Image 1 anchors identity; image 2 gives hand-to-product scale only. Leave application or efficacy unpictured and add no text. |
| Good Molecules · Botanical Editorial · `artistic` · A front, B angle | Place one amber bottle off-center on an arc of pale stone with crisp leaf silhouettes across the background and soft fill on the label. Use image 1 for label/cap identity and image 2 for body geometry. Keep the prop forms abstract and the yellow label clear. Avoid product duplicates and added text. |
| Good Molecules · Botanical Editorial · `texture` · A front, E verified texture | Frame one amber bottle beside one small observed product swipe on cream ceramic from an oblique macro angle. Soft lateral light separates the swatch and leaves the yellow label recognizable. Image 1 anchors bottle and white dropper; image 2 anchors texture appearance. Preserve only supported material cues and omit formula claims. |
| Herbivore serum · Botanical Editorial · `hero` · H front only | Photograph one frosted lavender Herbivore bottle with white cap upright on cool grey stone. Keep the front label clear in diffuse cool daylight with pale foliage shadows outside the silhouette. Image 1 anchors the frosted glass, label and geometry. Omit cartons and extra lettering. |
| Good Molecules · Clinical Science · `hero` · A front, B angle | Frame one amber bottle frontally against matte off-white acrylic with cool edge lighting. Preserve the white dropper, yellow label and color accents from image 1 and the silhouette from image 2. Use a single translucent riser and unobstructed graphic hierarchy. Omit clinical marks and extra words. |

## 11. Reference Selection

Use owned `mediaId`, immutable derivative asset ID and hash, dimensions, primary preference, upload order and private `ReferenceMetadata`. Roles may be multiple. Unknown remains UNCLASSIFIED. Filter unreadable, unusable or identity-mismatched records. Deduplicate exact byte hashes and normalized derivative hashes. Choose the usable explicit primary, then readable confirmed front, then any discriminable same-product image. Resolve ties by quality band, upload order and lexical ID. Choose a supplementary reference by role fit. Bind consecutively in 1-based order, primary first. The cap is min(v1 policy of two, active workflow's pinned limit, worker advertised capacity). The v1 graph supports one-reference eligible assets. Confirm graph limits on the actual worker.

| Role | Preferred extra reference | Degraded behavior |
| --- | --- | --- |
| Hero | Alternate angle | Primary alone. |
| Product & Packaging | Verified real retail box | Offer `alternate-hero` before admission. If a frozen packaging requirement becomes invalid, fail the slot as `REFERENCE_REQUIRED`. |
| Human Cameo / Lifestyle | On-skin or scale | Primary alone with neutral lifestyle context or hand-free placement where scale is unsupported. No invented application cue. |
| Artistic Shot | Alternate angle | Primary alone and abstract props. |
| Product & Texture | Verified texture/applicator | Applicator-only detail with review when evidenced. If neither exists, `REFERENCE_REQUIRED` or explicitly select another role before admission. |
| Alternate Hero | Alternate angle | Primary alone with changed framing. |

Requested slot IDs and effective roles freeze at admission. Bind actual media ID/digest, not filename. The compiler and worker validate that binding order matches prompt slots and exact staged bytes. Keep theme moodboards out of Product conditioning. The archived run's exact reference order/count was not recovered.

## 12. FLUX Worker Integration

**VERIFIED source artifacts.** Seven reference JPEGs and five Botanical Editorial PNGs are tracked under `public/mock-media/design-generation/good-molecules/`. All five PNG headers report 1024×1024, and chunk inspection found no embedded text, prompt or workflow metadata. Comments link Cell 13 and campaign `7103a042274d`. **REPORTED historical run.** No matching notebook, original prompt log, model/quantization/checkpoint hash, encoder/VAE version, worker graph, runtime node inventory, reference count or T4/L4 timings was recovered. The present Kaggle workflow targets Wan video. Current-state reports its T4 hardware gates as unrun. Request a checksummed original image-run manifest before reproduction. [Fixture media](../public/mock-media/design-generation/good-molecules) · [Wan graph](../ai/kaggle-t4-runtime/workflow/wan22-ti2v-api.json) · [Research status](report/current-state.md)

**VERIFIED upstream; PROPOSED for ReCut.** Candidate is distilled FLUX.2 [klein] 4B. BFL's 4B model repository documents Apache-2.0. ComfyUI's guide lists the FP8 `flux-2-klein-4b-fp8.safetensors`, `qwen_3_4b.safetensors` and `flux2-vae.safetensors`, shows two `LoadImage` inputs, and references Euler and Flux2Scheduler. The Qwen encoder is local to FLUX. The published local 9B license imposes non-commercial terms absent separate rights. Pin the selected artifacts, hashes, compute/runtime revisions, sampler/scheduler, step/CFG, graph signatures, feasible dimensions and any custom nodes before enablement. Start with an official core-node-derived graph and verify actual `/object_info`. Upstream measurements establish neither T4/L4 fit nor a ReCut SLO. [BFL model card](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) · [ComfyUI workflow guide](https://docs.comfy.org/tutorials/flux/flux-2-klein) · [BFL license](https://help.bfl.ai/articles/7108141705-can-i-run-or-fine-tune-flux-2-klein-locally)

```typescript
type WorkerCapabilities = {
  protocol: 'design-worker.v1'; ready: boolean; workerEpoch: string;
  profiles: { id: string; workflowDigest: string; modelDigest: string;
    maxReferences: number; maxConcurrency: number; maxPromptBytes: number;
    sizes: { width: number; height: number }[];
    cancellation: 'queued' | 'cooperative' | 'none' }[];
};
type WorkerRequest = {
  protocol: 'design-worker.v1'; attemptId: string; specDigest: string;
  profileId: string; workflowDigest: string; modelDigest: string; prompt: string;
  seed: number; width: number; height: number; deadlineAt: string;
  references: { slot: number; stageId: string; sha256: string }[];
};
type WorkerReceipt = { attemptId: string; specDigest: string; workerEpoch: string; remoteId: string };
type WorkerStatus = WorkerReceipt & (
  | { state: 'QUEUED' | 'RUNNING' | 'CANCELLED' }
  | { state: 'FAILED'; code: string; retryable: boolean }
  | { state: 'SUCCEEDED'; output: { id: string; mime: 'image/png';
      byteSize: number; sha256: string; width: number; height: number } }
);
```

| Private authenticated operation | Semantics |
| --- | --- |
| `GET /worker/v1/health`, `GET /worker/v1/capabilities` | Liveness/readiness. Return epoch and typed profile caps, 503 when not ready. |
| `PUT /worker/v1/staging/{attemptId}/{slot}` | Send scoped PNG/JPEG bytes and `X-Content-SHA256`. Return 201 or exact-replay 200 with `{stageId,sha256}`. 409 for changed bytes, 413/415 for size/type. |
| `PUT /worker/v1/jobs/{attemptId}` | Validate `WorkerRequest`, readiness and staged bindings. Persist intent before submit. 202 with receipt; identical replay returns same receipt. 409 changed digest, 429/503 on known pre-admission saturation. |
| `GET /worker/v1/jobs/{attemptId}` | Return typed status for this worker epoch. 404/changed epoch alone cannot establish whether an ambiguous submission executed. |
| `POST /worker/v1/jobs/{attemptId}/cancel` | Idempotent and attempt-scoped under advertised capability. Return status, or 409 when cancellation is unsupported while running. |
| `GET /worker/v1/jobs/{attemptId}/outputs/{outputId}` | Stream one receipt-owned PNG with checksum/size, bounded read and no redirects. Return 404 on missing bytes. |

A Colab startup cell may initialize one private worker facade and loopback ComfyUI, verify cached hashes, preload and warm the profile, then accept multiple campaigns. Each command selects an allowlisted graph, binds prompt, ordered derivative filenames, seed and output dimensions, applies pinned settings and validates declared nodes/edges/output before submit. Keep ComfyUI isolated from direct public access. A TLS tunnel can carry scoped service traffic only in approved dev. Production requires a supervised worker, stable authenticated routing, persistent or explicitly reconciled receipts and operational ownership.

Stage files with worker-generated attempt-slot names. BE persists submission intent, fences by attempt/lease and queries the same epoch by attempt ID after ambiguous timeout. Never automatically submit into a different epoch on ambiguous acceptance. Reconcile to a receipt or record bounded `UNKNOWN_OUTCOME` and require a deliberate recoverable retry under the budget. Workers garbage-collect staging and output after the agreed retrieval lease with a retry grace period. Backend owns all durable copies.

**TODO VERIFY.** Measure cold boot, model/cache load, queue, warm inference, transfer, quality checks, retries and wall time independently on T4 and L4. Record hardware, pinned revisions and workload identity. Cover multi-reference memory fit, unavailable GPU, tunnel restart and cancellation. No historical image timing or production latency was established.

## 13. Domain Models

**PROPOSED TypeScript shapes.** Implement normative wire schemas in OpenAPI/JSON Schema, generate DTOs and map from internal domain and persistence. `?` marks optional. Nullable fields explicitly encode empty or unavailable data. This block references the existing shared Product Profile type.

```typescript
import type { components } from '../contracts/generated/public';

type ProductProfile = components['schemas']['ProductProfile'];
type ProductFacts = ProductProfile['facts'];
type Id = string;
type ISO = string;
type Sha256 = string;
type ThemeId = 'sculptural-luxury' | 'optical-art' | 'botanical-editorial' |
  'abstract-liquid' | 'clinical-science' | 'modern-bold';
type Role = 'hero' | 'packaging' | 'lifestyle' | 'artistic' | 'texture' | 'alternate-hero';
type RefRole = 'FRONT' | 'ALTERNATE' | 'PACKAGING' | 'HUMAN_SCALE' | 'APPLICATOR' |
  'TEXTURE' | 'UNCLASSIFIED';
type PublicError = components['schemas']['Error'];
type ProfilePin = { id: Id; version: number; visualProfileId: Id; confirmedAt: ISO };
type ProductReference = { mediaId: Id; sha256: Sha256; originalFilename: string };
type Evidence = { mediaId: Id; observation: string; region?: string };
type ReferenceMetadata = {
  reference: ProductReference; derivativeAssetId: Id; derivativeSha256: Sha256;
  roles: RefRole[]; identityMatch: 'MATCH' | 'UNKNOWN' | 'MISMATCH';
  quality: 'USABLE' | 'LIMITED' | 'UNUSABLE'; evidence: Evidence[];
};
type VisualField = {
  field: 'container' | 'label' | 'packaging' | 'cap' | 'materials' | 'colors';
  value: string; source: 'OBSERVED' | 'USER_CONFIRMED'; evidence: Evidence[];
};
type ProductAnalysis = {
  id: Id; identityDigest: Sha256; sourceDraftRevision: number;
  candidateFacts: ProductFacts; visualCandidates: VisualField[];
  inferredFactFields: (keyof ProductFacts)[]; missing: string[];
};
type VisualProfile = {
  id: Id; profileId: Id; identityDigest: Sha256; fields: VisualField[];
  referenceMetadata: ReferenceMetadata[];
};
type CreativeTheme = { id: ThemeId; revision: number; moodboardPath: string;
  mood: string[]; lighting: string[]; materials: string[]; composition: string[] };
type ThemeSpec = { themeId: ThemeId; registryVersion: number; mood: string;
  palette: string[]; materials: string[]; lighting: string; composition: string };
type CampaignSettings = {
  themeId: ThemeId; roleIds: Role[]; includeContent: boolean;
  locale: 'vi-VN'; platform: 'instagram'; objective: 'awareness' | 'consideration';
};
type DesignCampaignDraft = {
  id: Id; projectId: Id; productId: Id; revision: number; state: 'DRAFT' | 'READY';
  title: string; referenceIds: Id[]; primaryMediaId: Id | null;
  settings: CampaignSettings; profile: ProfilePin | null;
};
type GenerationInput = {
  id: Id; campaignId: Id; sourceDraftRevision: number; inputDigest: Sha256;
  profile: ProfilePin; confirmedFacts: ProductFacts; visualProfileId: Id;
  factIds: Id[]; title: string; settings: CampaignSettings; themeRevision: number;
  constraintsVersion: string; createdAt: ISO;
};
type AssetSpec = {
  slotId: Id; role: Role; scene: string; framing: string; lighting: string;
  requiredObjects: { name: string; count: number }[]; props: string[];
  preferredReferences: RefRole[]; requiredReferences: RefRole[];
};
type CampaignSpec = {
  generationId: Id; inputDigest: Sha256; concept: string; theme: ThemeSpec; assets: AssetSpec[];
};
type ReferenceBinding = {
  slot: number; mediaId: Id; derivativeAssetId: Id; sha256: Sha256; role: RefRole;
};
type CompiledImagePrompt = {
  text: string; compilerVersion: string; constraintsVersion: string;
  inputDigest: Sha256; textDigest: Sha256;
};
type ImageGenerationSpec = {
  slotId: Id; role: Role; snapshotId: Id; bindings: ReferenceBinding[];
  prompt: CompiledImagePrompt; width: number; height: number; format: 'png';
  seed: number; modelProfileId: Id; workflowDigest: Sha256; specDigest: Sha256;
};
type RunState = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED_RETRYABLE' |
  'FAILED_FINAL' | 'CANCELLED';
type WorkState = 'QUEUED' | 'RUNNING' | 'VERIFYING' | 'READY' | 'REVIEW_REQUIRED' |
  'FAILED_RETRYABLE' | 'FAILED_FINAL' | 'CANCELLED';
type Outcome = 'COMPLETED' | 'PARTIALLY_COMPLETED' | 'REVIEW_REQUIRED' | 'FAILED' | 'CANCELLED';
type Operation = 'ANALYSIS' | 'CAMPAIGN' | 'ASSET_REGEN' | 'CONTENT_REGEN';
type Stage = 'ANALYZING' | 'PLANNING' | 'COMPILING' | 'GENERATING' | 'VERIFYING' | 'WRITING';
type Progress = { total: number; ready: number; reviewRequired: number; failed: number;
  cancelled: number; pending: number };
type AssetGenerationJob = {
  id: Id; parentJobId: Id; generationId: Id; slotId: Id; attempt: number;
  state: WorkState; error?: PublicError; candidateVersionId?: Id;
};
type ContentStatus = 'DISABLED' | 'QUEUED' | 'RUNNING' | 'READY' |
  'FAILED_RETRYABLE' | 'FAILED_FINAL' | 'CANCELLED';
type CampaignGenerationJob = {
  id: Id; campaignId: Id; operation: Operation; generationId: Id | null; state: RunState;
  stage: Stage | null; attempt: number; revision: number; simulated: boolean;
  progress?: Progress; assets?: AssetGenerationJob[]; contentStatus?: ContentStatus;
  outcome?: Outcome; error?: PublicError; analysisId?: Id; resultVersionId?: Id; updatedAt: ISO;
};
type CampaignArtifact = {
  id: Id; kind: 'IMAGE' | 'THUMBNAIL'; mime: 'image/png' | 'image/webp';
  sizeBytes: number; sha256: Sha256; width: number; height: number;
};
type AssessmentFlag = 'IDENTITY' | 'COUNT' | 'ROLE' | 'PACKAGING' | 'THEME' |
  'UNWANTED_TEXT' | 'ANATOMY' | 'ARTIFACT' | 'QUALITY_UNAVAILABLE' | 'TECHNICAL';
type QualityAssessment = {
  id: Id; assetVersionId: Id; decision: 'PASS' | 'REVIEW_REQUIRED' | 'FAIL';
  checks: { flag: AssessmentFlag; observation: string; referenceSlots: number[] }[];
  verifier: 'DETERMINISTIC' | 'VLM' | 'HUMAN'; assessorVersion: string; assessedAt: ISO;
};
type AssetVersion = {
  id: Id; version: number; artifact: CampaignArtifact;
  thumbnail?: CampaignArtifact; decision: QualityAssessment['decision']; createdAt: ISO;
};
type CampaignAsset = {
  id: Id; role: Role; jobState: WorkState; revision: number;
  current: AssetVersion | null; candidate: AssetVersion | null; reviewFlags: AssessmentFlag[];
};
type CopyFields = { headline: string; caption: string; cta: string; hashtags: string[] };
type MarketingContent = CopyFields & {
  id: Id; generationId: Id; version: number; source: 'MODEL' | 'USER';
  locale: 'vi-VN'; platform: 'instagram'; objective: CampaignSettings['objective'];
  factIds: Id[]; createdAt: ISO;
};
type CampaignDelivery = {
  id: Id; jobId: Id; revision: number; outcome: Outcome | null; targetTitle: string;
  settings: CampaignSettings; assets: CampaignAsset[];
  content: MarketingContent | null; contentStatus: ContentStatus;
};
type CampaignRead = {
  draft: DesignCampaignDraft; references: ProductReference[]; analysis: ProductAnalysis | null;
  analysisJobId: Id | null; activeJobIds: Id[]; generation: CampaignDelivery | null;
};
type CampaignExportManifest = {
  version: 1; campaignId: Id; generationId: Id; generatedAt: ISO;
  assets: { assetVersionId: Id; artifactId: Id; role: Role; filename: string; sha256: Sha256 }[];
  copy: { contentVersionId: Id; filename: string; text: string } | null;
};
type ProviderError = {
  category: 'CONFIG' | 'AUTH' | 'RATE_LIMIT' | 'TIMEOUT' | 'UNAVAILABLE' |
    'BAD_OUTPUT' | 'SAFETY' | 'CAPABILITY' | 'INTEGRITY' | 'CANCELLED' | 'UNKNOWN_OUTCOME';
  retryable: boolean; retryAfterMs?: number; providerRequestId?: string;
};
```

| Contract and source of truth | Defaults, validation, retention and consumers |
| --- | --- |
| ProductProfile, ProfilePin, VisualProfile, ProductAnalysis | Existing canonical Profile and evidence definitions. Require exact approved version and current identity digest before generation. Analysis candidates and inferred fields are explicitly tentative. BE persists visual addenda and provenance separately. FE reviews safe candidates and displays confirmation; selector consumes private addendum. |
| ProductReference, ReferenceMetadata, Evidence | Media owns original ID/hash/filename. Analyzer records role/quality/evidence per derivative, defaults to UNCLASSIFIED. All IDs must be in selected snapshot. Public DTO excludes internal roles and storage. |
| CreativeTheme and ThemeSpec | Registry defaults to Botanical Editorial. Planner cannot change ID or version. Validate 1–8 hex palette values and bounded descriptions. Persist version and validated adaptation for compiler and copy. |
| Draft and GenerationInput | Draft revision starts at 1, state DRAFT, default five roles, content on, Instagram, vi-VN and awareness. Unique ordered 1–5 effective roles, up to ten reference IDs, primary belongs to list, title ≤120 chars. Existing selected files become immutable references via visual addendum and retention pins at acceptance. Required digests are lower-case SHA-256. IDs are foundation-bounded ASCII, dates UTC ISO. |
| CampaignSpec and AssetSpec | LLM produces structured plan, BE assigns stable slot IDs. Require exact ordered role coverage, at least one required object, positive counts, at most six distinct object kinds, at most four props and scene ≤400 characters. Persist accepted plan before fan-out. |
| ReferenceBinding, CompiledImagePrompt, ImageGenerationSpec | AI compiler emits exact ordered bindings, bounded text/version/hash, PNG, allowed dimensions and unsigned 32-bit seed. Initial 1024×1024 after capability verification. BE stores immutable specs and worker execution history. |
| Job and CampaignAsset | BE owns states, progress and positive revisions. Attempt counter starts at 0 when queued and increments on claim. Use nullable current/candidate pointers for recovery. Prior eligible version lives until replacement publication. |
| QualityAssessment and CampaignArtifact | BE records assessor version and evidence for the exact image version. Follow hard file/digest checks before exposing images, then append human decisions as needed. Blob IDs and access rights bind to campaign/generation and actual artifact version. |
| MarketingContent | Model and user writes allocate immutable ascending versions. Headline ≤120, caption ≤2200, CTA ≤160, up to 15 unique hashtags, each ≤40 chars with leading `#` and letters, marks, digits or underscore. Require plain text and validate listed fact IDs independently against actual content. |
| CampaignExportManifest | BE computes from eligible IDs and uses file-safe generated names, immutable digest and a selected text revision. `assets:[]` and `copy:null` individually allowed, with at least one exportable item overall. |
| ProviderError | Adapter emits normalized categories and optional bounded retry hint or provider request ID. BE maps to closed public codes without provider responses or private diagnostics. Internal provenance owns model/prompt/retry/cost metadata. |

## 14. API Specification

**PROPOSED new public operations.** All rows use `/api/v1`. In the table `P = /projects/{projectId}/design-campaign`, `C = /design-campaigns/{campaignId}`, `G = C/generations/{generationId}`, and `J = /design-jobs/{jobId}`. Commands reference canonical IDs. Generation IDs identify immutable inputs and the corresponding versioned delivery view. An explicit `generationId` query on GET P reopens that generation; omission means the most recently accepted. No other query parameters. JSON requests and responses use closed schemas and a 64 KiB body cap. Read and export responses carry `Cache-Control: private, no-store`. Binaries use declared MIME. Design v1 delivery uses polling.

**Authorization and failure rules for every row.** Require authenticated Bearer and matching project owner. Resolve nested keys through the parent chain and protect direct artifact, slot and job IDs with joins. Derive product ID and actor from owned records. Return 401 for auth failure, 404 for unknown/unowned resource, 400 for malformed JSON or key, 409 for state/revision/replay conflicts, 413 for oversize, 415 for unsupported media, 422 for schema/semantic invalidity, 429 for admission quota and 503 for disabled or unavailable admission. Internal failures use 500 with a safe existing envelope. Use request IDs. Typical error body:

```json
{"code":"DESIGN_REVISION_CONFLICT","message":"The campaign has changed.","details":{},"requestId":"req_42","retryable":false}
```

All synchronous requests use a proposed 5-second application deadline (bounded binary streaming uses a separate 30-second deadline). Acceptance never waits for provider inference. `K` means required `Idempotency-Key`, 1–128 ASCII letters/digits/underscore/hyphen. Persist key + normalized body digest + receipt in the same transaction, scoped by principal, operation and target. Check an existing key before current business preconditions, so exact replay returns the same immutable receipt even after version changes. Conflict on changed body. New key plus already-active work conflicts. Revisions and job IDs still get server-side concurrency checks. Exercise idempotency after timeout, reload and restarts.

```typescript
type PatchDraft = { expectedRevision: number; title?: string; referenceIds?: Id[];
  primaryMediaId?: Id | null; settings?: CampaignSettings };
type AtRevision = { expectedRevision: number };
type Confirm = AtRevision & {
  analysisId: Id;
  edits?: { name?: string; brand?: string; category?: ProductFacts['category']; summary?: string };
};
type ConfirmResult = { profile: ProfilePin; draftRevision: number };
type Accepted = { campaignId: Id; jobId: Id; generationId: Id | null;
  statusUrl: string; simulated: boolean };
type AssetCommand = { expectedSlotRevision: number };
type Review = AssetCommand & { assetVersionId: Id; decision: 'APPROVE' | 'REJECT' };
type CopyWrite = { expectedContentVersion: number; fields: CopyFields };
type CopyRegenerate = { expectedContentVersion: number };
type ExportSelection = { assetVersionIds: Id[]; contentVersionId: Id | null };
```

| Operation and owner | Trigger, input → status/body | Side effect, replay and targeted failure |
| --- | --- | --- |
| **PUT P** BE · Foundation/Product | Enter dedicated workspace. `{}` → 201 new or 200 existing `CampaignRead`. | Singleton create under project lock. Repeating PUT finds same shell. 409 if product missing or project is ineligible. |
| **GET P** BE · Design query | Load/recover or select result by optional `generationId`. No body → 200 `CampaignRead`. | Read only. 404 unknown generation within that campaign. Body includes current draft and selected delivery, even when current product needs confirmation again. |
| **PATCH C** BE · Media read | Save title, reference selection or config. `PatchDraft` → 200 `DesignCampaignDraft`. | At least one patch field; CAS expected revision. For reference edits send selection and primary together, with `null` only for empty selection. Identity-changing inputs invalidate current confirmation. On response loss read and reconcile. |
| **POST C/analyses** K · BE + AI | Analyze. `AtRevision` → 202 `Accepted`, `Location:J`. | Requires nonempty owned ready references; pin Product row digest and selected hashes. 409 for stale or active analysis. |
| **POST C/confirm** K · BE + Profile | Continue after review. `Confirm` → 200 `ConfirmResult`. | Require current analysis and current identity. Append and approve canonical Profile and Visual Profile together. Stale analysis 409, unsupported claims 422. Optional edits are identity/summary only; other facts originate in grounded analysis and owned source data. |
| **POST C/generate** K · BE + scheduler | Generate. `AtRevision` → 202 `Accepted`, `Location:J`. | Require READY, immutable valid confirmation/refs and provider mode admitted. Create one generation, initial slots and parent job atomically. 409 for stale inputs or active parent. |
| **GET J** BE · scheduler/read model | Poll. No body → 200 `CampaignGenerationJob`. | Independently scoped. Job failure appears in an HTTP 200 snapshot. No separate SSE or WebSocket. |
| **POST J/retry** K · BE · job actor | Retry a job in `FAILED_RETRYABLE`. `{}` → 202 `Accepted` with same job ID and Location. | CAS state, resume from persisted phase; 409 if exhausted or already active. Worker attempt fencing still applies. |
| **POST J/cancel** K · BE · worker adapter | Cancel queued/running work. `{}` → 202 `Accepted` for recorded cooperative cancel request or 200 `Accepted` if already cancelled. | Reject incompatible terminal state with 409. Cancel does not alter versions already committed. Poll receipt’s status URL for observation. |
| **POST G/assets/{slotId}/regenerate** K · BE + AI | Regenerate one slot. `AssetCommand` → 202 `Accepted`, `Location:J`. | Latest editable generation only. Frozen role/refs, new manually requested variant seed and job. Concurrent change to same slot gives 409. Actor can regenerate after a terminal initial generation. |
| **POST G/assets/{slotId}/review** K · BE | Human approve/reject. `Review` → 200 `CampaignAsset` as of decision commit. | Require current candidate or current deliverable matching revision, immutable version and valid technical approval. 409 stale target, 422 hard failure. |
| **PATCH G/content** K · BE + copy policy | Save copy edits. `CopyWrite` → 200 `MarketingContent`. | Replace full editable text, validate policy and append version. Expected version 0 means absent. Conflict for stale version or active replacement; disabled branch gives 409. |
| **POST G/content/regenerate** K · BE + AI | Rewrite copy. `CopyRegenerate` → 202 `Accepted`, `Location:J`. | Requires enabled content plus persisted campaign plan. Frozen theme/context, no image job. Start after initial parent terminal. Preserve old copy until CAS commit. |
| **GET /design-artifacts/{artifactId}/content** BE · blobs | Preview or download candidate/approved bytes. No body → 200 image/png or image/webp. | Enforce ownership, object hash and access policy. Return `X-Content-SHA256`, `Content-Length`, fixed MIME and safe filename. Denied/expired/missing 404, integrity 500. |
| **POST G/export** BE · artifact reads | Confirm selected deliverables. `ExportSelection` → 200 `CampaignExportManifest`. | Read-only bounded validation and serialization. 409 if a chosen version is now revoked/rejected, 422 if selection empty, duplicate or mixes generations. Replaying eligible unchanged selection yields equal content/IDs, with fresh `generatedAt`. |

For the read DTO, `analysis` is the latest still-useful candidate, with a null value when stale. Analysis responses omit private metadata. If a diagnostic needs evidence for a fact, expose sanitized confirmation evidence only. `activeJobIds` lists nonterminal work for current draft/selected generation. The generation pointer may be non-null while queued. PATCH leaves unmentioned fields unchanged. A material product-edit or reference change invalidates the analysis and Profile pointer when its current identity digest differs. Theme/copy setting changes alone preserve Product confirmation.

### Request/response examples

Symbols in this table refer to exact example bodies below. Path placeholders resolve to `p_1`, `c_1`, `g_1`, `s_1`, `art_1` and the job in the response. Commands marked K use a unique key such as `dg_anal_1`.

| Operation | Example request | Example response |
| --- | --- | --- |
| PUT P | `{}` | 201 `initial` |
| GET P | No body | 200 `initial`; later `?generationId=g_1` returns that delivery in `generation` |
| PATCH C | `{"expectedRevision":1,"referenceIds":["m_1"],"primaryMediaId":"m_1","settings":{"themeId":"botanical-editorial","roleIds":["hero"],"includeContent":true,"locale":"vi-VN","platform":"instagram","objective":"awareness"}}` | 200 `selected` |
| POST analyses | `{"expectedRevision":2}` | 202 `analysisAccepted` |
| POST confirm | `{"expectedRevision":2,"analysisId":"an_1","edits":{"name":"Bright Serum"}}` | 200 `confirmed` |
| POST generate | `{"expectedRevision":3}` | 202 `generationAccepted` |
| GET J | No body | 200 `running` |
| POST J/retry | `{}` after `FAILED_RETRYABLE` | 202 same `generationAccepted` for the failed older parent |
| POST J/cancel | `{}` while running | 202 same `generationAccepted`; queued cancel replay after cancellation can return the original 202 receipt |
| POST slot regenerate | `{"expectedSlotRevision":3}` | 202 `regenerated` |
| POST slot review | `{"expectedSlotRevision":4,"assetVersionId":"av_1","decision":"APPROVE"}` | 200 `reviewed` |
| PATCH content | `{"expectedContentVersion":0,"fields":{"headline":"Một bước dưỡng da","caption":"Khám phá Bright Serum.","cta":"Tìm hiểu thêm","hashtags":["#BrightSerum"]}}` | 200 `copy` |
| POST content regenerate | `{"expectedContentVersion":1}` | 202 `copyAccepted` |
| GET artifact content | No body | 200 image/png bytes with length and checksum headers |
| POST export | `{"assetVersionIds":["av_1"],"contentVersionId":"mv_1"}` | 200 `manifest` |

```typescript
const now = '2026-12-15T10:00:00Z';
const settings: CampaignSettings = {
  themeId: 'botanical-editorial', roleIds: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
  includeContent: true, locale: 'vi-VN', platform: 'instagram', objective: 'awareness',
};
const initial: CampaignRead = {
  draft: { id: 'c_1', projectId: 'p_1', productId: 'prd_1', revision: 1, state: 'DRAFT',
    title: 'Bright Serum', referenceIds: [], primaryMediaId: null, settings, profile: null },
  references: [], analysis: null, analysisJobId: null, activeJobIds: [], generation: null,
};
const selected: DesignCampaignDraft = {
  ...initial.draft, revision: 2, referenceIds: ['m_1'], primaryMediaId: 'm_1',
  settings: { ...settings, roleIds: ['hero'] },
};
const confirmed: ConfirmResult = {
  draftRevision: 3, profile: { id: 'pf_1', version: 1, visualProfileId: 'vp_1', confirmedAt: now },
};
const generationAccepted: Accepted = { campaignId: 'c_1', generationId: 'g_1', jobId: 'j_2',
  statusUrl: '/api/v1/design-jobs/j_2', simulated: true };
const analysisAccepted: Accepted = { ...generationAccepted, generationId: null, jobId: 'j_1',
  statusUrl: '/api/v1/design-jobs/j_1' };
const running: CampaignGenerationJob = {
  id: 'j_2', campaignId: 'c_1', operation: 'CAMPAIGN', generationId: 'g_1',
  state: 'RUNNING', stage: 'GENERATING', attempt: 1, revision: 3, simulated: true, updatedAt: now,
  progress: { total: 1, ready: 0, reviewRequired: 0, failed: 0, cancelled: 0, pending: 1 },
  assets: [{ id: 'aj_1', parentJobId: 'j_2', generationId: 'g_1', slotId: 's_1',
    attempt: 1, state: 'RUNNING' }],
  contentStatus: 'RUNNING',
};
const regenerated: Accepted = { ...generationAccepted, jobId: 'j_3', statusUrl: '/api/v1/design-jobs/j_3' };
const copyAccepted: Accepted = { ...generationAccepted, jobId: 'j_4', statusUrl: '/api/v1/design-jobs/j_4' };
const checksum = 'a'.repeat(64);
const reviewed: CampaignAsset = {
  id: 's_1', role: 'hero', jobState: 'READY', revision: 5, candidate: null, reviewFlags: [],
  current: { id: 'av_1', version: 1, decision: 'PASS', createdAt: now,
    artifact: { id: 'art_1', kind: 'IMAGE', mime: 'image/png', sizeBytes: 58314,
      width: 1024, height: 1024, sha256: checksum } },
};
const copy: MarketingContent = {
  id: 'mv_1', generationId: 'g_1', version: 1, source: 'USER',
  locale: 'vi-VN', platform: 'instagram', objective: 'awareness', factIds: [], createdAt: now,
  headline: 'Một bước dưỡng da', caption: 'Khám phá Bright Serum.',
  cta: 'Tìm hiểu thêm', hashtags: ['#BrightSerum'],
};
const manifest: CampaignExportManifest = {
  version: 1, campaignId: 'c_1', generationId: 'g_1', generatedAt: now,
  assets: [{ assetVersionId: 'av_1', artifactId: 'art_1', role: 'hero',
    filename: 'bright-serum-hero-v1.png', sha256: checksum }],
  copy: { contentVersionId: 'mv_1', filename: 'bright-serum-copy-v1.txt',
    text: 'Một bước dưỡng da\n\nKhám phá Bright Serum.\n\nTìm hiểu thêm\n#BrightSerum\n' },
};
```

The initial response shows the five-role default. The PATCH saves a one-role configuration before generation. Review, retry, cancellation and copy examples use independent state scenarios after acceptance. A 200 cancel response can indicate an already-cancelled job when no earlier replay receipt exists.

### Existing prerequisites reused

Use `createProject`, `putProduct`, `getProduct`, and existing product-media list/upload/read/role operations from public OpenAPI. A Design bootstrap uses the same owner bundle and dedicated project policy. Media upload uses one multipart file and optional `role`, with 201 ProductMedia response, sanitized `originalFilename` and SHA-256. Primary within Design is the draft selection, so a shared media role change is optional; it does not classify the image. Existing delete semantics and retention compatibility need D4. The Product Profile read operation can resolve authorized approved Profile IDs, while Design confirmation atomically binds its visual addendum. The generic video Job and artifact envelopes retain their existing meanings. [Public OpenAPI](../contracts/openapi/public.json) · [Product Media schemas](../contracts/schemas/product-media-v1.json)

## 15. Job State Machine

**PROPOSED.** The draft is DRAFT or READY based on current confirmation. A generation snapshot has one initial parent job and durable child tasks. Job execution and delivery outcome are separate axes. Parent completion means orchestration settled, including explicit slot failures. A campaign parent can be SUCCEEDED with a partial delivery, and an initial historical outcome remains immutable once recorded. Later review and regeneration recompute the delivery projection. Use terminal states only when supported by persisted observations.

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING: Claim
  QUEUED --> CANCELLED: Cancel
  RUNNING --> SUCCEEDED: Publish settled result
  RUNNING --> FAILED_RETRYABLE: Recoverable stage or unknown outcome
  RUNNING --> FAILED_FINAL: Permanent failure or budget spent
  RUNNING --> CANCELLED: Observe stop or fence expired work
  FAILED_RETRYABLE --> QUEUED: Guarded retry with same job ID
  FAILED_RETRYABLE --> CANCELLED: Cancel
  SUCCEEDED --> [*]
  FAILED_FINAL --> [*]
  CANCELLED --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> QUEUED
  QUEUED --> RUNNING: Claim asset attempt
  QUEUED --> CANCELLED: Cancel
  RUNNING --> VERIFYING: Stored technical candidate
  RUNNING --> FAILED_RETRYABLE: Transient error
  RUNNING --> FAILED_FINAL: Permanent error
  RUNNING --> CANCELLED: Cancel fenced
  VERIFYING --> READY: Accept verified version
  VERIFYING --> REVIEW_REQUIRED: Evidence uncertain
  VERIFYING --> FAILED_FINAL: Hard output failure
  VERIFYING --> CANCELLED: Cancel fenced
  FAILED_RETRYABLE --> QUEUED: Residual retry budget
  FAILED_RETRYABLE --> FAILED_FINAL: Attempts exhausted
  REVIEW_REQUIRED --> READY: Human approval
  REVIEW_REQUIRED --> FAILED_FINAL: Human rejection
```

| Concern | Rules |
| --- | --- |
| Parent stage | ANALYSIS uses ANALYZING. Initial generation uses PLANNING until plan persisted, COMPILING while pending viable specs are prepared, then GENERATING while any image queued/running. With images settled, report VERIFYING while any checks are pending, then WRITING if only content remains. Concurrent branch status is always carried separately. Queued/terminal parent stage is null. A scoped operation uses its own stage. |
| Admission and progress | Persist expected slots at acceptance. In the initial CAMPAIGN status response, count each slot exactly once across ready, reviewRequired, failed, cancelled and pending. A retry scheduled inside the allowed initial run counts as pending. Settled progress can be shown as `(total - pending) / total` and kept distinct from success count. Parent stays active while content or verification is running. Replacement jobs report only their own operation. |
| Outcome aggregation | COMPLETED when all requested images are approved and enabled copy is ready. REVIEW_REQUIRED when review is outstanding once everything else has settled, with independent counts showing any failures. PARTIALLY_COMPLETED when at least one deliverable is available and failed/cancelled work leaves gaps, with no remaining pending review. FAILED when all required work settled without an eligible deliverable, except explicit accepted cancellation. An explicitly cancelled initial run reports CANCELLED, with previously committed outputs still available. The delivery projection can later report a better outcome as independently eligible versions accumulate. |
| Parent retries | Whole-job retry covers failed analysis, planning or systemic orchestration with remaining budget, preserves snapshot/job ID and starts at checkpoint. Artifacts and completed stages are carried forward. Aggregate partial outcomes settle. Retry a failed asset or copy via a new, explicit regeneration command targeting that generation. |
| Child retries and timeouts | Automated image budget is two inference attempts per slot total for the initial job, including one authorized semantic retry if release criteria allow it. Separately allow bounded transport/status/retrieval retry without rerender. Proposed one active GPU task per worker and queue wait 120 s, inference deadline 300 s per asset, with configurable caps and receipt reconciliation. Timeouts with unknown execution become operator-visible; a new submit requires definite non-acceptance or an explicit new retry authorization. |
| Copy states | DISABLED has no tasks. QUEUED → RUNNING → READY/FAILED_RETRYABLE/FAILED_FINAL/CANCELLED. One bounded retry while budget allows, then settle. Per-content edit/regen holds its own revision and lock; stale response never overrides newer accepted content. |
| Job identity and concurrency | Persist operation key, scope/digest and job record atomically with owned snapshot/slot locks. Worker claim increments attempt with a lease/token. Accept reads on persisted status only. Publication CAS checks generation, current operation, attempt, lease and cancellation intent in the same transaction as version/asset registration. Unique artifact key `(attempt_id, output_kind)`, plus matching hash replay. |
| Abort, disconnect and restart | Queued work can stop immediately. Running work gets durable cancel intent. Stop scheduling, request supported worker cancellation and fence further writes. Previously published versions survive. Parent terminal CANCELLED means no further publication, and telemetry records actual worker stop separately. On restart recover intents/receipts by same attempt, resolve eligible expired leases and classify ambiguous remote status. |
| Invalid transitions | Terminal parent cannot return to RUNNING. A stale receipt, missing lease, changed digest, review of older candidate, duplicate output with new bytes or cross-generation command cannot publish. Failed semantic content requires corrected input/new intent; technical parse/bad checksum never becomes READY. |
| Refresh | FE GET P recovers current or selected generation and active jobs, then polls by ID. Historical job result and freshly computed delivery projection are both available within the authorized selected generation. |

## 16. Database and Artifact Management

**VERIFIED.** The schema has users/projects, Product, Product Sources, Product Media, Profile versions, generic `jobs`, `ai_runs`, `assets` and video-centric experiments/renders/exports. The job table has project/type/idempotency uniqueness. Media uses private object keys and its own pending/ready/deleted reconciliation. The accepted schema has no Design campaign aggregate. Video renders and experiment links have different cardinality and semantics. [Drizzle schema](../server/src/shared/database/schema.ts) · [DB guide](../database/README.md#repository-and-async-boundaries) · [Media storage adapter](../server/src/modules/product-media/adapters/outbound/storage/cloudinary-media-blob-store.ts) · [Media reconciliation](../server/src/modules/product-media/application/use-cases/product-media-service.ts)

**PROPOSED persistence**, subject to separate database authority:

| Data / relationship | Minimal strategy, indexing and lifecycle |
| --- | --- |
| Campaign draft and generation | New Design campaign table with unique `project_id`, Product FK and revision. Append generation rows with `(campaign_id, generation_no)` unique, immutable input JSON/digest and plan, indexed owner-chain/current-generation lookup. Store queue/projection metadata separately from frozen payload. |
| Analysis and visual addendum | Append version records linked to project/product/analysis job/Profile version, with FK/unique associations and input hash version indices for scoped cache reuse. Reuse canonical product/profile data without duplicating it as a new mutable aggregate. Store exact snapshots needed for replay under generation ownership. |
| Parent/child jobs | Reuse generic job row structure behind a new typed Design repository after compatibility check. New worker operation/type/lease persistence must avoid changing generic Video DTO mappings. Keep Design child attempts and submission receipts in extension tables. Index dispatch due time/status, stale lease time and attempt lookup. If existing jobs can't support the required constraints without changing frozen semantics, use dedicated Design job records with equivalent uniqueness. |
| Asset slots and version ownership | One slot per generation/ordinal; unique role after validated plan. Many immutable outputs per slot. Current/candidate pointers update with CAS; version key `(slot_id, version)`. Generic assets hold owned media/image/thumbnail metadata. New relationship maps each output kind and artifact checksum to attempt and version. |
| Copy and review | Append copy versions keyed by generation/version and review events keyed by output version/time. Analysis, prompt provenance and assessment evidence remain internal with schema/digest, access log and bounded retention. |
| Migration shape | Forward candidate with schema and generated migration metadata, clean and populated isolated DB tests, ownership/foreign-key/index evidence and restart/cancel concurrency tests. No edits to accepted migrations. Activate only after separate authority. |

| Stored object | Durability, access and deletion |
| --- | --- |
| Original product references | Existing private Product Media route and sanitized name. Campaign holds IDs in the mutable set. At confirmation/generation pin canonical reference derivatives with immutable hashes and owner-controlled lifecycle; no dependency on mutable Product Media roles or process-local URLs. |
| Normalized input and worker staging | Store private normalized derivatives under campaign retention when pinned. Staging is worker-local and attempt-scoped with expiry and a grace period. Unpinned, obsolete derivatives purge through a bounded sweeper. |
| Generated image + thumbnail | Worker returns bounded bytes and checksums; BE validates size, format, requested dimensions and decode, computes hash and persists durable private object. Stage publication as pending blob, then finalize metadata and pointer transaction. If a storage write succeeds but DB fails, reconcile by deterministic object key/attempt and purge orphans safely after grace. |
| Marketing content and execution metadata | Store plain text and provenance in immutable DB rows. Compile export from pinned versions. Raw provider output and prompt context have restricted diagnostic access and purpose-limited retention. |
| Quality reports | Private evidence linked to output version; public safe flags. Manual decisions are append-only. Reviewable images support owner preview but are excluded from export pending approval. |
| Export | v1 response is a generated manifest plus per-file downloads and TXT. No pack persistence required. If ZIP is later approved, produce a separate job artifact with checksummed manifest and expiry. |
| Deletion and retention | Detaching in Design changes draft selection. A true Product Media delete must respect consent, lineage and ownership. For account/privacy deletion mark assets unavailable, cancel active work, remove exports and associated binary versions, then purge original/derivative blobs after approved retention policy and tombstone transaction. If references are pinned by another live generation, follow D4 explicitly before returning success. Preserve legally/operationally required metadata bound to its policy. Proposed operational starting points are one hour for abandoned worker staging and one day for unpinned derivatives; product reference/result retention needs approval. |

## 17. Frontend Integration

Use `src/api/design-generation.ts` for public transport and feature-local Query hooks for drafts, campaign read, jobs and artifact blobs. Keep gallery index, tab, dialog state, selected export version IDs and unsaved edits local. Scope cache keys by authenticated subject, project, campaign, generation and job as applicable. On sign-out clear scoped cache and revoke owned blob URLs. On identity switch or route exit abort HTTP observation only; leave durable jobs running unless the user requested cancellation.

1. Preserve the existing base route and three step segments. In integrated mode carry project and relevant generation IDs in route context or query string under D1, enabling direct refresh and bookmark recovery. Use persisted campaign eligibility for step guards. Access a prior permitted delivery even when a new draft needs confirmation. Handle multi-tab revision conflicts by refetching and preserving the local unsaved edit buffer.
2. Use shared multipart upload and binary read, with loading/retry handling and preserved sanitized filenames. Display ready, analyzing and stale/needs-review states in the existing Step 01 feedback. Keep role classification private. Replace local auto-confirm with explicit server acknowledgment before Step 02.
3. Keep static theme selection and plan preview. On Generate, disable duplicate submissions, capture revision plus replay key, send request, and move to Step 03 after 202. Render queued placeholders using accepted role order, not a speculative client completion. Show planning and copy waiting alongside real counts. On rejected acceptance stay on Step 02.
4. Poll Design status at about 1 second while visible/active, ease to 2–5 seconds for advanced waiting, use retry hints and backoff on errors. Suspend continuous polling when hidden/terminal, refetch on focus and when accepted mutations or job revision changes. Ignore older snapshots. Distinguish offline observation from job failure. Recover by campaign GET + job IDs after refresh. Use long polling or streaming only if measurement justifies a reviewed successor.
5. Keep current image visible during regeneration and annotate pending candidate. Gallery/lightbox use a shared ordered eligible set for navigation, with a clear private review action for pending candidates. Post Preview draws from published versions plus local draft copy when editing under explicit preview mode. All delivery language and settings come from the frozen generation, including content opt-out. Export sends exact approved/versioned choices.
6. Fetch protected blobs through the authenticated client, generate and revoke object URLs with cache lifetime; handle 404/revocation gracefully. Preserve comfortable keyboard/lightbox controls, Vietnamese status text, desktop/mobile and light/dark layouts. Keep enabled/disabled behavior honest for content-only and partial delivery, avoid simulated progress in live mode.
7. Mock public transport and worker share the same schemas and scenarios. The existing bundled demo may continue through its local store. Route into live or demo mode explicitly and never import demo outputs as user artifacts.

## 18. Marketing Content

**PROPOSED.** Versioned, authored Content Pattern Library defines benefit-led, ingredient-led, lifestyle/ritual, sensory, educational and verified launch/offer prompts. Select a deterministic eligible pattern based on supported fact IDs and campaign objective. Benefit and ingredient patterns require explicit source evidence. Launch/offer requires an approved current offer. Fall back to factual product-and-ritual copy with an eligible neutral CTA when inputs are limited. Vietnamese is the default. Platform limits fingerprint the copy context with voice if explicitly supplied and privacy-approved.

The separate Content Prompt Compiler accepts canonical confirmed facts, allowed claims, frozen theme/plan, semantic roles, objective, locale/platform and content-pattern version. It emits a structured text prompt and expected schema. Request hook, caption, CTA, hashtags and cited fact IDs. Validate lexical/semantic grounding on write, including user edits. Unsupported claims and clinical, promotion, testimonial or concentration assertions require authoritative support. Copy stays in text for Post Preview and export. Do not render it onto generated images. Versions record source, provider or user edit, prompt/context digest and validated claim IDs. Content regeneration only creates the CONTENT_REGEN job; existing images, prompt specs and artifact eligible states never depend on it. No promise of virality or commercial outcome.

## 19. Quality Evaluation

| Gate | Proposed behavior and evidence |
| --- | --- |
| Deterministic technical verification | Check owned receipt and slot association, bounded format and size, digest, decoder, dimensions, alpha/EXIF policy and expected output count. Hard failure cannot be overridden. A transient transfer error retries retrieval from the same attempt before considering inference. |
| VLM-assisted semantic verification | Compare product identity, label, packaging, object counts, role and theme, unexpected text, anatomy and obvious artifacts. Emit bounded flags, brief observations and reference slots with versioned assessor. Assemble a human-readable review status. Missing or ambiguous evidence requires review. No scalar quality percentage. |
| Human review | Show actual candidate with original references under owner auth. Permit approval/rejection with expected version and slot revision. Append decision without rewriting automated evidence; promote eligible candidate on approval. Never permit cross-owner or hard-failure override. |
| Retry and regeneration | Default release keeps semantic automatic retries disabled until calibration. Once approved, allow at most one, sharing the two-inference attempt budget. Technical retry keeps same seed/spec if deterministic retry is appropriate. Manual regeneration varies seed and records a new version intent while keeping inputs and role fixed. Prompt revision is explicit and bounded to a reviewed constraint strategy, never model-authored arbitrary overrides. |
| Evaluation | Establish multi-reviewer agreement and score flag precision/recall against blinded labels stratified by role, product and theme. Include cases with label mistakes, extra packages, real/false textures and human hands. Review false positives by provider/version. A model result is advisory and quality scores are unrelated to ad uplift. |

## 20. Security

**PROPOSED operational requirements.**

- Require server-side authentication and owner-scoped queries on each operation, binary retrieval and export. Validate cross-project relationships even if incoming IDs parse. Use private object keys and ReCut binary egress. No signed links are needed for v1. If later approved, mint short-lived object/operation-bound URLs after authorization and explicitly track expiry.
- Reuse image MIME and size checks, decoded pixel caps, original filename sanitization and server-side byte hashes. Enforce safe image-only output or configured re-encoding, strip unnecessary EXIF and never use supplied names as storage paths. Control compressed image bombs, oversized multipart, zip/path destinations and unbounded remote reads with negative tests. [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html)
- Treat OCR, reference metadata, text, outputs and any provider response as untrusted. Delimit data, validate schema and semantic allowlists, keep model access tool-free and deny unapproved commands, URLs, file paths and nodes. Escaping/prompt instructions supplement authorization and validation. [OWASP LLM Prompt Injection Prevention](https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html)
- Credentials stay in server-resolved secrets. Worker and backend use authenticated TLS, distinct rotatable identities with scoped upload/submit/read/cancel permissions and replay-safe attempt identities. Restrict egress hosts and redirects. No open ComfyUI tunnel, public auth bypass or end-user provider keys. Refuse unknown workflow or unsigned/unreviewed image profile. Apply rate/size limits, per-user spend and concurrency quotas, global GPU caps, overload backoff, cleanup leases and integrity alerts.
- Before sending imagery to a provider, review data exposure and geography/retention/consent under D3. Send only necessary derivatives, with no raw secret-bearing metadata. Prevent raw payloads, full prompt/media, private URLs, tokens, API keys and internal filesystem paths from appearing in logs or responses.

### Observability and performance

**VERIFIED infrastructure.** Fastify assigns request IDs, shared errors carry them, actor failures are logged and the provider observation adapter feeds health for supported routes. k6 scripts/workbook and frontend benchmark harness exist, with local evidence handling in `scripts/performance/run.mts`. Their current Video workloads and simulated data establish no Design runtime results. [HTTP foundation](../server/src/app/server/http.ts) · [Observed fetch](../server/src/modules/ai-credentials/adapters/outbound/http/observed-fetch.ts) · [k6 runner](../scripts/performance/run.mts) · [Frontend benchmarks](../tests/frontend/feature-benchmark.test.ts)

**PROPOSED.** Use structured existing logging and counters. Correlate requestId, campaignId, generationId, jobId, slotId, attempt, provider, model revision, compiler/workflow/profile version and simulation status. Keep these out of metric labels when high-cardinality. Measure application acceptance and polling HTTP p50/p95 separately from queue age, planning/copy/quality latency, GPU inference, cold/warm startup, retrieval, retry overhead and full wall time. Track timeout/rate-limit/partial/review rates, lease recovery, artifact integrity failures and usage/cost where supplied. Exercise request bursts using mocked provider and sandboxed storage, then benchmark real GPU with approved golden cases and a separate budget. Baseline latency/quality/SLO gates require measured data rather than fixture timers.

## 21. Developer Ownership

| Accountable developer | Deliverables and boundary |
| --- | --- |
| Dev FE | Preserve Vietnamese three-step interactions. Own public API client and Query/view state, progress, upload/confirmation UX, gallery/lightbox, preview, editable copy, export UI and browser checks. Also leads development of external A–D LLM/VLM adapter integration as a separately scoped contribution to server-side AI code. AI owner reviews capability semantics; BE owns credentials/runtime composition and deployment. |
| Dev BE | Own public API and candidate coordination, auth/authorization/replay, application orchestration, canonical Profile adoption, DB/storage, jobs/recovery, FLUX transport adapter, artifact promotion, export, service config, deployment gates and telemetry. |
| Dev AI | Own internal AI and worker contract semantics, shared model projection/harness, reference picker, image compiler, FLUX graph/compiler/worker release, model cache, quality methodology and research. Review Dev FE's capability adapters. AI has no business persistence or job lifecycle authority. |

| Boundary | Accountable contract owner · producer → consumer | Validation owner and tests |
| --- | --- | --- |
| Product Understanding → Reference Selector | AI · server-side adapter maintained by Dev FE → selector | AI validates role/evidence and stable order. BE independently enforces owner/hash/current confirmation. Exercise missing, duplicate, wrong identity and ambiguous classification. |
| Planner → Image Prompt Compiler | AI · Dev FE's Planner adapter → AI compiler | AI validates exact role/slot coverage, required bindings, typed art direction, stable prompt and canonical digest. BE fences immutable snapshot. |
| ImageGenerationSpec → Worker request | AI · compiler and BE transport → worker | AI validates graph/profile and byte bindings. BE tests receipt replay, saturation, changed epoch and stale lease. |
| Worker output → Artifact registration | BE · worker → backend artifact service | BE validates streaming size, checksum, generation/attempt binding, authorization, dedup, storage failure and safe cleanup. AI tests output node/format. |
| Job DTO → FE | BE · public mapper → Query/view | BE contract fixtures include partial/cancel/refresh/retry. FE validates localization, step access and selection. |
| Copy → Gallery/Post Preview | BE public/AI internal · adapter and BE copy writer → FE | AI verifies grounding and canonical shape. BE validates version and concurrent edit conflict. FE verifies exact preview/export text. |
| Assessment → Retry decision | BE lifecycle/AI rubric · gate → BE application | AI validates flags/evidence and independent evaluation. BE owns budgets/stop states, manual override and late result tests. |

A shared contract change starts with the accountable owner, a candidate revision and dependent impact review. Producer and consumer validate fixtures and behavior against the same Git pin. Record exact revision, approvers and compatibility checks in PR or existing freeze record. Update planned delivery registry and generate types only under authorized implementation. Freeze and runtime activation are independent. [Contract lifecycle](../contracts/README.md#lifecycle-and-mutation-policy)

## 22. Integration Roadmap

| Gate | Work can proceed in parallel after inputs are pinned | Exit evidence and dependency |
| --- | --- | --- |
| M0 Contract Freeze | BE drafts public schema and persistence port, AI drafts internal/worker schema, FE makes typed view-state/story mapping. | Decisions D1/D2 for project/profile semantics, reviewed schemas, examples, fixtures and owner sign-off. Authorized isolated work may use a pinned candidate before freeze. |
| M1 Mock API | FE connects unchanged UI to fake same-shape transport. BE implements owner APIs, authoritative jobs, versions and local storage seam. AI offers a mock worker with deterministic receipt/artifact scenarios. | Full offline 3-step flow, refresh, replay and isolation tested; no model weights required. |
| M2 External AI | Dev FE implements server-side Product Understanding, Planner and copy adapter against fake upstream. BE wires credentials/budgets and checks semantic validation. AI maintains capability fixtures. | Mock-verified structured output then explicit opt-in live matrix per D3. No live call needed for M1. |
| M3 Dynamic Prompt | AI delivers selector, adaptation and graph compiler from pinned inputs. FE verifies role mapping and warnings from fixtures. BE integrates digest/spec persistence. | Golden compile matrix with one/two/missing refs, profile preflight and traceable text output. Independent of Colab. |
| M4 FLUX Worker | AI provisions authorized development worker. BE integrates authenticated staged bytes, receipts and progressive publication. FE consumes existing progress DTO. | D4/D5 decided, actual runtime hashes and installed nodes verified, cold/warm and epoch-loss tests, same app contract as M1. |
| M5 Quality and resilience | AI calibrates Quality Gate; BE implements review/retry/partial/export; FE validates lightbox/recovery and preview. | Human and technical gates, failure injection, no-loss partial results and verified responsive Vietnamese UI. |
| M6 Research optimization | AI acquires rights-cleared, split/versioned datasets, trains only after D8, evaluates LoRA vs pinned pretrained model. | Original inputs, derivative rights, manifests/digests, train/validation/test separation by product/brand, checkpoint/license evidence, measured quality/latency and rollback plan. Fine-tuning is optional for product baseline. |

## 23. Testing and Acceptance Criteria

**Current suites.** [Design jsdom suite](../tests/frontend/design-generation.test.tsx) covers six static images, fixture provenance, coverage, progress, input validation, localized actual-app navigation, upload/preview/revoke, gallery/Lightbox/Post Preview and failure recovery. [Router regression](../tests/frontend/app-routing.test.tsx) validates actual Video and Optimizer reachability, routes and state. [Product Media HTTP](../tests/product-media-http.test.ts), [database Media HTTP](../tests/database/product-media-http.test.ts), [job regression](../tests/job-regression.test.ts), [workflow audit](../ai/evaluation/workflow-audit.test.ts) and [workflow integration](../ai/evaluation/workflow-integration.test.ts) exercise reuse patterns. Existing browser helpers and tests exercise real Video surfaces, with no complete live Design browser path found. [Existing browser Product Profile spec](../tests/e2e/product-profile.spec.ts)

| Layer / case IDs | Acceptance tests |
| --- | --- |
| Unit · DG-U01–05 | Registry serves exact six IDs/assets and defaults. Product facts and analysis reject unsupported evidence. Selector ranks classified and unknown valid refs deterministically, dedups by bytes, handles one reference and missing real packaging. Compiler rejects role/expected-object/schema mismatches, out-of-profile dimensions and bad bindings; produces versioned digest. State fold counts exclusive categories and all outcomes. |
| Contract · DG-C01–06 | Generated public DTOs validate all §14 samples, negative input and status cases. Fake provider supports text/image schema projections, bounded usage/retry and unknown provenance. Planner → compiler cardinality/ID validation. Worker digest, readiness, capabilities, duplicate and stale-epoch responses. Artifact receipt / bytes association. FE job DTO handles staged progress and terminal partial delivery. |
| BE/API · DG-B01–08 | Owned upload/analysis/confirm; cross-user and nested foreign project denial; query refresh and immutable snapshot; exact replay and changed payload conflict; concurrent claims and cancellation; stage-local retry without duplicate GPU receipt; partial promotion with content failure/cancel; export version authorization and duplicate/stale selection errors. Use fake adapter and isolated Postgres Testcontainers. Validate append-only history and zero unintended DB/object effects per negative case. |
| Browser · DG-E01–04 | Playwright with controlled public mocks then isolated API: complete Vietnamese flow, refresh in queued/planning, gallery and keyboard lightbox, failed slot recovery and synchronized preview. Separate content edit/regeneration from image regeneration. Export mock verified artifact versions and text; verify network errors/actions. Sample desktop/mobile and light/dark; preserve original UX and Video journey. |
| AI evaluation · DG-A01–04 | Compare extraction and reference classification with human-reviewed labels. Check plan schema, semantic completeness and diverse themes. Pair manual prompts with dynamic compiler output across same held-out product×theme×role, ordered reference set, seed(s), model revision, graph, dimensions and hardware. Blind reviewers score identity, expected objects, cosmetic artifacts, theme fit and visual diversity. Evaluate Vietnamese grounding, quality-gate agreement and failure categories. Separately capture cold/warm latency and retries. |
| Regression · DG-R01–04 | Video Profile/Product Media and auth remain compatible. Creative Angle/Script/Optimizer avoid Design artifacts. Frozen OpenAPI/current generated contracts stay stable. Existing disabled or candidate video transport/graph protections still reject live activation. |

For behavior-changing BE work, record exact Test Contract source/revision, Case IDs with expected DB/object deltas, pre-code baseline and separate setup failure from behavioral RED. Never contact shared-dev DB or workers for verification. Use bounded fake/recorded fixtures and temp data outside the repo. Contract gates include validate/check, regenerated drift on authorized candidate, architecture/scope, TypeScript/lint and targeted owner tests. AI quality is separate from rendered feature acceptance. [QA Test Contract workflow](quality/qa-strategy.md#backend-testcase-workflow) · [DB safety](../database/README.md#db-safety)

## 24. Technical Debt and Risk Register

| Risk, evidence and severity | Impact and mitigation | Owner / blocking gate |
| --- | --- | --- |
| R1 HIGH · Design draft uses `updateProduct`, local confirmation and persisted v4 store | Edit after confirmation, stale async analysis and upload loss on refresh can mix product facts. Acceptance: revision/hash-bound preflight and late response fencing pass DG-B01/B03. | FE/BE · M1/M2 |
| R2 HIGH · Delivery reads both snapshots and live spec, plus duplicate derived/stored progress | Copy/export may follow new draft instead of past generation. Acceptance: mutate draft while initial job runs, reload, view and export only frozen settings. | FE/BE · M1 |
| R3 HIGH · Legacy product adapters serialize text only; public profile and media roles have different semantics | Product Analysis needs VLM, and privacy/grounding and canonical Profile versioning need explicit decisions. Acceptance: D1–D3 approved and hostile/unknown cases validated. | BE/AI · M2 |
| R4 HIGH · Comfy client and Control Video candidates use video-specific guards | A shared decoder or reader is viable, enabling experimental runtime through video paths is unsafe. Acceptance: separate authenticated image facade and unchanged video gates. | AI/BE · M4 |
| R5 HIGH · Worker disconnect, media delete and CAS across remote transfer | Duplicated GPU work, missing mutable ref byte or stale replacement. Acceptance: D4/D5 resolved, race cases identify a single accepted attempt/publication and stale bytes are fenced. | BE/AI · M4 |
| R6 HIGH · Original FLUX research manifest unavailable and fixture reuse across themes | Cannot infer checkpoint, product fidelity or theme variation from demo output. Acceptance: verified release manifest and paired evaluation, sample sizes and error breakdown. | AI · M4 evidence, M6 research |
| R7 MEDIUM · `addReferenceFiles` dedup uses file metadata and computes a display name without extension | Can misidentify duplicates or hide user's actual filename in UI labels. Acceptance: parse/check bytes server-side and show sanitized original filename. | FE/BE · M1 |
| R8 MEDIUM · `export-service` starts multiple client downloads and ZIP is disabled | Browser might block repeated downloads. Acceptance: authorized manifest, individual download signals, no completion claim when browser rejects. ZIP under D6. | FE/BE · M5 |
| R9 MEDIUM · Typed analysis/copy verdicts are fallible, including claims omitted from returned fact IDs | User may see convincing but ungrounded creative content. Acceptance: independent grounding validation, labeled review and no auto-quality rejection before release evidence. | AI/BE · M5 |
| R10 MEDIUM · Documentation checker uses a fixed allowlist | New approved handoff is flagged even when local links resolve. Acceptance: separately approved exact path registration. Audit delivery does not activate contracts. | Governance · merge gate |

## 25. Open Decisions

| ID | Approval needed and interim baseline |
| --- | --- |
| D1 Project and Profile lifecycle | Product and BE owners approve one dedicated Design shell per project, project selection/deep-link convention and shared canonical Profile confirmation seam. Verify that design eligibility cannot change existing Video prerequisite behavior. |
| D2 Manual confirmation and unsupported references | Product approves whether a no-VLM path exists and which edits/claims may be confirmed. Approve explicit pre-admission alternate hero, packaging and texture fallback policies. |
| D3 External model policy | Engineering/operations approve actual model IDs, credentials, data terms, budgets, modalities and per-service fallback. Mock default until explicit enablement. |
| D4 Database and retention | DB/BE/privacy approve migration shape, production blob provider, version/consent/pin rules, deletion behavior and retention windows. |
| D5 FLUX release profile | AI/operations approve exact weights/rights, node and graph pins, worker authentication/storage/epoch capabilities, GPU availability and quotas after isolated hardware tests. Colab is dev only. |
| D6 Download and UX details | Product approves ZIP need or per-file baseline, visible review/export restrictions and content-only eligibility. Default baseline manifest + authenticated per-file downloads. |
| D7 Quality and SLO | Product/AI/operations establish grounded copy and human-review thresholds, transient retries, acceptable quotas and latency targets from evidence. Auto semantic retries initially disabled. |
| D8 Research provenance and training | Research owner supplies original Cell 13 evidence, rights-cleared dataset, scope and authorized evaluation/fine-tuning. No runtime dependency on LoRA. |
| D9 Documentation registry | Governance approves adding this exact handoff path to the permanent documentation inventory before merge. This audit changes one Markdown file under the user-approved path. |

## 26. Implementation Backlog

These are proposed issue IDs and work packages. Each is independently scoped to its owner and a pinned candidate. All work packages protect existing Design UX/assets, historical research evidence, frozen contracts, accepted migrations and Video/Optimizer behavior. Each future implementation requires its own authorization.

| ID / priority · owner | Objective, current evidence and dependencies | Input → output contract · expected placement / additional protections | Acceptance and required tests · blocking decisions |
| --- | --- | --- | --- |
| DG-CONTRACT-01 P0 · BE | Version public draft/job/result/artifact API with AI/FE review. Current OpenAPI has no Design resource. | §13–14 and affected frozen sources → planned delivery entry and generated DTOs. `contracts/openapi/`, `contracts/schemas/`, registry and generated output through tooling only. | Exact example/schema checks, compatibility and generated drift. D1/D2. |
| DG-CONTRACT-02 P0 · AI | Define stateless internal capabilities and private worker protocol. Existing internal Product Intelligence is text-shaped. Parallel to public candidate using §21 boundaries. | Canonical Profile pin/hash/role sets → versioned analysis, planner, content/quality and worker JSON schemas. Authorized `contracts/` candidate and `ai/` fixtures. | Producer/consumer schemas, negative examples, stable digest and soak against fake receipt. D2/D5 before freeze where affected. |
| DG-FE-01 P0 · FE | Integrate unchanged Step 01–03 with mock transport and recoverable progress. Existing page directly invokes mock store. | Pinned public candidate and offline fixtures → view model/Query commands under `src/features/design-generation/` and `src/api/`. Preserve demo mode. | DG-E01–04 with mocks, FE route regression and visual/accessibility checks. D1/D6 for final integrated UX. |
| DG-BE-01 P0 · BE | Owned campaign/profile/media bridge and durable draft, jobs and artifact registration. Existing media/dispatcher supply compatible seams. | Public candidate and worker mock → Design module and authorized forward DB candidate. `server/src/modules/design-generation/`, compositions and `database/` only after authority. | Test Contract, isolated DG-B01–08 and schema/ownership gates. D1/D2/D4. |
| DG-AI-01 P0 · Dev FE with AI review | Implement server-side external provider projections A–D, reuse credentials and client mechanisms. Current provider sources cover Video product/angle/script. | Internal candidate and explicit model configuration → structured adapters and fake provider tests under `ai/`. BE-owned credential resolution/composition. | Mock positive/negative IO, privacy fallback, bounded latency/retry and usage. D3 before live activation. |
| DG-AI-02 P0 · AI | Selector, product-aware compiler and pinned workflow preflight. Planner today selects preset local roles. | Visual Profile, CampaignSpec and capability manifest → ImageGenerationSpec and compiled graph. `ai/capabilities/design-generation/` and versioned graph fixtures. | DG-U and DG-C golden and negative cases, one/two refs and unsupported role. D2/D5 impact real graph. |
| DG-AI-03 P1 · AI | Development GPU worker baseline with authenticated facade. Existing Wan notebook/runtime is evidence of separate workflow. | Worker schema, model graph and release manifest → supervised worker implementation in approved `ai/` runtime path. Read proprietary/private evidence only as authorized. | Worker contract suite then explicit hardware acceptance and distribution/license review. D5. |
| DG-INTEGRATION-01 P1 · BE | Wire real worker to job, promotion and recovery. Existing Control Video candidate informs intent/receipt only. | DG-BE-01, DG-AI-02/03 → production-pattern isolated E2E through Design adapters/composition. | Duplicate, timeout/restart, stale epoch, transfer, budget and async registration. D4/D5/D7. |
| DG-DELIVERY-01 P1 · BE | Versioned quality review, selective regen, copy and export. Current UI has local mock/progressive interactions. | Quality verdicts, current artifact and copy versions → authorized review/export DTOs in Design module; pair with Dev FE's visual integration. | DG-B/E partial and concurrent version cases, no unwanted media/LLM branch invocation. D6/D7. |
| DG-QA-01 P0 · BE coordinates | Acceptance matrix and automation. Current Design suite is jsdom, not an integrated real worker E2E. | Pinned candidates and production criteria → owner unit, contract, isolated DB, browser and evaluation evidence. `tests/`, `ai/evaluation/`; preserve existing cases. | Case mapping and negative proofs for all launch gates. D1–D7 establish release expectations. |
| DG-RESEARCH-01 P2 · AI | Reproduce accessible baseline, curate rights-cleared dataset, evaluate optional LoRA. Offline PNGs available, original run config missing. | D8 evidence and D5 baseline → dataset manifest with splits/rights, model card, controlled manual-vs-dynamic and checkpoint comparison. Approved `ai/` research paths, immutable source preservation. | Human-reviewed held-out metrics and latency/failure provenance. D8 and paid/GPU authority. |

## 27. Traceability Appendix

| Evidence | Repository source and symbols |
| --- | --- |
| Branch and history | `c22e85b` registry/planner/mock/store, `4fbc039` three-step UI, `3da2b38` routes/tests, `e50d478` Good Molecules fixtures, `50887e5` Step 01 simplification, `f5871d2` Step 02, `bb48d67` delivery/Lightbox/Post Preview, `eb4695a` localized entry/tests. At start `src/components/ui/command.tsx` and `src/layout/Sidebar.tsx` already had user edits. |
| Browser behavior | [Design feature](../src/features/design-generation) · `DesignGenerationPage`, `DesignWorkspaceShell`, `ProductReferenceStep`, `ArtDirectionStep`, `CampaignProductionStep`, `CampaignImageLightbox`, `SocialPostPreview`, `useDesignGenerationStore`, `validateProductStep`, `planSemanticAssets`, `createCampaignInputSnapshot`, `resolveMockAssetFixture`, `deriveGenerationProgress`, `getExportableAssets`. |
| Canonical transport/validation | [Public OpenAPI](../contracts/openapi/public.json), [internal AI OpenAPI](../contracts/openapi/internal-ai.json), [shared schema](../contracts/schemas/foundation.json), [runtime validation](../contracts/runtime.ts), [delivery registry](../contracts/delivery-registry.json). |
| Existing app owners | [Placement and catalog](architecture/app-architecture.md#placement-and-imports), [Backend guide](../server/README.md), [AI guide](../ai/README.md), [current-state](report/current-state.md), [DB guide](../database/README.md), [Product Profile repository](../server/src/shared/persistence/postgresProductProfileRepository.ts), [Product Media adapter](../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store.ts), [dispatcher](../server/src/infrastructure/queue/dispatcher.ts). |
| Image fixture evidence | [Theme files](../public/theme), [Serum source references](../public/mock-media/design-generation/good-molecules/refs), [five bundled result images](../public/mock-media/design-generation/good-molecules/botanical-editorial), [fixture provenance](../src/features/design-generation/model/fixtures.ts). Attribution is based on repository comments and prompt context. Verify rights before external/production use. [Media credits](../public/SOURCES.md) |
| Video research and candidate | [Preparation task](../tasks/RECUT-P0-E-GENERATION-PREPARATION.md), [T4 research task](../tasks/RECUT-P0-F-T4-RUNTIME-01.md), [Kaggle notebook](../ai/kaggle-t4-runtime/kaggle/recut_p0f_t4_inference.ipynb), [Control Video composition](../server/src/app/composition/control-video-candidate.ts), [candidate migration](../database/candidates/control-video/0009_control_video_runtime.sql). Neither proves Design execution. |
| Working-tree, scope and instructions | [ReCut agent contract](../AGENTS.md), [Claude adapter](../CLAUDE.md), [task authority](../tasks/README.md#execution). Documentation-only changes preserve frozen sources and established current-state runtime facts. |

**Audit limit.** No Design production artifacts, active jobs, live providers, GPU inference, production or shared-dev deployment, migration, training or paid operations were exercised. Candidate shapes require implementation-time schema and runtime acceptance against the approved revision.

### Audit verification on this branch

| Check | Result |
| --- | --- |
| TypeScript, contract validation/drift, architecture boundaries and task diff safeguards | PASS with `npm run typecheck`, `contracts:validate`, `contracts:check`, `boundaries:check`, `task:check`. Contract checks cover the existing repository contracts. |
| Reusable runtime seams | PASS 99 focused Node tests across backend architecture, auth configuration, Product Media HTTP/domain/sweeper and both video workflow evaluation suites. `npm run ai:check` PASS in simulation. |
| Design and actual-app routing jsdom suites | Raw Node 26.13.0 run FAIL, 60 test failures and two TODOs. Sidebar hit unavailable built-in Web Storage in the test environment. With `NODE_OPTIONS=--no-experimental-webstorage`, PASS 60 tests with two existing TODOs. Existing dialog and chart warnings remain visible. |
| Specification structure | PASS ordered 27 sections, 137 local link targets, JSON bodies checked against candidate TypeScript types and typed response examples, six Mermaid blocks structurally checked. Mermaid rendering was not executed. |
| Documentation policy | `npm run docs:check` baseline PASS. After writing this file, FAIL only for the exact path outside the approved inventory. D9 is required for the merge gate. |
| Browser/live infrastructure | NOT RUN full browser, lint/build, DB or live-provider/GPU suites. This audit makes no new runtime or deployment claim. |
