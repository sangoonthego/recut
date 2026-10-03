# API contract conventions

## 1. Purpose

Keep FE, BE and AI compatible without merging transport, domain, persistence and UI.
This contract includes the production-shaped Product Information to Product Profile vertical slice;
Creative Setup and Creative Angle are also integrated; Control Script and later stages remain
outside the public API.

## 2. Source of Truth

[Public OpenAPI](../../contracts/openapi/public.json) and
[internal capability OpenAPI](../../contracts/openapi/internal-ai.json) reference
[shared JSON Schema](../../contracts/schemas/foundation.json). OpenAPI 3.1 JSON is
used instead of YAML to share tooling without a second authoring format.
Generated TypeScript and examples are derived, never authoritative.

The [API/data foundation](../architecture/api-contract-foundation.md) owns the audited complete
inventory, representation boundaries and detailed compatibility guidance. This guide owns the
engineering workflow, not a second schema. See its explicit legacy limits before inferring runtime guarantees.

## 3. FE ↔ BE Contract

FE uses only the public API through `src/api/client.ts`. API-backed Product/Profile routes use
TanStack Query; the legacy demo remains separate. Supported operations include:

| Method | Path | Result |
|---|---|---|
| GET | /api/v1/health | Local mode, no authentication |
| POST | /api/v1/projects | 201 Project; idempotent command |
| GET | /api/v1/projects/{projectId} | Owned Project |
| PUT/GET | /api/v1/projects/{projectId}/product | Create/replace or read owned Product input |
| PATCH | /api/v1/products/{productId} | Update Product input |
| POST | /api/v1/products/{productId}/product-profile-jobs | 202 durable job reference |
| GET | /api/v1/projects/{projectId}/product-profile | Product/Profile/latest Job recovery snapshot |
| POST | /api/v1/projects/{projectId}/product-profile-jobs | Legacy compatibility wrapper; 202 job reference, not an atomic Product+Job replay |
| GET | /api/v1/product-profiles/{profileId} | Immutable profile version |
| POST | /api/v1/product-profiles/{profileId}/confirm | Confirm owned profile version |
| GET | /api/v1/jobs/{jobId} | Owned job snapshot |
| GET/PUT | /api/v1/projects/{projectId}/creative-setup | Setup recovery state / save draft |
| GET/POST | /api/v1/creative-setups/{setupId} (POST /confirm) | Owned version / confirm |
| GET | /api/v1/projects/{projectId}/creative-angles | Confirmed context, active set, historical selections, latest Job, readiness |
| POST | /api/v1/projects/{projectId}/creative-angles/generate | 202 durable CREATIVE_ANGLE job; Idempotency-Key required |
| POST | /api/v1/creative-angles/{angleId}/confirm | Explicit ONE active-context angle; replay-safe |
| POST | /api/v1/jobs/{jobId}/retry | Same job ID, current state |
| POST | /api/v1/jobs/{jobId}/cancel | Cancelled snapshot or conflict |

The local Bearer identity adapter protects all except health. Cross-owner lookup
returns 404. This is not production login/session management.

## 4. BE ↔ AI Contract

The internal specification describes `product-intelligence` and `variant-planning`
capabilities. `x-transport: in-process` means these are callable modules, not deployed
HTTP endpoints. Backend validates structured output before business checks/persistence.
AI never imports business repositories, receives credentials from FE or chooses job state.

The `creative-angle-generation` capability receives confirmed Profile facts and Setup snapshot;
closed structured output requires exactly three candidates with distinct types, explanations,
grounding and provenance. Current provider is controlled deterministic/offline reasoning, not a
real LLM. No predicted CTR/ROAS or proof invention. A real angle adapter requires an evaluated
safety policy; no live angle provider is claimed.

## 5. Resource Naming

Plural business resources, explicit commands, stable IDs and `/api/v1`.
No database-table endpoints. Do not add speculative script, export or experiment routes.

## 6. Request / Response Rules

JSON only for body-bearing operations; maximum 64 KiB. Controlled schemas reject unknown properties;
the legacy compatibility wrapper has incomplete validation, recorded in the foundation. IDs are
bounded ASCII strings (not UUID-format schemas); timestamps are UTC ISO date-time strings.
AI input uses seconds explicitly. Output is validated too. 202 means accepted, not complete.
Request IDs accompany responses; private provider errors are not returned.

## 7. DTO Rules

Import public/internal generated types at the correct boundary. Private records retain
owner IDs and storage layout. Domain objects enforce meaning, not just schema shape.
Existing FE fixture types are not API DTOs; do not replace them by similar names.

## 8. Mapper Rules

`server/src/modules/product/mappers.ts` and repository adapters translate DB names/version snapshots
to explicit public fields, dates to ISO strings and remove ownership internals.
`src/api/product-profile.ts` derives view labels; placeholder price/reviews and local preview are
presentation defaults, not observed Product facts. See the foundation mapping table and lossy Setup view limits.
Internal AI results are validated then mapped to records by the workflow.
Do not introduce a mapper for unchanged passthrough fields.

## 9. Error Contract

