# API / Data Contract Foundation

> **SOT:** Audited API inventory, representation boundaries and contract compatibility guidance.
> **Does not own:** Executable wire shapes, contract lifecycle, DB design or feature semantics.
> **Depends on:** [agent contract](../../AGENTS.md), [application architecture](app-architecture.md),
> [contract registry](../../contracts/README.md) and [API workflow conventions](../engineering/api-contract.md).
> **Evidence:** FOUNDATION-02, 2026-10-03; initial HEAD `5c314e297b30f2fef2756e8d60e1d411617bb205`,
> with the reviewed initial dirty manifest. VERIFIED below means source/schema/test evidence, not
> a newly exercised production deployment or live provider. LEGACY and TODO VERIFY are explicit limits.

## Principles

CS-CONTRACT-01 extends the protected baseline with a
[Control Script V1 contract](../product/control-script-contract.md), not runtime implementation:
26 public operations = 21 implemented + five digest-bound contract-only; four internal capabilities =
three established + one contract-only; 49 shared definitions = 36 baseline + 13 new. The original
inventory/traces below remain implementation evidence. The
[freeze manifest](../../contracts/frozen/control-script-v1.json) pins old/new semantic digests.
ArtifactRef gains CONTROL_SCRIPT without changing old payloads; closed clients require a coordinated
consumer update before NEW Script jobs activate. No existing Profile/Angle Job semantics are revised.

- Beauty/Skincare short-form Generation is the supported business scope; the Optimizer/demo stays separate.
- Public HTTP, application commands, domain entities, persistence rows, internal AI IO and UI views
  are different representations, even where fields currently coincide.
- Machine sources define wire shape; feature semantics define meaning. Generated types, examples,
  database columns and current-state cannot reverse that authority.
- Validate untrusted inputs and outputs, map private fields explicitly, preserve artifact identity,
  lineage and honest simulation provenance. No performance prediction or causal truth is invented.
- Contract evolution is an approved CONTRACT task, not a compile-fix shortcut. Do not invent future endpoints.

## Authority Model

The repository-wide precedence is defined only in [AGENTS](../../AGENTS.md). The
[registry](../../contracts/README.md) owns DRAFT → REVIEW → FROZEN → SUPERSEDED and affected-owner
review. Existing sources are **established protected baselines**; no historical multi-party freeze
record was found, so this audit does not fabricate one. FOUNDATION-02 changes description/tooling,
not contract meaning or historical approval.

| Kind | Authority / path | Ownership | Consumers / classification |
|---|---|---|---|
| Public transport | [public.json](../../contracts/openapi/public.json) | Shared BE/FE contract reviewers | SOURCE; HTTP method/path/body/status/security |
| Internal capability IO | [internal-ai.json](../../contracts/openapi/internal-ai.json) | Shared BE/AI contract reviewers | SOURCE; in-process structured capabilities |
| Shared shapes | [foundation.json](../../contracts/schemas/foundation.json) | Affected public/internal reviewers | SOURCE; 36 JSON Schema definitions |
| Runtime schema gate | [runtime.ts](../../contracts/runtime.ts) | Shared boundary tooling | RUNTIME_VALIDATION; Ajv2020 + formats |
| Public types | [public.ts](../../contracts/generated/public.ts) | Derived by generator | GENERATED; not an executable client or another SOT |
| Internal types | [internal-ai.ts](../../contracts/generated/internal-ai.ts) | Derived by generator | GENERATED |
| Lifecycle / conventions | Registry and engineering API guide | Governance / shared engineering | DOCUMENTATION; links to machine sources |
| DB persistence | [database guide](../../database/README.md) and Drizzle/migrations | BE / approved DB design | Separate storage authority, not public DTOs |
| Research / dataset IO | No dataset contract established by this task | Separate approved research scope | Not inferred from public or AI DTOs |

## Public API Inventory

VERIFIED: **21 operations** in [fastify-app.ts](../../server/src/fastify-app.ts), matching public
OpenAPI; [main.ts](../../server/src/main.ts) supplies Profile, Setup and Angle services. Setup/Angle
registration is conditional in the app builder, but enabled by the normal composition.
Framework-generated HEAD behavior is not a separate contracted business operation.

