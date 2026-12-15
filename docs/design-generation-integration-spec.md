# ReCut Design Generation — Technical Architecture, API Contracts & Integration Handoff Specification

Audit baseline: 2026-12-15, `feat/design-gen-v1` at `eb4695aa663fc5734b8005e4a58640fb5da9cc0e`. This document is the proposed implementation handoff. Public OpenAPI, internal AI schemas, approved database design and their recorded approvals retain authority. The proposal requires a versioned candidate and owner review before rollout.

## 1. Executive Summary

**VERIFIED.** ReCut ships a navigable, Vietnamese-first Design studio with static themes, browser-local references, staged fixture delivery, selective mock regeneration, image lightbox, social preview and local downloads. No Design HTTP routes, server-side Design campaign lifecycle, image-conditioned analysis or FLUX worker are wired at this baseline.

**REVIEW candidate `design-generation-v1-r1`.** Keep the existing studio and reuse project/product identity, authenticated Product Media and the scheduler pattern. Freeze confirmed product facts, theme and ordered requested/effective role pairs. Plan once, then run image and Vietnamese copy independently. Deterministic compilers and manual review govern image delivery. [Versioned candidate manifest](../contracts/candidates/design-generation-v1-r1.json)

**First integrated E2E milestone.** Upload and confirm product facts from an external VLM. Call external LLMs for campaign planning and Vietnamese copy. Select references and compile product-, theme- and asset-specific prompts deterministically. Generate real images through the authenticated ngrok Worker and private ComfyUI. Deliver images progressively for manual review, regenerate one asset or copy independently, and export per file. Automated VLM assessment, local Qwen benchmarking, advanced fallback, ZIP and FLUX LoRA are follow-up capabilities.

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
| Dependency and build | One root npm package with `package.json` and `package-lock.json`. React 18, React Router 7, Vite 5, TypeScript, Tailwind, shadcn/Radix, Framer Motion and Sonner. Query v5 owns integrated server state. Zustand v5 owns local/demo state. Vite proxies the application API in dev. [Package](../package.json) · [Vite](../vite.config.ts) |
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
| Generate and assess images | Compiled spec → worker → technical checks → immutable candidate → manual approval. | Worker with durable BE receipt. Register candidates progressively after technical checks and resume transfer by attempt. Preserve sibling successes and prior approved versions. AI/BE. |
| Write copy | Frozen facts and persisted plan → content compiler + LLM → grounded revision. | No dependency on image bytes or image success. Store independently. Dev FE integrates adapter, BE owns persistence. |
| Review/regenerate/export | Current target versions → scoped commands → candidate or review update → exact-version manifest. | BE guards revisions, ownership and eligibility. FE keeps selection, preview and existing download interaction. |

## 9. External AI Integration

| Proposed capability | Request/result | Validation and fallback |
| --- | --- | --- |
| A. Product Understanding (VLM) | Normalized owned images with IDs plus base product. Return label/packaging observations, recognized identity, quality and private roles. | Return missing when unreadable. Require evidence references to matching submitted IDs and distinguish observations from inferred fields. Manual fallback requires D2. |
| B. Campaign Planner (LLM) | Confirmed facts, Visual Profile, theme constraints, exact role IDs and known reference coverage. Return one cohesive concept, adapted theme and role-specific plan. | Validate role coverage, counts, grounding and restrictions. At most one bounded structured repair within total stage budget. |
| C. Marketing Content (LLM) | Confirmed facts and plan, selected roles, platform, intent and Vietnamese locale. Return copy and fact IDs. | Check shape, lengths, cited claims and policy. Keep image branch intact on failure. |
| D. Quality Gate (follow-up VLM) | Candidate image, reference slots and declared constraints → bounded observations and recommendation. | The MVP reaches human review after technical checks. Future adapters validate flags/evidence and preserve human review. |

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
| Human Cameo / Lifestyle | On-skin or scale | A safe hand-free scene retains the lifestyle role. When human interaction is required and scale is unsupported, mark the slot ineligible. |
| Artistic Shot | Alternate angle | Primary alone and abstract props. |
| Product & Texture | Verified texture/applicator | Ineligible when required texture is missing. Applicator-only substitution is follow-up. |
| Alternate Hero | Alternate angle | Primary alone with changed framing. |

