# Canonical contracts

## Registry and governance

This is the existing contract registry/lifecycle SOT, not permission to design endpoints.
See [AGENTS](../AGENTS.md), [ownership](../docs/architecture/app-architecture.md#path-ownership) and
[task scope](../tasks/README.md). Shared public semantics belong to affected BE/FE reviewers;
internal capability IO belongs primarily to BE/AI. Backend owns persistence implementation,
not unilateral API meaning.

Contract kinds are different: public API ≠ internal AI provider IO ≠ dataset/research contract
≠ DB persistence design. JSON/OpenAPI/JSON Schema define machine wire shapes; prose defines
semantics/review decisions and cannot silently replace a frozen machine contract. Database V1
is registered separately in [database/README.md](../database/README.md).

| Existing source | Consumers | Governance status |
|---|---|---|
| `openapi/public.json` | FE + BE | Established protected baseline |
| `openapi/internal-ai.json` | BE + AI | Established protected baseline |
| `schemas/foundation.json` | Public/internal validators and generated consumers | Established protected baseline |
| `schemas/product-media-v1.json` | Shared contracts | Product commercial pricing and image media schemas (review candidate, not frozen) |
| `schemas/ai-provider-keys-v1.json` | Shared contracts | Admin-managed AI provider API key and health status schemas (review candidate, not frozen) |
| `delivery-registry.json` | Tooling + governance | Generic delivery registry for planned (contract-only) operations pending backend delivery |
| `generated/` | Boundary consumers | Derived output, not an authority |
| `frozen/control-script-v1.json` | BE + FE + AI | Control Script V1 semantic digest/review manifest; its contract-only delivery tag is freeze-time metadata, the five operations are now registered by the backend |
| frozen/control-script-cancellation-v1.1.json | BE + FE; AI-run observability affected | FROZEN public-confirmation wire only, activated2026-10-24: three consent-capable confirmation schemas and two components; verifier/type generation validated. Superseded for the five operations by MVP v1.2; the consent wire and private recovery mappings are deferred backlog. |
| frozen/control-script-mvp-v1.2.json | BE + FE | FROZEN2026-10-25 forward MVP wire successor of v1.1 (CS-MVP-M1): five operation deltas — empty-body confirmations with 409 SCRIPT_GENERATION_ACTIVE and 422 for consent, Angle-generation Script gate, save without Idempotency-Key/replay. Current Script MVP public head; implemented by the backend MVP (CS-BE-01). See [MVP wire v1.2](../docs/product/control-script-contract.md#mvp-wire-v12). |
| `frozen/project-list-v1.json` | BE + FE | Additive owner-scoped `GET /api/v1/projects`, fixed 20-item cursor pages, name search and artifact-derived `resumeStep`; two inline public components. Human-approved 2026-11-01 under PROJECT-LIST-CONTRACT-01. FROZEN wire only; contract-only delivery tag does not prove Backend/FE implementation. Existing Auth/Script/foundation/internal sources remain pinned. |
| `frozen/auth-contract-v1.json` | BE + FE | Historical frozen Auth successor and C2 public Bearer/error activation; immutable |
| `frozen/auth-contract-v2.json` | BE + FE | Active frozen Auth security constraints, successor to v1; immutable |
| `schemas/admin.json` / `frozen/admin-contract-v1.json` | BE + FE | ADMIN-CONTRACT-01 M2 FROZEN (`admin-contract-v1-r1`), owner approved the exact revision/semanticDigest on 2026-10-27; additive Auth v2 successor with 10 operations and 14 DTOs. Consumers must cite the frozen revision/digest from the task report; runtime delivery remains BE-owned. |

Auth v2 was approved in [AUTH-CONTRACT-REPAIR-04](../tasks/AUTH-CONTRACT-REPAIR-04.md)
after [AUTH-CONTRACT-01](../tasks/AUTH-CONTRACT-01.md) and
[AUTH-CONTRACT-ACTIVATE-03](../tasks/AUTH-CONTRACT-ACTIVATE-03.md). Its `predecessor.sha256`
pins the exact historical v1 source. The active policy requires `exp` and `iat`, a maximum
900-second lifetime, rejection at `exp + tolerance` (default/max 5 seconds), trusted HTTPS
same-issuer-origin JWKS with 30-second cooldown/5-second timeout, and explicit dev/Supabase
mode separation. The manifest's historical `runtimeImplemented` field is a freeze-time record;
current backend implementation and remaining browser/live-user gates are tracked in
[current-state](../docs/report/current-state.md). No frozen JSON is rewritten for this merge.

No historical multi-party freeze approval record is present. Do not invent one. Existing canonical
sources remain read-only for ordinary implementation tasks. FOUNDATION-02 verified the existing
inventory and boundaries; its description/tooling alignment introduces no fields, endpoints or
endpoint semantic changes. See the [API/data foundation](README.md#audited-baseline)
for the source-backed inventory, representation mapping, compatibility and explicit legacy limits.

CS-CONTRACT-01 establishes the new Control Script V1 contract under explicit human freeze authority,
with local review/validation, not fabricated independent BE/FE/AI signatures. See
[feature semantics/handoffs](../docs/product/control-script-contract.md) and the manifest's status
and exact semantic digests. Five public operations and one stateless capability carry the freeze-time contract-only tag;
the backend MVP has since registered the five operations (the tag is historical metadata). The existing 21 operations and
three capabilities remain implemented baselines; the freeze itself added no runtime.
The one shared extension is ArtifactRef.kind=CONTROL_SCRIPT; old values/payloads are unchanged.
Closed/exhaustive consumers must update before this new Job result kind is activated.

CS-CONTRACT-CANCEL-02 records the later human-approved
[consented cancellation decision and FE handoff](../docs/product/control-script-contract.md#consented-cancellation-amendment).
The immutable Control Script V1 manifest remains the wire predecessor. The following design chronology
predates the wire-only activation recorded below: approval with consent may logically cancel the affected unfinished CONTROL_SCRIPT Job,
and option B observes the original request within its unchanged deadline. Confirmed lost observation
is closed failed without reviving the Job or resubmitting/querying the provider; late evidence keeps
that terminal run failed. Only sanitized private metadata may be retained as that late evidence,
with seven days from BE receipt/recording for naturally observable metadata in this course project.
The2026-10-20 human revision selects direct await and exact lifecycle guards, without a tombstone,
durable result digest/redelivery ingress, callback queue or provider polling. Existing retained
receipt expiry is not extended by repeated internal handling; permanent post-cleanup fingerprint
recognition is not required. Command idempotency/replay remains separate and preserved.
On2026-10-22 the human selected existing JSONB storage for command replay to keep the DB structure
fixed. No new replay table/column/index/migration is authorized or required as the current plan.
Exact private carrier, scoped lookup/locking, saved snapshots, approved no-op/no-Script consent,
restart/concurrency proof remain pending. A subsequent human choice selects seven days separately
for business-command replay. The human then selected option A: remove expired request/result
snapshots but retain minimal scoped API-command identity with the project lifetime; an expired
key is rejected without re-execution. A new key is a new command subject to existing guards,
even for similar content. The logical start is now approved as the first successful command/result
commit, with a fixed seven-day deadline that replay does not extend. The later reviewed DB-recording
time refinement and startup/hourly cleanup are now approved design.409 IDEMPOTENCY_KEY_EXPIRED/retryable=false
is now human-approved policy, still not active wire or runtime. The prior response proposal is
historical; the existing-code alternative was not selected for expiry.
These are REVIEW-only policy choices, not a change to frozen V1 or permission to delete data.
The AI late-metadata anchor is not inherited. See the [JSONB storage decision](../docs/product/control-script-contract.md#command-replay-storage--existing-jsonb-approved-2026-10-22)
and [replay retention decision](../docs/product/control-script-contract.md#seven-day-command-replay-retention--duration-approved-expiry-contract-pending)
with its later [option A decision](../docs/product/control-script-contract.md#expired-command-replay--option-a-approved-exact-mapping-pending),
[fixed deadline](../docs/product/control-script-contract.md#fixed-command-replay-deadline--approved-logical-anchor)
and [approved response](../docs/product/control-script-contract.md#expired-command-response--approved-policy-activation-pending).
The [combined storage/clock/cleanup packet](../tasks/CS-BE-01.md#replay-storage-cleanup-packet-v1)
was human-approved2026-10-23: existing Job sidecar, replayable/expired shape, private DB timestamps
and startup/hourly atomic BE maintenance. Physical deletion can lag while offline/failing/backlogged
and recording time can precede actual commit; both tradeoffs are explicitly accepted. This is
[approved design](../docs/product/control-script-contract.md#replay-storage-and-cleanup--approved-design-not-implemented),
not runtime/DB proof, wire activation or G1/G2. The human subsequently selected
[extending existing confirmation APIs](../docs/product/control-script-contract.md#consent-transport--extend-existing-confirmation-apis-direction-approved),
not a dedicated new endpoint. Exact consent body/header/binding, queued-to-running policy,
historical replay and error/ack mappings remain proposed. The human approved the
[initial same-Job/context start policy](../docs/product/control-script-contract.md#initial-consented-job-start--approved-policy):
queued may progress to the first running execution without another warning; different Job/context
or distinct retry needs refreshed consent. The earlier field/race draft is historical where it
leaves that business choice open. The
[consolidated wire packet](../docs/product/control-script-contract.md#consent-wire-packet-v1)
was subsequently human-approved2026-10-23: optional body/key, consent409/key errors, existing200
DTOs and per-operation post-effect-context replay eligibility. Its earlier PROPOSED label is
historical. See [approval and remaining gates](../docs/product/control-script-contract.md#consolidated-consent-wire-packet--approved-design-activation-pending).
The human selected [D6 option1](../docs/product/control-script-contract.md#d6-option-one-approved):
valid original-input R1 may succeed, stale business Job is FAILED_FINAL/SCRIPT_CONTEXT_STALE/
retryable=false, with no new Script/scenes/version. Consent-CANCELLED, prior publication success
and stable failed-run history remain. Physical AI identity/liveness/IO/time/metadata mapping is
still open; the old D6 proposal is historical for this selected business branch.
V1/machine/generated/runtime remain unchanged; full activation/G1/G2 is not implied.
The current [protocol proposal](../tasks/CS-BE-01.md#jsonb-replay-protocol-v1) uses one private Job
payload sidecar, preserving accepted input and public Job history. Script.jobId identifies save's
original generation carrier; consent already targets a Job before any Script exists. Whole-payload
comparison in the generic Foundation helper is not a safe Script replay seam after metadata grows;
do not change that helper or legacy capabilities under this design-only task. Storage and consent
wire/replay design are selected; real persistence proof and remaining AI mappings are not. No freeze follows.
The written v1 proposal now covers the receipt envelope, structural request comparison, original
generation/consent carriers, lock/transaction order, immutable domain result snapshots and failure
windows. Source/fixture facts establish feasibility to review; they do not prove PostgreSQL replay
behavior. The human has now approved that command-replay/consent design slice; full successor
activation and remaining AI-run mappings stay separate.
The later [AI-run interview selections](../docs/product/control-script-contract.md#ai-run-interview-approved)
record pre-call run identity, metadata-only valid unpublished output, configurable120s future default,
stale-first joint AI errors, proven-unsent/proven-lost-observer closure and separate startup/hourly
late-failed metadata cleanup. Time recording stays; usage/token/cost/quota features are deferred.
Exact private carrier/allowlist, positive-loss proof, clock/NULL/error mapping and successful-
unpublished metadata lifetime remain open. Earlier unresolved policy labels are historical where
these choices supersede them; consent wire and D6/joint precedence are design-selected. No raw late
IO, indefinite late-metadata exception, actual data deletion, wire freeze or runtime delivery follows.
Ordinary cancelJob RUNNING rejection, Profile/Angle behavior, public/internal schemas and generated
types are unchanged. Existing contracts CLI guards V1/wire integrity; it does not validate or activate
this new review-only policy manifest. Its scope/lineage/preservation evidence belongs to the new task.

The subsequent [physical AI-run packet](../tasks/CS-BE-01.md#ai-run-physical-packet-v1) is
PROPOSED: exact config/Job-head mapping, source-bound claim/digest/lock/CAS/clock/cleanup choices
and16 planned proof cases. It is not selected codec or runtime. The human subsequently approved
PB-01 durable admission as the cancellation/deadline boundary, including post-admission original
call despite later cancellation and pre-call time within120s; physical clock mapping stays proposed. PB-02 explicitly lacks current positive cross-restart observer-
loss proof. Full recovery readiness, source activation and G1/G2 are not inferred from the packet.

The later [observed DB-failure policy](../docs/product/control-script-contract.md#ai-db-failure-abandonment-approved)
allows the exact original execution to abandon publication on its own required persistence fault,
without proving worker death. After reconnect preserve any already committed success; only an
eligible still-running exact run becomes failed. No blanket pool/restart closure, parent CANCELLED
mutation or automatic AI resend. Noncancelled Job retry/error mapping and unobserved restart
recovery remain pending. Historical packet review does not approve this new delta; no activation.

Human subsequently chose [manual retry after DB failure](../docs/product/control-script-contract.md#db-failure-manual-retry-approved):
eligible current noncancelled Job FAILED_RETRYABLE within its existing budget, explicit user retry
keeps Job/input, creates another run on next claim and never promotes failed R1. Exhausted budget
is final; terminal/CANCELLED/stale rules remain. Exact error mapping and unobserved restart policy
are not selected. The next intentional-abandonment proposal requires exclusive worker authority
and old-writer fencing; no automatic restart/pool-error closure or source activation is implied.

The human then approved [intentional restart abandonment](../docs/product/control-script-contract.md#restart-abandonment-approved),
including loss of uncommitted old results after exclusive recovery authority transfers. Committed
success/terminal/newer-run/CANCELLED guards remain, noncancelled Job uses explicit manual retry,
no automatic provider request. Physical observer-death proof is superseded for this scoped path;
exclusive decision authority and stale-writer fencing still need implementation/proof. The new
[transactional revocation v2 proposal](../tasks/CS-BE-01.md#restart-ownership-packet-v2) uses finite
boot inventory and short exact execution transactions, no global session lease or schema change.
It remains a proposal pending independent review/approval/activation; no G1/G2 is inferred.

The [final acceptance packet](../tasks/CS-BE-01.md#g1-acceptance-packet-20261024) remains a physical/test
candidate with122 source groups and four proposed feature-test files. The2026-10-24 human selection
activates its exact three-operation/two-component wire delta only. contracts CLI now requires the
externally pinned FROZEN cancellation registration, preserves Auth/V1 and all other pins, and refuses
REVIEW/unknown manifests. Wire activation and generated types are delivered; private mappings and
feature G1 remain unapproved. Historical in-memory witnesses are not the active source oracle.

## Lifecycle and mutation policy

Custom AI connections (`AIC-CONTRACT-01`, revision `ai-connections-v1-r1`) are **FROZEN**, and their eleven operations are **delivered** under [AIC-CONTRACT-03](../tasks/AIC-CONTRACT-03.md). The validator reconstructs the original approved planned bundle in memory and checks its unchanged semantic digest; only delivery markers/operation digests changed. [Public OpenAPI](openapi/public.json) and [ai-connections-v1](schemas/ai-connections-v1.json) cover immutable Base URL/key/protocol versions, explicit model catalog/testing, saved selections and project bindings for Product Profile/Creative Angle/Control Script. AIC-CONTRACT-02 records explicit nine-table design approval. AIC-INTEGRATION-01 records owned PostgreSQL/HTTP/browser evidence, with fake upstreams; existing four-provider APIs remain unchanged. Model discovery is not inference entitlement and smoke success is not capability compatibility. Deployment requires forward migration0009, the existing valid credential master key and `RECUT_MANAGED_AI_ENABLED=true`; shared-dev activation and live-provider reliability are separate, unperformed gates.

**DRAFT → REVIEW → FROZEN → SUPERSEDED** describes approval of a contract revision. Delivery and runtime activation have separate gates.

- **DRAFT** is a candidate that can support explicitly authorized, isolated and reversible FE, BE or AI implementation once versioned.
- **REVIEW** evaluates the candidate's semantics, security, compatibility and verification with the affected owners. Isolated implementation may continue during review.
- **FROZEN** records an approved immutable revision. Keep the exact revision, scope, affected consumers, approvers and evidence in the PR or existing freeze record. Reuse valid approval for the same revision and scope.
- **SUPERSEDED** preserves the earlier approved revision, evidence and compatibility policy alongside its approved successor.

Pin isolated work to the exact Git revision of the candidate's canonical sources and generated artifacts. Identify any dependent local diff and record the pin in chat or the PR. Validate the schemas, generated output, boundaries, security and affected behavior. If the candidate changes, reconcile the affected implementation, regenerate as needed and rerun the affected checks. Material changes require fresh review of the impacted scope.

A planned registration may enter a shared branch through its applicable review while remaining contract-only. Before integrating implementation that depends on new active wire behavior, obtain affected-owner approval for the exact revision and meet its compatibility and freeze requirements. Review only affected owners. Preserve frozen definitions and approval pins. Required fields, closed response enums or unions, type changes and authentication can break consumers, including apparently additive changes. Prepare a proposed successor on an isolated branch and use the approved successor process for active promotion. A feature flag cannot make an incompatible active contract compatible.

Keep active contracts, shared runtime behavior and production resources protected during isolated work. Require independent execution authority for production admission, workers, paid inference, storage and migration deployment. Local checks and CI establish technical evidence. Affected-owner approval comes from the trusted review process.

The live foundation compatibility check pins the approved root and existing definitions semantically. A registered new definition can be added without rewriting old whole-file digests. Inventory, schema compilation, operation/security pins and generated drift checks remain active. The Admin schema and other frozen sources keep their existing successor rules.

Workflow: versioned candidate → authorized isolated implementation → executable verification →
affected-owner review and immutable approval where required → controlled integration → separate runtime
activation. Regenerate affected types from canonical sources. Dataset/research IO and DB design still need
their own approved scope.

### Delivery registry and operation lifecycle: planned → delivered

Use one delivery registry entry for additive contracts (public operations, foundation `$defs`, and public/internal OpenAPI components). The entry pins the wire proposal and records route delivery (`{ taskId, status: "planned" | "delivered", operations, definitions, components }`). `taskId` is a stable identifier and requires no task file. A planned entry on a branch communicates draft delivery status. It supplies neither owner review nor runtime activation authority:
1. **Planned (`status: "planned"`, contract-only)**: A CONTRACT task adds the definitions/components/operations, marks each planned public operation with `x-recut-delivery: { taskId, status: "contract-only" }`, and records an entry in `contracts/delivery-registry.json` with `status: "planned"` and `contractDigest` hashes (operation digests include `x-recut-delivery`). `validateControlScriptFreeze` and `publicOperationInventory` extend expected inventories by the registered names, verify digests, reject collisions/duplicates, and count planned operations as `contractOnly` without requiring a backend route.
2. **Delivered (`status: "delivered"`, implemented)**: In a reviewed CONTRACT change upon backend delivery, the `x-recut-delivery` marker is removed from `openapi/public.json`, the registry entry's `status` is flipped from `"planned"` to `"delivered"` (entry is retained, never deleted), and the operation digest is updated to the marker-free operation. The operation counts as `implemented` and requires a registered route in `server/src/fastify-app.ts` or a module `routes.ts`.

An isolated implementation or test route can coexist with a planned entry. Route coverage verifies
registered and required paths, including planned paths when present. Coverage does not prove
route reachability, review, delivery or production authorization. Keep candidate behavior isolated
and fail closed at the runtime boundary until it is authorized.

Standalone schema files (`product-media-v1.json`, `generation-context-v1.json`) are validated independently alongside `foundation.json` and are referenced directly by OpenAPI components (`../schemas/product-media-v1.json#/$defs/<Name>`). Because `delivery-registry.json`'s `definitions` field binds only `foundation.json` `$defs`, additive contracts introducing standalone schemas leave `definitions: {}` empty in their registry entries and register their component projections under `components.public`.

Under `CONTRACT-PRODUCT-MEDIA-01`, seven public operations are registered as planned (`status: "planned"`): `getProductCommercial`, `putProductCommercial`, `listProductMedia`, `uploadProductMedia`, `getProductMediaContent`, `putProductMediaRole`, and `deleteProductMedia`. These declare commercial pricing and product image media wire contracts contract-first, pending later backend delivery.

Under `CONTRACT-GENCTX-EXPORT-01`, the read-only `getGenerationContext` operation is registered as planned with the standalone `generation-context-export-v1.json` schema (it references `generation-context-v1.json` by file). `contractReady` in its report means semantically valid, never that asset bytes were verified.

Under `CONTRACT-ASSET-CONTENT-01`, the read-only `getAssetContent` operation (`GET /api/v1/assets/{assetId}/content`) is registered as planned with no new schema: it resolves a `GenerationContextV1` backend-asset reference to the owner's original image bytes and documents the `X-Content-SHA256` header (equal to the context `sha256`), `404 NOT_FOUND` for every unavailable case and `500 ASSET_INTEGRITY_FAILED` when stored bytes no longer match. `CONTRACT-ASSET-CONTENT-02` marks it delivered once `BE-ASSET-CONTENT-01` serves the route.

Under `AIK-CONTRACT-01`, four admin operations are registered (`listAdminAiProviders`, `putAdminAiProviderKey`, `deleteAdminAiProviderKey`, and `testAdminAiProviderKey`), backed by the standalone `schemas/ai-provider-keys-v1.json` schema (`AiProviderKeysV1`); `AIK-CONTRACT-03` marks them `delivered` (`status: "delivered"`) once `AIK-BE-03` serves the routes. No response ever contains a full API key (only `last4` is exposed, and `apiKey` is `writeOnly: true` on inputs). `AI_PROVIDER_NOT_CONFIGURED` is also registered as a Job failure `Error.code` when an AI job starts without an active key.

Under `DG-CONTRACT-01`, 15 Design Generation public operations are registered as delivered. The [delivery manifest](candidates/design-generation-v1-r1.json) binds the public registration, standalone schemas, [private AI capability OpenAPI](openapi/design-generation-ai-v1.json), [private Worker OpenAPI](openapi/design-generation-worker-v1.json), and positive and negative fixtures. The private documents generate DTOs through the same contract tooling and leave the frozen internal Video source intact. Candidate validation checks fixture shape and compiler-to-Worker digest correlation. Affected-owner review, freeze and runtime activation remain separate.

## Existing registry and workflow

- `openapi/public.json`: FE ↔ BE HTTP API, OpenAPI 3.1.
- `openapi/internal-ai.json`: BE ↔ AI capability IO; in-process transport, not HTTP routes.
- `schemas/foundation.json`: shared JSON Schema definitions; runtime Ajv validation.
- `generated/`: generated TypeScript types, never a competing source.

```text
npm run contracts:validate
npm run contracts:generate
npm run contracts:check
```

Requirement → schema/spec → validation → generated types → BE → AI if affected →
FE → tests → documentation. Removing/renaming fields, changing meaning, making inputs
required or changing lifecycle semantics requires an explicit compatibility/version plan.
Do not update snapshots to hide unexplained drift.

### Control Video v1 — registered for review

[Public OpenAPI](openapi/public.json) and the [delivery registry](delivery-registry.json) register
contract-only POST /api/v1/projects/{projectId}/control-videos/generate and
GET /api/v1/control-video-jobs/{jobId} under CONTRACT-VIDEO-GENERATION-REGISTER-01.
Both require Bearer authentication and owner-scoped lookup. Unauthenticated requests receive
401 UNAUTHORIZED. Missing and non-owned resources receive the same 404 NOT_FOUND.

The POST requires an Idempotency-Key of 1–128 ASCII letters, digits, underscores or hyphens.
The five closed-body inputs come from one GET /api/v1/projects/{projectId}/generation-context
response with report.contractReady = true and exactly one required hero with a backend-asset reference.

| Request field | Authoritative response field |
|---|---|
| scriptId | context.approvedScript.id |
| scriptRevision | context.approvedScript.revision |
| contextDigest | context.approvedScript.context.contextDigest |
| heroAssetId | Required hero in context.assets → reference.assetId |
| heroSha256 | Same required hero → sha256 |

The Backend verifies source ownership and all five values independently. First acceptance and
equivalent replay return 202 with {jobId, statusUrl}. The Location header and statusUrl must
equal /api/v1/control-video-jobs/{jobId} for the returned ID. Schema checks constrain URL shape.
The Backend establishes ID equality. A replay by a still-authorized owner recovers the original
logical Job even after supersession, disabled admission or revocation, without granting fresh
execution authority. Scope a key by owner, operation and project. Reuse with a different payload
returns 409 IDEMPOTENCY_CONFLICT. A queued or running Video Job or unresolved hold returns
409 VIDEO_GENERATION_ACTIVE for new work. Owned stale or revoked sources return the documented
409 codes. Disabled admission returns 503 VIDEO_GENERATION_DISABLED for otherwise valid new work.

The status body contains Job and project IDs, immutable source identity including Script version
and revision, existing JobState, attempt number, timestamps and reconciliation. Only RUNNING can
report PENDING. FAILED_FINAL may report REQUIRED and still occupy the admission slot. Cancellation,
timeout and Job failure cannot clear unknown remote execution. Failed states require a safe error
with empty details. Only SUCCEEDED requires and permits the closed MP4 result with assetId,
mediaType, sha256, positive sizeBytes and positive durationMs.

**Phase 1B implementation boundary.** Reuse Backend Jobs. Atomically resolve and pin the approved
snapshot, enforce replay and project admission, and persist the logical Job. Draft edits or a
newer approved creative leave the accepted snapshot intact. Explicit approval revocation,
ownership loss or invalid asset integrity must prevent unauthorized acceptance, dispatch or
publication as applicable. Persist attempt identity and dispatch fencing before submission.
Require authorized, evidence-backed reconciliation before releasing an unknown outcome hold or
redispatching. Logical Job idempotency does not guarantee exactly-once worker execution. On
success, verify ownership, byte integrity and durable storage, fence publication against the
current authorization and attempt, and retain private links to the source, GenerationSpec,
technical handoff and authorizing attempt. A valid technical handoff confers no execution
authority. Raw video delivery and the image content route remain separate.

**Admin successor and activation order.** The registry digest-binds three review-only components
in public OpenAPI. AdminVideoJobRowReview extends AdminJobRow.jobType. AdminVideoOverviewReview
extends AdminOverview.jobs.byType[].jobType. AdminVideoJobsTypeFilterReview extends the
listAdminJobs type query enum. Each adds CONTROL_VIDEO_GENERATION and retains every old value.
Frozen Admin v1, the live route references and the live query enum remain in force. The pending
successor requires affected-owner approval, including review of generated clients with closed
or exhaustive enums. Activate the approved Admin wire and update parseJobListQuery and Admin
response validation before admitting any real Video Job. Neither the draft Admin types nor the
planned Video registry entries activate routes or Jobs.

### Admin P0 FROZEN — ADMIN-CONTRACT-01

[Admin manifest](frozen/admin-contract-v1.json) is **FROZEN** at `admin-contract-v1-r1`, sourced from
[ADMIN-PLAN-01](../tasks/ADMIN-PLAN-01.md). It adds `GET /api/v1/me` and nine `/api/v1/admin/*`
operations without changing the 26 existing operation digests or any historical frozen source.
DTOs live in [admin.json](schemas/admin.json), are mapped through public OpenAPI `$ref`s and are
validated by the existing `validateContract` boundary, with no coercion or field stripping.

Role is read from the database on each request, never from JWT role claims. NULL role means
`marketer`; NULL status means `active`. The single active-admin predicate is
`role = 'admin' AND coalesce(status, 'active') = 'active'`. Admin operations require that predicate;
disabled actors receive 401, other non-admin actors 403. Writes take the common transaction
advisory lock before user row locks and re-read the actor inside the transaction: disabled is 401,
demoted is 403. No self-disable/own-role change, unchanged assignment or private project content
access is introduced. `LAST_ADMIN_PROTECTED` is the D13 defensive use-case invariant.

Owner clarification/addition after the spec, 2026-10-27: measurement groups
`waitMs`/`runMs`/`latencyMs` are wholly nullable; when present, `p50`/`p95` are numbers >= 0 and
`sampleCount` is an integer >= 1, all required and non-null. User sorting accepts
`createdAt_desc` (default), `createdAt_asc`, `email_asc`, `lastActivityAt_desc`, always with `id`
as a secondary criterion and NULL last activity last; other sort values return 422.

Inventory is **21 implemented + 5 contractOnly + 10 adminPlanned = 36**. Only exact manifest-bound
admin operations are exempt from the literal count in `fastify-app.ts`; they have no
`x-recut-delivery` annotation. Runtime delivery is enforced by the BE-owned
`tests/admin-route-delivery.test.ts`: ADMIN-BE-01 creates it, each delivering task records its
operations, and ADMIN-BE-10 makes all ten mandatory with `COMPLETE = true`. This CONTRACT task
neither creates that test nor claims route delivery. `tests/backend-swagger.test.ts` still expects
26 operations until ADMIN-BE-01 updates that BE-owned assertion.

The owner approved the exact revision and semantic digest on 2026-10-27:
`1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d`.
The manifest's authority text preserves its M1 history; its `approval` records the later M2 decision.
REVIEW forbids `approval`; FROZEN requires matching external lifecycle pin and
`approval { revision, semanticDigest, approvedAt }`. The semantic digest covers the manifest
excluding only `status`, `approval`, `semanticDigest`; whole-schema, operation, definition and component digests
bind the source. Consumers of active Admin v1 cite this frozen revision/digest. Isolated successor work pins its candidate under the lifecycle above.

Validation combines OpenAPI structure/ref checks with eager Ajv compilation of every shared definition
and OpenAPI component/inline schema root. Generation remains derived; check compares normalized-newline
output. Governance regressions cover invalid unused schemas, stale output, route registration/auth,
same-name FE DTO duplication and inward domain imports; they do not prove full semantic compatibility.
Control Script freeze validation also checks immutable/baseline definition and operation digests,
with positive/negative fixtures and explicit delivery inventory. Route coverage never permits an old
operation to become a contract-only exception. Semantic/application invariants are enforced by the backend module and its tests.

The Product/Profile surface owns Product create/read/update, durable Profile generation,
project-scoped recovery state, immutable Profile reads, confirmation, and Job observation/retry.
Provider internals and database representation remain private.

Creative Setup owns read/save/confirm version state. Creative Angle owns project state,
async generate and ONE confirm; shared Job read/retry/cancel handles both Product Profile and
Creative Angle. Internal `creative-angle-generation` input snapshots confirmed Profile/Setup;
closed output requires exactly three explained candidates, grounding and simulation provenance.
The angle-set artifact reference uses the first persisted candidate identity plus batch version;
positions do not represent quality ranks.

See [API conventions](README.md#api-conventions) for endpoints, async jobs,
errors, DTO mapping, security and limits. Generated types are compile-time support,
not a replacement for server-side validation.

<a id="sources"></a>

## Sources

Purpose: own the public FE↔BE API and internal BE↔AI capability descriptions.

- `public.json` is the source for browser-visible resources; it must not expose database rows, provider payloads, prompts, or secrets.
- `internal-ai.json` describes structured capability IO and is not a deployed public route.
- Both depend on `../schemas/foundation.json`; generated TypeScript lives in `../generated/` and must never be hand-edited.
- Allowed direction: requirements/domain semantics → OpenAPI/JSON Schema → generated types → BE/AI/FE.
- Validate, generate, and drift-check with `npm run contracts:validate`, `npm run contracts:generate`, and `npm run contracts:check`.

Forbidden: code-first shadow DTOs, persistence fields in public responses, or relaxing schemas to hide invalid implementation output.

The [API/data foundation](README.md#audited-baseline) records the actual
21 public operations, three internal capabilities, consumer tracing and compatibility/legacy limits.
It is boundary guidance, not a second executable schema or historical freeze approval.

CS-CONTRACT-01 adds five Control Script public operations and one internal capability, marked
`x-recut-delivery.status=contract-only`: freeze-time metadata pinned by digest. The backend MVP has since registered
these operations, so the tag no longer means undeployed; it stays until a separate CONTRACT task retires it.
The [manifest](frozen/control-script-v1.json) pins semantic revisions; the
[feature SOT](../docs/product/control-script-contract.md) defines edits/versioning/stale context.
Generated types do not activate routes/providers. Preserve all 21 implemented route/auth checks;
only the five digest-bound new operations may be absent during independent implementation.

<a id="runtime-validation"></a>

## Runtime validation

Purpose: own JSON Schema definitions shared by public transport and internal AI boundaries.

- Ajv validation in `../runtime.ts` is authoritative at runtime; generated TypeScript is compile-time support only.
- Product Intelligence output is untrusted until it passes schema validation and backend evidence/business checks.
- This folder does not own persistence, job transitions, provider execution, or UI view models.
- Keep schemas provider-neutral and reject unknown properties at controlled boundaries.
- Tests must cover valid fixtures and malformed/unsupported output.

Forbidden: provider SDK objects, API keys, raw prompts, or database-specific columns in public definitions.

`contracts:validate` eagerly compiles all shared definitions and OpenAPI schema roots; runtime
validation still checks payloads at the existing boundaries. See the
[API/data foundation](README.md#audited-baseline) for representation mapping,
optional/null rules and the limits of mechanical validation.

Control Script V1 definitions share this existing foundation (no new runtime loader). Closed script,
scene, command and approved snapshot shapes are distinct from application invariants: ordering,
millisecond precision, full duration, evidence, safety, context and optimistic revision checks belong
to future BE/AI implementations. Decimal seconds deliberately avoid floating-point `multipleOf`.
See [semantics](../docs/product/control-script-contract.md),
[fixtures](fixtures/control-script-v1.json) and [freeze manifest](frozen/control-script-v1.json).

<a id="api-conventions"></a>

## API conventions

### 1. Purpose

Keep FE, BE and AI compatible without merging transport, domain, persistence and UI.
This contract includes the production-shaped Product Information to Product Profile vertical slice;
Creative Setup is integrated and Creative Angle backend operations exist; the currently routed Angle UI is demo-local. Five Control Script operations are frozen in the public specification and implemented by the backend MVP (frozen wire v1.2); the frontend editor and later runtime stages are pending.

### 2. Source of Truth

[Public OpenAPI](openapi/public.json) and
[internal capability OpenAPI](openapi/internal-ai.json) reference
[shared JSON Schema](schemas/foundation.json). OpenAPI 3.1 JSON is
used instead of YAML to share tooling without a second authoring format.
Generated TypeScript and examples are derived, never authoritative.

The [API/data foundation](README.md#audited-baseline) owns the audited complete
inventory, representation boundaries and detailed compatibility guidance. This guide owns the
engineering workflow, not a second schema. See its explicit legacy limits before inferring runtime guarantees.

### 3. FE ↔ BE Contract

FE uses only the public API through `src/api/client.ts`. API-backed Product/Profile routes use
TanStack Query; the legacy demo remains separate. Supported operations include:

| Method | Path | Result |
|---|---|---|
| GET | /api/v1/health | Both Auth modes, no authentication |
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

Bearer identity verification protects all except health. Explicit development mode uses a local
token; Supabase mode verifies a trusted JWT/JWKS without accepting that token. Cross-owner lookup
returns 404. Google sign-in, browser sessions and live issuer behavior are separate integration gates.

### 4. BE ↔ AI Contract

The internal specification describes `product-intelligence` and `variant-planning`
capabilities. `x-transport: in-process` means these are callable modules, not deployed
HTTP endpoints. Backend validates structured output before business checks/persistence.
AI never imports business repositories, receives credentials from FE or chooses job state.

The `creative-angle-generation` capability receives confirmed Profile facts and Setup snapshot;
closed structured output requires exactly three candidates with distinct types, explanations,
grounding and provenance. Current provider is controlled deterministic/offline reasoning, not a
real LLM. No predicted CTR/ROAS or proof invention. A real angle adapter requires an evaluated
safety policy; no live angle provider is claimed.

### 5. Resource Naming

Plural business resources, explicit commands, stable IDs and `/api/v1`.
No database-table endpoints. Do not add speculative script, export or experiment routes.

### 6. Request / Response Rules

JSON only for body-bearing operations; maximum 64 KiB. Controlled schemas reject unknown properties;
the legacy compatibility wrapper has incomplete validation, recorded in the foundation. IDs are
bounded ASCII strings (not UUID-format schemas); timestamps are UTC ISO date-time strings.
AI input uses seconds explicitly. Output is validated too. 202 means accepted, not complete.
Request IDs accompany responses; private provider errors are not returned.

### 7. DTO Rules

Import public/internal generated types at the correct boundary. Private records retain
owner IDs and storage layout. Domain objects enforce meaning, not just schema shape.
Existing FE fixture types are not API DTOs; do not replace them by similar names.

### 8. Mapper Rules

`server/src/modules/product/mappers.ts` and repository adapters translate DB names/version snapshots
to explicit public fields, dates to ISO strings and remove ownership internals.
`src/api/product-profile.ts` derives view labels; placeholder price/reviews and local preview are
presentation defaults, not observed Product facts. See the foundation mapping table and lossy Setup view limits.
Internal AI results are validated then mapped to records by the workflow.
Do not introduce a mapper for unchanged passthrough fields.

### 9. Error Contract

HTTP application errors require `{ code, message, details, requestId }`, with optional `retryable`
and a non-2xx transport status (no body status field). Safe HTTP details are `{}`.
400 invalid JSON/key, 401 authentication, 404 unknown/unowned resource, 409 state or
idempotency conflict, 413 size, 415 media type, 422 input/domain validation, 500 internal.
Job failures use this same shape inside a snapshot that can arrive through HTTP 200. Never use
HTTP 200 success:false for transport failure. See the foundation for actual code/owner/retryability mapping.

### 10. Async Job Contract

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

### 11. Idempotency

Creation requires Idempotency-Key (1–128 ASCII letters, digits, underscores or hyphens). Scope is owner + command + project
where relevant for commands that declare the header. Canonical JSON payload digest detects changed input under the same key
(409); identical input returns the original ID after restart. Idempotency records persist in
PostgreSQL and currently have no automated retention cleanup. Retry/cancel address the existing job directly.
A new intentional profile version needs a new key. Job retry retains identity; the Profile worker
loads current Product input, not an immutable acceptance snapshot. Not every PUT/POST or frontend
multi-request submission is atomically idempotent; use the operation-specific foundation inventory.
Pure variant acceptance deduplicates by source job; durable variant storage is not yet wired.

### 12. Asset / Upload Contract

No upload, URL scraper, signed URL or storage provider is exposed. Optional HTTPS sourceUrl
is metadata only and is never fetched. Local mock assets remain under public/.
A future ingestion contract needs size/MIME limits, ownership, SSRF protections, licensing,
malware policy, storage retention and async media processing before implementation.

### 13. Versioning

API v1/spec 0.1.0 is a foundation contract. Each completed profile gets a new ID/version;
old versions remain addressable. Provenance records simulation, provider, model/prompt/
configuration versions, input digest and timestamp.
Same intervention/control → new VariantVersion in the same Experiment.
Different intervention/control → new Experiment. Approved script references are immutable.
Backend parameter rules are tested; rendered-video preservation is not proven by them.

### 14. Type / Client Generation

`npm run contracts:generate` emits public/internal types with openapi-typescript.
`contracts:check` regenerates in memory and compares checked-in output.
The small FE fetch client derives path, body and result types from generated public paths.
It is not a second schema system; runtime validation remains on the backend.

### 15. Breaking Change Policy

Requirement/architecture → schema/spec → validate → generate → BE → AI → FE → tests → docs.
Explicitly review removed/renamed fields, required inputs, enum/lifecycle changes and
semantic changes. Keep an adapter or plan coordinated version migration. Never weaken a
contract just to compile existing code. Review approved artifacts/data migration separately.

### 16. Validation

`npm run contracts:validate`, `npm run contracts:check`, `npm run typecheck`,
`npm run test`, `npm run ai:check`, `npm run boundaries:check`.
Tests cover actual HTTP, structured failure, authorization, durable replay/recovery,
profile versioning and controlled-plan locking/lineage. Static boundary checks assist
review; they do not prove the absence of arbitrary dynamically constructed dependencies.

### 17. Control Script V1 contract-only extension

Status: this section records the freeze. The backend MVP has since registered the five operations under
[MVP wire v1.2](frozen/control-script-mvp-v1.2.json); "contract-only" below means the freeze-time delivery tag.

[Control Script semantics](../docs/product/control-script-contract.md) and its
[freeze manifest](frozen/control-script-v1.json) define five additive public operations
and one in-process capability. Existing operations and Profile/Setup/Angle fields retain their meaning.
Generate/save require Idempotency-Key; confirmation uses expectedRevision; draft edits and approved
copy-on-write are explicit. Reuse Job read/retry/cancel, Error/Provenance and authoritative upstream
snapshots. ArtifactRef.kind gains CONTROL_SCRIPT only for future Script jobs; clients with closed/
exhaustive discriminators must update before runtime activation. No Script runtime/provider/DB change.
Schema validation does not establish timing/evidence/ownership/stale-context application correctness.

<a id="audited-baseline"></a>

## Audited baseline

> **SOT:** Audited API inventory, representation boundaries and contract compatibility guidance.
> **Does not own:** Executable wire shapes, contract lifecycle, DB design or feature semantics.
> **Depends on:** [agent contract](../AGENTS.md), [application architecture](../docs/architecture/app-architecture.md),
> [contract registry](README.md) and [API workflow conventions](README.md#api-conventions).
> **Evidence:** FOUNDATION-02, 2026-10-03; initial HEAD `5c314e297b30f2fef2756e8d60e1d411617bb205`,
> with the reviewed initial dirty manifest. VERIFIED below means source/schema/test evidence, not
> a newly exercised production deployment or live provider. LEGACY and TODO VERIFY are explicit limits.

### Principles

CS-CONTRACT-01 extends the protected baseline with a
[Control Script V1 contract](../docs/product/control-script-contract.md), not runtime implementation:
26 public operations = 21 implemented + five digest-bound contract-only at freeze (all 26 are registered since the backend MVP); four internal capabilities =
three established + one contract-only; 49 shared definitions = 36 baseline + 13 new. The original
inventory/traces below remain implementation evidence. The
[freeze manifest](frozen/control-script-v1.json) pins old/new semantic digests.
ArtifactRef gains CONTROL_SCRIPT without changing old payloads; closed clients require a coordinated
consumer update before NEW Script jobs activate. No existing Profile/Angle Job semantics are revised.

- Beauty/Skincare short-form Generation is the supported business scope; the Optimizer/demo stays separate.
- Public HTTP, application commands, domain entities, persistence rows, internal AI IO and UI views
  are different representations, even where fields currently coincide.
- Machine sources define wire shape; feature semantics define meaning. Generated types, examples,
  database columns and current-state cannot reverse that authority.
- Validate untrusted inputs and outputs, map private fields explicitly, preserve artifact identity,
  lineage and honest simulation provenance. No performance prediction or causal truth is invented.
- Contract source edits require explicit contract scope. Keep compile fixes within the defined wire.

### Authority Model

The repository-wide precedence is defined only in [AGENTS](../AGENTS.md). The
[registry](README.md) owns DRAFT → REVIEW → FROZEN → SUPERSEDED and affected-owner
review. Existing sources are **established protected baselines**; no historical multi-party freeze
record was found, so this audit does not fabricate one. FOUNDATION-02 changes description/tooling,
not contract meaning or historical approval.

| Kind | Authority / path | Ownership | Consumers / classification |
|---|---|---|---|
| Public transport | [public.json](openapi/public.json) | Shared BE/FE contract reviewers | SOURCE; HTTP method/path/body/status/security |
| Internal capability IO | [internal-ai.json](openapi/internal-ai.json) | Shared BE/AI contract reviewers | SOURCE; in-process structured capabilities |
| Shared shapes | [foundation.json](schemas/foundation.json) | Affected public/internal reviewers | SOURCE; 36 JSON Schema definitions |
| Runtime schema gate | [runtime.ts](runtime.ts) | Shared boundary tooling | RUNTIME_VALIDATION; Ajv2020 + formats |
| Public types | [public.ts](generated/public.ts) | Derived by generator | GENERATED; not an executable client or another SOT |
| Internal types | [internal-ai.ts](generated/internal-ai.ts) | Derived by generator | GENERATED |
| Lifecycle / conventions | Registry and engineering API guide | Governance / shared engineering | DOCUMENTATION; links to machine sources |
| DB persistence | [database guide](../database/README.md) and Drizzle/migrations | BE / approved DB design | Separate storage authority, not public DTOs |
| Research / dataset IO | No dataset contract established by this task | Separate approved research scope | Not inferred from public or AI DTOs |

### Public API Inventory

VERIFIED: **21 operations** in [fastify-app.ts](../server/src/fastify-app.ts), matching public
OpenAPI; [main.ts](../server/src/main.ts) supplies Profile, Setup and Angle services. Setup/Angle
registration is conditional in the app builder, but enabled by the normal composition.
Framework-generated HEAD behavior is not a separate contracted business operation.

Common facts for every row:

- Explicit dev-token or Supabase JWT authentication and owned-resource lookup, except
  unauthenticated health. Cross-owner access is 404. Browser login/session management is not a
  backend endpoint or verified live integration.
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

#### Operation tracing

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

### Contract Layers

| Representation | Responsibility | Allowed direction |
|---|---|---|
| Public request / response DTO | Stable browser wire boundary; generated from public schemas | HTTP adapter ↔ application mapping |
| Application command / result | Use-case inputs, orchestration, ownership and transitions | Application → domain / repository port |
| Domain entity / value object | Invariants, identity, lifecycle and business meaning | Inward; no generated transport or infrastructure dependency |
| DB row / JSONB snapshot | Storage layout, transactions, constraints and private records | Repository adapter → port/domain mapping |
| Internal AI input / output | Stateless capability snapshots and untrusted structured result | BE adapter ↔ AI capability; no application DB writes |
| FE form / workspace view | Editable input, labels, local media and display defaults | Generated DTO → explicit UI view; not a public schema source |

Target placement follows [code organization](../docs/architecture/app-architecture.md#placement-and-imports) and scoped READMEs.
Existing generated DTO imports in application/repository-port snapshots are **LEGACY_PLACEMENT**,
not permission to build a new transport-dependent domain. Migrate only in approved material work;
do not mass-move stable modules to make this audit look pure.

### Mapping Rules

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

See [product mappers](../server/src/modules/product/mappers.ts),
[Profile repository](../server/src/shared/persistence/postgresProductProfileRepository.ts),
[Setup repository](../server/src/shared/persistence/postgresCreativeSetupRepository.ts),
[Angle repository](../server/src/shared/persistence/postgresCreativeAngleRepository.ts) and
[FE profile adapter](../src/api/product-profile.ts). Types with similar names are not proof of
identical semantics; the frontend-local `Project` is a demo/view model, not public `Project`.

### API Conventions

Existing conventions remain in the [engineering guide](README.md#api-conventions).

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

### Error Contract

Shared `Error` requires `code`, `message`, `details`, `requestId`; optional `retryable`.
HTTP status is **not** an Error body field. `code` is a nonempty string, not a frozen enum.
[AppError](../server/src/shared/errors.ts), Fastify error mapping and response validation are
the implementation boundaries; safe HTTP details are `{}`, while internal details may be logged.

| Actual HTTP status | Current code(s) | Owner / meaning |
|---|---|---|
| 400 | INVALID_JSON, IDEMPOTENCY_KEY_REQUIRED | Transport parser / required key |
| 401 | UNAUTHORIZED | Invalid/expired Bearer token or disabled account |
| 403 | FORBIDDEN | Admin P0 FROZEN: caller is not an active admin, including actor demotion after the transaction lock |
| 404 | NOT_FOUND | Owned-resource absence (also cross-owner) |
| 409 | IDENTITY_COLLISION | Verified new subject conflicts with another user's email |
| 409 | SELF_MODIFICATION_FORBIDDEN | Admin P0 FROZEN: self-disable or own-role change |
| 409 | LAST_ADMIN_PROTECTED | Admin P0 FROZEN: defensive active-admin invariant (D13) |
| 409 | ROLE_UNCHANGED / STATUS_UNCHANGED | Admin P0 FROZEN: requested normalized value is unchanged |
| 503 | SERVICE_UNAVAILABLE | Trusted JWKS/provider temporarily unavailable |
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

Frontend [client](../src/api/client.ts) reads text once, then parses JSON defensively; empty,
truncated/non-JSON and network/timeout/abort failures become normalized transport errors.
[localized mapper](../src/api/errors.ts) uses stable codes/context and a safe fallback, not raw
technical messages. PublicApiError carries transport status outside the public Error DTO.
No valid response is manufactured from malformed JSON.

Fastify logs warn for 401/409/413/415/422 and error for 5xx; 400/404 have no explicit error-level
entry in that handler. Job support IDs can be `job_<id>`, not necessarily the originating HTTP
request ID. No universal log correlation across HTTP retries/provider runs is claimed.

### Async Job Contract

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

### Versioning Policy

- Current URL major is v1; OpenAPI is 3.1.0 and spec info.version is 0.1.0.
  These are not profile/setup versions, angle batch numbers or provenance model/prompt versions.
- Record the candidate revision and affected consumers as described in the [contract lifecycle](#lifecycle-and-mutation-policy).
  Preserve compatibility evidence and approvals with the reviewed revision. Semantic-version automation and a deprecation service are unavailable.
- Each immutable approved artifact keeps identity/version/context/provenance. Public representation
  evolution does not rewrite accepted DB history or approved artifact references.
- Breaking evolution needs affected-owner review, coordinated migration/adapter or a new major
  boundary as approved. No v2 route or new lifecycle is authorized here.

### Compatibility Policy

Compatibility requires both wire shape and meaning. Treat removed/renamed fields/operations,
new required input, tighter validation, type/nullability changes, altered auth/ownership/status/
error semantics and lifecycle/idempotency changes as breaking unless reviewed migration proves otherwise.
Enum additions can break exhaustive consumers; optional response additions can break old closed-schema
validators (`additionalProperties: false`). “Additive” is not automatic approval.

Description/example-only edits may be non-breaking when executable shapes and generated outputs
remain unchanged. A real defect is fixed against the correct SOT with affected regressions, never
by broadening the contract to accept invalid implementation output. No contract semantic change
is made in FOUNDATION-02.

### Generated Types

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

### Internal AI Contracts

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

### Database Boundary

Database V1 storage authority is separate from public transport. Current Drizzle has 23 tables and
six accepted migrations; schema/journal consistency is checked without changing either. This audit
does not rerun PostgreSQL/Testcontainers or attest live DB contents.

UUID storage, snake_case columns, nullable timestamps and JSONB snapshots map explicitly to public
bounded IDs, camelCase, optional dates and validated DTOs. Selected repository enum casts/JSONB
reads still depend on boundary checks; do not claim all persisted rows are automatically validated.
Ownership, transactions, uniqueness and job freshness stay BE responsibilities. API/source changes
never implicitly authorize migration regeneration, destructive reset or historical rewrite.

### Frontend Consumption Rules

Use public generated DTOs via the existing fetch client and feature API adapters/query hooks.
TanStack Query owns authoritative server data; Zustand local/demo state is separate. Forms may have
UI fields/defaults, but map deliberately to public requests. No AI provider imports/secrets or raw
database structures. Keep runtime errors localized and safely actionable; never display raw JSON
parser/SQL/SDK failures. Keep server-owned prerequisites/confirmation authoritative.

Current Profile create is a sequence of createProject → putProduct → startGeneration, using fresh
keys for a new mutation call. Angle preserves a key for ambiguous retry; tentative choice stays local
until explicit confirm. Neither query retry nor a fresh submission is proof of durable command replay.
Lossy view mappings and demo placeholders above must not become fabricated observations.

### Backend Implementation Rules

Use inbound HTTP adapters for transport and generated DTOs, application workflows for orchestration,
domain for invariants and repository adapters for storage. Validate input, enforce ownership and
prerequisites, persist durable acceptance before 202, validate provider/output DTOs, atomically commit
artifact/Job state. No raw DB/provider objects in responses or uncontrolled error messages.

Existing repository/application DTO coupling remains documented legacy. Do not refactor stable paths,
add providers, relax schemas or implement neighboring features merely to satisfy this foundation.
Follow the active task's type/ownership/protections and relevant module README.

### Future Module Contract Checklist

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

### Known Legacy Contracts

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

### TODO VERIFY

- **BE, smallest follow-up:** PostgreSQL/HTTP failed-Profile cancellation regression; clear failure
  fields consistently when cancelling, preserving the existing Job contract. Not implemented here.
- **BE:** verify invalid/non-UUID path behavior and legacy wrapper validation/atomicity; choose any
  semantic change through affected-owner CONTRACT review, not assumptions.
- **BE/CONTRACT:** document/decide Profile accepted-input snapshot vs current-input retry if future
  behavior requires immutability. Current behavior is recorded, not silently redesigned.
- **FE:** arbitrary Setup duration/tone/voiceConfig round-trip and regeneration polling with an existing Profile,
  only under a separately approved UX/integration task.
- Live Google/browser auth integration, live OpenAI runtime, real Angle provider, distributed leases, media ingestion,
  retention/pagination/version migration remain unimplemented or unverified. No new authority is granted.

<a id="feature-index"></a>

## Feature index

> SOT: what a slice specifies, not an individual agent's mutation authority.
> See [AGENTS](../AGENTS.md), [tasks](../tasks/README.md),
> [pipeline semantics](../docs/product/pipeline-contract.md) and [contracts](README.md).

A feature slice describes objective, inputs, outputs, domain semantics, invariants, non-goals,
relevant approved contracts/revisions, affected ownership, acceptance criteria and integration
expectations. It links to canonical rules rather than copying them. Slice semantics constrain
implementations. The human prompt or an existing approved task record defines the authorized
scope. A slice cannot authorize an agent run or expand that scope.

Use existing canonical feature documents where sufficient; do not duplicate current verified
slices into a new documentation tree:

| Feature | Existing semantic / implementation references |
|---|---|
| Product/Profile | [Workflow](../docs/architecture/app-architecture.md#server-src-workflows-generate-product-profile), [module](../docs/architecture/app-architecture.md#server-src-modules-product-profile) |
| Creative Setup | [Workflow](../docs/architecture/app-architecture.md#server-src-workflows-creative-setup), [module](../docs/architecture/app-architecture.md#server-src-modules-creative-setup) |
| Creative Angle | [Workflow](../docs/architecture/app-architecture.md#server-src-workflows-creative-angle), [module](../docs/architecture/app-architecture.md#server-src-modules-creative-angle) |
| Control Script / Storyboard V1 (freeze tag: contract-only; backend MVP implemented) | [Semantic SOT / handoffs](../docs/product/control-script-contract.md), [frozen revision](frozen/control-script-v1.json) |
| All Generation/Optimizer semantics | [Pipeline contract](../docs/product/pipeline-contract.md) |

Future slice checklist: Objective → Inputs/Outputs → Semantics/Invariants → Non-goals → Contract
references → Ownership → Acceptance → Integration expectations. Resolve missing wire definitions
within authorized contract scope. Isolated dependent implementation uses a versioned candidate.
Active integration follows the approval and freeze requirements above.
Control Script V1 has a CS-CONTRACT-01 freeze (contract-only tag at freeze); the backend runtime is implemented by CS-BE-01,
not by this registry or FOUNDATION-01, and the frontend editor and later stages are pending.

<a id="errors"></a>

## Errors

`errors.ts` owns the public application error envelope. `AppError.message` must be neutral and safe to cross HTTP; `AppError.details` is internal-only diagnostic context and is logged, never serialized. `errorDto` emits stable `code`, `retryable`, `requestId`, a neutral `message`, and an empty public `details` object.

Contract/Ajv issues, schema names, SQL errors, provider payloads, stack traces, credentials and worker internals must not cross the public API boundary. Unknown exceptions become `INTERNAL_ERROR`. Fastify owns request correlation and severity-aware request logging; PostgreSQL pool errors and worker-loop failures use structured operational logs.

Human-readable error text must never be used for backend control flow. Repository/domain transitions use typed errors with stable codes.

<a id="frontend-adapter"></a>

## Frontend adapter

Purpose: provide the thin generated-type fetch client, server-state query keys/hooks, and explicit DTO→view mapping.

Source of truth is `contracts/openapi/public.json`; `contracts/generated/public.ts` is generated and never hand-edited. TanStack Query owns Product/Profile/job snapshots and refresh recovery. This folder may depend on generated public DTOs, browser fetch, and view models; it must not depend on Drizzle, backend modules, internal AI contracts, or provider SDKs.

Tests cover request paths, pending/success/error states, cache invalidation, and recovery by project identity.

`creative-angle-hooks.ts` owns integrated angle snapshots, queued/running polling,
generation/confirmation and existing job retry/cancel commands. Tentative selection stays
page-local; confirmed selection/history are backend snapshots. Generate keys survive ambiguous
retries in memory. Refresh never generates automatically. The explicit demo route stays separate.

### Error ownership

- `client.ts` reads status, content type and body text before parsing. Empty, non-JSON, malformed, aborted, timed-out and network responses become `PublicApiError`; native browser parser errors never leave this boundary.
- `errors.ts` owns stable transport codes and Vietnamese user-facing localization. Backend `message` values are neutral diagnostics, not the frontend localization source of truth.
- Pages choose inline/toast/retry presentation through `toUserFacingError(error, context)`. Raw `Error.message` must never be rendered as end-user copy.
- `retryable` controls automatic query retry and recovery actions. Mutations are not retried automatically because they may have persisted partial state.
- Server `requestId` values may be shown only as secondary support information. Causes and response bodies remain diagnostic-only.
- Sonner is the active application notification mechanism. Legacy Radix toast primitives may remain for compatibility but must not own new application notifications.

## Frozen review provenance resolution

The unchanged control-script-v1 manifest retains historical review.record `.agent-runs/cs-contract-01/05-final-review.md`. This is not a runtime lookup: validators consume the frozen semantic digests, not that file. The approved documentation migration preserves original review/validation content and SHA-256 in [CS-CONTRACT-01 evidence](../tasks/CS-CONTRACT-01.md#preserved-frozen-review-evidence); extracting the marked blocks and normalizing CRLF to LF reproduces the original artifact bytes/hashes, as verified by docs-layout regression. This is a non-semantic evidence mapping, never a replacement freeze or changed contract-test expectation. Original scope baselines remain immutable local hash records under .recut-data/governance, outside context/report families; relocation cannot revalidate an old ownership hash.

## Public confirmation wire activated — 2026-10-24

Explicit human authority activates only the reviewed three confirmation operations and two public schemas.
The frozen successor is pinned outside itself by scripts/contracts.mjs; missing/REVIEW/forged registration,
unauthorized operations/components/security and original-source drift fail closed. Auth_v2 and V1 remain
immutable. Public types are generated; normalized-equal internal output is not rewritten. Foundation,
internal AI and DB schemas do not change. Old no-body/{} clients keep their request shape and200/default
responses. Conditional header/body validation and atomic cancellation/replay require future BE implementation;
OpenAPI alone cannot enforce the conditional key. FE must wait for BE acceptance before enabling consent.
The FROZEN manifest records wire-only approval, with privatePhysicalMappingApproved/g1Approved/g2Approved
and runtimeImplemented false. Historical REVIEW/proposal passages above retain their original scope;
this activation supersedes only their wire-pending status, not private mapping or feature proof.