Common facts for every row:

- Local Bearer authentication and owned-resource lookup, except unauthenticated health. Cross-owner
  access is 404. This is development identity, not production login/JWKS/session management.
- Path placeholders use the shared `Id` shape. No query parameter, collection pagination or sort
  contract exists. Arbitrary query parameters are not a substitute for a declared API.
- Body-bearing operations declare JSON; successful bodies are JSON. No 204/empty-body operation exists.
- Every operation declares a default `Error` response (Angle uses a named response referencing the
  same shape). Numeric error statuses are not exhaustively enumerated in the spec.
- `createProject`, `generateProductProfile`, `analyzeProductCompatibility` and
  `generateCreativeAngles` require `Idempotency-Key`. Async operations are precisely the three
  profile/angle generation commands returning 202 `JobAccepted` + `Location`.
- There is no public Control Script, Storyboard, Variant, upload, scraper, project-list or login endpoint.

| HTTP/path | operationId | Owner | Request schema | Success |
|---|---|---|---|---|
| GET `/api/v1/health` | `health` | Transport/composition | — | 200 Health |
| POST `/api/v1/projects` | `createProject` | Product/Profile | CreateProjectRequest | 201 Project |
| GET `/api/v1/projects/{projectId}` | `getProject` | Product/Profile | — | 200 Project |
| PUT `/api/v1/projects/{projectId}/product` | `putProduct` | Product Information | ProductInput | 200 Product |
| GET `/api/v1/projects/{projectId}/product` | `getProduct` | Product Information | — | 200 Product |
| PATCH `/api/v1/products/{productId}` | `updateProduct` | Product Information | UpdateProductRequest | 200 Product |
| POST `/api/v1/products/{productId}/product-profile-jobs` | `generateProductProfile` | Product/Profile jobs | GenerateProductProfileRequest | 202 JobAccepted |
| GET `/api/v1/projects/{projectId}/product-profile` | `getProductProfileState` | Product/Profile | — | 200 ProductProfileState |
| POST `/api/v1/projects/{projectId}/product-profile-jobs` | `analyzeProductCompatibility` | Product/Profile LEGACY_CONTRACT | ProductProfileRequest | 202 JobAccepted |
| GET `/api/v1/product-profiles/{profileId}` | `getProductProfile` | Product/Profile | — | 200 ProductProfile |
| POST `/api/v1/product-profiles/{profileId}/confirm` | `confirmProductProfile` | Product/Profile | — | 200 ProductProfile |
| GET `/api/v1/projects/{projectId}/creative-setup` | `getCreativeSetupState` | Creative Setup | — | 200 CreativeSetupState |
| PUT `/api/v1/projects/{projectId}/creative-setup` | `saveCreativeSetup` | Creative Setup | CreativeSetupInput | 200 CreativeSetup |
| GET `/api/v1/creative-setups/{setupId}` | `getCreativeSetup` | Creative Setup | — | 200 CreativeSetup |
| POST `/api/v1/creative-setups/{setupId}/confirm` | `confirmCreativeSetup` | Creative Setup | — | 200 CreativeSetup |
| GET `/api/v1/jobs/{jobId}` | `getJob` | Shared Job observation | — | 200 Job |
| POST `/api/v1/jobs/{jobId}/retry` | `retryJob` | Shared Job command | — | 200 Job |
| GET `/api/v1/projects/{projectId}/creative-angles` | `getCreativeAngleState` | Creative Angle | — | 200 CreativeAngleState |
| POST `/api/v1/projects/{projectId}/creative-angles/generate` | `generateCreativeAngles` | Creative Angle | GenerateCreativeAnglesRequest | 202 JobAccepted |
| POST `/api/v1/creative-angles/{angleId}/confirm` | `confirmCreativeAngle` | Creative Angle | — | 200 CreativeAngle |
| POST `/api/v1/jobs/{jobId}/cancel` | `cancelJob` | Shared Job command | — | 200 Job |

### Operation tracing