HTTP application errors require `{ code, message, details, requestId }`, with optional `retryable`
and a non-2xx transport status (no body status field). Safe HTTP details are `{}`.
400 invalid JSON/key, 401 authentication, 404 unknown/unowned resource, 409 state or
idempotency conflict, 413 size, 415 media type, 422 input/domain validation, 500 internal.
Job failures use this same shape inside a snapshot that can arrive through HTTP 200. Never use
HTTP 200 success:false for transport failure. See the foundation for actual code/owner/retryability mapping.

## 10. Async Job Contract

```text
QUEUED → RUNNING → SUCCEEDED
                → FAILED_RETRYABLE → QUEUED (explicit retry, same ID)
                → FAILED_FINAL
QUEUED / FAILED_RETRYABLE → CANCELLED
```

RUNNING has a processing stage (Profile ANALYZING, Angle PLANNING); stage is not a percentage.
Success references an artifact ID/version; failed states carry an error.
Create persists job and idempotency record before returning 202 + Location.
The in-process dispatcher guards each service's claim loop; profile insertion and success are one transaction.
Transient failure is retryable up to three attempts; malformed AI/business output is final.
Process restart converts interrupted RUNNING work to FAILED_RETRYABLE or FAILED_FINAL according to remaining budget.
Cancellation while RUNNING is rejected: cooperative provider cancellation is not implemented.
Clients recover active/completed Product Profile state by project identity. Actual polling differs
by feature and existing artifacts; see the foundation, including the failed-Profile cancel legacy gap.

Creative Angle reuses these Job routes/lifecycle with PLANNING and CREATIVE_ANGLE_SET result.
Project locks serialize accepted batch allocation; same-key requests return the existing job,
while a different key during active work returns 409 ANGLE_GENERATION_ACTIVE. Confirm requires latest approved context and newest successful job, selects one and
rejects siblings atomically. A different confirmed choice needs a new generation; historical
selected content/identity remains unchanged. Startup also closes interrupted angle AI runs.

## 11. Idempotency

Creation requires Idempotency-Key (1–128 ASCII letters, digits, underscores or hyphens). Scope is owner + command + project
where relevant for commands that declare the header. Canonical JSON payload digest detects changed input under the same key
(409); identical input returns the original ID after restart. Idempotency records persist in
PostgreSQL and currently have no automated retention cleanup. Retry/cancel address the existing job directly.
A new intentional profile version needs a new key. Job retry retains identity; the Profile worker
loads current Product input, not an immutable acceptance snapshot. Not every PUT/POST or frontend
multi-request submission is atomically idempotent; use the operation-specific foundation inventory.
Pure variant acceptance deduplicates by source job; durable variant storage is not yet wired.

## 12. Asset / Upload Contract

No upload, URL scraper, signed URL or storage provider is exposed. Optional HTTPS sourceUrl
is metadata only and is never fetched. Local mock assets remain under public/.
A future ingestion contract needs size/MIME limits, ownership, SSRF protections, licensing,
malware policy, storage retention and async media processing before implementation.

## 13. Versioning

API v1/spec 0.1.0 is a foundation contract. Each completed profile gets a new ID/version;
old versions remain addressable. Provenance records simulation, provider, model/prompt/
configuration versions, input digest and timestamp.
Same intervention/control → new VariantVersion in the same Experiment.
Different intervention/control → new Experiment. Approved script references are immutable.
Backend parameter rules are tested; rendered-video preservation is not proven by them.

## 14. Type / Client Generation

`npm run contracts:generate` emits public/internal types with openapi-typescript.
`contracts:check` regenerates in memory and compares checked-in output.
The small FE fetch client derives path, body and result types from generated public paths.
It is not a second schema system; runtime validation remains on the backend.

## 15. Breaking Change Policy

Requirement/architecture → schema/spec → validate → generate → BE → AI → FE → tests → docs.
Explicitly review removed/renamed fields, required inputs, enum/lifecycle changes and
semantic changes. Keep an adapter or plan coordinated version migration. Never weaken a
contract just to compile existing code. Review approved artifacts/data migration separately.

## 16. Validation

`npm run contracts:validate`, `npm run contracts:check`, `npm run typecheck`,
`npm run test`, `npm run ai:check`, `npm run boundaries:check`.
Tests cover actual HTTP, structured failure, authorization, durable replay/recovery,
profile versioning and controlled-plan locking/lineage. Static boundary checks assist
review; they do not prove the absence of arbitrary dynamically constructed dependencies.

## 17. Control Script V1 contract-only extension

[Control Script semantics](../product/control-script-contract.md) and its
[freeze manifest](../../contracts/frozen/control-script-v1.json) define five additive public operations
and one in-process capability. Existing operations and Profile/Setup/Angle fields retain their meaning.
Generate/save require Idempotency-Key; confirmation uses expectedRevision; draft edits and approved
copy-on-write are explicit. Reuse Job read/retry/cancel, Error/Provenance and authoritative upstream
snapshots. ArtifactRef.kind gains CONTROL_SCRIPT only for future Script jobs; clients with closed/
exhaustive discriminators must update before runtime activation. No Script runtime/provider/DB change.
Schema validation does not establish timing/evidence/ownership/stale-context application correctness.
