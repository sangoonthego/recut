# Control Script / Storyboard V1

> V1 frozen baseline below is retained. The [consented cancellation amendment](#consented-cancellation-amendment)
> records human-approved cancellation policies; the2026-10-24 successor freezes only public confirmation wire. Private recovery/timing mappings remain proposals.
> The backend MVP (CS-BE-01) now implements the five operations under the frozen [MVP wire v1.2](#mvp-wire-v12), which supersedes the
> optional consent wire where they differ; consent, command replay and multi-instance recovery remain deferred.

> SOT: Control Script V1 feature semantics and implementation handoff.
> Wire authority: [shared schemas](../../contracts/schemas/foundation.json),
> [public API](../../contracts/openapi/public.json), [internal AI](../../contracts/openapi/internal-ai.json).
> Freeze: [semantic revision manifest](../../contracts/frozen/control-script-v1.json), CS-CONTRACT-01.
> Depends on: [pipeline](pipeline-contract.md), [API conventions](../../contracts/README.md#api-conventions),
> [contract lifecycle](../../contracts/README.md) and approved Database V1.
> Delivery: backend API, worker and fake/opt-in Gemini provider are implemented (`server/src/modules/control-script/`);
> the frontend editor is not. The V1 freeze text below is retained as the frozen baseline.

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
All five operations are registered by the backend module (`registerControlScriptRoutes`) under MVP wire v1.2.
`x-recut-delivery.status=contract-only` in the frozen specification is historical freeze-time metadata, not runtime status.
Bearer/owner conventions unchanged.

## Request Schemas

GenerateControlScriptRequest is closed {}: backend resolves context. Generate requires the
existing Idempotency-Key header convention (1–128 chars); PUT save takes no key under MVP wire v1.2. UpdateControlScriptRequest is closed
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
SCRIPT_NOT_EDITABLE, SCRIPT_NOT_CONFIRMABLE, SCRIPT_REVISION_CONFLICT; reuse IDEMPOTENCY_CONFLICT for generation.
Missing/invalid generation key is 400 IDEMPOTENCY_KEY_REQUIRED; a confirmation body other than {} is 422 VALIDATION_ERROR. Domain-invalid edits are 422 VALIDATION_ERROR with safe
field paths. AI shape invalid → existing AI_SCHEMA_INVALID; semantic/grounding/timing invalid →
AI_SCRIPT_OUTPUT_INVALID; provenance mismatch → existing AI_PROVENANCE_MISMATCH. Invalid output
is FAILED_FINAL, no artifact. Provider/network transient → AI_PROVIDER_ERROR, FAILED_RETRYABLE until
budget exhausted; interrupted attempts follow existing recovery. Raw diagnostics stay in BE logs.

## Async Job Semantics

Generate atomically resolves/locks context and persists Job with immutable AI input, taskId=jobId.
Same project/type/key and same resolved context replays same Job; conflicting payload/key is 409.
PUT save has no key or saved-command replay in the MVP: a stale expectedRevision is 409 SCRIPT_REVISION_CONFLICT,
an unchanged eligible save is a no-op, and after a lost response the client recovers with GET state/version.
FE refetches state after generation replay, never assumes a snapshot is latest.
One QUEUED/RUNNING Script job per project. Generation/save/confirm block conflicting active work, and changed
Profile/Setup/Angle confirmations and new Angle generation return 409 SCRIPT_GENERATION_ACTIVE meanwhile.
Retry FAILED_RETRYABLE reuses ID/input and increments attempt; current context and no competing
active job required; max three attempts. Existing Job stages ANALYZING/GENERATING/VALIDATING suffice.
SUCCEEDED.result={kind:"CONTROL_SCRIPT",id:scriptId,version}; retry/recovery cannot duplicate artifact.
Cancel never deletes an already published artifact; terminal semantics retain existing Job contract.
Implemented by the backend MVP: the CONTROL_SCRIPT worker joins the existing worker list, the shared Job read/retry/cancel
routes recognize Script Jobs (RUNNING is not cancellable), each attempt has a finite timeout (120 s default) and a
restart closes interrupted work as WORKER_INTERRUPTED without calling the provider again.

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

Semantic rules for BE/AI (not enforced by schema; enforced by the backend domain validation and result boundary): scene order equals zero-based index;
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
Application invariant validation is implemented by the backend module (domain content validation and result boundary), not by the schema or this freeze.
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

BE_READY (delivered by CS-BE-01 MVP; FE_READY is open): implement inward domain/application/repository/HTTP boundaries from frozen DTOs;
five routes, existing Job dispatch extension, schema + semantic validation, ownership, durable
idempotency, three-attempt recovery and atomic version/confirmation. Use existing storage mapping;
prove constraints with PostgreSQL tests. No provider-vendor choice or schema invention.
FE_READY: use generated public components/paths, project state + Job polling, scene editor and
optimistic expectedRevision, explicit context-stale/revision conflict/recovery states. Refetch after
save/replay/confirm; display honest simulated provenance. Never own approved snapshots/readiness.
AI_READY: implement stateless ControlScriptProvider from the generated internal schemas,
validate input/structured result and evaluate language/safety/grounding/timing. No DB writes or
approval lifecycle, no public API/UI changes; no permanent vendor chosen.

Delivery metadata records status AT FREEZE; the backend has since registered all five routes (historical tag retained). Before exposing CONTROL_SCRIPT jobs, regenerate
consumer schemas, replace closed/exhaustive assumptions, extend BE Job dispatch/mapper and test
all five real registrations/auth. Existing governance exceptions allow only five digest-bound new
operations to be absent; implementation follow-ups must tighten runtime coverage as routes land,
never annotate an old endpoint to bypass missing registration. No new business feature is activated
by generation of TypeScript. Separate approved owner tasks are still required; this task stops here.

<a id="consented-cancellation-amendment"></a>

<a id="mvp-wire-v12"></a>

## MVP wire revision v1.2 — FROZEN 2026-10-25; backend implemented

Human approval of the CS-MVP-M1 package (tasks/CS-BE-01.md#cs-mvp-m1-approval-20261025) freezes
`contracts/frozen/control-script-mvp-v1.2.json`, the forward successor of cancellation-v1.1.
It is the current public wire; the consent and replay sections below are history/deferred backlog
wherever they conflict with it. V1, Auth and cancellation-v1.1 bytes are unchanged.

| Operation | MVP rule |
|---|---|
| Three upstream confirmations | Body optional; only `{}` is valid. Any member, including the deferred `controlScriptCancellationConsent`, is `422 VALIDATION_ERROR` and never cancels anything. A changed approval while a CONTROL_SCRIPT Job of the project is QUEUED/RUNNING is `409 SCRIPT_GENERATION_ACTIVE` with no effects; an unchanged confirmation replay stays `200`. No Idempotency-Key. |
| generateCreativeAngles | Idempotency-Key and `202` unchanged. A new generation while Script work is active is `409 SCRIPT_GENERATION_ACTIVE`; a same-key replay of an existing generation stays valid. |
| saveControlScript | `expectedRevision`/title/scenes and `200` unchanged; no Idempotency-Key and no saved-command replay. Stale revision is `409 SCRIPT_REVISION_CONFLICT`, a repeated fork may be `409 SCRIPT_NOT_EDITABLE`; GET state/version recovers after a lost response. An unchanged eligible save is a no-op. |

The gate runs inside the same project-locked transaction as the upstream mutation; an HTTP precheck
is not sufficient. Result publication still rereads context and execution guards. Script generation
keeps its required Idempotency-Key and returns the original Job for the same current context.

Kept in the MVP: fake-provider generation with atomic Script/scenes/run/Job publication, read/edit/
fork/confirm, ownership and safe errors, approved-context snapshots, revision conflicts, simple
project locking, a finite configurable 120 s attempt timeout, max 3 attempts and explicit retry,
single-instance restart closure of interrupted work. Deferred: RUNNING-Job consent cancellation,
seven-day command replay/expiry/cleanup, late-result metadata, cross-instance takeover/fencing,
commit-ack-loss reconciliation and token/cost/quota. Supported operating model: one backend worker
process per database. The two consent components stay in the document as unreferenced deferred
definitions. The freeze itself changed no runtime, FE or schema; the backend MVP (CS-BE-01) then implemented it.

## Consented cancellation amendment — v1.1 wire FROZEN, superseded by MVP v1.2; deferred

Authority: explicit human policy approval and update request on2026-10-19, recorded in
[CS-CONTRACT-CANCEL-02](../../tasks/CS-CONTRACT-CANCEL-02.md). The
[successor review manifest](../../contracts/frozen/control-script-cancellation-v1.1.json) pins the
unchanged V1 predecessor. The2026-10-24 explicit activation freezes only the exact public confirmation
wire described below; it does not implement the capability or grant CS-BE-01 G1/G2. Other V1 rules remain.

### Approved business decision

The user may explicitly consent to discard the affected unfinished CONTROL_SCRIPT generation when
approving a changed upstream Profile/Setup/Angle context. Only an upstream transition valid under its
existing rules can be approved; this amendment does not relax ONE-angle selection or prerequisites.

- Opening an editor, saving an unapproved draft, dismissing the warning or declining consent does not
  cancel a Job or approve changed input. A newer unapproved draft alone leaves the approved context valid.
- If a QUEUED/RUNNING CONTROL_SCRIPT Job would be invalidated, the new approval requires explicit
  cancellation consent bound to the affected Job/execution/context. The backend checks ownership and
  current state; UI confirmation alone cannot establish server-side consent. Missing or mismatched
  consent must not silently approve/cancel. Exact request fields and error mapping are pending below.
- The valid upstream approval and logical cancellation commit atomically under authoritative locking.
  If approval fails or the transaction rolls back, no cancellation from that command is committed.
  Do not implement this guarantee as two independent browser calls to cancel and confirm.
- When approval/cancellation wins before publication, the affected Job becomes CANCELLED. It exposes
  neither result nor failure Error, cannot be requeued by retry/recovery, and publishes no Script,
  scenes or artifact version. The immutable accepted input and existing history remain preserved.
- A provider result arriving later cannot overwrite CANCELLED or publish an artifact. Completion
  rereads and fences the exact Job/execution association in the publication transaction. A different
  newer Job must not be cancelled by a stale confirmation intended for the older execution.
- If successful publication committed first, retain that Job's SUCCEEDED state/result as history.
  Approving changed upstream input can make that Script stale for current readiness; it does not
  rewrite past success or delete an already published artifact. Ordinary approval validation still applies.
- Logical cancellation guarantees that the cancelled work will not publish a Script. It does not
  guarantee that an already dispatched provider request stops, incurs no cost or never returns.
  No automatic replacement Job is created; a new generate command requires valid current prerequisites.

This is a narrow successor exception for consented upstream approval of CONTROL_SCRIPT work. It does
not widen the existing POST /api/v1/jobs/{jobId}/cancel operation: ordinary RUNNING cancellation still
returns409 JOB_NOT_CANCELLABLE under V1. Profile/Angle Job cancellation policies remain unchanged.
An endpoint/body/header for the atomic approval command is not invented by this prose; the existing
confirm operations have no approved cancellation-consent field and must not be assumed to implement it.

### AI-run observation after cancellation — approved option B

Human continuation authority on2026-10-19: "chọn B. Tiếp tục". Only the existing execution-bound AI
request associated with a consent-cancelled CONTROL_SCRIPT Job is covered; this does not redefine
Profile/Angle runs or the normal atomic successful publication path for non-cancelled Script Jobs.

- If its request is still in flight, the existing AI run remains running. Logical Job cancellation
  alone does not classify the provider as failed or mark the run succeeded. Do not reopen a run
  already terminal merely because its parent Job was subsequently cancelled.
- On an observed result valid under the existing frozen identity/provenance/schema/semantic checks
  against that execution's original accepted input, the observed AI run finishes succeeded subject
  to the exact run/execution guard.
  A classified provider failure or invalid result finishes failed. A changed current context alone
  is not a provider-quality failure; never validate this old result as if it used the new Setup.
- The parent Job stays CANCELLED without result/Error. A run outcome cannot publish Script/scenes,
  allocate a version, requeue/retry the cancelled Job, dispatch a replacement call, or rewrite its
  cancellation state/timestamps. All writes remain bound to the exact Job/run/execution association.
- If cancellation occurs while QUEUED and there is no started run/request, do not invent one to
  represent a provider outcome. Recovery/classification of a run claimed but not yet dispatched
  is a remaining decision rather than a fabricated provider success/failure.
- Job cancellation time and AI-request observation time are distinct: cancelling at t1 does not
  make a result observed at t2 appear to have finished at t1. Provider observation continues after
  Job cancellation; latency must not be reset or truncated merely because the Job was cancelled.
  Exact clock/deadline/recovery timestamp mapping is still pending, with no new public/DB fields.
- Provider metadata, diagnostics and any permitted IO/cost evidence remain private. Do not infer
  zero cost or successful remote abort from a cancelled Job. Exact output-retention policy and
  error mapping are not selected by option B.

This choice does not authorize indefinite running records. The original request deadline is retained
as selected below; exact timeout/recovery closure, error mapping and late-outcome policy are pending.
Recovery must never resurrect the cancelled parent Job or resubmit work on its behalf.

### Original request deadline — approved

Human choice on2026-10-19: "Tôi chọn Giữ hạn chờ gốc". The finite deadline already applied to the
existing provider request remains authoritative. It is based on that request's dispatch, not on
Job acceptance/queue time, approval time or logical cancellation time. Cancelling the parent Job
does not reset, extend or shorten it, and grants no separate cancellation grace period.

For illustration only, if the request has a timeout of 30 seconds and cancellation occurs 5 seconds
after dispatch, at most 25 seconds of its original wait budget remain. This example does not approve
30 seconds as a global timeout. A valid observed result or classified error may end the wait earlier.

Repeated consent/state refresh cannot grant a fresh budget. Restart cannot reset the original
deadline; the selected lost-observation recovery policy below closes only a confirmed interrupted
run without replaying its request. If the deadline is already exhausted, cancellation grants no extra wait window.
Do not infer that local timeout stops remote execution, makes cost zero, or permits the Job to run again.

No numeric provider-wide timeout, new deadline field, persisted clock representation, exact boundary
race/error mapping or late-after-timeout reconciliation is selected here. Recovery identity/liveness,
error/clock/persistence detail still gates freeze; keeping a deadline and selecting closure are not
proof that recovery is implemented or that every running row will automatically close.

### Interrupted AI observation recovery — approved

Human choice on2026-10-19: "Đóng R1 thành failed do gián đoạn". If recovery establishes that the
backend can no longer observe the exact old request of an attributable running AI run whose
CONTROL_SCRIPT parent was consent-cancelled, close that run failed because observation was interrupted.

- Running status or a restart alone is insufficient: bind the decision to the correct Job/run/
  execution and confirmed lost tracking. Do not close a live/newer execution or overwrite a run
  already succeeded/failed. Repeating recovery cannot create another run/attempt or change history.
- Keep the parent Job CANCELLED with its original cancellation time and no public result/Error.
  Never requeue/retry it, resubmit generation, query the provider as an alternative recovery strategy,
  create a replacement request, or publish Script/scenes/version from this recovery action.
- Once observation is confirmed lost, closure does not wait merely for the original deadline to
  expire. This is an early observation failure, not a reset/shortening of the provider deadline
  caused by logical cancellation. No fresh budget is created.
- Failed here records the backend's inability to obtain the result. It does not prove the remote
  provider failed, stopped processing, incurred zero cost, or completed at the recovery time.
  Do not fabricate provider latency/cost/completion timestamps when the evidence is unavailable.

Exact ownership/liveness evidence, interruption error code and closure clock/persistence/latency/cost
mapping remain pending. The selected late-evidence rules below keep the run failed and permit only
sanitized private metadata for seven days from BE receipt/recording; exact fields/storage/clock/cleanup
remain open. Other Job/run types and
the normal non-cancelled publication/recovery paths retain their existing policy.

### Keep a closed failed run failed — approved

Human choice on2026-10-19: "Giữ R1 failed". For the already failed AI run of the consent-cancelled
CONTROL_SCRIPT Job, later provider evidence, even a valid result for the original input, does not
change its state to succeeded or reopen observation. This rule does not decide when a timeout or
other pending event should initially close a run; it applies after a valid failed closure already exists.

Preserve that failure decision and closure history; do not replace its closure time with the late
arrival time. Keep the parent CANCELLED with no public result/Error or Script publication. Do not
invent a replacement AI run/attempt, resubmit/query the provider, allocate a new budget or affect a
different/live/newer execution merely to represent late success.

Late information must be distinguishable from the original failed closure and must not imply a
successful Job or current Script. This state-preservation choice alone did not select retention;
the subsequent metadata-only choice below does. No new wire fields/callback APIs or deletion of prior
evidence are authorized. Other capabilities and normal non-cancelled completion semantics are unchanged.

### Metadata-only late evidence — approved

Human choice on2026-10-19: "Chỉ lưu metadata". For provider evidence naturally received after the
exact AI run above was validly closed failed, retain only sanitized private metadata for tracing.
Do not persist the raw response, generated Script/scenes, raw prompt, secrets or unsanitized provider
error text as late evidence, including through logs, traces or diagnostic copies. This content limit
does not change the policy for other run IO or authorize deletion of previously retained records.

Potential metadata categories include request/run association, when evidence was received, validation
classification and reported usage/cost if actually known. These are examples, not an approved exact
field set or schema. Do not invent usage/cost or infer zero charge when unavailable. Exact identity,
sanitization/error/clock/usage mapping, storage location and access mechanics remain open. The later
seven-day choice below selects duration only; no public field, DB migration or callback endpoint is selected.

Metadata remains distinct from the original failure/closure history: R1 stays failed, its parent
stays CANCELLED and no Script is published. Recording it does not reopen observation, query/resubmit
the provider, create a replacement run/attempt or grant a new wait budget. The metadata is private
observability and does not grant FE access or imply Script readiness. No runtime is implemented here.

### Seven-day metadata retention — approved for the current course project

Human choice on2026-10-19: "7 ngày. Vì đây chỉ là 1 dự án môn học nên trước mắt là 7 ngày".
The selected retention period for the sanitized private late-evidence metadata above is seven days.
This is the current course-project policy; a different period later needs an explicit reviewed revision,
not an automatic increase or change when the project reaches another stage.

That selection chose duration only; the later BE receipt/recording anchor below is now approved.
Exact timestamp/clock/day/transaction mapping, observable-metadata storage and cleanup remain open.
The direct-await scope below removes a durable fingerprint/tombstone requirement; it does not add
a retention exception or implement cleanup.
No cleanup is implemented or executed by this documentation update. This period does not authorize
deletion of existing evidence now, original Job/run/failure/closure history or unrelated records.
Metadata-only content, stable R1 failed, parent CANCELLED and no-publication/no-provider-replay remain.

### Retention starts at backend receipt and recording — approved

Human choice on2026-10-19: "Từ lúc BE nhận và ghi metadata". The seven-day retention of the sanitized
private late-evidence metadata starts at the backend's receipt and recording of that metadata. It does
not start at the provider-reported completion, the earlier R1 failed time or parent Job cancellation.
This keeps the selected retention tied to when the evidence becomes available in the backend.

This selects the logical event only. No exact timestamp field, clock source, day calculation or
transaction/commit mapping is selected. The direct-await policy below keeps an existing receipt's
expiry stable on repeated internal handling; exact storage/cleanup remain open. No public/DB field,
storage design, scheduler or runtime is added.
R1 failed, original failure/closure history, parent CANCELLED, metadata-only content and the seven-day
duration remain unchanged. The retention anchor does not rewrite provider or Job/run timestamps.

### Direct await, guarded writes and no tombstone — approved 2026-10-20

Human choice: "tôi đồng ý. Hãy cập nhật các tài liệu và kế hoạch để tiếp tục cdoe", accepting the
preceding simplification. Existing BE workflows await a provider's final outcome; Script BE remains
unimplemented and is planned around that same direct-call boundary. A retry is a distinct execution/
run, not proof that one R1 response is delivered twice. A result arriving after Job cancellation is
late, not automatically a duplicate. A restarted process does not automatically receive the final
response of a dead process's old connection.

Do not add a tombstone, persistent result digest/dedup ledger, result webhook/callback, redelivery
queue or provider polling/lookup merely to support hypothetical repeated delivery. There is no
approved durable result re-ingestion surface. A future such capability needs separate scope,
contract and retention review. This does not remove command idempotency or persisted save/generate
replay requirements; those are different operations with their own accepted sources.

Keep exact project/type/job/run/attempt/state guards before any write. Do not publish for CANCELLED,
promote an already failed R1, alter failure/closure history or apply an old execution to a new one.
The earlier2026-10-19 duplicate-expiry choice is narrowed to repeated internal handling and an
existing retained receipt: its original anchor/expiry is not reset or extended. It does not require
recognizing arbitrary externally redelivered evidence after metadata cleanup or retaining a digest
beyond seven days. Repeated internal completion must still be rejected/no-op where its lifecycle
guard is no longer eligible; do not build a new delivery system to manufacture those inputs.

Only metadata actually observable within the existing request lifetime may be recorded under the
selected sanitized private seven-day policy. No result is retrieved/reconstructed after process
loss just to populate telemetry. Delete expired late-metadata payload without a tombstone or other
late-result fingerprint retention exception when the separately reviewed cleanup is implemented;
preserve Job/run history and command replay. Exact metadata fields/clock/storage/cleanup and run
liveness/error mappings remain open. This documentation update performs no data deletion or runtime
change and grants no G1/G2/freeze authority.

### Command replay storage — existing JSONB, approved 2026-10-22

Human choice: "Vì hiện tại cấu trúc DB đã chốt nên tạm thời sử dụng phương án B".
Use existing JSONB columns for command replay; retain the approved DB structure, constraints,
indexes and accepted migrations. The proposed separate command-replay table is not selected.
No new table/column/index/migration or SQL execution is authorized by this documentation update.
This storage option B is separate from option B for observing the original AI request.

The frozen command semantics remain: scoped same-key/same-target/same-request replay returns its
saved response snapshot after auth/current-context validation; different target/body conflicts.
Do not return a later mutable revision, mutate approved content/revision or create a fake draft/Job
only to hold replay metadata. AI late-metadata cleanup after seven days must leave command replay
and original Job/run/artifact history intact; no command TTL or truncation is inferred.

The [detailed JSONB protocol](../../tasks/CS-BE-01.md#jsonb-replay-protocol-v1) now proposes a private
jobs.payload._commandReplay sidecar on existing CONTROL_SCRIPT Jobs. Mandatory Script.jobId resolves
the original generation Job for save, including forks; the existing consent-target Job is available
even before a Script exists. This replaces the earlier result-Script carrier sketch as a proposal,
not a newly approved physical mapping. No approved Script row is changed merely to host a receipt.

Receipt-only writes must preserve immutable payload.input, accepted identity/context/digests and
every public Job lifecycle/result/error/attempt/timestamp field. All writers must preserve the
sidecar; Script generation replay must compare immutable input/context rather than whole payload.
Project-lock lookup spans all retained Script Jobs, not latest/current-target rows only. Command
request snapshots are compared structurally and results are immutable versioned domain snapshots;
HTTP adapters map them to the frozen public response without exposing private JSONB. Exact consent
wire/replay eligibility remains separate. There is no projects.settings/metadata column or fake
artifact fallback. Human protocol review and real DB/race/restart proof are pending; successor
remains REVIEW with no wire activation, G1/G2, feature tests or runtime approval.

The proposal uses one project/operation/key lookup over retained Script Jobs and a sibling receipt
envelope, preserving the original accepted input and every public Job field for receipt-only writes.
An approved no-op can record its saved result on the original Job without touching the approved
Script; consent before generation completes already has J1. Compare validated request JSON values,
not HTTP correlation or the complete mutable Job payload. Save retains the frozen context-before-
replay-before-revision ordering. Consent acknowledgement/eligibility is still a separate wire decision.
No success is recorded outside the transaction that commits its business effects; a reply failure
after commit leaves that receipt available. This is a proposed implementation protocol, not a new
public operation, new approved consent outcome or a human-approved carrier mapping.

### Seven-day command replay retention — duration approved, expiry contract pending

Human choice on2026-10-22: "vậy tôi sẽ chọn 7 ngày. tiếp theo là gì". The selected retention
period for successful business-command request/result replay snapshots is seven days. This revises
the earlier no-TTL proposal for duration only; it does not borrow the separate AI late-metadata
anchor or authorize deletion of Script content, accepted generation identity or Job/run history.

The current frozen V1 still requires saved-snapshot replay. The successor remains REVIEW: exact
start/clock/renewal, expiry recognition, response and cleanup need a reviewed compatibility and
acceptance revision before activation. Successful transaction commit is a proposed start, not an
approved timestamp. No immediate deletion on HTTP response, automatic fresh execution after expiry,
new public key/error field, retained minimal command marker or cleanup mechanism is selected.
Deleting the complete receipt loses proof that an opaque key was previously executed; rejecting
expired commands requires a separately approved way to recognize them. No actual data is deleted.
Historical storage paragraphs above retain the prior guarantee; they do not override this later
duration choice or silently amend the frozen Async Job Semantics section.

### Expired command replay — option A approved, exact mapping pending

Human choice on2026-10-22: "tôi chọn A", after clarification that a new key means a new command.
After the selected seven-day snapshot lifetime, remove the stored request/result snapshots but
retain a minimal API-command marker with the project lifetime: scoped project/operation/key and
processed/expiry information. The marker contains no full request/result snapshot. It is distinct
from the rejected AI-result tombstone/durable result-redelivery subsystem. Script content, accepted
generation identity and original Job/run history are not deleted by this policy.

Reuse of an expired scoped key is rejected without re-execution or return of its removed snapshot,
including a request with changed target/body. A genuinely new key is considered a new command,
even for similar content, subject to existing ownership/context/revision/lifecycle/active-job rules.
This does not guarantee a new artifact or AI call for every save; unchanged-save behavior remains.
Network retry keeps the original key; an intentional new command uses a new key. No automatic
replacement request/key/provider call follows expiry. FE notes here are a handoff, not FE changes.

The prior duration-only paragraph is historical where it says no marker/expiry behavior was
selected. This choice resolves those principles only: retention start/clock/renewal, exact marker
codec/carrier, HTTP/error/retryable mapping and cleanup schedule/transaction remain open. Project
deletion and cascading cleanup are not implemented or authorized by this note. Frozen V1 still
requires its saved-snapshot replay; expiry semantics need explicit reviewed successor activation
and acceptance revision. No actual data cleanup, source/test edit or G1/G2 approval is implied.

### Fixed command replay deadline — approved logical anchor

Human choice on2026-10-22: "có, tiếp tục", agreeing to seven days from the first successful BE
recording of the command and result, without extension when the same command is sent again.
The logical start is the first successful atomic business-effect/result-receipt commit. Replays,
HTTP delivery/failure, restart and cleanup do not reset that deadline. A failed/rolled-back command
has no successful receipt; a genuinely new key has its own successful-command deadline. This does
not borrow the provider timeout, Job/run completion or separate late-AI metadata recording anchor.

The earlier duration/option-A notes are historical where they leave the logical anchor or renewal
open. Exact physical timestamp/clock/precision and transaction mapping remain unresolved: a value
written before commit must not be claimed as a proven physical commit instant. No source/storage
field, schema/migration, cleanup schedule or actual deletion is selected. V1 activation remains
separate. Design consequence: cleanup delay cannot silently extend logical replay eligibility.

### Expired-command response — proposal for review, not active wire

After the existing owner/request/current-context precedence, the recommended expired-key response
is HTTP409, code IDEMPOTENCY_KEY_EXPIRED and retryable=false, using the existing Error envelope.
Suggested message: "The saved result for this request has expired. Refresh the current state before
starting a new command." Do not return the removed snapshot/current Script as its old result or
expose a private marker, request, key or provider diagnostics. No new response field is proposed.

Alternative: reuse HTTP409 IDEMPOTENCY_CONFLICT/retryable=false, reducing code taxonomy but losing
the distinction between expired history and a changed target/body. Both require explicit reviewed
semantic/wire revision; neither is selected by the deadline approval. retryable=false refers to
resending this old command; after a refresh an intentional new command may use a new key under
normal guards. FE must not automatically mint a new key or call AI after an expiry rejection.

### Expired-command response — approved policy, activation pending

Human choice on2026-10-22: "đồng ý, tiếp theo là gì" accepts HTTP409,
IDEMPOTENCY_KEY_EXPIRED and retryable=false, using the existing Error envelope after the existing
ownership/request/current-context precedence. The prior response proposal is historical; its
IDEMPOTENCY_CONFLICT alternative is not selected for an expired key. The old command is not
re-executed, its removed result is not reconstructed from the current Script, and no private
marker/key/request/provider diagnostics are exposed. Safe message wording is an adapter detail;
no additional response field is selected. This command error does not alter CANCELLED Job history.

retryable=false applies to resending the expired command. After refreshing state, the user may
intentionally submit a new key under normal guards. FE must not mint a new key automatically to
bypass the rejection. The response is approved policy in this REVIEW successor, not an activated
OpenAPI/generated/runtime change or G1/G2 approval.

### Storage, clock and cleanup — combined proposal for review

The [storage and cleanup packet](../../tasks/CS-BE-01.md#replay-storage-cleanup-packet-v1) proposes
the existing Job sidecar, a versioned replayable/expired codec and private recordedAt/expiresAt.
Use trusted DB time; never derive expiry from the browser or provider timestamp. Its proposed
recording timestamp is captured near the receipt write inside a transaction that must commit;
it can precede actual commit. This mapping refinement needs review and must not be presented as
an already approved exact physical commit timestamp. Original times are preserved on replay.

Proposed BE maintenance begins on startup and repeats hourly while running, compacts expired
snapshots to minimal markers atomically under project-before-Job locks and preserves all original
business history/input/public timestamps. It uses existing scheduling infrastructure, not fake
business Jobs/new queues/provider calls. GET/replay/error responses do not perform cleanup writes.

Logical expiry and physical deletion differ: expired-key commands are rejected at the deadline
even if a snapshot is not yet compacted. Physical deletion waits for a successful sweep and can
lag while the BE is offline, the DB is unavailable or a backlog remains. This proposal does not
promise a strict physical seven-day maximum. Carrier/codec/time mapping, cadence and deletion-lag
acceptance are not yet approved; no scheduler, SQL or cleanup has been run.

### Replay storage and cleanup — approved design, not implemented

Human choice on2026-10-23: "Đồng ý" approves the preceding combined packet. Use the existing
CONTROL_SCRIPT jobs.payload._commandReplay sidecar, separate from immutable payload.input, with
versioned replayable/expired entries. Save uses the verified original generation Job; consent
uses exact existing J1. Eligible unchanged-approved saves need only a private receipt; no fake
Script/Job is allocated. Full consent wire/historical replay eligibility remains a separate decision.

The accepted clock mapping refines the earlier logical first-successful-commit principle: capture
PostgreSQL recordedAt near the final receipt write inside a transaction that must commit, and store
expiresAt for fixed seven elapsed days in UTC. That recording timestamp may precede actual commit;
it is not an exact physical commit timestamp. Rollback records no success, and replay/restart or
compaction preserves the original times. Logical expiry uses trusted DB time and is not extended
by HTTP delivery, repeated requests, delayed cleanup or a later Script revision.

Approved maintenance starts a sweep on BE startup and repeats hourly while running, in bounded
batches. Lock project then Job, reread codec/deadline and atomically replace only an expired
snapshot with its minimal marker. Preserve accepted input/digest, original Script/Job/run history
and public timestamps. Stop scheduling and drain before DB shutdown. Reuse the neutral scheduler;
no change to250ms generation dispatch, fake business Job/new queue/provider call/dependency or DB
object is selected. GET/replay/error handling does not perform cleanup writes; corrupt codecs fail
closed. Repeated/concurrent compaction must not erase a key or silently allocate a new execution.

The human accepts physical deletion lag: an expired key rejects at its deadline even if its
snapshot remains pending a successful sweep. Offline BE, DB failure, batching/backlog or lock
waits can delay physical deletion; no strict physical seven-day maximum or one-hour SLA is claimed.
Minimal markers remain with the project lifetime; project deletion/cascade is not implemented.

The earlier proposal is historical where it leaves this slice unapproved. Exact parser/SQL/scheduler
implementation and PostgreSQL/race/restart proof are still absent. The successor remains REVIEW;
no active wire/freeze/G1/G2, schema migration, FE or runtime cleanup is authorized by design approval.

### Consent transport direction — next proposal, no wire selected

Source audit: confirmProductProfile, confirmCreativeSetup and confirmCreativeAngle currently declare
no requestBody/Idempotency-Key. Public Job has id/attempt and ControlScriptContext has contextDigest;
these are candidate consent preconditions, not approval to expose internal AI run/provider IDs.

Recommended direction: extend those existing confirmation operations with optional typed consent,
so one command/transaction approves its path target and cancels only the consent-bound Job/execution/
original context. Use a scoped idempotency key for this combined command; preserve no-consent behavior
when no affected active Script Job requires cancellation. Exact field names, queued-to-running race,
error/compatibility and historical committed-replay eligibility need the next reviewed wire design.

Alternative: a dedicated atomic approve-and-cancel operation, with a larger public API/client surface.
Two separate cancel and confirm calls are not an equivalent option. Neither transport direction is
human-selected here; frozen V1/OpenAPI/schemas/generated/runtime remain unchanged.

### Consent transport — extend existing confirmation APIs, direction approved

Human choice on2026-10-23: "CHọn hướng mở rộng API duyệt". Extend existing
confirmProductProfile, confirmCreativeSetup and confirmCreativeAngle operations so one request/
transaction can approve its existing path target and cancel only the consent-bound Script Job.
A new dedicated approve-and-cancel endpoint is not selected. Separate cancel then confirm calls
remain non-equivalent, and generic RUNNING cancel behavior remains unchanged.

The preceding transport alternatives are historical. This selection grants the transport direction,
not exact body/header/error/replay mappings or source/schema/generated/runtime changes. Current
OpenAPI still declares no confirmation requestBody/Idempotency-Key; future activation needs an
explicit reviewed machine-contract scope and compatibility plan. FE remains a handoff only.

### Consent request draft — fields and start-race policy not yet approved

Propose an optional closed body with controlScriptCancellationConsent containing jobId,
expectedAttempt and expectedContextDigest. Use public Job identity/attempt and public
ControlScriptContext.contextDigest as preconditions, not internal AI run/provider IDs or the
different AI inputDigest. The route still identifies the intended Profile/Setup/Angle approval;
client values never replace the BE's authoritative input/context.

Propose requiring the existing scoped Idempotency-Key convention for a consent-bearing combined
command. Preserve ordinary absent/empty-body confirmation when no effective changed approval
requires active-Job cancellation; consent alone does not cancel for draft edits or unchanged
approval. Under project lock reread context/active Jobs; old J1 consent never cancels a new J2.
Persist approved effects/cancellation/receipt atomically. A committed replay is separate from a
fresh mutation; exact historical replay eligibility and acknowledgement/errors remain open.

Next business decision: while the warning is open, may the same queued Job/context progress to
its first running execution without another warning? Recommended: allow that initial progression,
but reject a different Job, changed context or distinct retry execution. Alternatively require
refreshed consent for any queued-to-running transition. Neither race policy nor these exact field
names/header/error mappings is selected by approving the transport direction.

### Initial consented Job start — approved policy

Human choice on2026-10-23: "tôi đồng ý với cách xử lý của bạn". A fresh consent may survive
the same Job and accepted input/context progressing from queued to its first running execution
while the warning is open. Another warning is not required solely for that initial progression.
Different Job/current context or a distinct retry/replacement execution requires refreshed consent.
The earlier draft is historical where it leaves this business choice unresolved.

BE rereads authoritative state under project lock and proves the same first execution; RUNNING
or a dispatch timestamp alone is not proof of remote receipt or correct execution identity.
Approval and eligible cancellation remain atomic. Already published success follows the prior
SUCCEEDED/history-preservation rule. Logical cancellation does not guarantee remote AI abort;
the original request-observation deadline/policies remain unchanged. No exact wire/schema/runtime
or G1/G2 approval follows from this race-policy choice.

<a id="consent-wire-packet-v1"></a>

### Consolidated consent wire packet v1 — proposed for review

This packet proposes the remaining HTTP/body/key/error/ack/replay choices together; it is not
human-approved or active wire. Keep the three existing confirmation operations and their target
path parameters. The following example is a future request shape, not an implemented endpoint body:

```http
POST /api/v1/creative-setups/{setupId}/confirm
Authorization: Bearer <token>
Idempotency-Key: <command-key>
Content-Type: application/json

{
  "controlScriptCancellationConsent": {
    "jobId": "<warned-job-id>",
    "expectedAttempt": 0,
    "expectedContextDigest": "<public-context-digest>"
  }
}
```

Propose a closed optional body; if consent is present all three nested fields are required.
jobId/expectedAttempt use public Job identity/nonnegative attempt; expectedContextDigest compares
the public ControlScriptContext.contextDigest, not AI inputDigest. They are preconditions, never
client-owned inputs. The illustrative0 is not sufficient by itself to prove an initial execution.
Use the existing1-128-character Idempotency-Key convention for consent-bearing commands only.
Network retry keeps the original exact body/key, rather than rebuilding preconditions from newer
state. No-consent confirmation retains its existing behavior where no effective changed approval
requires active-Job cancellation. Header alone is not consent. Draft edits/unchanged approval do
not cancel; an eligible consent-bearing no-op may record a receipt without public-history writes.

| Proposed outcome | Response and effects |
|---|---|
| Valid fresh changed approval with bound active Job | One project-locked transaction approves the path target, cancels only the eligible bound Job and stores the saved outcome/receipt; no automatic replacement Job/provider call |
| First queued-to-running progression | Allowed only with authoritative same-Job/context/initial-execution proof; do not rely on a counter or state alone |
| Job publication wins, no newer active competitor, binding valid | Preserve SUCCEEDED/result/artifact/history, apply the valid upstream approval and store its receipt; do not retroactively cancel success |
| Other newly terminal bound Job, changed Job/context or retry execution | Proposed409 SCRIPT_CANCELLATION_CONSENT_STALE/retryable=false, no mutation; refresh before a new intent |
| Missing consent when a changed approval would cancel active work | Proposed409 SCRIPT_CANCELLATION_CONSENT_REQUIRED/retryable=false, no implicit cancellation |
| Missing/invalid required key | Proposed400 IDEMPOTENCY_KEY_REQUIRED/retryable=false, reusing the existing key convention |
| Same scoped key with changed route target/body | Existing409 IDEMPOTENCY_CONFLICT/retryable=false, no mutation |
| Expired scoped key | Approved409 IDEMPOTENCY_KEY_EXPIRED/retryable=false policy, no re-execution |
| Successful fresh command or eligible committed replay | HTTP200 with the existing operation ProductProfile/CreativeSetup/CreativeAngle DTO; no new acknowledgement field; FE refetches public Job/project state |

Retain existing transport/auth/owner and operation prerequisite validation; these proposal outcomes
do not override malformed-request/auth/cross-owner behavior. Use the existing Error envelope with
a safe message, empty details, current requestId and retryable=false; never leak receipt/key/raw
request/provider metadata or turn this command error into a CANCELLED Job.error.

Proposed committed-replay rule: under project lock, distinguish the saved request from a fresh
mutation. An exact unexpired authorized receipt returns its stored200 DTO only if its post-effect
authoritative reference/lineage snapshot remains current. A new active J2 in that same context does
not prevent returning the old acknowledgement and must not be cancelled or otherwise modified.
If authoritative upstream context changed again, reject with the proposed consent-stale409 rather
than returning a stale acknowledgement. Never reapply approval, overwrite newer state or rewrite
original receipt/deadline. Keep project/operation/key scope; compare target/body as identity data.

The post-effect context is a private trusted reference snapshot with optional absence preserved;
it is not a new public hash/field and does not require a complete ready ControlScriptContext after
Profile/Setup approval. This matters because an upstream change can invalidate Angle/Script readiness.
Project the identities relevant to the operation: Profile uses its current approved Profile ID/
version; Setup uses the approved Profile prerequisite plus confirmed Setup ID/version; Angle uses
Profile/Setup and selected Angle lineage. Retain existing owner/prerequisite/current-validity guards.
Normal downstream progress, such as selecting an Angle after Setup approval or starting a Script
Job, does not alone stale the earlier acknowledgement. Replacing a relevant approved reference does.
Use the already selected Job-sidecar storage and separate cleanup; GET/replay/rejection has no writes.
Exact body/header/new consent errors/200 mapping/historical eligibility above need review as one
packet. Worker/run association, AI observation/liveness and remaining terminal/time/diagnostic
decisions stay separate; no machine-source generation, active contract, tests or runtime is added.

### Consolidated consent wire packet — approved design, activation pending

Human choice on2026-10-23: "tôi đồng ý với các đề xuất của bạn" accepts the explained packetv1:
optional closed consent body/jobId/expectedAttempt/expectedContextDigest, scoped key, fresh versus
committed-replay guards, existing200 DTOs and the five declared key/consent error mappings. The
packet's PROPOSED label is now historical for those choices. Header/body remain the original
request on a transport retry; new context/retry/Job needs refreshed consent, not an automatic new key.

Replay eligibility is selected per operation: original saved200 while relevant approved references
remain valid/current, no mutation of a same-context J2, and consent-stale409 after a relevant upstream
reference changes. Downstream progress alone is not a stale acknowledgement. Preserve empty error
details, safe message/current requestId, no new acknowledgement fields/private data and no Job.error
on CANCELLED. Fresh publication-first and other-terminal branches follow packetv1; committed replay
is never reinterpreted as a fresh cancellation. Previous request/transport/race drafts remain history.

This approval does not choose answers to the separately listed AI-run questions. Exact physical
execution/admission/liveness, pre-dispatch ambiguity, interrupted-run error/time/NULL/usage/cost,
late-AI metadata fields/storage/cleanup and unconsented-stale terminal mapping remain open. V1,
OpenAPI/schemas/generated/runtime stay unchanged until explicit reviewed activation scope; no
G1/test/runtime approval or real DB proof is implied.

### Remaining AI-run mapping and unconsented stale completion — not yet selected

Source audit: ai_runs already has jobId/status/inputSnapshot/outputSnapshot/config/costMetadata,
errorCode, createdAt/completedAt and nullable latencyMs; jobs has payload/attempt/lifecycle times.
There is no dedicated ai_runs attempt column. Foundation completeAiRun/failAiRun update by ID alone,
so they do not prove the new module's exact running-only/terminal-stability guards. New CS mapping
needs typed application decisions and guarded persistence; no schema/migration or legacy refactor
is authorized. These are source facts, not SQL/race/restart proof or an already selected codec.

The remaining business branch is different from an HTTP consent-stale409: completion discovers
that original input is stale, but no valid cancellation consent was recorded. No new Script/scenes/
version may publish and no consent-CANCELLED history may be invented. Existing D6 recommendation:
FAILED_FINAL with public Job error SCRIPT_CONTEXT_STALE and retryable=false. The immutable old
Job/input is not retried into current output; a user may deliberately request a new generation
after current prerequisites pass. This terminal/error choice is still PROPOSED.

Related AI-run proposal: an exact still-running R1 with a valid original-input result may finish
succeeded even though its business Job fails stale; invalid/failing observed result finishes failed.
Already failed R1 stays failed. IO/error/time/retention mapping is not selected and no unrestricted
outputSnapshot retention is granted. Consent-packet approval does not silently settle D6 or these
technical mappings; the command-replay cleanup policy does not select AI metadata cleanup.

<a id="d6-option-one-approved"></a>

### Unconsented stale completion — option 1 approved

Human choice on2026-10-23: "tôi chốt phương án 1". For an eligible exact completion whose
original-input output is valid but current authoritative context is stale and no valid cancellation
consent is recorded, close the business Job FAILED_FINAL with SCRIPT_CONTEXT_STALE/retryable=false.
Do not create a new Script, scenes or version, change the immutable accepted input or infer user
cancellation consent. The old Job/input is not retried into current output; a deliberate new
generation may use a new Job after current Profile/Setup/Angle prerequisites pass.

The exact attributable still-running R1 may finish succeeded after schema/provenance/business
validation for its original input. Invalid/failing observed output follows failed-run/existing
failure mapping; a provider HTTP success alone is insufficient. Already failed R1 stays failed.
Exact simultaneous-failure precedence, physical run/attempt guards and IO/time/metadata mapping
remain separate: this selected status branch does not authorize unrestricted raw output storage.

Preserve both previously selected paths: valid consent cancellation keeps the parent CANCELLED;
publication committed before context change keeps SUCCEEDED and existing Script/history. Do not
rewrite terminal history, other Jobs or current artifacts. The earlier D6 PROPOSED labels are
historical for this business choice; alternative storage of a newly generated stale Script as
a hidden successful artifact is not selected. UI handoff may explain that AI finished for old
inputs and the result was not applied; no FE implementation or automatic new request is granted.

This closes the D6 terminal/outcome business decision, not the remaining technical AI-run mapping,
active machine-contract version, G1 test scope or G2 runtime. Current V1/wire/generated/schema
remain unchanged; actual PostgreSQL/guard/closure/privacy proof is NOT_RUN.

<a id="ai-run-interview-approved"></a>
### AI-run design interview — selected policies, physical mapping pending

Human choices2026-10-23 select the following design additions. This section supersedes only
the matching unresolved policy labels above; all earlier reviewed packets remain historical.

| Topic | Selected policy | Still to design/prove |
|---|---|---|
| Identity | BE records a distinct runId before invoking AI, bound to exact Job/execution attempt/accepted immutable input; retry has a distinct run | Private carrier/codec, guarded transaction and first-execution proof; no provider echo field or new column inferred |
| Valid but unpublished output | For consent-cancelled or stale context, retain sanitized metadata only; discard generated content and create no hidden Script | Allowlist/storage and lifetime of successful-unpublished metadata; ordinary published-run IO is unchanged |
| Timeout | Future CS integration default120000ms, configurable by provider/model; bind the effective original budget at dispatch, excluding queue time | Dispatch clock/deadline persistence and timeout/result race; current adapters still default30000ms until separately authorized implementation |
| Stale plus AI failure | Eligible exact pre-publication completion with proven stale current context and no consent-cancellation: Job FAILED_FINAL/SCRIPT_CONTEXT_STALE/retryable=false; run keeps actual timeout/provider/validation failure | Atomic predicates and private error mapping. Unknown/unreadable context is not stale; never overwrite CANCELLED or previously terminal/published Jobs |
| Proven unsent after cancellation | Do not invoke AI; keep the already recorded run and close failed because cancelled before sending, not provider failure | Positive no-invocation proof and private code; absent dispatch timestamp alone is insufficient |
| Crash with sent/unsent unknown | Once exact observation is positively proven lost, close attributable running R1 failed for interruption even if transmission is unknown; keep parent CANCELLED, no wait/resend/lookup | Positive owner-loss proof. Restart/missing handle/free project lock alone does not establish this; remote outcome/cost remain unknown |
| Accounting | Keep time recording and timeout; defer usage/token statistics, cost calculation and usage-quota features; absent figures are not zero | Exact completedAt/latency/NULL clock mapping was proposed but not explicitly approved; do not fabricate provider times or change other capabilities |
| Late-failed metadata cleanup | Seven days from first BE receipt/recording, no renewal; startup and hourly sweep removes only temporary metadata, preserving run/closure history | Exact allowlist/carrier/clock/batch/locking/drain. Offline/DB failure may delay physical removal; no strict deletion SLA or new redelivery/tombstone subsystem |

The cleanup selection applies to the previously scoped naturally received late evidence of an
already failed run of a consent-cancelled Job. It is not permission to apply seven days to all
AI-run records or successful-unpublished metadata, delete historical IO, or inherit command replay
markers. Never send private audit metadata to the provider. No accounting/quota feature is required
for current acceptance; existing provider constraints and unrelated capabilities are unchanged.

These selections are logical policy only: no schema/migration/source/test edits, data deletion,
machine activation, freeze or G1/G2. Concrete physical protocol and independent review remain due.

<a id="ai-run-physical-packet-proposed"></a>
### AI-run physical mapping — proposed, not approved

The [physical packet v1](../../tasks/CS-BE-01.md#ai-run-physical-packet-v1) now proposes per-run
config._csExecution and a small Job execution head, immutable input/digest projection, project->
Job->run lock/CAS transactions, separate run closure/publication, private clock/NULL/error mapping
and bounded config._csLateEvidence maintenance. No schema/index/migration or new public field.
Source hashes and planned16-case proof map bind this proposal; neither is executable SQL evidence.

PB-01 durable dispatch admission is now explicitly human-selected: cancellation before admission
suppresses sending; admission before cancellation may still authorize the exact original call,
with no Script publication. Its original120s budget includes the short admission-to-call interval;
a delayed call receives only the remaining budget. Earlier actual-call interpretations are
superseded only at this logical boundary. Exact physical DB clock/commit mapping remains proposed. PB-02 is still an engineering
gap: no current trusted producer proves an old cross-process observer died. Available locks,
restart/empty registry or DB session loss do not supply that proof. Do not ship unbounded running
or false automatic recovery as a substitute. All physical mappings remain PROPOSED; business
interview selections stand, full source activation/freeze/G1/G2 stay closed.

<a id="ai-db-failure-abandonment-approved"></a>
### Observed database failure — abandon the execution, approved policy

Human2026-10-23 accepts simplifying this directly observed local fault: a required persistence
operation of the exact original R1 fails, so BE abandons further publication from that execution.
AI can still finish remotely; that does not revive abandoned R1. This branch does not need proof
that its worker died, and must not be mislabelled as proven remote/provider failure.

While DB is unavailable, BE cannot persist failed; the durable row may still say running. On
reconnection first reconcile the authoritative committed outcome. If success/artifact was already
committed and only its acknowledgement was lost, preserve that success/history. Otherwise close
only the exact still-running eligible run failed under the agreed association/terminal guards;
do not touch another attempt/run, synthesize an uncommitted run or overwrite terminal state.
Parent CANCELLED/result/Error/times remain unchanged; no automatic provider request/replacement.

This selects intentional abandonment, not retrying the same successful output write after a
confirmed local storage fault. Read-only commit-outcome reconciliation is still required. It is
not permission for every pool error or restart to fail every running row. Public failure/error/
retry mapping for a noncancelled Job is a separate pending choice, as is an unobserved orphan
after an unclean restart. Private codes/clock/storage protocol and source activation remain pending.

The prior physical packet/review is a historical exact-hash snapshot; this later human policy
supersedes only its directly observed DB-failure branch and needs a new integration review before
activation. Schema/V1/wire/runtime/test and original proof gaps otherwise remain unchanged.

<a id="db-failure-manual-retry-approved"></a>
### Noncancelled Job after DB failure — manual retry approved

Human2026-10-23 chooses A: after authoritative commit reconciliation, an eligible current Job
that was not cancelled may become FAILED_RETRYABLE while the existing attempt budget remains.
The user must explicitly retry. Keep the same Job/accepted input and failed R1; retry requeues,
the next claim increments attempt once and creates distinct R2. No automatic request or new Job.
Exhausted budget -> FAILED_FINAL. Preserve committed success, CANCELLED/no public Error and the
already selected proven-context-stale branch; unknown/unreadable context does not count as stale.

This selects state/retry behavior, not the exact INTERNAL_ERROR/private diagnostic/clock proposal.
The earlier two-option mapping is historical where this choice supersedes its unresolved state.
Unobserved restart recovery remains separate. The next proposed policy deliberately abandons old
executions only after a new runtime obtains exclusive worker authority; it accepts losing an old
uncommitted result, preserves committed success/history and requires fencing old writers. This
restart choice and its ownership mechanism are not selected by A. No activation/G1/G2 follows.

<a id="restart-abandonment-approved"></a>
### Restart recovery — intentional abandonment approved

Human2026-10-23 accepts abandoning unfinished predecessor Control Script runs after new BE obtains
exclusive recovery authority. Keep committed success/artifact and already terminal history. The
exact old run becomes failed; CANCELLED Job stays unchanged, eligible current noncancelled Job
uses the selected explicit manual-retry policy within budget, and proven stale context uses final
SCRIPT_CONTEXT_STALE. No automatic provider lookup/resend/new run or inferred consent cancellation.

The human explicitly accepts discarding an old result held only in memory, even if AI returned
before its deadline. This is intentional revocation of publication authority, not proof that the
old process/provider physically stopped. It supersedes the earlier physical-death-proof requirement
only for this scoped takeover path. An arbitrary restart/empty registry/pool error alone cannot
close all running work or a newer attempt. Actual exclusive authority and stale-writer fencing
remain necessary and unimplemented; exact codes/clocks/codec/activation are not approved here.

The [transactional revocation packet v2](../../tasks/CS-BE-01.md#restart-ownership-packet-v2)
proposes short existing project/Job/run locks, a finite boot inventory and guarded terminal writes
instead of a global session lock. This is an engineer proposal, including the post-listen startup
seam, not automatic acceptance of a global dispatcher/connection redesign or an SQL safety proof.
The earlier physical packet/review remains historical. Source activation and G1/G2 stay closed.

<a id="g1-acceptance-proposal"></a>
### Final acceptance and activation — candidate, not active

[CS-BE-01-G1-R1](../../tasks/CS-BE-01.md#g1-acceptance-packet-20261024) consolidates the original
31 groups and current CC/DS/PF/JB/RP/EX/PM/DBF/DBR/OWN variants, with explicit supersession and
four-file API/unit/owned-PostgreSQL mapping. It proposes exact private codecs/clocks/error/DI
seams and baseline RED/GREEN/UNAVAILABLE rules; missing runtime imports are never behavioral RED.
The [activation plan](../../tasks/CS-CONTRACT-CANCEL-02.md#activation-and-g1-proposal-20261024)
previews three changed confirm operations/two public components, preserves49 foundation
definitions/internal AI/Auth/V1 and proposes explicit frozen-successor guard support. Neither
preview, fixture arithmetic, old guard rejection nor prior scoped review activates these sources
or grants G1/G2. Exact protected-path authority and physical acceptance approval remain pending.

### FE handoff — documentation only

Do not activate this flow before a reviewed consent protocol and corresponding BE capability exist.
Use only the public generated contract after that revision is approved; no FE code is changed here.

1. Read authoritative project/Job state and warn only when approval would affect an unfinished Script
   generation. Draft edits alone do not trigger cancellation. Bind the user's decision to the exact
   affected Job/execution/context through the future approved protocol, not an inferred browser flag.
2. Suggested warning: "Duyệt cấu hình mới sẽ hủy lượt tạo kịch bản này nếu lượt đó chưa hoàn tất.
   Sau khi hủy thành công, kết quả về muộn sẽ không được lưu thành kịch bản. Bạn có muốn tiếp tục?"
   Provide explicit Continue and Go back choices.
   Do not promise an immediate provider stop or refund/no charge.
3. Declining sends no approval/cancellation command. Accepting sends one approved atomic command;
   do not emulate it using separate cancelJob and confirm requests. Current generic cancel rejects RUNNING.
4. Wait for backend acknowledgement before showing approval/cancellation as successful. If state
   changed, refresh and follow the documented outcome or request fresh consent; do not cancel another
   execution silently. Backend errors/rollback must not leave an optimistic cancelled/approved UI.
5. Refetch the affected Job and project state after completion. Stop polling that Job once CANCELLED;
   ignore late responses from its earlier execution. Do not overwrite a newer Job or derive readiness
   in the client. If publication won first, display preserved history and refreshed current context.
6. Do not automatically generate a replacement or offer retry for CANCELLED. A later explicit generate
   action must use current prerequisites and normal idempotency rules.
7. Internal AI-run succeeded can coexist with Job CANCELLED and no Script. FE must use public Job/
   project state, stop waiting on the cancelled Job, and never infer readiness from private AI-run
   telemetry. Recovery can likewise close the internal run failed while the Job stays CANCELLED;
   this does not revive polling or show a new Job failure. Late evidence does not promote that failed
   run or the cancelled Job to success. No AI-run polling endpoint/state is added.

### Remaining decisions before successor freeze

- **Physical identity/observation:** selected logical run identity,120s default and pre-dispatch/
  lost-observation branches need exact existing-column mapping, transaction/dispatch protocol,
  reliable original deadline and positive owner-loss proof. No restart-only closure or resend.
- **Audit/retention/time:** select private diagnostic codes, sanitized field allowlist and carrier,
  completedAt/latency/NULL/dispatch/receipt clocks, and successful-unpublished metadata lifetime.
  Time stays in scope; token/cost/quota implementation is deferred. Approved late-failed metadata
  startup/hourly cleanup still needs exact atomic storage/locking/drain/expiry mapping and proof.
- **Activation/acceptance:** consent HTTP/replay, command storage/cleanup, D6/joint-failure and
  interview policies are selected design. Independently review one physical mapping packet,
  explicitly bind/activate sources and acceptance, then G1 feature tests/pre-code baseline before
  exact G2 runtime. Current V1/wire/generated remain unchanged; successor REVIEW is not delivery.

DN-001 remains partially resolved. Preserve V1, original CS-BE-01 authority/cases/steps/pins and
historical evidence; rebase future acceptance explicitly rather than rewriting baseline records.

### Wire-only activation — 2026-10-24

The three existing Profile/Setup/Angle confirm POST operations accept an optional closed
ConfirmWithControlScriptCancellationRequest. Its optional controlScriptCancellationConsent contains
jobId (unchanged foundation Id), expectedAttempt (integer>=0) and expectedContextDigest (64 lowercase
hex characters). No body or{} preserves the no-consent wire. Idempotency-Key is required and validated
against the existing ASCII1..128 convention only with consent; header alone is not consent. Three200
DTOs/default Error envelopes, all23 other operations, Auth_v2, foundation/internal AI remain unchanged.
Declared consent/replay errors use400/409/422 and the existing Error envelope. Runtime must enforce
the conditional body/header relation and atomic behavior under later BE authority. UI must keep the
feature inactive until that proof exists. Historical pending/REVIEW passages refer to earlier stages;
wire activation does not freeze proposed private codecs/clocks/errors, grant G1/G2 or implement cleanup.