All rows use `src/api/client.ts` generated public paths if consumed by FE. “Generic client” means
the operation is representable by that client, **not** that the primary UI invokes it. AnalyzePage
and older regression consumers are not proof of primary workflow reachability. Test paths below
are relevant coverage, not a claim that every endpoint/edge case has live PostgreSQL coverage.
The new governance registration test exercises all 21 routes and authentication without DB access.

| operationId | Application call | FE consumer | Persistence boundary | Retry / idempotency | Relevant tests |
|---|---|---|---|---|---|
| `health` | health (no service) | No page; health probes | None | SAFE_RETRY | tests/error-handling.test.ts |
| `createProject` | productProfile.createProject | useCreateProductProfile / UploadPage | projects; users ownership | SAFE_RETRY with same owner/key/payload | tests/foundation.test.ts; tests/database/foundation.test.ts |
| `getProject` | productProfile.getProject | Generic client; regression consumers | projects | SAFE_RETRY | tests/foundation.test.ts |
| `putProduct` | productProfile.putProduct | useCreateProductProfile / UploadPage | products, product_sources, projects | Stable product ID; NOT_IDEMPOTENT timestamps/stage effects | tests/database/foundation.test.ts |
| `getProduct` | productProfile.getProduct | Generic client; no dedicated page call | products, product_sources, projects | SAFE_RETRY | tests/database/foundation.test.ts |
| `updateProduct` | productProfile.updateProduct | useUpdateProduct / AnalyzePage | products, product_sources, projects | Replacement patch, no replay key; same identity, mutable effects | tests/frontend/product-profile-hooks.test.tsx |
| `generateProductProfile` | productProfile.startGeneration | useCreateProductProfile/useRegenerateProductProfile | jobs; worker: ai_runs, product_profile_versions, projects | SAFE_RETRY same project/type/key/payload; JOB_ID_REUSED | tests/product-profile.test.ts; tests/database/foundation.test.ts |
| `getProductProfileState` | productProfile.getState | useProductProfileState / AnalyzePage | products, product_sources, product_profile_versions, jobs, projects | SAFE_RETRY | tests/frontend/product-profile-hooks.test.tsx |
| `analyzeProductCompatibility` | putProduct then startGeneration | Generic client; legacy foundation tests, not current create hook | products, product_sources, projects, jobs | NOT atomically idempotent: product mutation precedes keyed job acceptance | tests/foundation.test.ts (legacy server); full Fastify wrapper TODO VERIFY |
| `getProductProfile` | productProfile.getProfile | Generic client; state query is primary UI path | product_profile_versions, products, projects | SAFE_RETRY | tests/foundation.test.ts; tests/database/foundation.test.ts |
| `confirmProductProfile` | productProfile.confirmProfile | useConfirmProductProfile / AnalyzePage | product_profile_versions, products, projects | IDEMPOTENT_BY_ID for already approved; no newest-version guard claim | tests/database/foundation.test.ts; tests/frontend/product-profile-hooks.test.tsx |
| `getCreativeSetupState` | creativeSetup.getState | useCreativeSetupState / CreativeSettingsPage | projects, products, product_profile_versions, creative_setup_versions | SAFE_RETRY | tests/creative-setup.test.ts |
| `saveCreativeSetup` | creativeSetup.saveSetup | useSaveCreativeSetup / CreativeSettingsPage | projects, products, product_profile_versions, creative_setup_versions | SERIALIZED_BY_PROJECT; mutable draft; new draft after approval | tests/creative-setup.test.ts; tests/database/foundation.test.ts |
| `getCreativeSetup` | creativeSetup.getSetup | Generic client; no separate page request | creative_setup_versions, projects | SAFE_RETRY | tests/creative-setup.test.ts |
| `confirmCreativeSetup` | creativeSetup.confirmSetup | useConfirmCreativeSetup / CreativeSettingsPage | creative_setup_versions, projects; profile prerequisite reads | IDEMPOTENT_BY_ID approved replay; SERIALIZED_BY_PROJECT | tests/creative-setup.test.ts |
| `getJob` | jobService → Angle if owned angle job, otherwise Profile getJob | Generic client; UI primarily polls project state | jobs, projects | SAFE_RETRY | tests/foundation.test.ts; tests/creative-angle.test.ts |
| `retryJob` | jobService.retryJob | useRetryProductProfile/useCreativeAngleJobAction | jobs, projects; Angle context reads | JOB_ID_REUSED; queued/running/succeeded return current; retryable requeues | tests/database/foundation.test.ts |
| `getCreativeAngleState` | creativeAngle.getState | useCreativeAngleState / ContentAnglesPage | projects, products, product_profile_versions, creative_setup_versions, jobs, ai_runs, creative_angles | SAFE_RETRY; read is project-locked | tests/creative-angle.test.ts; tests/frontend/creative-angle.test.tsx |
| `generateCreativeAngles` | creativeAngle.generate | useGenerateCreativeAngles / ContentAnglesPage | jobs, projects; context reads; worker ai_runs + creative_angles | SERIALIZED_BY_PROJECT; SAFE_RETRY same key/context; JOB_ID_REUSED | tests/creative-angle.test.ts; tests/database/foundation.test.ts |
| `confirmCreativeAngle` | creativeAngle.confirm | useConfirmCreativeAngle / ContentAnglesPage | creative_angles, projects; context/latest job/run reads | IDEMPOTENT_BY_ID same active selected candidate; SERIALIZED_BY_PROJECT | tests/creative-angle.test.ts; tests/database/foundation.test.ts |
| `cancelJob` | jobService.cancelJob | useCreativeAngleJobAction; no Profile cancel hook | jobs, projects | IDEMPOTENT_BY_ID cancelled replay; only queued/retryable; Profile failed-cancel gap | tests/foundation.test.ts (legacy); tests/database/foundation.test.ts (Angle) |

