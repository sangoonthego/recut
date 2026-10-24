# ReCut technology stack

> **SOT:** Selected technologies, runtime boundaries and version policy.
> **Does not own:** Product semantics, API payloads, logical database design or deployment topology details.
> **Depends on:** [application architecture](../architecture/app-architecture.md),
> [pipeline contract](../product/pipeline-contract.md),
> [API contract workflow](../../contracts/README.md#api-conventions) and
> [Database V1 notes](../../database/README.md).

## 1. Scope

This document records the smallest production-directional stack for ReCut's
Beauty/Skincare creative workflow. It distinguishes software that is running now from
accepted target choices that have not been installed. It does not authorize migrations,
provider calls, model downloads or a framework rewrite by itself.

Status words are deliberate:

- **VERIFIED** — present and traced in the repository at the audit date (2026-09-28).
- **INFERRED** — evidence-backed interpretation that still needs an explicit implementation check.
- **PROPOSED → ACCEPTED** — evaluated target decision; implementation is still required.
- **ACCEPTED** — shorthand for that final target decision in compact tables.
- **DEFERRED** — intentionally waits for evidence or the phase that needs it.
- **TODO VERIFY** — blocks implementation until the stated check is complete.
- **REJECTED** — evaluated and not selected for the current architecture.

Exact installed JavaScript versions come from `package-lock.json`; manifests and locks,
not prose, remain authoritative for exact package resolution.

## 2. Current verified stack

| Area | Verified implementation | Version / evidence | Status |
|---|---|---|---|
| Frontend | React + React DOM, Vite, TypeScript | `package-lock.json`: React 18.3.1, Vite 5.4.8, TypeScript 5.6.3 | VERIFIED |
| Routing | React Router | 7.18.2; routes in `src/App.tsx` | VERIFIED |
| Client state | Zustand for local/demo state; TanStack Query for server state | Zustand 5.0.15, TanStack Query 5.104.0; `src/main.tsx`, `src/api/product-profile-hooks.ts` | VERIFIED for Product/Profile |
| API access | Generated OpenAPI types + native `fetch` wrapper | openapi-typescript 7.13.0; `src/api/client.ts`, `contracts/generated/public.ts` | VERIFIED, wired to Product/Profile routes |
| UI | Tailwind CSS, Radix/shadcn-style components, Lucide, Recharts | Tailwind 3.4.17, Lucide 0.446.0, Recharts 2.12.7; `src/components/ui/` | VERIFIED |
| Backend | Fastify 5 modular monolith in TypeScript ESM | `server/src/fastify-app.ts`, `server/src/main.ts` | VERIFIED for Product/Profile |
| Backend execution | `tsx` for development/tests | 4.23.13; package scripts | VERIFIED |
| Public contract | OpenAPI 3.1 | `contracts/openapi/public.json` | VERIFIED |
| Internal AI contract | OpenAPI 3.1 + shared JSON Schema 2020-12 | `contracts/openapi/internal-ai.json`, `contracts/schemas/foundation.json` | VERIFIED |
| Runtime validation | Ajv 2020 + `ajv-formats`; domain validation in workflows/modules | Ajv 8.20.0, ajv-formats 3.0.1; `contracts/runtime.ts` | VERIFIED |
| Persistence | PostgreSQL repositories through Drizzle and `node-postgres` | `server/src/shared/persistence/postgresProductProfileRepository.ts` | VERIFIED for Product/Profile; file adapter regression-only |
| Async work | Persistent business jobs + polling dispatcher in the Fastify process | `server/src/workflows/jobWorker.ts`, `server/src/main.ts` | VERIFIED local execution; no distributed lease |
| AI | Replaceable fake and OpenAI Product Intelligence adapters | `ai/providers/`, `server/src/integrations/ai/` | Fake VERIFIED; OpenAI runtime TODO VERIFY |
| Database | 23-table PostgreSQL 18 + pgvector physical model | Drizzle schema, six migrations, Compose and live inspection | VERIFIED |
| Tests | Node/tsx, Vitest/RTL, Testcontainers PostgreSQL and Playwright | `tests/`, `vitest.config.ts`, `playwright.config.ts` | VERIFIED for Product/Profile |
| Media / execution evidence | Licensed repository assets; external OS-managed temporary evidence | `public/`; portable logical evidence names via task checker | `.recut-data/` permanently banned; no new nested worktrees/source copies |
| DevOps | Direct app processes + Compose PostgreSQL | `compose.yaml`, `.env.example`, database scripts | VERIFIED local development; no production deployment |

### Dependency-use audit

| Dependency/capability | Installed | Used evidence | Decision |
|---|---:|---|---|
| React / React DOM / Router | Yes — 18.3.1 / 18.3.1 / 7.18.2 | `src/` application and routing | Keep |
| Zustand | Yes — 5.0.15 | `src/store/useAppStore.ts` | Keep for client-local workflow/UI state |
| Native `fetch` | Built in | `src/api/client.ts` | Keep; do not add Axios |
| TanStack Query | Yes — 5.104.0 | Product/Profile query, mutation, polling and recovery hooks | Keep for authoritative server state |
| React Hook Form | Yes — 7.53.0 | Imported only by unused UI form wrapper | Keep temporarily; prove a form consumer or remove in dependency hygiene |
| Zod / hookform resolvers | Yes — 3.23.8 / 3.9.0 | No application import found | Not canonical; remove later if no form adopts it |
| Ajv / JSON Schema tooling | Yes — Ajv 8.20.0 | Contracts and server validation | Keep |
| Supabase JS | Yes — 2.58.0 | No application import; FE boundary check forbids direct dependency | Use only when Auth is implemented; otherwise remove |
| Recharts | Yes — 2.12.7 | `src/pages/AlignmentPage.tsx` | Keep |
| Framer Motion | Yes — 13.1.1 | No source import found | Remove in a later dependency-hygiene change unless a real consumer is added |
| Backend framework / ORM / PostgreSQL client | Yes | Fastify 5, Drizzle ORM and bounded `pg` Pool | Keep for server-backed slices |
| Queue / Redis / S3 SDK | No | No manifest/import | Add only the selected adapters when needed |
| Python ML packages | No | No Python project/lock; Python scripts are visual tooling only | Add only in the Step 6 ML phase |
| Vitest / Playwright | Yes | Product/Profile hook tests and browser E2E | Keep; expand by vertical slice |

## 3. Final selected stack

| Area | Current verified state | Options considered | Final decision | Status | Why | Migration? | When |
|---|---|---|---|---|---|---|---|
| Frontend | React/Vite/TS | Keep; framework rewrite | React 18 + Vite 5 + TS, coordinated supported-major upgrades only | VERIFIED / ACCEPTED | Existing UI is substantial and fit for purpose | No | Ongoing |
| Routing | React Router | Keep; custom router | React Router | VERIFIED | Already integrated | No | Ongoing |
| State | Zustand local/demo + TanStack Query Product/Profile | Zustand; Redux; all-query-cache | Zustand for local state; TanStack Query for server state | VERIFIED / ACCEPTED | Separates draft/UI state from authoritative resources/jobs | Implemented for Product/Profile | Ongoing |
| API client | Generated types + fetch | Fetch; Axios | Generated OpenAPI types + thin native fetch client | VERIFIED / ACCEPTED | Small surface and no duplicate client abstraction | No | Ongoing |
| Forms | Partial RHF scaffold | RHF; custom | React Hook Form for non-trivial forms | ACCEPTED | Already installed; good field lifecycle | Only as used | Vertical slices |
| FE validation | Ajv contracts; unused Zod | JSON Schema/Ajv; Zod | Contract-derived/Ajv at boundaries; optional Zod only for local form UX | ACCEPTED | Avoids a second canonical API schema | Minor | Vertical slices |
| Backend runtime | Node 22.14 verified locally | Node 22; Node 24 | Node 24 LTS, TypeScript ESM | ACCEPTED | Supported LTS runway for the production baseline | Yes, runtime pin/CI | Before production persistence |
| Backend framework | Fastify 5 Product/Profile runtime | Native; Express; Fastify; NestJS | Fastify 5 | VERIFIED / ACCEPTED | JSON-Schema fit, plugin boundaries, request injection and Pino | Implemented | Ongoing |
| Backend production run | `tsx` only | `tsx`; ts-node; compiled JS | `tsx` for dev; dedicated `tsc` build and Node for production | ACCEPTED | Production does not depend on runtime transpilation | Yes | Fastify foundation |
| Database | PostgreSQL 18 + pgvector, 23 tables | PostgreSQL; SQLite | PostgreSQL 18 | VERIFIED / ACCEPTED | Relational invariants, JSONB and pgvector in one operational system | Implemented | Ongoing |
| Query layer | Drizzle schema + bounded `node-postgres` Pool | Direct `pg`; Drizzle; Prisma; Kysely | Drizzle ORM + `node-postgres` Pool | VERIFIED / ACCEPTED | SQL transparency, typed mappings and pgvector/JSONB fit | Implemented | Ongoing |
| Migrations | Six reviewed immutable migrations | Hand SQL; ORM push; Drizzle Kit | Reviewed immutable Drizzle Kit SQL plus explicit custom SQL where required | VERIFIED / ACCEPTED | Reviewable deployment history without hiding PostgreSQL | Implemented | Ongoing |
| Public API | OpenAPI 3.1 | Keep; code-first schemas | Keep OpenAPI 3.1 and generated TypeScript | VERIFIED / ACCEPTED | Existing canonical contract and drift checks | No | Ongoing |
| Runtime validation | Ajv 2020 + domain functions | Ajv; Zod; framework-only | Ajv for contract/AI envelopes; domain code for business rules | VERIFIED / ACCEPTED | Schema validity and business validity remain separate | Small integration | Fastify migration |
| Async jobs | PostgreSQL business jobs + in-process polling dispatcher | Custom PG polling; pg-boss; BullMQ | Business `jobs` table now; pg-boss execution queue before distributed operation | VERIFIED / ACCEPTED | Current slice proves lifecycle/recovery without claiming distributed leases | Partial | Async worker phase |
| Media storage | Local repository assets | Filesystem; S3; provider-specific storage | Local filesystem in dev; S3-compatible object storage via AWS SDK v3 in target | ACCEPTED | Signed private access and portable object keys | Yes | First real upload/render slice |
| AI orchestration | In-process deterministic TypeScript | All Node; all Python; split | Node/TypeScript owns orchestration and provider adapters | VERIFIED / ACCEPTED | Keeps contracts, jobs and business state together | No for current capabilities | Ongoing |
| ML runtime | None | Node ML; Python | CPython 3.12 managed by `uv` when ML begins | ACCEPTED | PyTorch ecosystem and Windows compatibility | Yes | Step 6 research |
| Video/ML | None | Provider-only; custom from scratch; pretrained+adapter | PyTorch + Transformers + Diffusers + PEFT/LoRA + Accelerate | ACCEPTED | Matches controlled adaptation research without training a base model | Yes | Step 6 research |
| Media analysis | FFmpeg installed externally; no product package | Wrappers; CLI | FFmpeg CLI + OpenCV-headless behind Python adapters | ACCEPTED | Stable media primitives, no provider leakage | Yes | ML/media phase |
| Vector retrieval | Placeholder `vector` column | pgvector; separate vector DB | pgvector in PostgreSQL | ACCEPTED | One consistency/backup boundary at MVP scale | Yes | Pattern-memory phase |
| Authentication | Local bearer-token map; unused Supabase package | Custom auth; Supabase Auth; Auth0 | Supabase Auth, backend JWT/JWKS verification; `users.id = sub` | ACCEPTED | Managed login with simple owner model and no team tenancy | Yes | Before public FE/BE integration |
| Authorization | Owner checks in backend | FE guards; backend checks | Backend ownership checks remain authoritative | VERIFIED / ACCEPTED | UI cannot enforce data isolation | No | Ongoing |
| Logging | Fastify/Pino request logging | Pino; Winston | Fastify/Pino structured JSON | VERIFIED / ACCEPTED | Native framework integration and low overhead | Implemented | Ongoing |
| Unit/component tests | Node tests + Vitest/RTL | Node test; Vitest; Jest | Vitest + React Testing Library; preserve Node tests | VERIFIED / ACCEPTED | Vite/TS/component fit | Implemented | Ongoing |
| Integration tests | Fastify/workflow + Testcontainers PostgreSQL | Supertest; framework inject; real DB | Fastify `inject` + Testcontainers PostgreSQL/pgvector | VERIFIED / ACCEPTED | Tests actual schemas/transactions | Implemented | Ongoing |
| AI tests | Node smoke and contract tests | Keep; Python pytest | Keep Node contract/evaluation tests; add pytest for Python | ACCEPTED | Each runtime tests its own boundary | Additive | ML phase |
| Browser E2E | Playwright Product/Profile refresh-recovery flow | Playwright; Cypress | Playwright | VERIFIED / ACCEPTED | Trace/screenshot support and direct job-recovery flows | Implemented for first slice | Expand by slice |
| Dev environment | Direct npm processes + Compose PostgreSQL | Everything local; full containers; hybrid | npm/uv processes directly; Compose for PostgreSQL+pgvector, optional MinIO profile | VERIFIED / ACCEPTED | Reproducible stateful services without containerizing fast feedback loops | Implemented for PostgreSQL | Ongoing |
| Deployment | None | Microservices; modular monolith | Static FE + Fastify web process + Node worker + managed PostgreSQL/S3; Python service only when needed | ACCEPTED | Small operational surface with replaceable boundaries | Yes | Deployment phase |

## 4. Frontend stack

- Keep React, Vite, TypeScript, React Router, Tailwind, Radix/shadcn-style primitives,
  Lucide and Recharts.
- Zustand owns only local workflow drafts, transient UI state and the explicit demo. It
  must not become a cache of authoritative backend resources.
- TanStack Query owns Product/Profile resource caching, job polling, invalidation and refresh
  recovery. Keep the unrelated local demo outside that query cache until its own integration.
- Keep the generated OpenAPI types and thin fetch wrapper. Axios adds no needed capability.
- React Hook Form is selected for non-trivial forms. API request/response validation stays
  contract-derived; Zod may validate local UI-only shapes but is not a second API SOT.
- Vitest + React Testing Library cover frontend query behavior; Playwright covers the integrated
  Product/Profile browser journey. Expand both with each server-backed vertical slice.

## 5. Backend stack

- Target Node 24 LTS, TypeScript ESM and Fastify 5.
- Preserve the existing module/workflow/integration/shared boundaries. Fastify replaces
  transport plumbing, not domain rules or repository interfaces.
- The Product/Profile slice uses Fastify handlers, validation, auth, error mapping, logging and
  application workflow injection; new slices reuse these seams rather than adding transport rules.
- Use `tsx` for development and test discovery. Add a dedicated server TypeScript build;
  production starts compiled ESM with Node.
- Enable Fastify's Pino logger and attach `requestId`, `jobId`, `projectId` and `aiRunId`
  when available. Never log bearer tokens, signed URLs, source payloads or model secrets.

## 6. Database stack

- PostgreSQL 18 is the accepted target; local development uses a pinned
  PostgreSQL+pgvector Compose image.
- Drizzle ORM maps the physical schema; Drizzle Kit creates reviewable SQL migrations;
  `node-postgres` provides a bounded Pool behind existing repository interfaces.
- Use relational columns/constraints for invariants and query keys. Use JSONB for immutable
  snapshots, provider/config payloads and provenance that is genuinely shape-flexible.
- Store timestamps as `timestamptz` in UTC and render user-local time only at the edge.
- Application code creates UUIDv4 identifiers under approved Database V1; explicit validated identities preserve deterministic lineage. Do not infer new database-default authority.
- Transactions cover aggregate writes, idempotency and job enqueue. Pool size, statement
  timeout and transaction timeout become explicit environment configuration.
- PostgreSQL stores object metadata, keys, checksums and lineage — never video binaries.

The logical baseline is `database/schema/recut-db-v1.sql`. The Drizzle schema is the desired
physical schema and six immutable migrations are the deployment ledger. The logical design
remains the requirements reference and is not executed blindly.

### Migration policy

- Directory: `database/migrations/`.
- Files: Drizzle-generated monotonic sequence plus descriptive slug; never rename or rewrite
  an applied file.
- Planned review phases: `001 foundation`, `002 product`, `003 creative`,
  `004 pattern_reasoning`, `005 controlled_variant`, `006 export`.
- Custom SQL is permitted for extensions, PostgreSQL-specific constraints and indexes, and
  must live in the same ordered migration history.
- `drizzle-kit push` is not a production deployment mechanism.
- Development reset may drop/recreate only an explicitly named local/test database. No reset
  command may infer or target a production database.

### Database V1 audit resolution

The physical-foundation phase resolved the initial logical blockers through reviewed schema and
migration work. Runtime inspection verifies 23 tables, pgvector, relational constraints and six
migration ledger entries. Product/Profile-specific Drizzle ↔ migration ↔ runtime comparison is
recorded in [`../report/product-profile-schema-audit.md`](../../database/README.md#historical-schema-evidence).

## 7. Contracts and validation

- Public API: `contracts/openapi/public.json` remains canonical OpenAPI 3.1.
- Internal capability API: `contracts/openapi/internal-ai.json` plus shared JSON Schema.
- Generated files are output only; regenerate and drift-check after intentional source edits.
- Ajv 2020 validates HTTP envelopes and AI structured output. Domain modules separately
  enforce ownership, approval, one intervention/change, locks, lineage and lifecycle.
- Fastify 5 uses Ajv 8 but its default schema setup is not assumed compatible with the
  repository's JSON Schema 2020-12 definitions. Prototype a shared validator compiler or
  call the existing contract validator in `preValidation`; never down-convert or duplicate
  the canonical schema merely to satisfy framework defaults.
- Non-breaking additions stay within `/api/v1`. Breaking wire changes require a new API
  version or a documented compatibility window and regenerated consumers.

## 8. Async stack

Current Product/Profile mode persists the business job and idempotent command in PostgreSQL and
uses an in-process polling dispatcher. The legacy JSON repository is regression-only. The next
distributed-execution direction is:

1. Commit the public/business `jobs` record and idempotent command state in PostgreSQL.
2. Enqueue a pg-boss execution job in the same PostgreSQL transaction/connection.
3. Run a separate Node worker process that calls capability adapters and persists validated
   results through backend workflows.
4. Treat pg-boss tables as queue infrastructure owned by its pinned package/migration
   lifecycle; ReCut's `jobs` table remains the user-visible business record.

Retry reuses the command/job identity and must not duplicate artifacts. Cancellation is
cooperative. Long work records heartbeats/progress only as diagnostics, never as proof of
business success. Do not add Redis/BullMQ until measured queue or GPU scheduling pressure
justifies a second stateful service.

## 9. Storage stack

- Development: local filesystem adapter and repository assets.
- Target: S3-compatible object storage behind a backend interface, implemented with AWS SDK
  v3, private buckets and short-lived signed upload/download URLs.
- Store originals, derived thumbnails, generated variants and exports under opaque object
  keys. Persist MIME type, size, checksum, owner/project, source asset and provenance in
  PostgreSQL.
- MinIO is an optional Compose profile when media integration begins; it is not required for
  the PostgreSQL-only next phase.

## 10. AI orchestration stack

Node/TypeScript remains the application-side AI runtime. It owns capability contracts,
provider adapters, prompt/config version selection, durable job coordination, validation and
handoff to backend workflows. It never gives a provider direct database authority.

The current deterministic in-process adapter stays valid. A later Python capability service
uses private HTTP with the internal contract's structured JSON envelopes and object-store
references. Node owns the durable job and persists the validated result. Subprocess and gRPC
are not justified now; direct Python consumption of business tables is prohibited.

## 11. ML and video stack

No product ML runtime exists today. When Step 6 research begins, create one Python project
under `ai/python/` using CPython 3.12, `pyproject.toml`, `uv.lock` and a `.python-version`
within that project.

Selected toolkit:

- PyTorch for tensor/training/inference runtime.
- Hugging Face Transformers and Diffusers for pretrained model components/pipelines.
- PEFT/LoRA for controlled adaptation and Accelerate for device/distributed setup.
- OpenCV-headless for visual analysis and FFmpeg CLI for media probing/transcode/package.
- pytest for capability tests; Ruff for lint/format. Add type checking only when typed Python
  modules exist and a useful strictness boundary is defined.
- `bitsandbytes` is optional, Linux/CUDA-only and benchmark-gated; it is not a baseline
  dependency.

Pin exact packages and CUDA-compatible PyTorch wheels in `uv.lock`. Pin every model by
provider/repository, immutable revision/checksum, license, base model, adapter version,
prompt/config version and evaluation dataset version. Never depend on a floating model tag.

## 12. Retrieval and vector stack

- Use pgvector in PostgreSQL; no separate vector database for MVP.
- Store model ID, model revision, dimension, normalization method, source pattern version and
  creation time with every embedding.
- Lock `vector(D)` only after model selection. Reject mismatched dimensions at ingestion.
- Apply SQL ownership/domain/metadata filters before similarity ranking.
- Start with exact distance for correctness and establish a retrieval evaluation fixture.
  Add an HNSW index only after corpus-size/latency/recall benchmarks justify its parameters.

## 13. Authentication and authorization

- Local bearer-token identities remain development-only. The implemented backend Supabase mode
  validates issuer, audience, expiry and signature against trusted JWKS. Google is the selected
  sign-in method; browser integration and live issuer proof remain separate FE/INTEGRATION work.
  No service-role credential may enter browser code.
- The current boundary checker blocks every Supabase frontend import. The authorized auth
  implementation must narrow that rule to the Auth adapter only; it must continue to reject
  browser access to Supabase database/storage and privileged credentials.
- Map the verified JWT `sub` UUID to `users.id`; first-request backend provisioning and
  disabled-user checks are implemented. External account deletion/retention remains undecided.
  Projects remain owned by `owner_user_id`.
- Authorization is backend-owned at workflows/repositories. Do not add workspace/team tenancy
  without a product requirement.
- **A0 logout direction — USER_SELECTED, 2026-10-09:** logout revokes refresh capability; an
  already issued access JWT may remain accepted until a short expiry. This trades immediate
  revocation for offline signature/claims verification without a per-request revocation lookup.
  Copied-token access during the remaining lifetime is an explicitly accepted limit. Opaque
  server sessions and JWT denylist/session introspection were considered and are not selected
  for A0. A replacement invalid JWT does not revoke a previously issued valid token.
- **Active Auth v2 — FROZEN:** [AUTH-CONTRACT-REPAIR-04](../../tasks/AUTH-CONTRACT-REPAIR-04.md)
  and [auth-contract-v2.json](../../contracts/frozen/auth-contract-v2.json) fix required exp/iat,
  maximum exp - iat of 900s, exp > iat, tolerance 0–5s (default 5) with rejection at the exact
  expiry-plus-tolerance boundary, HTTPS issuer-origin JWKS and a 30s cooldown/5s timeout.
  Atomic first-request provisioning, disabled-user rejection and error behavior have backend
  HTTP/PostgreSQL evidence in [AUTH-BE-02](../../tasks/AUTH-BE-02.md). Google is the selected
  sign-in method; provider/browser/session/logout-scope verification remains FE/INTEGRATION work.
  This records the approved successor; it does not alter historical frozen revisions.

## 14. Testing stack

- Unit/component: Vitest + React Testing Library for frontend and TypeScript modules.
- HTTP integration: Fastify `inject`, preserving negative ownership/idempotency tests.
- Database integration: Testcontainers with the same pinned PostgreSQL+pgvector image used in
  development; each test suite uses isolated schema/database state and deterministic seeds.
- Contracts: retain validate/generate/drift/static-boundary scripts.
- AI: retain deterministic Node smoke/evaluation; add pytest fixtures for Python capabilities.
- Browser E2E: Playwright after the first integrated Product Profile slice. Cover auth,
  refresh/restart job recovery, failure/retry and one controlled-variant happy path.

Current `node:test` suites stay green while Vitest is introduced; migrate tests deliberately,
not in bulk. Current Vite 5 is not assumed compatible with the newest Vitest line, so the
installing change must verify the supported matrix and lock both tools together.

## 15. Development environment

- JavaScript package manager: npm, with committed `package-lock.json` and `npm ci` in CI.
- Developers run Vite, Fastify/Node worker and future Python service directly for fast reload.
- Compose initially provides only pinned PostgreSQL 18 + pgvector and health checks. MinIO is
  an optional later profile. Frontend/backend/Python containers are deployment concerns, not
  a prerequisite for local development.
- Commit a safe `.env.example` when persistence work starts. Separate browser-safe names from
  server secrets; validate required server configuration at startup.
- Seed commands must be explicit, deterministic and refuse non-local targets.
- Add CI with install, lint, typecheck, tests, build, contracts, boundaries and docs checks;
  database jobs use the pinned integration image.

## 16. Deployment direction

Deploy one static frontend, one Fastify modular-monolith web process and one Node worker from
the same backend codebase. Use managed PostgreSQL and S3-compatible storage. Add the private
Python ML service/GPU worker only when an implemented capability requires it. Kubernetes,
service-per-domain microservices and a dedicated vector cluster are outside the PBL6 baseline.

## 17. Rejected alternatives

| Area | Rejected option | Project-specific reason / trade-off |
|---|---|---|
| Backend framework | Keep native HTTP as production target | Lowest dependency cost, but manual routing/schema/auth/logging/injection plumbing grows before the first real slice |
| Backend framework | Express | Mature ecosystem, but weaker built-in schema/plugin/logging alignment than Fastify for this contract-first server |
| Backend framework | NestJS | Strong conventions, but DI/decorator/module overhead and migration cost exceed this small modular monolith's needs |
| ORM | Prisma | Excellent tooling, but its abstraction/migration workflow is less transparent for the existing PostgreSQL-first DDL, pgvector/custom SQL and explicit repositories |
| ORM | Direct `pg` only | Maximum SQL control, but too much repetitive mapping/schema drift burden; retained underneath Drizzle for pooling/escape hatches |
| ORM | Kysely | Strong typed SQL, but would still require a separate migration/schema convention while Drizzle provides the selected combined workflow |
| Async | Custom PostgreSQL polling only | Possible with the existing `jobs` table, but leases/retries/scheduling/concurrency would become product-maintained infrastructure |
| Async | BullMQ + Redis | Capable at high throughput, but adds another stateful system before measured need |
| AI runtime | Move all capabilities to Python | Splits contracts/orchestration and business-adjacent code without benefit for provider/rule-based capabilities |
| AI runtime | Keep all future ML in Node | Does not fit PyTorch/Diffusers/PEFT training and evaluation ecosystem |
| BE↔AI | gRPC or broker now | Extra IDL/infrastructure and operational surface without a current remote model workload |
| Vector | Pinecone/Qdrant/separate DB | Duplicates ownership/filter/backup concerns before pgvector limits are measured |
| Auth | Custom password/session service | Security and recovery burden is not a ReCut differentiator |
| Storage | Video blobs in PostgreSQL | Inflates database/WAL/backups and is incompatible with efficient signed media delivery |
| Browser E2E | Cypress | Good developer UX, but Playwright better matches multi-browser, isolated contexts and trace-first workflow tests selected here |
| Dev environment | Containerize every process | Slower local feedback and GPU/Windows friction without increasing correctness for stateless app processes |
| Dev environment | No containers | Fails to make PostgreSQL+pgvector integration reproducible |

## 18. Deferred decisions

| What | Why unresolved | Evidence needed | Resolve by |
|---|---|---|---|
| Embedding model and `vector(D)` | No model/evaluation corpus is selected | Model/license, immutable revision, dimension, retrieval-quality benchmark | Before migration `004 pattern_reasoning` |
| Idempotency-key uniqueness scope | Current API composes scoped keys while SQL declares global uniqueness | Real command namespaces and collision/replay tests | Before migration `001 foundation` |
| Fastify ↔ JSON Schema 2020-12 validator wiring | Fastify's default schema path must not fork the canonical contracts | Spike using shared Ajv 2020 compiler or existing pre-validation; error-shape contract test | Before Fastify route migration |
| Exact Vitest/Vite versions | Current Vite 5 and newest Vitest lines may have different peer/runtime floors | Official compatibility plus a passing locked install/build | Before component-test foundation |
| Supabase account deletion/retention policy | First-request BE provisioning is implemented; external account lifecycle/retention remains separate | Approved account deletion/retention and provider lifecycle requirements | Before public account-lifecycle activation |
| A0 live issuer/session and logout scope | Auth v2 already fixes 900s maximum lifetime, exact expiry tolerance and JWKS policy; real Google/browser behavior is not proved by backend fixtures | Live issuer/session, refresh-revocation and selected logout-scope evidence under FE/INTEGRATION authority | Before real-auth public integration acceptance |
| Python service execution protocol for multi-minute video jobs | Private HTTP is selected, but cancellation/result transfer needs workload data | Prototype duration, payload size, retry/cancellation and GPU utilization measurements | Before Step 6 remote worker implementation |
| Hosted error/metrics backend | Deployment platform and operational budget are not selected | Hosting decision and demo/production SLOs | Before first external deployment |

## 19. Version policy

- **Node:** target the Active/Maintenance LTS line selected by the repository; Node 24 LTS is
  the baseline for the next implementation phase. Record it in runtime/CI configuration when
  that phase begins. Upgrade majors only with CI and native/tooling compatibility checks.
- **PostgreSQL:** target major 18 and pin a specific current minor/container digest in Compose
  and CI. Minor security/bug releases are routine; major upgrades require restore/extension tests.
- **Python:** CPython 3.12 for ML until PyTorch/CUDA/platform support is verified for a newer
  minor. `ai/python/.python-version`, `pyproject.toml` and `uv.lock` become authoritative.
- **JavaScript:** `package.json` expresses supported ranges; `package-lock.json` is exact and
  committed. CI uses `npm ci`. Framework majors are coordinated changes, not audit side effects.
- **Python/ML:** `pyproject.toml` declares intent; `uv.lock` pins exact packages and platform
  markers. CUDA/PyTorch wheels are selected for the deployment hardware, never assumed.
- **Models:** store immutable provider/repository revision, file checksum, license, base model,
  adapter, prompt/config and evaluation versions in provenance and artifact metadata.
- **Database/queue/extensions:** pin PostgreSQL image, pgvector extension, Drizzle and pg-boss
  in infrastructure/package locks; test backups, restores and queue schema upgrades before release.

### Primary technology references

- [Node release policy](https://nodejs.org/en/about/previous-releases)
- [PostgreSQL versioning policy](https://www.postgresql.org/support/versioning/)
- [Fastify v5 migration guide](https://fastify.dev/docs/v5.8.x/Guides/Migration-Guide-V5/)
- [Fastify validation](https://fastify.dev/docs/v5.5.x/Reference/Validation-and-Serialization/)
- [Drizzle migrations](https://orm.drizzle.team/docs/migrations)
- [pg-boss](https://github.com/timgit/pg-boss)
- [pgvector](https://github.com/pgvector/pgvector)
- [Playwright](https://playwright.dev/docs/intro)
- [PyTorch local setup](https://docs.pytorch.org/get-started/locally/)
- [uv project/version management](https://docs.astral.sh/uv/concepts/projects/)
- [Hugging Face Diffusers](https://huggingface.co/docs/diffusers/installation)
- [Supabase Auth](https://supabase.com/docs/guides/auth)

<a id="development"></a>

## Development

> SOT: development workflow, environment and operational limits.
> See [architecture](../architecture/app-architecture.md), [technology stack](tech-stack.md)
> and [API contract](../../contracts/README.md#api-conventions).

### Local work

Node 24 LTS is the selected production-direction baseline; the current Product/Profile slice is
verified on Node 22.14.0. Use the root npm lockfile. `npm install`, then `npm run dev` for the
frontend. API-backed Product/Profile work also requires initialized PostgreSQL (local Compose or
verified Neon shared-dev), migrations,
and the separate Fastify process described in [server setup](tech-stack.md#backend-run). The existing
broader demo still runs without Docker, a database, or an AI account.

Keep FE local state (dialogs, filters, selection) in existing React/Zustand ownership.
The existing demo deliberately still owns simulated business state. Product/Profile API routes use
TanStack Query and server snapshots as authoritative state; do not mirror them into a competing
Zustand state machine.
Persist job IDs for refresh recovery, not imaginary progress or success.

### Change workflow

1. Resolve an approved [active task](../../tasks/README.md); follow AGENTS reading order,
   ownership, expected/protected paths and audit actual callers/state/fixtures. Derive a missing
   task from sufficient explicit human intent under the [execution policy](../../tasks/README.md#execution).
2. Identify the topic SOT and mark current vs proposed behavior; review the dirty baseline.
3. Shared API/AI contract changes start as CONTRACT tasks: review, validate/generate, freeze.
   Then separate BE/FE/AI tasks implement within their paths; an explicit INTEGRATION task wires
   layers and runs E2E. The sequence does not authorize one ordinary task to change every layer.
4. Before behavioral BE code, complete the [Test Contract](../quality/qa-strategy.md#backend-testcase-workflow),
   author/reuse Case-ID automated tests and run the pre-change baseline. Implement against those
   approved expectations; source changes, not implementation convenience, justify oracle updates.
   Map materially different representations explicitly. Avoid passthrough ceremony.
5. Run relevant checks plus task scope validation; classify failures before blocking. Repair
   routine issues and record necessary supporting paths without approval pauses, never invent
   another feature/contract/security decision. After PASS update verified affected current-state.

Use semantic design tokens, generated transport types and structured errors.
Do not hand-edit generated contracts or make a contract looser merely to pass a build.

### Validation

```text
npm run contracts:validate
npm run contracts:check
npm run boundaries:check
npm run docs:check
npm run test:governance
npm run task:check -- --task TASK-ID
npm run lint
npm run typecheck
npm run test
npm run test:frontend
npm run db:check
npm run db:migrate
npm run db:inspect
npm run db:test
npm run ai:check
npm run build
npm run test:e2e
git diff --check
```

`npm run contracts:generate` refreshes generated output after an intentional source change.
`npm run media:download` is an explicit asset maintenance action, not part of validation.

### Environment and storage

Only backend/dev-proxy code reads `RECUT_DEV_TOKEN`, `DATABASE_URL`, `RECUT_AI_PROVIDER`,
`OPENAI_API_KEY`, `RECUT_OPENAI_MODEL` and `PORT`.
Never put secrets in `VITE_*`, source, fixtures, screenshots or generated contracts.
Local token authentication is a development stand-in, not production identity.
The server binds loopback and refuses `NODE_ENV=production`.

#### Neon shared development connection

[NEON-DEV-01](../../database/README.md#neon-shared-development-database) connected this working directory's ignored `.env` to
project `tiny-pond-22967474`, branch `shared-dev` (`br-sweet-boat-b3p9u3p9`). `.neon` holds ignored
local branch context. Only `DATABASE_URL` changed; `POSTGRES_*` still configures local Compose.
The backend also reads `DATABASE_POOL_MAX`, `DATABASE_IDLE_TIMEOUT_MS` and
`DATABASE_STATEMENT_TIMEOUT_MS`; their existing values are preserved. Drizzle CLI reads
`process.env.DATABASE_URL`, so explicitly load the intended environment before any connection check.

The pooled Neon URL uses `sslmode=verify-full`. The unchanged backend pool and Drizzle passed
read-only queries with certificate-verified TLS 1.3. [NEON-DB-01](../../database/README.md#neon-shared-development-database) then applied
the six unchanged accepted migrations to the verified empty branch: PostgreSQL 18.6, installed
pgvector 0.8.6, exact six-row ledger and 23-table physical schema verified. Bootstrap used a direct
URL only in process memory; ordinary pooled .env stayed byte-identical. No business data was seeded.
Schema-backed Drizzle/repository reads and Fastify GET injection passed in read-only transactions;
full startup/workflow E2E was not run. Schema readiness does **not** establish production readiness.
Backend main provisions a user and starts recovery/workers, so it is not a read-only validation tool.
Future shared migrations, startup/business writes or data-mutating checks require task authority;
never reset or push schema on shared-dev. Production remains untouched. See
[database operating limits](../../database/README.md#neon-shared-development-database).

The original local `.env` is in the ignored, owner-restricted
`.env.local-postgres.neon-dev-01.backup`; the temporary credential pull was removed after verification.
Restore only `DATABASE_URL` from that backup with a local editor if other settings have since changed.
Restoring the entire backup is safe only when no later unrelated configuration edits would be lost.
The connection task verified byte-exact reconstruction in memory, without switching the active target
back or printing credentials. Keep the backup private; never commit it or paste its contents into logs.

The Product/Profile runtime persists ownership, idempotency commands, jobs, AI runs and versioned
profiles in PostgreSQL transactions. The polling executor currently runs inside the Fastify process;
business Job rows survive restart, and interrupted RUNNING jobs recover as FAILED_RETRYABLE or
FAILED_FINAL according to the attempt budget. This is not a distributed execution lease or pg-boss
worker. The legacy JSON repository remains regression coverage only and is not the integrated path.

Production requires real identity/tenant checks, transactional storage, worker leases,
rate limits, safe ingestion/upload policy, retention, observability and deployment design.
These are not silently implemented by this foundation.

<a id="backend-run"></a>

## Backend run

The backend is authoritative for ownership, Product input, Product Profile versions, Creative Setup and Angle confirmation,
jobs, AI-run provenance, and workflow state. Fastify handlers validate transport and delegate to
application workflows; PostgreSQL repositories own atomic persistence.

### Workflows & Runtime

```text
Fastify → ProductProfileApplicationService → repository contracts → PostgreSQL
                                      ↘ ProductIntelligenceProvider → fake/OpenAI adapter
Fastify → CreativeSetupApplicationService → CreativeSetupRepository → PostgreSQL
Fastify → CreativeAngleApplicationService → CreativeAngleRepository → PostgreSQL jobs/angles/ai_runs
                                      ↘ CreativeAngleProvider → deterministic offline capability
```

The fake provider is deterministic and default. `ai_runs`, Profile version, Job success, and Project
stage are committed atomically after schema/evidence validation. A polling dispatcher runs in the
web process; durable execution leasing/pg-boss is not implemented, although Job records survive
restart and interrupted `RUNNING` work becomes retryable/final according to its attempt budget.
Creative Angle inherits approved Profile/Setup context, persists exactly three candidates, and
confirms ONE active candidate under a project lock. New generations preserve confirmed history;
stale contexts cannot be confirmed. Its provider is simulated rules-based reasoning only, with
validated controlled templates, not a live OpenAI adapter. Completion stops at Script readiness.

### Local run

Start PostgreSQL and apply migrations, then provide a local-only bearer token:

```powershell
npm run db:up
npm run db:migrate
$env:RECUT_DEV_TOKEN = '<local-only-random-token-at-least-24-characters>'
npm run dev:server
```

The API binds `127.0.0.1:3001`. Vite injects the same token server-side into local `/api` proxy
requests; it is never included in the browser bundle.

| Variable | Purpose | Default |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection | required |
| `RECUT_DEV_TOKEN` | local bearer token, minimum 24 chars | required |
| `PORT` | Fastify port | `3001` |
| `RECUT_AI_PROVIDER` | `fake` or `openai` | `fake` |
| `OPENAI_API_KEY` | server-only real-provider credential | required only for `openai` |
| `RECUT_OPENAI_MODEL` | explicit real-provider model | required only for `openai` |

### Boundaries and checks

HTTP → workflow → module/repository contracts. Provider adapters and persistence do not depend on
each other; AI never writes business tables. Generated DTOs are mapped explicitly and database rows
never leave the backend.

Run contracts, lint, typecheck, tests, `db:test`, `test:frontend`, `test:e2e`, `ai:check`, build,
boundaries, and docs checks from the repository root. See [backend rules](../../.agents/skills/backend/SKILL.md#rules) and the
[Product Profile workflow](../architecture/app-architecture.md#server-src-workflows-generate-product-profile), [Creative Setup workflow](../architecture/app-architecture.md#server-src-workflows-creative-setup), and [Creative Angle workflow](../architecture/app-architecture.md#server-src-workflows-creative-angle).

### Error and logging contract

Fastify is the public error boundary. Every error response uses the generated OpenAPI `Error` schema with a stable code, neutral message, retryability flag and request ID. Contract diagnostics, persistence messages, provider payloads and stacks are retained only in structured server logs. Frontend localization must key off the code; backend messages are not user-facing copy.

Important 4xx outcomes are warnings, unexpected 5xx outcomes are errors, and routine 404s are not promoted to error logs. The Product Profile worker and PostgreSQL pool report structured operational failures without logging credentials or product payloads.

## Reconciled foundation decisions

Database guide records resolved products.project_id cardinality and scoped idempotency keys; canonical Ajv wiring and locked Vite/Vitest installation already exist. These are not pending pre-installation gates. Exact versions remain package-lock authority; auth lifecycle, vector model/dimension, Python execution and hosted metrics are still deferred.