Requested role, effective role and slot ID freeze at admission. Bind actual media ID and digest. Validate binding order and exact staged bytes. Theme moodboards remain separate from product conditioning. Exact historical reference order/count remain unverified.

## 12. FLUX Worker Integration

The private [Worker OpenAPI](../contracts/openapi/design-generation-worker-v1.json) and [Worker schema](../contracts/schemas/design-generation-worker-v1.json) define `design-worker.v1`. The wire format is independent of checkpoint and vendor distribution. A selectable profile publishes immutable model/workflow digests, runtime revision, supported dimensions, reference and byte limits, maximum concurrency and cancellation mode. The compatible mock advertises a synthetic profile. FE and BE can test against it while Dev AI qualifies the actual profile.

**VERIFIED.** The bundled five 1024×1024 PNGs have no embedded prompt or workflow. **REPORTED.** The project owner reports earlier INT8 ConvRot experiments. The exact historical checkpoint, quantization and runtime remain unverified, including whether the bundled Cell 13 results used that configuration. Obtain the original manifest, graph, notebook, checkpoint hash and run logs to establish the historical profile. The published FLUX.2 [klein] 4B FP8 workflow is a separate upstream option under evaluation. It is neither selected for ReCut nor a substitute for historical evidence. The Qwen text encoder loaded by a Comfy workflow is separate from future local Qwen capability benchmarking. [Fixture provenance](../src/features/design-generation/model/fixtures.ts) · [Upstream ComfyUI guide](https://docs.comfy.org/tutorials/flux/flux-2-klein) · [BFL model card](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)

### Worker admission, retry and retention

| Boundary | Candidate behavior |
| --- | --- |
| Transport | Real MVP E2E uses HTTPS via ngrok to the authenticated Worker facade. ComfyUI remains private to the facade. Pin the expected tunnel hostname and disallow redirects, public credentials and raw upstream controls. Worker bearer credentials are scoped to the server exchange and redacted. Register and validate the tunnel only under separate environment authorization. [ngrok HTTPS endpoints](https://ngrok.com/docs/universal-gateway/http) |
| Health and staging | GET health/capabilities before admitting work. PUT one staged image per attempt and 1-based slot with epoch and SHA-256 headers. Validate decoded type and actual bytes. Maximum 2 MiB per reference, 4 MiB aggregate and two refs, then apply lower configured/profile caps. Identical replays return the same stage ID; changed bytes return 409. Return stage expiry. A reference URI, path or arbitrary Comfy graph is never a request parameter. |
| Request digest | Compute lowercase SHA-256 over UTF-8 RFC 8785 canonical JSON of the entire Worker Request with `requestDigest` omitted. Include protocol, attempt/slot/generation, expected epoch, profile IDs/digests, prompt, deadline, explicit inference settings and ordered staging references. Deadline and stage IDs stay fixed on replay. Separately compute `specDigest` using the same method with its own digest field omitted on ImageGenerationSpec. `textDigest` hashes raw UTF-8 compiled prompt bytes. Schema prompt cap is 2800 characters, transport additionally enforces 2800 UTF-8 bytes and at most 64 KiB JSON before parsing. Output cap is 16 MiB or the lower profile cap. |
| Durable receipt | Persist BE intent before sending the PUT. Under one atomic worker attempt key, bind epoch, path attempt ID, request digest and one remote identity. Recompute and compare before accepting; reject header/body epoch mismatch. Exact replay returns the original receipt including original expiry. Worker retains durable accepted receipts and terminal tombstones for at least 24 h after acceptance and through the advertised reconciliation period. Worker must remain queryable across facade restart under the same epoch only when receipts can still be resolved. New epoch is mandatory on loss of receipt authority. |
| Ambiguous submit | On timeout, BE polls the same attempt and epoch with the original digest. Match receipt/remote ID; resume status or retrieve outputs. Same-attempt replay is allowed only on the same epoch within the receipt guarantee, using the original request. A missing receipt outside that guarantee, changed epoch, uncertain receipt state or expiry produces `DESIGN_WORKER_OUTCOME_UNKNOWN`. Block automatic replacement and expose a scoped operator recovery decision. An explicitly authorized new attempt uses a new ID, keeps the older receipt lineage and records possible duplicate GPU cost. |
| Graph and publication | AI binds the pinned one/two-reference graph, seed/dimensions and declared sampler/scheduler/settings, verifies installed node signatures and obtains one PNG from the declared node. The Worker matches each staged slot and declared bytes. BE validates checksum, decoded dimensions, receipt and output ownership before publication. Bytes stay on the Worker until retrieval expiry, initially two hours after availability. Retry retrieval within that window without inference. Attempt-scoped output status indicates expiry. Worker garbage-collects unadmitted staging after one hour, with staged inputs held for executing jobs. Retain receipts independently of byte TTL. |
| Cancellation | Worker reports QUEUED, COOPERATIVE or NONE. BE records `CANCEL_PENDING`, stops new work and fences publication even when remote execution keeps running. Only cancel that attempt when the Worker advertises support. Record observed remote stop separately from terminal application cancellation. |

**TODO VERIFY.** Benchmark T4 and L4 separately across cold boot, model loading, queue, warm inference, transfer and retries against pinned hardware/runtime/graph. Include disconnected tunnel and epoch-loss scenarios. Live GPU profile qualification is outside this contract task.

## 13. Domain and Capability Contracts

**Version baseline.** [Candidate manifest](../contracts/candidates/design-generation-v1-r1.json) identifies `design-generation-v1-r1` (REVIEW), `design-worker.v1` and `design-provenance.v1`. The Git pin for the contract sources and generated DTOs is `79bebd963264550a44c6bc207c35fec016429425`. The manifest's semantic digests bind the candidate files and the planned public registration. [Public schema](../contracts/schemas/design-generation-v1.json) · [Private AI OpenAPI](../contracts/openapi/design-generation-ai-v1.json) · [Private AI schema](../contracts/schemas/design-generation-ai-v1.json) · [Generated public DTOs](../contracts/generated/public.ts)

The private documents generate [AI capability DTOs](../contracts/generated/internal-ai-design-generation-ai-v1.ts) and [Worker protocol DTOs](../contracts/generated/internal-ai-design-generation-worker-v1.ts). FE consumes the generated public DTOs only.

### Stable identity, explicit confirmation and role eligibility

- Keep existing Product, Product Media and canonical ProductProfile. The private capability contracts use shared schema references. Design owns a mutable draft revision, an immutable analysis, an approved Profile pin plus a private Visual Profile addendum, an immutable generation snapshot, stable role slots, attempt IDs and append-only output versions. Validate joined ownership, positive revisions, source digests and latest-version pins transactionally.
- Product Understanding returns stable candidate fact IDs, field keys, source class, evidence media IDs, private reference metadata and an invocation record. Public analysis returns only safe candidates. Confirmation supplies exactly one explicit ACCEPT, REJECT or CORRECT per candidate ID with no unknown or repeated IDs. BE validates the analysis against the current identity digest, owned selected refs and Product revision. Theme/title edits alone do not invalidate still-current analysis.
- ACCEPT retains submitted evidence and marks the confirmed value as user accepted. REJECT omits the proposed value and retains an immutable decision. CORRECT explicitly records user source and original evidence. MVP permits corrections to name, brand, category, summary and observable visual fields (container, label, packaging, cap, materials, colors). Values must fit canonical types and remain bound to evidence for visual assertions. Unconfirmed observed facts, ingredients, benefit and efficacy claims receive no automatic rights for copy. The only permissible claims are those supported by existing approved source data and verified by BE's own policy. If remaining evidence cannot fill required Profile fields, return `DESIGN_CONFIRMATION_INCOMPLETE` and keep analysis actionable. A later change creates a new Profile version.
- `Settings.requestedRoles` holds the user's unique, ordered selection of one to five roles. Each eligibility assignment is ELIGIBLE with the same effective role, FALLBACK with the only MVP pair `packaging → alternate-hero` for MISSING_PACKAGING, or INELIGIBLE with null effective role and a reason. Generate supplies the latest eligibility digest and the exact acknowledged fallback role set. The server recomputes eligibility under lock, rejects stale/unknown/duplicate assignments, and never silently converts a role. For other unsupported roles the user must supply evidence or remove the role. In v1 the eligibility digest hashes the candidate revision, current identity/asset digests, theme/configuration, pinned worker-policy limits and ordered assignments.
- Allocate one slot per (generation ID, requested-role ordinal) and persist both roles from acceptance through planner, compiler, gallery, regeneration and export. Normal requested roles remain unique. Regeneration retains both roles and the frozen inputs under the same slot and allocates a new execution and output version. Planning output is checked for exact slot/role order and identity before any child starts.
- All public read results omit private classifications, prompts, worker targets and provenance. A verified image becomes a review candidate with `reviewState:PENDING` and `exportEligible:false` whether automated assessment is disabled, unavailable or advisory. Only an authorized explicit APPROVE can publish a technically verified candidate and make it exportable; REJECT never promotes it. A pending replacement does not displace an approved current image. Review/export recheck versions, ownership and rights. A candidate exposes only owner-authorized preview bytes.

### Typed service contracts and benchmark provenance

| Boundary | Typed input → output and validation |
| --- | --- |
| Product Understanding | `ProductUnderstandingInput → ProductUnderstandingResult`. Resolve owned binary attachments from the correlation IDs in the in-process envelope under byte caps. Require one result per submitted image, matching hashes and permitted evidence IDs. Evidence and candidate decisions support separate observations and inference. |
| Campaign Planning | `CampaignPlannerInput → CampaignPlannerResult`. Frozen approved Profile and facts, chosen theme, known ref coverage and admitted slot pair list. Validate output exact ordered slots and preserved role pairs, positive expected object counts, matching generation and provenance. |
| Marketing Content | `MarketingContentInput → MarketingContentResult`. Frozen context and the same accepted plan, plus bounded brand voice and versioned pattern. Both shape and independently validated fact/claim support are required. Uses locale `vi-VN`; no image inference dependency. |
| Future Quality Assessment | `QualityAssessmentInput → QualityAssessmentResult`. Supply exact artifact/version, approved profile and resolved ordered bindings. Check slot membership, breadth and evidence. Advisory follow-up under separate approval. The MVP has no algorithmic quality approval path. |
| Image Prompt Compiler | `CompilerInput → ImageGenerationSpec`. Deterministic typed plan/slot, ordered ref bindings, versioned policy and pinned profile/inference settings become final text, text and spec digests and workflow/model pins. Require slot membership, identical pair and reference hashes across compilation, staging and status. |
| Benchmark | `GenerationProvenance` binds immutable snapshot and plan digest/full accepted plan, invocation provider/model/revision/adapter/template/config as recorded, input/output digests, final compiled prompt and text/constraint/compiler versions, ordered reference hashes, image spec, runtime/workflow/model hashes, seed/settings, attempt/receipt and output hash, queue/inference/transfer and optional review/startup timing, plus tokens when reported. Keep follow-up quality and optional copy invocation marks optional. Record unavailable measurements as absent. |

Use the same capability-level types and validators for an external adapter, a deterministic fake and a future local Qwen adapter. Distinguish them only by validated capability availability and provenance. Retain private benchmark context for the approved purpose, with access limited by project/research entitlement, deletion policy and lease. Store no API keys, storage URLs, raw private attachments, prompt text or user claims in general logs. Record cross-run equivalence by digests and exact settings. No model setup or training is part of this candidate.

## 14. API Specification

The [registered public operations](../contracts/openapi/public.json) are all planned under [DG-CONTRACT-01](../contracts/delivery-registry.json). No production handlers are activated. Canonical wire examples and positive/negative tests live in the [Design fixtures](../contracts/fixtures/design-generation-v1.json). The public read permits a selected generation and uses `generationId` only as its optional query.

All paths below have the `/api/v1` prefix. `P=/projects/{projectId}/design-campaign`, `C=/design-campaigns/{campaignId}`, `G=C/generations/{generationId}`, `J=/design-jobs/{jobId}`. All require Bearer authentication and owner lookup via the actual resource hierarchy. Wrong-owner and unknown resource both return 404. `K` requires the existing 1–128 character replay header pattern. Use a 64 KiB JSON cap, bounded binary transfer, shared safe Error envelope and private no-store responses. Long work is async and accepted responses include Location. Check exact replay by owner + operation + target + key before revision preconditions, and return the original receipt only for identical canonical request digest. Reject changed replay input with shared `IDEMPOTENCY_CONFLICT` (409). HTTP and Job errors are distinct; poll returns HTTP 200 with authoritative job state.

| Status | Design domain codes and client behavior |
| --- | --- |
| 409 | `DESIGN_REVISION_CONFLICT`, `DESIGN_ANALYSIS_STALE`, `DESIGN_ELIGIBILITY_CHANGED` → reload and reconcile. `DESIGN_JOB_ACTIVE`, `DESIGN_JOB_NOT_RETRYABLE`, `DESIGN_JOB_NOT_CANCELLABLE` → reload operation state. `DESIGN_ARTIFACT_NOT_ELIGIBLE` → refresh review/export choices. |
| 422 | `DESIGN_CONFIRMATION_INCOMPLETE`, `DESIGN_FACT_NOT_PERMITTED`, `DESIGN_REFERENCE_REQUIRED`, `DESIGN_FALLBACK_NOT_ACKNOWLEDGED` → correct the draft or resolve review. |
| 429 / 503 | `DESIGN_BUDGET_EXHAUSTED`, `DESIGN_WORKER_UNAVAILABLE` → bounded retry only if allowed by quota/availability. |
| Job error / 500 | `DESIGN_WORKER_OUTCOME_UNKNOWN` is an operator reconciliation hold, `DESIGN_CAPABILITY_INVALID_OUTPUT` is a failed validation stage, and `DESIGN_INTEGRITY_FAILED` rejects untrustworthy bytes. A synchronous artifact integrity failure returns 500. Use the shared envelope and omit private provider/worker error detail. |

| Operation ID and route | Trigger, request → response |
| --- | --- |
| `ensureDesignCampaign` PUT P | Enter dedicated owned project. Empty → 201 new or 200 existing Campaign. Singleton enforced transactionally and existing Product required. |
| `readDesignCampaign` GET P | Open or refresh. Optional generationId → 200 Campaign (draft, owned references, analysis, eligibility, active jobs and selected generation). |
| `updateDesignDraft` PATCH C | Save allowed draft fields with expected revision. PatchDraft → 200 Draft. Send reference set and primary together. |
| `analyzeDesignProduct` POST C/analyses K | Analyze owned selected photos. AtRevision → 202 Accepted. Freeze normalized source hashes. |
| `confirmDesignProduct` POST C/confirm K | Resolve all candidate fact IDs. Confirm → 200 Confirmed. No implicit approval and no provider call. |
| `generateDesignCampaign` POST C/generate K | Freeze role/approval snapshot. Generate → 202 Accepted. Verify current eligibility digest and explicit fallback set before admission. |
| `readDesignJob` GET J | Poll status by job ID. 200 Job includes revision, stage and step-specific outcomes/errors. |
| `retryDesignJob` POST J/retry K | Retry a retryable job. Empty → 202 Accepted with same job ID. Reconcile ambiguous attempts before resubmission. |
| `cancelDesignJob` POST J/cancel K | Record cancellation. Empty → 202 Accepted, or 200 Accepted for already cancelled job. Preserve committed versions and fence outstanding publications. |
| `regenerateDesignAsset` POST G/assets/{slotId}/regenerate K | Target current generation slot revision. AssetCommand → 202 Accepted. Scope to one frozen slot. |
| `reviewDesignAsset` POST G/assets/{slotId}/review K | Record explicit APPROVE or REJECT on an exact version/revision. Review → 200 Asset. Reject stale decisions and ineligible technical outputs. |
| `updateDesignContent` PATCH G/content K | Save grounded edits and expected content version (0 means absent). CopyWrite → 200 Content. |
| `regenerateDesignContent` POST G/content/regenerate K | Replace copy only against the frozen plan and expected content version. CopyRegenerate → 202 Accepted. |
| `readDesignArtifact` GET /design-artifacts/{artifactId}/content | Authorized preview/download of approved or reviewable image bytes. 200 PNG/WebP with checksum and content length. Version ownership and artifact integrity independently checked. |
| `prepareDesignExport` POST G/export | Resolve eligible per-file choices. ExportSelection → 200 ExportManifest. No ZIP. Validate exact image and copy IDs, revocation and generation association. |

The fixture flow admits `requestedRole:packaging` with `effectiveRole:alternate-hero` only after the requester acknowledges MISSING_PACKAGING. It then exposes a pending mock image, tests that export eligibility is false, and shows the approval command. Endpoints such as product-media upload/read and canonical Profile retrieval remain existing operations. The new candidate introduces no upload, project-list, realtime, benchmark publishing or quality inference public route.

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
  RUNNING --> CANCEL_PENDING: Record durable cancel intent
  CANCEL_PENDING --> CANCELLED: Observe stop or fence outstanding work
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
| Child retries and timeouts | MVP allows up to two inference attempts only after known retryable failure or definitive non-acceptance. Bounded transport/status/retrieval retries retain the same attempt. Initial tuning targets one active GPU task per worker, 120 s queue and 300 s inference deadlines. Unknown execution requires receipt reconciliation or operator approval for a new attempt. |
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
| VLM-assisted semantic verification | Follow-up advisory path for product, quality and role flags with explicit slot evidence. Human review remains authoritative. |
| Human review | MVP requires owners to explicitly approve or reject the exact technically verified candidate using slot revision. A pending candidate can be previewed and cannot be exported. Approval promotes it to current and eligible. Rejection preserves any prior approved output. Hard integrity failures cannot be approved. |
| Retry and regeneration | The MVP has no semantic auto-retry. Eligible technical retry preserves the spec and seed. Manual regeneration uses a new attempt and seed while retaining both role identities and immutable snapshot inputs. |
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
| Dev FE | Own the studio integration and Query/API state, upload, confirmation, progress, preview, feedback, copy and per-file export. Contribute server-side A–C provider adapters under AI review. BE owns credentials, runtime composition and deployment. |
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
| M0 Contract Review | Public, internal and Worker schemas and matching fixtures are registered as `design-generation-v1-r1`. FE, BE and AI can use the same pinned candidate in authorized isolated work. | Exact revision and affected-owner review still required before freeze or runtime integration. |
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
| R10 RESOLVED · Documentation inventory | Exact handoff path is registered under the readiness brief's documentation governance scope. Existing inventory, links and lifecycle rules remain in force. | Governance · repeat checker in PR |

## 25. Open Decisions

| ID | Approval needed and interim baseline |
| --- | --- |
| D1 Project and Profile lifecycle | Product and BE owners approve one dedicated Design shell per project, project selection/deep-link convention and shared canonical Profile confirmation seam. Verify that design eligibility cannot change existing Video prerequisite behavior. |
| D2 Confirmation and fallback review | Candidate defines fact acceptance/rejection/correction and one explicit packaging fallback. Product approval is required before freeze. A no-VLM path and wider fallback policies are follow-up scope. |
| D3 External model policy | Engineering/operations approve actual model IDs, credentials, data terms, budgets, modalities and per-service fallback. Mock default until explicit enablement. |
| D4 Database and retention | DB/BE/privacy approve migration shape, production blob provider, version/consent/pin rules, deletion behavior and retention windows. |
| D5 FLUX release profile | AI/operations approve exact model rights and pins, graph, ngrok endpoint and Worker identity, receipt persistence, epochs and hardware limits. Historical INT8 ConvRot and upstream FP8 remain separate evidence tracks. |
| D6 Delivery UX review | Per-file export and mandatory manual image approval are MVP. Review the existing UI integration for approval/rejection and eligible content-only export. ZIP is follow-up. |
| D7 Quality and SLO | Approve grounded copy and human-review criteria, retry budgets, quotas and latency targets from evidence. Automated assessment and semantic retries are follow-up. |
| D8 Research provenance and training | Research owner supplies original Cell 13 evidence, rights-cleared dataset, scope and authorized evaluation/fine-tuning. No runtime dependency on LoRA. |
| D9 Documentation registry | Exact path registration completed. Independent tooling review remains a PR requirement. |

## 26. Implementation Backlog

These are proposed issue IDs and work packages. Each is independently scoped to its owner and a pinned candidate. All work packages protect existing Design UX/assets, historical research evidence, frozen contracts, accepted migrations and Video/Optimizer behavior. Each future implementation requires its own authorization.

| ID / priority · owner | Objective, current evidence and dependencies | Input → output contract · expected placement / additional protections | Acceptance and required tests · blocking decisions |
| --- | --- | --- | --- |
| DG-CONTRACT-01 P0 · BE | Review the registered public draft/job/result/artifact candidate with AI and FE. | §13–14 → planned delivery entry and generated DTOs. Preserve accepted contracts. | Fixture/schema checks and generation before reviewed freeze. D1/D2. |
| DG-CONTRACT-02 P0 · AI | Review versioned internal capability schemas and private worker protocol. Existing internal Product Intelligence stays text-shaped. | Canonical Profile pin/hash/role pairs → typed analysis, planning, copy/quality, compiler and worker interfaces. | Producer/consumer fixtures and stable digests, with runtime soak to follow. D2/D5. |
| DG-FE-01 P0 · FE | Integrate unchanged Step 01–03 with mock transport and recoverable progress. Existing page directly invokes mock store. | Pinned public candidate and offline fixtures → view model/Query commands under `src/features/design-generation/` and `src/api/`. Preserve demo mode. | DG-E01–04 with mocks, FE route regression and visual/accessibility checks. D1/D6 for final integrated UX. |
| DG-BE-01 P0 · BE | Owned campaign/profile/media bridge and durable draft, jobs and artifact registration. Existing media/dispatcher supply compatible seams. | Public candidate and worker mock → Design module and authorized forward DB candidate. `server/src/modules/design-generation/`, compositions and `database/` only after authority. | Test Contract, isolated DG-B01–08 and schema/ownership gates. D1/D2/D4. |
| DG-AI-01 P0 · Dev FE with AI review | Implement server-side external provider projections A–C. Automated VLM assessment stays follow-up. | Internal candidate and explicit model configuration → adapters and fake provider tests under `ai/`. BE owns credential resolution/composition. | Mock positive/negative IO, privacy policy, bounded latency/retry and usage. D3 before live activation. |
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
| Browser behavior | [Design feature entry](../src/features/design-generation/index.ts) · `DesignGenerationPage`, `DesignWorkspaceShell`, `ProductReferenceStep`, `ArtDirectionStep`, `CampaignProductionStep`, `CampaignImageLightbox`, `SocialPostPreview`, `useDesignGenerationStore`, `validateProductStep`, `planSemanticAssets`, `createCampaignInputSnapshot`, `resolveMockAssetFixture`, `deriveGenerationProgress`, `getExportableAssets`. |
| Canonical transport/validation | [Public OpenAPI](../contracts/openapi/public.json), [internal AI OpenAPI](../contracts/openapi/internal-ai.json), [shared schema](../contracts/schemas/foundation.json), [runtime validation](../contracts/runtime.ts), [delivery registry](../contracts/delivery-registry.json). |
| Existing app owners | [Placement and catalog](architecture/app-architecture.md#placement-and-imports), [Backend guide](../server/README.md), [AI guide](../ai/README.md), [current-state](report/current-state.md), [DB guide](../database/README.md), [Product Profile repository](../server/src/shared/persistence/postgresProductProfileRepository.ts), [Product Media adapter](../server/src/modules/product-media/adapters/outbound/persistence/postgres-product-media-store.ts), [dispatcher](../server/src/infrastructure/queue/dispatcher.ts). |
| Image fixture evidence | [Theme registry](../src/features/design-generation/model/theme-registry.ts), [sample serum reference](../public/mock-media/design-generation/good-molecules/refs/serum031.jpg), [sample bundled result](../public/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png), [complete fixture inventory and provenance](../src/features/design-generation/model/fixtures.ts). Attribution is based on repository comments and prompt context. Verify rights before external/production use. [Media credits](../public/SOURCES.md) |
| Video research and candidate | [Preparation task](../tasks/RECUT-P0-E-GENERATION-PREPARATION.md), [T4 research task](../tasks/RECUT-P0-F-T4-RUNTIME-01.md), [Kaggle notebook](../ai/kaggle-t4-runtime/kaggle/recut_p0f_t4_inference.ipynb), [Control Video composition](../server/src/app/composition/control-video-candidate.ts), [candidate migration](../database/candidates/control-video/0009_control_video_runtime.sql). Neither proves Design execution. |
| Working-tree, scope and instructions | [ReCut agent contract](../AGENTS.md), [Claude adapter](../CLAUDE.md), [task authority](../tasks/README.md#execution). Documentation-only changes preserve frozen sources and established current-state runtime facts. |

**Audit limit.** No Design production artifacts, active jobs, live providers, GPU inference, production or shared-dev deployment, migration, training or paid operations were exercised. Candidate shapes require implementation-time schema and runtime acceptance against the approved revision.

### Original audit verification

| Check | Result |
| --- | --- |
| TypeScript, contract validation/drift, architecture boundaries and task diff safeguards | PASS with `npm run typecheck`, `contracts:validate`, `contracts:check`, `boundaries:check`, `task:check`. Contract checks cover the existing repository contracts. |
| Reusable runtime seams | PASS 99 focused Node tests across backend architecture, auth configuration, Product Media HTTP/domain/sweeper and both video workflow evaluation suites. `npm run ai:check` PASS in simulation. |
| Design and actual-app routing jsdom suites | Raw Node 26.13.0 run FAIL, 60 test failures and two TODOs. Sidebar hit unavailable built-in Web Storage in the test environment. With `NODE_OPTIONS=--no-experimental-webstorage`, PASS 60 tests with two existing TODOs. Existing dialog and chart warnings remain visible. |
| Specification structure | PASS ordered 27 sections, 137 local link targets, JSON bodies checked against candidate TypeScript types and typed response examples, six Mermaid blocks structurally checked. Mermaid rendering was not executed. |
| Documentation policy | Prior audit failed before path registration. Readiness task explicitly authorizes registering this exact path. |
| Browser/live infrastructure | NOT RUN full browser, lint/build, DB or live-provider/GPU suites. This audit makes no new runtime or deployment claim. |

### Contract readiness verification

| Gate | Result on Node 24.24.0 |
| --- | --- |
| Candidate and compatibility | PASS contract validation, generation and drift. The canonical gate validates 25 positive and 18 negative Design fixtures and verifies correlation across planning, compilation, Worker receipt and provenance. A comparison against `3211d00` verified 45 existing public path items and 197 existing generated public members. Frozen foundation and legacy private AI sources remain unchanged. |
| Focused regressions | PASS 24 Design/Control Video/Product Media contract tests, including absence of Design routes in ordinary Fastify composition. PASS all 44 documentation governance tests. PASS 60 Design and app-routing UI tests with two pre-existing TODOs. Node 24 ran without the Node 26 Web Storage workaround. |
| Static and documentation | PASS typecheck, build, boundaries, documentation inventory, task scope, and changed authored tooling lint. Full lint FAIL on the pre-existing explicit `any` in `ai/evaluation/technical-handoff.test.ts:171`, with 12 warnings. Build emitted existing Tailwind and chunk-size warnings. |
| Runtime rollout | The review candidate is ready for isolated mock implementation. Affected owners still need to review the exact revision before freeze or route delivery. Live ngrok, paid providers, real GPU inference, database mutations, downloads and training were outside this task. |