HTTP → workflow application service → repository port → PostgreSQL / validated internal AI →
explicit DTO → response schema validation → browser client → query state → UI view.
Shared Job dispatch selects the owned Angle job first, otherwise the Product/Profile service.

## Contract Layers

| Representation | Responsibility | Allowed direction |
|---|---|---|
| Public request / response DTO | Stable browser wire boundary; generated from public schemas | HTTP adapter ↔ application mapping |
| Application command / result | Use-case inputs, orchestration, ownership and transitions | Application → domain / repository port |
| Domain entity / value object | Invariants, identity, lifecycle and business meaning | Inward; no generated transport or infrastructure dependency |
| DB row / JSONB snapshot | Storage layout, transactions, constraints and private records | Repository adapter → port/domain mapping |
| Internal AI input / output | Stateless capability snapshots and untrusted structured result | BE adapter ↔ AI capability; no application DB writes |
| FE form / workspace view | Editable input, labels, local media and display defaults | Generated DTO → explicit UI view; not a public schema source |

Target placement follows [code organization](code-organization.md) and scoped READMEs.
Existing generated DTO imports in application/repository-port snapshots are **LEGACY_PLACEMENT**,
not permission to build a new transport-dependent domain. Migrate only in approved material work;
do not mass-move stable modules to make this audit look pure.

## Mapping Rules

1. HTTP adapters parse headers/parameters, validate requests and map use-case failures to safe
   public errors. Generated typing alone is not input validation.
2. Application services own prerequisites, evidence, idempotency, job state and persistence decisions;
   AI never decides business lifecycle.
3. Repository adapters select fields instead of returning raw rows. Private owner IDs, keys,
   retry budgets, provider metadata and raw run/source snapshots are not public payloads.
4. Response mapping is schema-validated before send. Preserve absent optional fields rather than
   inventing nulls, ranking/performance or observations. UI defaults must remain presentation-only.

VERIFIED current mappings:

| Boundary | Source → exposed representation | Limit / provenance |
|---|---|---|
| Project | DB `title` / Date → public `name` / UTC ISO `createdAt` | Owner omitted |
| Product | Product row + source raw payload → explicit Product record/DTO | Metadata source URL is not fetched |
| Profile | `versionNo`, sourceTrace, description → `version`, facts/provenance, summary | Explicit profile fields; confirmedAt only when present |
| Job | DB status / dates → `state` / ISO timestamps | Product IDs, maxAttempts and private execution state omitted |
| Setup | `durationSec`, brandConstraints, extraConstraints → durationSeconds, CTA/arrays/notes | Explicit voiceConfig, confirmation and dates |
| Angle | `batchNo` / `rankNo` / validated run snapshots → batch / position / candidate / provenance | Position is display order, not quality rank |
| FE Profile | DTO → ProductProfileWorkspaceView | Placeholder price/reviews and local preview are not observed facts |
| FE Setup | DTO → CreativeSetupWorkspaceModel | Duration presets/tone fallback are lossy; voiceConfig is not retained; not an arbitrary DTO round-trip |

