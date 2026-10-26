# Control Script / Storyboard V1

> SOT: Control Script V1 feature semantics and implementation handoff.
> Wire authority: [shared schemas](../../contracts/schemas/foundation.json),
> [public API](../../contracts/openapi/public.json), [internal AI](../../contracts/openapi/internal-ai.json).
> Freeze: [semantic revision manifest](../../contracts/frozen/control-script-v1.json), CS-CONTRACT-01.
> Depends on: [pipeline](pipeline-contract.md), [API conventions](../../contracts/README.md#api-conventions),
> [contract lifecycle](../../contracts/README.md) and approved Database V1.
> Contract only: no Control Script API, worker, provider or frontend integration is implemented.

## Domain Model

One ControlScript is one project-monotonic version; its id is the immutable version identity. No
second aggregate/version entity. A logical scene ID remains stable for unchanged scenes in edit
forks; new DB row identities may differ, with logical IDs in scene metadata. One ordered scene array
combines script/storyboard, no competing tracks. Voice-over and on-screen text are strings; visual
direction is required. Product direction is {visible,action}; isCTA marks CTA relevance.
Roles are HOOK/PROBLEM/SOLUTION/PRODUCT_REVEAL/DEMO/PROOF/TESTIMONIAL/OFFER/CTA; any ordered subset.

## Public Resource Model

ControlScript: id/projectId/version/revision/status/context/content/jobId/provenance/userEdited/
createdAt/updatedAt; optional parentScriptId and confirmedAt. Content: title/language/durationSeconds/
cta/scenes. Each scene: id/order/startSeconds/endSeconds/functionalRole/voiceOver/onScreenText/
visualDirection/productDirection/isCTA/evidence; optional cameraDirection.
Evidence cites source (product-profile/creative-setup/creative-angle), field and value; authoritative
source identity comes from context. It traces upstream assertions, not clinical proof.
No public DB row, owner, key, prompt, provider response or performance prediction.

## Lifecycle

Artifact draft → approved → superseded; superseded may also be an abandoned prior draft.
Generating/failed/cancelled belong ONLY to Job. Generation publishes draft only after all validation
and context guards; failed/cancelled runs publish none. Confirmation is explicit, never automatic.

## Versioning

First successful generation is version 1. Every successful regeneration/fork increments project
version under a project lock; failed generation allocates no artifact version. Draft edit keeps ID
and version, increments revision only on changed content. Approved edit creates a new draft ID/version,
revision 1, parentScriptId=approved ID; old approval remains usable until newer confirmation.
Regeneration parent is latest project script, even when upstream changed; context explicitly differs.
Publishing a new draft supersedes older drafts, never overwrites their content. Confirming a new
draft supersedes prior approval atomically, preserving content/identity/lineage/provenance/timestamp.
Status/updatedAt are lifecycle metadata; approved content and revision are immutable.

## Confirmation

Owner and current latest editable draft; expectedRevision matches; no active Script generation;
current approved Profile/Setup and selected Angle match context; semantic content validation PASS.
Already-approved current baseline with same revision returns 200 unchanged. Historical/superseded
or stale confirmations fail. Exactly one current approved baseline after a commit. Editing a baseline
while a newer draft exists fails, rather than creating hidden parallel branches.

## Stale Context

Context contains profileId/profileVersion/setupId/setupVersion/angleId/angleBatch/angleGenerationId/
contextDigest. Digest is lowercase SHA-256 of UTF-8 JSON.stringify([
"control-script-v1", projectId, profileId, profileVersion, setupId, setupVersion,
angleId, angleBatch, angleGenerationId ]). Exact persisted IDs, no case normalization.
It records authoritative identity, not another source of facts. Generation, completion, save,
confirm and retry resolve context server-side. Changed upstream leaves history addressable but
removes approvedScript from current state and controlledVariantsReady=false. Stale jobs cannot
publish, retry or approve against changed context; get/cancel/history remain observable.

## Public Endpoints

GET /api/v1/projects/{projectId}/control-script → ControlScriptState.
POST /api/v1/projects/{projectId}/control-scripts/generate → 202 JobAccepted.
GET /api/v1/control-scripts/{scriptId} → ControlScript (historical versions allowed).
PUT /api/v1/control-scripts/{scriptId} → 200 ControlScript (save draft / fork approval).
POST /api/v1/control-scripts/{scriptId}/confirm → 200 ControlScript.
Reuse GET /api/v1/jobs/{jobId}, POST retry and POST cancel; no new job API.
Every new public operation is marked contract-only, not registered. Bearer/owner conventions unchanged.

## Request Schemas

GenerateControlScriptRequest is closed {}: backend resolves context. Generate and PUT require the
existing Idempotency-Key header convention (1–128 chars). UpdateControlScriptRequest is closed
{expectedRevision,title,scenes}; only title and all scene content are editable. Context, setup-owned
language/duration/CTA, version, job and provenance are not editable. ConfirmControlScriptRequest is
closed {expectedRevision}. No optional upstream override or client readiness flag.

## Response Schemas

ControlScriptState requires projectId/contextCurrent/controlledVariantsReady; optional currentContext,
script (latest project version, possibly stale), approvedScript (only current-context baseline) and
job (latest project Script job, possibly stale/terminal). Empty state omits absent objects, not null.
contextCurrent is true iff script exists and matches currentContext; readiness depends solely on
a matching approvedScript, not on a draft/queued job. Readiness is always derived by the server.
GET version exposes historical superseded/stale versions by ID; no speculative list endpoint.

## Error Codes

Reuse Error and NOT_FOUND/UNAUTHORIZED/VALIDATION_ERROR/INTERNAL_ERROR, HTTP parser/limit errors,
PROFILE_NOT_CONFIRMED/CREATIVE_SETUP_NOT_CONFIRMED, JOB_NOT_RETRYABLE/JOB_NOT_CANCELLABLE.
New 409 codes: CREATIVE_ANGLE_NOT_CONFIRMED, SCRIPT_GENERATION_ACTIVE, SCRIPT_CONTEXT_STALE,
SCRIPT_NOT_EDITABLE, SCRIPT_NOT_CONFIRMABLE, SCRIPT_REVISION_CONFLICT; reuse IDEMPOTENCY_CONFLICT.
Missing/invalid key is 400 IDEMPOTENCY_KEY_REQUIRED. Domain-invalid edits are 422 VALIDATION_ERROR with safe
field paths. AI shape invalid → existing AI_SCHEMA_INVALID; semantic/grounding/timing invalid →
AI_SCRIPT_OUTPUT_INVALID; provenance mismatch → existing AI_PROVENANCE_MISMATCH. Invalid output
is FAILED_FINAL, no artifact. Provider/network transient → AI_PROVIDER_ERROR, FAILED_RETRYABLE until
budget exhausted; interrupted attempts follow existing recovery. Raw diagnostics stay in BE logs.

## Async Job Semantics

Generate atomically resolves/locks context and persists Job with immutable AI input, taskId=jobId.
Same project/type/key and same resolved context replays same Job; conflicting payload/key is 409.
PUT same key plus same script/request returns its persisted result snapshot (even after later edits);
different target/body for that project/type/key is 409. Validate ownership/current context before
mutation replay. FE refetches state after replay, never assumes snapshot is latest.
One QUEUED/RUNNING Script job per project. Generation/save/confirm block conflicting active work.
Retry FAILED_RETRYABLE reuses ID/input and increments attempt; current context and no competing
active job required; max three attempts. Existing Job stages ANALYZING/GENERATING/VALIDATING suffice.
SUCCEEDED.result={kind:"CONTROL_SCRIPT",id:scriptId,version}; retry/recovery cannot duplicate artifact.
Cancel never deletes an already published artifact; terminal semantics retain existing Job contract.
BE implementation must extend generic dispatch/mapper later; this task does not add worker behavior.

## AI Input Schema

ControlScriptGenerationInput: schemaVersion="control-script-v1",taskId,projectId,
profile (full approved ProductProfile + confirmedAt), setup (full approved CreativeSetup + confirmedAt),
angle (full selected CreativeAngle + confirmedAt). Application cross-checks all IDs/project/version/
batch and beauty facts; no DB entity or duplicated top-level platform/duration/tone override.
Provider port concept: descriptor + generate(input): Promise<unknown>; no adapter implemented.

## AI Output Schema

ControlScriptGenerationResult: schemaVersion,taskId,content,provenance. Provider-neutral and closed;
no persisted script IDs, lifecycle, jobs or chosen future intervention. BE validates schema then
semantic rules, and maps result into a version resource. Provenance.inputDigest hashes UTF-8
JSON.stringify(the persisted input snapshot), preserving persisted key order across retry.
Provider/model/prompt/config descriptors and simulated marker are checked against trusted adapter
configuration. schemaVersion is explicit; promptVersion remains in Provenance.

Semantic rules for future BE/AI (not implemented by schema): scene order equals zero-based index;
IDs unique; integer-millisecond bounds; first start=0, last end=setup duration; all start<end,
adjacent end=start (no gaps/overlaps); language and duration equal Setup; CTA equals Setup.cta or ""
when absent, never invent an offer. At least one product-visible scene, no contradictory action;
CTA role implies isCTA, CTA-relevant scenes cannot invent conflicting CTA/offer.
Evidence.field is a JSON Pointer within the authoritative referenced snapshot; value is an exact
string or JSON.stringify of a non-string. Application validates pointer syntax/resolution.
Scene textual claims must cite compatible authoritative evidence; safety constraints apply to all
text/directions. Unsupported safety/clinical/performance claims cannot become approval-ready.
No role required solely for decoration; text fields may be empty for visual-only scenes.
Arrays/strings bounded; total HTTP payload remains subject to unchanged 64 KiB transport limit.
Numeric bounds are schema-checked; millisecond precision is application-checked. Current Ajv
multipleOf:0.001 rejects valid 1.001/27.333 due to floating point; no runtime validator edit required.

## Provenance

Retain generation job/provenance/input context and parent reference. AI run private snapshots keep
original generated output. User changes set userEdited=true, not fabricated AI provenance; unchanged
saves leave revision/marker intact. Approved content cannot be mutated or silently re-grounded.
Evidence values describe input assertions, not observed conversion outcomes or causal truth.

## Downstream Baseline Semantics

Only current-context approvedScript is an authoritative control. Later variants must pin script ID,
version, context and provenance; ONE intervention/changed variable/locked variables are later contracts.
No current VariantPlanInput/ControlSnapshot semantics are rewritten. Existing Angle controlScriptReady
still indicates Script prerequisite readiness; new controlledVariantsReady indicates baseline readiness.

## Compatibility

Five additive public operations, one in-process capability, new closed definitions; no existing
operation/request/response meaning changed. ArtifactRef.kind gains CONTROL_SCRIPT, leaving all old
values valid. This is a forward-compatibility requirement for closed/exhaustive consumers of NEW
Script jobs, not universal old-client tolerance: regenerate/validate clients before BE runtime activation.
Existing jobs/operations emit no new kind in this task; unchanged 21 operation schemas, 35 old shared
definitions and 3 internal capabilities are digest-guarded. No schema version or runtime activation
changed; frozen version identified by semantic SHA-256 manifest, not a fictitious commit/sign-off.

## Open Questions Resolved

Editing B is required by roadmap; no collaboration. Seconds align existing capability conventions,
with exact millisecond conversion. Public approved maps to DB confirmed. Single version resource,
one scene array, no redundant duration/entity/status/job system. Existing JSONB fields support V1;
BE must prove concurrency/atomicity, not assume absent DB constraints. No runtime implemented.

## Authoritative context resolution and conflict precedence

Resolve latest approved Profile and Setup, then the selected Angle from the latest authoritative
Angle generation/batch. Angle must reference those approved IDs and belong to this project.
If any prerequisite is absent/incompatible, currentContext is omitted; state GET still returns 200
with historical latest script/job and readiness false. Generate returns prerequisite-specific 409;
missing/current-incompatible selected Angle is CREATIVE_ANGLE_NOT_CONFIRMED. Save/confirm/retry of a
previously attributable script/job after context changes return SCRIPT_CONTEXT_STALE. Resolve
owner first (401/404), parse/schema/header validity (400/413/415/422), then context, replay, active
work, revision and lifecycle. A same-key generation replay in the SAME context may return its
original completed Job despite later jobs. A stale accepted context cannot be resurrected by replay.
An already approved baseline confirm replay is 200 only while it remains the current baseline.
Revision conflicts are 409 and never overwrite user work. User-approved free text is still validated,
not treated as permission to make ungrounded claims.

Job GET/retry/cancel preserve existing responses: 200 Job, no request body or new idempotency header.
Cancel permits QUEUED/FAILED_RETRYABLE and repeats CANCELLED; RUNNING and other terminals return 409
JOB_NOT_CANCELLABLE. No cooperative provider cancellation invented. Script-context retry errors use
the same Error envelope; old Job operations and their existing Profile/Angle semantics are unchanged.
New failed jobs cannot carry success result; CANCELLED cannot carry failure error.
AI taskId mismatch is existing AI_IDENTITY_MISMATCH; provider configuration invalid is
AI_PROVIDER_CONFIGURATION (final). Unknown provider failure is not automatically retryable:
only classified transient failure uses FAILED_RETRYABLE; invalid output is always final.

## Exact editable content and validation allocation

Title and the entire scenes array may change, including role, order, timing, voice-over, on-screen
text, visual/camera direction, product direction, CTA relevance and evidence. Existing logical scene
IDs are retained when editing an existing scene; newly added scenes require fresh IDs.
Language, durationSeconds and cta echo immutable Setup values. Empty CTA means Setup has no CTA;
no invented discount/offer. Blank speech/caption permits visual-only scenes; visual direction stays
nonblank. At least one visible product scene is required. Do not force all nine roles.
Intervals are half-open [startSeconds,endSeconds). With nonempty Setup CTA, at least one isCTA
scene must quote that exact CTA in voiceOver or onScreenText. With empty CTA, no CTA role/isCTA
scene is allowed in V1; the system must not invent an offer/CTA. OFFER/PROOF roles require grounded
source material and cannot promote an unverified claim into clinical or performance evidence.
Not every quoted input assertion is a safe marketing claim: declared user claims and unverified
benefits cannot become fabricated clinical/causal/performance proof.

JSON Schema: required/closed objects, valid enums/identifiers, scalar bounds, 1–20 scenes,
confirmation timestamp and readiness structural requirements. No null substitutes.
Application: ownership/context equality, expectedRevision, temporal adjacency/bounds, unique IDs,
source pointer validity/value equality, setup consistency, product/CTA/safety/claim grounding.
Millisecond rule: abs(seconds*1000 - round(seconds*1000)) <= 0.000001, then use rounded integers
for all timeline comparisons and DB writes. Never silently round sub-millisecond input into validity.
Generated content must fit its editable JSON request projection within 64 KiB in UTF-8; otherwise
AI_SCRIPT_OUTPUT_INVALID, not an uneditable draft. Oversized incoming HTTP requests remain 413
BODY_TOO_LARGE; wrong media 415 JSON_REQUIRED; malformed JSON 400 INVALID_JSON.
Application invariant validation is a future BE/AI responsibility, not implemented by this freeze.
Contract tests include a clearly test-only timing/evidence reference oracle, not a runtime validator.

## Persistence mapping (design, not DB implementation)

| Public/domain value | Existing storage | Responsibility |
|---|---|---|
| id/projectId/parentScriptId/version | scripts ID/project/parent/versionNo | Project lock allocates monotonic version; never reuse an approved identity |
| status=approved; control role | scripts status=confirmed; role=control | Explicit DTO/domain mapping; superseded content remains immutable |
| angle identity + context versions/digest | scripts.angleId + features.context | Preserve full acceptance tuple and original snapshots in ai_runs |
| revision/userEdited/updatedAt/jobId/schemaVersion | scripts.features | Typed JSONB mapping, not new columns |
| content title/language/durationSeconds/cta | features title/durationSeconds/cta + scripts.language | Setup-owned fields cannot be client-overridden |
| logical scene id/order/timing | scene metadata.logicalId/sortOrder/startMs/endMs | New storage rows on a fork, stable logical IDs; exact ms conversion |
| functionalRole/voiceOver/onScreenText/visualDirection | scene role/voiceOver/textOverlay/visualDirection | Explicit names and canonical role mapping |
| cameraDirection/isCTA/evidence | scene metadata | Typed/versioned JSONB validation; no raw provider blob |
| productDirection | scene productState | Explicit structured JSONB mapping |
| generation provenance and original output | scripts.aiRunId → ai_runs validated snapshots | Public Provenance DTO only; raw run/config/owner remains private |
| confirmedAt | scripts.confirmedAt/confirmedBy | Owner-authoritative confirmation transaction |

Existing constraints enforce scene-row ordering uniqueness and positive timing, not one approved
project baseline or project-version uniqueness. BE must use project-level transaction locking and
atomic replacement/confirmation/job completion. This contract does not assert those checks exist.
No DB design/schema/migration change, no generated SQL, and no storage of external credentials.

## Independent handoffs and activation

BE_READY: implement inward domain/application/repository/HTTP boundaries from frozen DTOs;
five routes, existing Job dispatch extension, schema + semantic validation, ownership, durable
idempotency, three-attempt recovery and atomic version/confirmation. Use existing storage mapping;
prove constraints with PostgreSQL tests. No provider-vendor choice or schema invention.
FE_READY: use generated public components/paths, project state + Job polling, scene editor and
optimistic expectedRevision, explicit context-stale/revision conflict/recovery states. Refetch after
save/replay/confirm; display honest simulated provenance. Never own approved snapshots/readiness.
AI_READY: implement stateless ControlScriptProvider from the generated internal schemas,
validate input/structured result and evaluate language/safety/grounding/timing. No DB writes or
approval lifecycle, no public API/UI changes; no permanent vendor chosen.

Delivery metadata records status AT FREEZE. Before exposing CONTROL_SCRIPT jobs, regenerate
consumer schemas, replace closed/exhaustive assumptions, extend BE Job dispatch/mapper and test
all five real registrations/auth. Existing governance exceptions allow only five digest-bound new
operations to be absent; implementation follow-ups must tighten runtime coverage as routes land,
never annotate an old endpoint to bypass missing registration. No new business feature is activated
by generation of TypeScript. Separate approved owner tasks are still required; this task stops here.