See [product mappers](../../server/src/modules/product/mappers.ts),
[Profile repository](../../server/src/shared/persistence/postgresProductProfileRepository.ts),
[Setup repository](../../server/src/shared/persistence/postgresCreativeSetupRepository.ts),
[Angle repository](../../server/src/shared/persistence/postgresCreativeAngleRepository.ts) and
[FE profile adapter](../../src/api/product-profile.ts). Types with similar names are not proof of
identical semantics; the frontend-local `Project` is a demo/view model, not public `Project`.

## API Conventions

Existing conventions remain in the [engineering guide](../engineering/api-contract.md).

- `/api/v1`, plural resources and explicit command suffixes; camelCase JSON, fixed operationIds.
  DB snake_case never becomes an accidental browser contract.
- IDs: shared schema is 1–100 ASCII letters/digits/underscore/hyphen, **not** UUID format.
  DB-backed IDs are currently UUIDv4. Malformed DB identities require verification; do not silently tighten the spec.
- Timestamps: JSON Schema date-time; current mappers use Date.toISOString(), UTC. Times in creative
  capability inputs use seconds explicitly; an application version is not a timestamp.
- Missing, null, empty and default differ. Required lists are authoritative; optional absence does
  not imply nullable. Controlled objects reject additional properties; `Error.details`,
  `voiceConfig` and selected attributes deliberately allow open objects.
- JSON body limit 64 KiB; malformed JSON 400, wrong media type 415, oversize 413,
  valid JSON failing schema/domain checks 422. No multipart/upload contract.
- Safe `X-Request-Id` is echoed (or generated), `Cache-Control: no-store`; async `Location`
  points to the returned statusUrl. Idempotency keys are 1–128 ASCII letters/digits/_/-.
- Services validate request shapes and send validates response schemas; Fastify does not attach
  OpenAPI schemas as route validators. Legacy wrapper/path-validation limits below remain explicit.

## Error Contract

Shared `Error` requires `code`, `message`, `details`, `requestId`; optional `retryable`.
HTTP status is **not** an Error body field. `code` is a nonempty string, not a frozen enum.
[AppError](../../server/src/shared/errors.ts), Fastify error mapping and response validation are
the implementation boundaries; safe HTTP details are `{}`, while internal details may be logged.

| Actual HTTP status | Current code(s) | Owner / meaning |
|---|---|---|
| 400 | INVALID_JSON, IDEMPOTENCY_KEY_REQUIRED | Transport parser / required key |
| 401 | UNAUTHORIZED | Local identity adapter |
| 404 | NOT_FOUND | Owned-resource absence (also cross-owner) |
| 409 | IDEMPOTENCY_CONFLICT | Command replay payload conflict |
| 409 | PROFILE_NOT_CONFIRMED, SETUP_NOT_CONFIRMABLE, CREATIVE_SETUP_NOT_CONFIRMED | Setup / Angle prerequisite or version state |
| 409 | ANGLE_GENERATION_ACTIVE, ANGLE_CONTEXT_STALE, ANGLE_NOT_CONFIRMABLE | Angle concurrency/context/selection |
| 409 | JOB_NOT_RETRYABLE, JOB_NOT_CANCELLABLE | Existing Job command conflict |
| 413 / 415 / 422 | BODY_TOO_LARGE / JSON_REQUIRED / VALIDATION_ERROR | Transport size/type or request/business validation |
| 500 | INTERNAL_ERROR | Safe unexpected failure or invalid outbound DTO; no SQL/provider stack |

`AppError` defaults retryable for 408/429/5xx; these defaults are not evidence of new public
408/429 endpoints. Invalid outbound-schema INTERNAL_ERROR explicitly sets false; unexpected
internal failure sets true. Clients must consider retryability **and** command replay safety.

Job-only failures include PRODUCT_NOT_FOUND, WORKER_INTERRUPTED, AI_SCHEMA_INVALID,
AI_OUTPUT_MALFORMED, AI_PROVIDER_CONFIGURATION, AI_PROVIDER_ERROR, AI_IDENTITY_MISMATCH,
AI_UNSUPPORTED_FACT, AI_PROVENANCE_MISMATCH and AI_ANGLE_GROUNDING_INVALID.
They are embedded in a Job/error snapshot, which can arrive via a successful HTTP 200 query.
Legacy regression-only AI_RESULT_REJECTED/AI_TEMPORARY_FAILURE are not the active provider policy.

Frontend [client](../../src/api/client.ts) reads text once, then parses JSON defensively; empty,
truncated/non-JSON and network/timeout/abort failures become normalized transport errors.
[localized mapper](../../src/api/errors.ts) uses stable codes/context and a safe fallback, not raw
technical messages. PublicApiError carries transport status outside the public Error DTO.
No valid response is manufactured from malformed JSON.

Fastify logs warn for 401/409/413/415/422 and error for 5xx; 400/404 have no explicit error-level
entry in that handler. Job support IDs can be `job_<id>`, not necessarily the originating HTTP
request ID. No universal log correlation across HTTP retries/provider runs is claimed.

## Async Job Contract

```text
QUEUED → RUNNING → SUCCEEDED
                → FAILED_RETRYABLE → QUEUED (explicit retry; same Job ID)
                → FAILED_FINAL
QUEUED / FAILED_RETRYABLE → CANCELLED
```

Canonical states are these six only. Stages ANALYZING, PLANNING, GENERATING, VALIDATING and
RENDERING are distinct processing-stage values; active Profile/Angle workers use the first two.
No percent-complete guarantee. RUNNING requires a stage and attempt ≥1; SUCCEEDED requires a
result artifact reference; failed states require Error. CANCELLED forbids result/error under the
current schema. Future enum entries do not establish a public implementation.

202 JobAccepted contains jobId/statusUrl/simulated, not completed content. DB claim uses row locks
and skip-locked semantics; claim increments attempt, private maxAttempts is three. Completion
commits run/artifacts/Job together; recovery of interrupted work is retryable only within budget.
Retry retains Job identity, not a new artifact-generation command. Queued/running/succeeded
retry calls return current state; failed-final/cancelled cannot be requeued by this command.
Cancellation is supported for queued/retryable jobs only; RUNNING/cooperative provider cancellation
and distributed leases are not implemented. Already-cancelled commands replay the existing snapshot.

Profile acceptance keys project/type/payload and commits before 202; its worker loads **current**
Product input on claim/retry, not an immutable acceptance-time input snapshot. A new key creates
an intentional new Profile version. Same-key replay does not make a whole FE multi-request create
sequence or compatibility wrapper atomic.

Angle acceptance locks the project, snapshots approved Profile/Setup, verifies same-key replay
context and rejects a different active key. Completion rechecks current context/latest Job and
execution identity before atomic three-candidate commit. Confirmation selects ONE active candidate;
replaying the same active selection is safe, selecting a sibling requires new generation.

Actual FE polling: Profile at 400 ms only when no profile exists and latest Job is queued/running/
succeeded; an existing Profile suppresses that hook's regeneration polling. Angle at 500 ms only
queued/running. These are current client behaviors, not universal server polling guarantees.
Legacy failed-Profile cancellation incompatibility is documented below; not repaired by relaxing Job.

## Versioning Policy

- Current URL major is v1; OpenAPI is 3.1.0 and spec info.version is 0.1.0.
  These are not profile/setup versions, angle batch numbers or provenance model/prompt versions.
- Record an approved source revision, affected consumers and compatibility evidence in CONTRACT tasks.
  Do not claim semantic-version automation or an existing deprecation service.
- Each immutable approved artifact keeps identity/version/context/provenance. Public representation
  evolution does not rewrite accepted DB history or approved artifact references.
- Breaking evolution needs affected-owner review, coordinated migration/adapter or a new major
  boundary as approved. No v2 route or new lifecycle is authorized here.

## Compatibility Policy

Compatibility requires both wire shape and meaning. Treat removed/renamed fields/operations,
new required input, tighter validation, type/nullability changes, altered auth/ownership/status/
error semantics and lifecycle/idempotency changes as breaking unless reviewed migration proves otherwise.
Enum additions can break exhaustive consumers; optional response additions can break old closed-schema
validators (`additionalProperties: false`). “Additive” is not automatic approval.

Description/example-only edits may be non-breaking when executable shapes and generated outputs
remain unchanged. A real defect is fixed against the correct SOT with affected regressions, never
by broadening the contract to accept invalid implementation output. No contract semantic change
is made in FOUNDATION-02.

## Generated Types

- Edit approved machine sources, then `contracts:validate`, `contracts:generate`, `contracts:check`.
  Never edit generated files manually or build shadow request/response interfaces.
- Public `paths` supplies method/body/success typing to the handwritten thin fetch client;
  public `components` supplies resource types. Internal components supply provider IO.
- Generation is openapi-typescript, not a generated executable SDK. Compile-time typing is not
  server/AI runtime validation or proof that optional path parameters were runtime checked.
- Existing tooling now eagerly compiles all 36 shared definitions plus OpenAPI component/inline
  schema roots with Ajv2020, alongside SwaggerParser structure/ref validation.
- Drift compares generated output after newline normalization. Governance tests reject invalid unused
  schemas, unresolved refs and stale public/internal output, match actual Fastify registrations,
  and guard same-name handwritten DTOs inside FE API adapters.
- Route tests use actual registration/auth with injected services, not successful business/DB flows.
  DTO guard detects same-name interfaces/object aliases only; differently named structural clones
  still require review. Existing domain-import tests enforce inward dependencies. These checks are
  complementary, not a full semantic compatibility diff or whole-program proof.

## Internal AI Contracts

Internal spec has `x-transport: in-process`: these paths are descriptions of callable capabilities,
not deployed HTTP routes. No browser token/provider SDK crosses the public boundary.

| Capability | Input / output definitions | Current implementation / limits |
|---|---|---|
| product-intelligence / extractProductFacts | ProductIntelligenceInput → ProductIntelligenceResult | task identity, input facts/evidence and provenance; fake + optional OpenAI adapter |
| creative-angle-generation / generateCreativeAngleCandidates | CreativeAngleGenerationInput → CreativeAngleGenerationResult | confirmed Profile/Setup → exactly three grounded distinct candidates; deterministic only |
| variant-planning / planControlledVariant | VariantPlanInput → VariantPlanResult; VariantValidation | Pure controlled plan/validation; not a public endpoint or durable/rendered variant flow |

Structured output is untrusted until schema, identity, provenance, evidence/grounding and business
invariants pass. Provenance carries provider/modelVersion/promptVersion/configurationVersion/
inputDigest/simulated/createdAt; private provider descriptors have additional internals, not public
Provenance fields. Backend owns orchestration/lifecycle/persistence; AI is stateless and never writes
business DB state. Credentials stay server-side. No live provider evaluation is claimed here.

## Database Boundary

Database V1 storage authority is separate from public transport. Current Drizzle has 23 tables and
six accepted migrations; schema/journal consistency is checked without changing either. This audit
does not rerun PostgreSQL/Testcontainers or attest live DB contents.

UUID storage, snake_case columns, nullable timestamps and JSONB snapshots map explicitly to public
bounded IDs, camelCase, optional dates and validated DTOs. Selected repository enum casts/JSONB
reads still depend on boundary checks; do not claim all persisted rows are automatically validated.
Ownership, transactions, uniqueness and job freshness stay BE responsibilities. API/source changes
never implicitly authorize migration regeneration, destructive reset or historical rewrite.

## Frontend Consumption Rules

Use public generated DTOs via the existing fetch client and feature API adapters/query hooks.
TanStack Query owns authoritative server data; Zustand local/demo state is separate. Forms may have
UI fields/defaults, but map deliberately to public requests. No AI provider imports/secrets or raw
database structures. Keep runtime errors localized and safely actionable; never display raw JSON
parser/SQL/SDK failures. Keep server-owned prerequisites/confirmation authoritative.

Current Profile create is a sequence of createProject → putProduct → startGeneration, using fresh
keys for a new mutation call. Angle preserves a key for ambiguous retry; tentative choice stays local
until explicit confirm. Neither query retry nor a fresh submission is proof of durable command replay.
Lossy view mappings and demo placeholders above must not become fabricated observations.

## Backend Implementation Rules

Use inbound HTTP adapters for transport and generated DTOs, application workflows for orchestration,
domain for invariants and repository adapters for storage. Validate input, enforce ownership and
prerequisites, persist durable acceptance before 202, validate provider/output DTOs, atomically commit
artifact/Job state. No raw DB/provider objects in responses or uncontrolled error messages.

Existing repository/application DTO coupling remains documented legacy. Do not refactor stable paths,
add providers, relax schemas or implement neighboring features merely to satisfy this foundation.
Follow the active task's type/ownership/protections and relevant module README.

## Future Module Contract Checklist

Before a future module implementation:

1. Resolve approved feature semantics, active task/owners, dependencies and hard protections.
2. Audit current public/internal shapes and callers; decide whether a separate CONTRACT revision is needed.
3. Specify only approved operations: ownership/auth, IDs, request/response required/nullability,
   actual statuses/errors, payload limits, replay and version behavior.
4. Define application/domain/DB/AI/UI representations and explicit necessary mappings.
5. Review compatibility against generated consumers, closed validators, old data/artifact lineage
   and internal provider safety. Never infer a DB design or public route from an enum.
6. Validate/generate/drift-check sources, then implement authorized layers with affected regressions,
   runtime DB/E2E checks where behavior changed and accurate current-state/report evidence.
7. Do not start Control Script, retrieval, intervention, variants/video or deployment under FOUNDATION-02.

## Known Legacy Contracts

- Node HTTP createApp / GenerationService / file repository are regression-only, not the main
  Fastify/PostgreSQL server. Their errors/transport coverage do not prove every current route.
- Project-scoped analyzeProductCompatibility first mutates Product then accepts the keyed Job;
  it does not validate the entire ProductProfileRequest wrapper. Unknown wrapper fields may be
  ignored and a missing input can become 500. It is not the current FE create path.
- Profile cancellation after FAILED_RETRYABLE retains DB errorCode/errorMessage. The DTO mapper
  emits Error on CANCELLED, forbidden by Job schema. Static repository trace + in-memory mapper
  reproduction confirm the mismatch; a real PostgreSQL HTTP regression/fix remains a BE follow-up.
- Shared Id accepts non-UUID strings while PostgreSQL queries use UUID columns; input/path adapter
  behavior must be tested rather than silently declaring a new 422/404 or tightening Id.
- The health auth exception compares the exact request URL: `/api/v1/health?probe=1` does not
  receive the same unauthenticated exception. No health query parameter is contracted.
- Legacy ports/application snapshots import generated DTOs; Setup UI uses lossy presets and drops voiceConfig; Profile
  worker uses current Product input on retry. No mass migration/snapshot semantic fix performed.
- Public OpenAPI uses default errors, sparse descriptions and no exhaustive code enum/status matrix.
  Public components do **not** expose VariantPlan; shared definitions/internal types do not imply public routes.
- Stale public info description and nonexistent tech-stack source filename are corrected as prose only.

## TODO VERIFY

- **BE, smallest follow-up:** PostgreSQL/HTTP failed-Profile cancellation regression; clear failure
  fields consistently when cancelling, preserving the existing Job contract. Not implemented here.
- **BE:** verify invalid/non-UUID path behavior and legacy wrapper validation/atomicity; choose any
  semantic change through affected-owner CONTRACT review, not assumptions.
- **BE/CONTRACT:** document/decide Profile accepted-input snapshot vs current-input retry if future
  behavior requires immutability. Current behavior is recorded, not silently redesigned.
- **FE:** arbitrary Setup duration/tone/voiceConfig round-trip and regeneration polling with an existing Profile,
  only under a separately approved UX/integration task.
- Production auth/JWKS, live OpenAI runtime, real Angle provider, distributed leases, media ingestion,
  retention/pagination/version migration remain unimplemented or unverified. No new authority is granted.
