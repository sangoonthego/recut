---
task_id: CS-CONTRACT-CANCEL-02
task_type: CONTRACT
owner: SHARED
feature: Confirmed upstream approval cancels the affected Control Script job
status: PARTIAL
allowed_paths:
  - tasks/CS-CONTRACT-CANCEL-02.md
  - contracts/frozen/control-script-cancellation-v1.1.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - docs/product/control-script-contract.md
  - contracts/README.md
  - docs/report/current-state.md
  - tasks/CS-BE-01.md
  - contracts/openapi/public.json
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
protected_paths:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/**
  - contracts/runtime.ts
  - server/**
  - src/**
  - public/**
  - ai/**
  - database/**
  - scripts/analyze_header_colors.py
  - scripts/analyze_magnific_pixels.py
  - scripts/analyze_magnific_transitions.py
  - scripts/audit_magnific.mjs
  - scripts/audit_magnific_login.mjs
  - scripts/audit_magnific_projects.mjs
  - scripts/capture_auth_page.mjs
  - scripts/capture_beauty_auth.mjs
  - scripts/capture_catalogue_workflow.mjs
  - scripts/capture_dark_header.mjs
  - scripts/capture_desktop_viewports.py
  - scripts/capture_full_page_sections.py
  - scripts/capture_new_header.mjs
  - scripts/capture_new_sidebar.mjs
  - scripts/capture_projects_page.mjs
  - scripts/capture_viewport.py
  - scripts/capture_workflow.py
  - scripts/cdp_audit_magnific_login.mjs
  - scripts/check-boundaries.mjs
  - scripts/check-docs.mjs
  - scripts/check-task-scope.mjs
  - scripts/check_console.py
  - scripts/check_video_media.mjs
  - scripts/compare_motion_frames.py
  - scripts/crop_magnific_parts.py
  - scripts/db/inspect.ts
  - scripts/db/migrate.ts
  - scripts/db/reset-local.ts
  - scripts/debug_page.py
  - scripts/download-generation-media.cjs
  - scripts/download_workflow_assets.py
  - scripts/extract_all_tabs.mjs
  - scripts/extract_frames.py
  - scripts/extract_login_html.mjs
  - scripts/generate_diffs.py
  - scripts/generate_milestone2_diffs.py
  - scripts/inspect_magnific_login_btn.mjs
  - scripts/inspect_videos.py
  - scripts/measure_card_details.py
  - scripts/measure_card_stability.py
  - scripts/measure_gap_details.py
  - scripts/measure_magnific_panels.py
  - scripts/measure_transition_diffs.py
  - scripts/measure_transitions.py
  - scripts/record_showcase_motion.py
  - scripts/record_smooth_motion_video.py
  - scripts/stealth_fetch_magnific.mjs
  - scripts/test_card_improved.mjs
  - scripts/test_gap_visuals.mjs
  - scripts/verify_panel_gap.mjs
  - scripts/verify_typography.py
  - tests/auth-config.test.ts
  - tests/auth.test.ts
  - tests/backend-architecture.test.ts
  - tests/backend-swagger.test.ts
  - tests/creative-angle.test.ts
  - tests/creative-setup.test.ts
  - tests/database-config.test.ts
  - tests/database/auth.test.ts
  - tests/database/backend-swagger.test.ts
  - tests/database/foundation.test.ts
  - tests/database/job-regression.test.ts
  - tests/e2e/baseline-server.ts
  - tests/e2e/baseline-teardown.ts
  - tests/e2e/baseline.config.ts
  - tests/e2e/creative-angle.spec.ts
  - tests/e2e/creative-setup.spec.ts
  - tests/e2e/frontend-baseline.spec.ts
  - tests/e2e/product-flow.ts
  - tests/e2e/product-profile.spec.ts
  - tests/e2e/remediation.spec.ts
  - tests/e2e/workflow-visual-qa.ts
  - tests/error-handling.test.ts
  - tests/fixtures/creative-angle.ts
  - tests/foundation.test.ts
  - tests/frontend/angle-integration.test.tsx
  - tests/frontend/app-routing.test.tsx
  - tests/frontend/architecture-core.test.ts
  - tests/frontend/baseline-fixtures.ts
  - tests/frontend/baseline-harness.tsx
  - tests/frontend/baseline.tsconfig.json
  - tests/frontend/creative-angle.test.tsx
  - tests/frontend/creative-setup-hooks.test.tsx
  - tests/frontend/creative-setup-mapping.test.ts
  - tests/frontend/demo-state.test.tsx
  - tests/frontend/error-handling.test.ts
  - tests/frontend/generation-workflow.test.tsx
  - tests/frontend/lifecycle.test.tsx
  - tests/frontend/product-grounding.test.tsx
  - tests/frontend/product-lifecycle.test.tsx
  - tests/frontend/product-profile-hooks.test.tsx
  - tests/frontend/product-recovery.test.tsx
  - tests/frontend/product-submission.test.tsx
  - tests/frontend/query-lifecycle.test.tsx
  - tests/frontend/setup-fidelity.test.tsx
  - tests/frontend/setup.ts
  - tests/governance/api-contracts.test.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - tests/governance/docs-layout.test.mjs
  - tests/governance/markdown-fixture.mjs
  - tests/governance/task-scope.test.mjs
  - tests/job-regression.test.ts
  - tests/migration-artifacts.test.ts
  - tests/product-profile.test.ts
  - tasks/BE-SWAGGER-UI-01.md
  - .agents/**
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: true
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/api-contract/SKILL.md
  - contracts/README.md
  - docs/product/control-script-contract.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
generated_paths:
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
compiler_cache_untrack_paths: []
supporting_changes: []
---

# Confirmed cancellation policy and frontend handoff

## Objective

Record the approved business decision that explicit user consent to approve changed upstream input cancels the affected unfinished Control Script generation. Add FE handoff notes, preserve the frozen V1 predecessor and explain the remaining decision.

## Context

Explicit human authority on 2026-10-19: the user proposed CANCELLED with an FE confirmation before approving new input; after the scoped design explanation, requested "Bạn Hãy cập nhật hợp đồng và thêm 1 phần lưu ý cho FE. và tiếp tới vấn đề tiếp theo là gì hãy mô tả kỹ". This approves recording the described policy, not editing FE/runtime, selecting unresolved AI-run/timestamp semantics, inventing a consent HTTP field/endpoint, or granting CS-BE-01 G1/G2.

Continuation authority on2026-10-19: "chọn B. Tiếp tục" explicitly selects continued observation of the existing AI request after logical Job cancellation. Valid observed output maps to succeeded, classified failure to failed; cancellation itself does not force run failure. Record this policy and separate Job/run timing concepts in the same five allowed paths. Numeric deadlines, cancellation grace periods, restart/late-outcome reconciliation, exact error/timestamp mapping and private-output retention remain unapproved. No runtime, FE, machine-contract or G1/G2 authority follows.

Further human choice on2026-10-19: "Tôi chọn Giữ hạn chờ gốc" approves keeping the finite deadline originally applied to the existing provider request. Logical Job cancellation does not reset, extend or shorten that deadline and creates no separate cancellation grace period. No global numeric timeout, persistence/clock field, restart recovery, late-after-timeout resolution, failure code, retention or consent wire is selected. Earlier STOP restrictions are revised only for this explicit deadline-policy choice; all five paths/protections and G1/G2 boundaries remain unchanged.

Further explicit choice on2026-10-19: "Đóng R1 thành failed do gián đoạn" selects recovery closure of the existing running AI observation when the backend establishes it can no longer track that old request. This narrow branch keeps its parent CONTROL_SCRIPT Job CANCELLED, issues no provider lookup/resubmission/new run and does not reset the original deadline. Recovery does not overwrite an already terminal run or a live/newer execution. Exact interruption error code, identity/liveness proof, clock/persistence/latency/cost/retention details and late-outcome policy remain open; no runtime/FE or G1/G2 approval follows.

Further choice on2026-10-19: "Giữ R1 failed" selects stable failed state for that already closed run even if valid provider evidence arrives later. It does not authorize failed-to-succeeded reconciliation, a replacement run/attempt, parent Job mutation/publication or provider lookup/replay. Whether late evidence is retained, which fields are stored and their lifetime/privacy/error/clock mapping remain separate open decisions. Existing failure/closure history is not rewritten as a late success; no FE/runtime/wire or G1/G2 authority follows.

Further choice on2026-10-19: "Chỉ lưu metadata" selects sanitized private metadata only for provider evidence naturally received after that run was validly closed failed. No raw response/generated Script, raw prompt, secrets or unsanitized provider error may be retained as this late evidence. R1 failed, original closure history and parent CANCELLED stay unchanged. This approves the content class, not an exact field/schema/storage/retention duration, deletion of existing records, provider lookup, new public/callback API, runtime/FE or G1/G2. Prior retention STOP restrictions are revised only for this explicit metadata-only choice; scope/protection metadata stays unchanged.

Further choice on2026-10-19: "7 ngày. Vì đây chỉ là 1 dự án môn học nên trước mắt là 7 ngày" approves a seven-day retention period for this sanitized private late-evidence metadata in the current course project. This selects duration only, not its starting timestamp/clock, duplicate handling, cleanup schedule/deletion mechanism, exact fields/storage or runtime. It does not authorize deleting existing evidence now, unrelated records or original Job/run/closure history. Earlier lifetime STOP is revised only for this explicit seven-day choice; five-path scope/protections, REVIEW and G1/G2 stay unchanged. A later duration change needs a separate explicit reviewed revision; no automatic stage-based change is inferred.

Further choice on2026-10-19: "Từ lúc BE nhận và ghi metadata" selects backend receipt and recording of the late-evidence metadata as the logical start of its seven-day retention. Provider-reported completion, R1 failed time and parent cancellation time do not start this period. Exact timestamp field/clock/day calculation/transaction mapping, duplicate expiry handling and cleanup remain open; no DB field/API or runtime is authorized. Only the logical-anchor STOP is revised; five-path metadata/protections, original failed/closure history, parent CANCELLED, metadata-only, seven days and REVIEW/G1/G2 stay unchanged.

Further choice on2026-10-19: "đồng ý" answers the proposal "giữ hạn ban đầu, không tính lại 7 ngày mỗi lần nhận cùng kết quả". The same duplicate late metadata preserves its original recording anchor and expiry; repeated receipt, including replay after expiry, grants no fresh seven-day window. Exact evidence identity/dedup key/matching/storage/action after expiry and cleanup remain open. This approves expiry stability only, not collapsing distinct evidence, new fields/runtime or G1/G2. The concurrent request to explain Error/retryable, AI-run recording and timestamps grants read-only explanation, not additional policy selection. Only the duplicate-expiry STOP is revised; five-path metadata/protections and prior policy boundaries stay unchanged.

Further human revision on2026-10-20 rejects tombstone/durable result-redelivery work for the current direct-await scope and requests synchronization with the BE plan. Keep lifecycle association/terminal guards and naturally observable private metadata for seven days; no indefinite fingerprint exception. This narrows the earlier post-cleanup duplicate-recognition requirement to the real internal execution path. It does not approve D1–D7 mappings, wire/schema, tests, G1/G2 or runtime. The exact documentation-only scope revision is recorded below.

## Audit Before Change

**Design authority, 2026-10-22:** "hãy bắt đầu thiết kế mục 1 và bạn có thể hỏi tôi nếu gặp khó khăn" authorizes a concrete JSONB replay protocol proposal and source audit in the same six documentation paths. The approved choice remains existing JSONB/no DB change. The new proposed carrier is a private sidecar on the existing CONTROL_SCRIPT Job, using mandatory Script.jobId for saves and the existing consent-target Job for cancellation. This is a design for human review, not approval of its private key/shape, consent wire/eligibility, schema work, feature tests, G1/G2 or runtime. Preserve all earlier approved policies and snapshots; do not label this proposal human/A6-approved.

**Human continuation, 2026-10-22:** "Vì hiện tại cấu trúc DB đã chốt nên tạm thời sử dụng phương án B" selects command replay in existing JSONB columns. This is storage option B, distinct from the already selected AI-observation option B. Keep the approved physical DB design and all schema/migrations unchanged; the separate replay-table recommendation is not selected. Synchronize the same six documentation/policy paths. Exact JSONB keys/carriers, lookup/locking, immutable snapshot/projection, retention and restart/concurrency proof remain implementation design work, not silently approved runtime. No new table/column/index/migration, consent wire, freeze/activation, G1/G2 or feature tests are authorized. This narrow choice supersedes only the previous table recommendation/JSONB-not-selected status; old reviewed snapshots and receipts remain historical.

### Explicit documentation scope revision — 2026-10-20

Human authority: "tôi đồng ý. Hãy cập nhật các tài liệu và kế hoạch để tiếp tục cdoe", accepting the
preceding direct-await/no-tombstone simplification. This revision adds only tasks/CS-BE-01.md to
allowed_paths and removes that same planning document from this task's protected_paths so the
contract decision and its dependent BE plan can be synchronized in one reviewed change. It grants
no test/source authority and does not change CS-BE-01 frontmatter,31 historic cases,45 steps or six
source pins. All other protections remain HARD_PROTECTED; no G1/G2, schema/wire or runtime approval.
The previous five-path authority hash116c750559cbf8778fd1c9313851082de0f2d4684120d9f42e27871ea0ada4ca
and complete pre-change files/80 receipts are retained in direct-await-before.json. A new scope
baseline is captured after this explicit metadata revision; old baselines are never overwritten.

Capture original dirty paths/content hashes and the old semantic document before edits. Frozen V1 raw SHA25644c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5 must remain byte-identical. Existing Job enum already supports CANCELLED without result/error; generic cancel currently rejects RUNNING. Existing Profile/Setup/Angle confirm operations have no explicit cancellation-consent body. A successor policy can be recorded without changing those wire sources, but cannot be FROZEN/implementation-ready until transport and AI-run decisions are resolved.

## Scope

Six exact documentation/policy paths after the2026-10-20 approved revision, including dependent CS-BE plan synchronization. Successor remains REVIEW. Direct provider await has no durable result-redelivery ingress, tombstone or persistent result-digest ledger. Guard exact Job/run/attempt/state; retry is a distinct execution. Naturally observable late metadata, if any, remains private/metadata-only for seven days from BE receipt/recording, without extending an existing receipt on repeated internal handling. Do not create callback/polling/queue delivery solely to obtain old results. Prior consent/cancellation/B/deadline/failed-state/history invariants remain; generic cancel/Profile/Angle behavior unchanged.

The2026-10-22 storage direction is existing JSONB only for command replay, with no physical DB change. The detailed design proposes one jobs.payload._commandReplay carrier, resolving saves through the immutable generation jobId and consent through existing J1, including approved no-op/no-Script cases. Preserve saved outcomes, approved Script rows, immutable input and public Job history. Carrier/shape/protocol remain proposals for human review, not a claim of executable DB feasibility, contract activation or runtime approval.

Further human authority on2026-10-22: "vậy tôi sẽ chọn 7 ngày. tiếp theo là gì" selects seven
days for successful business-command replay snapshots, distinct from AI late-evidence metadata.
Record duration only in the same six documentation paths. Earlier no-command-TTL recommendations
are superseded only as a pending successor duration policy; frozen V1 and historical evidence stay
unchanged. Start/clock/renewal, expiry recognition/behavior and cleanup remain open. No marker,
new key format/error/wire, actual deletion, source/test change, activation or G1/G2 is selected.

Later explicit choice "tôi chọn A" on2026-10-22 supersedes only the preceding unresolved
expired-command principles: remove seven-day request/result snapshots, retain minimal scoped
API-command identity/processed-expiry information with the project lifetime and reject expired-key
re-execution. A new key is a new command subject to existing guards, even for similar content.
This is distinct from rejected AI-result tombstones. Keep the same six documentation paths and
all metadata protections. Exact clock/renewal/error/marker codec/carrier/cleanup, project deletion,
wire activation and source/test/G1/G2 authority are not granted.

Further human choice "có, tiếp tục" on2026-10-22 approves seven days from the first successful
BE command/result recording with no extension when the same command is sent again. This resolves
the logical anchor and fixed/non-sliding policy only. Exact physical clock/timestamp/precision and
transaction mapping remain open. Continue documentation/design in these six paths; prepare an
expired-command response proposal without approving its code/status, modifying frozen wire or
opening G1/G2. No cleanup/provider/DB/Git/source/test execution is authorized.

Latest continuation "đồng ý, tiếp theo là gì" accepts409 IDEMPOTENCY_KEY_EXPIRED/retryable=false
for an expired scoped command key in the existing Error envelope. Record this selected response
and prepare one combined storage/clock/cleanup review packet in the same six paths. The combined
packet, recorded2026-10-23, remains proposed: it exposes the DB recording-time versus actual commit
distinction and physical deletion lag from startup/hourly maintenance. No private carrier/codec,
physical clock/cadence/lag acceptance, new active wire, runtime cleanup, source/test or G1/G2
authority follows from selecting the response. Historical response proposal is retained unchanged.

Human choice on2026-10-23: "Đồng ý" approves the complete written storage/clock/cleanup packet:
existing Job JSONB sidecar and original generation/consent association, versioned replayable/expired
shape, DB receipt-write time in a transaction that must commit, private recordedAt/expiresAt/fixed
seven elapsed days and startup/hourly atomic maintenance with stop/drain. The disclosed possible
pre-commit recording timestamp and physical deletion lag are accepted refinements. Record this
design selection in the same six paths; preserve the historical proposal. Consent wire/historical
replay eligibility and remaining AI-run mappings stay open. No source/test/schema/migration, actual
cleanup, full freeze/activation or G1/G2 follows. Prepare extend-existing versus dedicated atomic
confirmation as a next proposal only; do not select an endpoint/field or fabricate owner approval.

Further human choice on2026-10-23: "CHọn hướng mở rộng API duyệt" selects extending the existing
three Profile/Setup/Angle confirmation operations. A dedicated new atomic approval operation is
not selected. Record the direction and prepare a typed-consent draft in the same six documentation
paths; exact body/header/identity/race/error/ack/historical replay mapping is not approved by this
choice. No machine/schema/generated/source/test changes, full activation or G1/G2 are authorized.

Further human choice on2026-10-23: "tôi đồng ý với cách xử lý của bạn" approves same-Job/input/
context first queued-to-running progression without refreshed consent. Different Job/current
context or distinct retry/replacement execution requires another confirmation. Record this policy
and prepare the remaining body/header/errors/200-DTO/historical replay choices as one proposed wire
packet in the same six paths. This does not select those exact choices, prove physical first-run
identity, alter AI-run policies, activate machine contracts or authorize tests/runtime/G1/G2.

Latest human choice on2026-10-23: "tôi đồng ý với các đề xuất của bạn", following the detailed
consent explanation, approves the packetv1 body/header/errors/existing200/per-operation post-effect
replay choices, including fresh terminal/publication branches and same-context J2 protection.
Record this design selection in the same six paths; preserve its historical proposal. The preceding
list of unresolved AI-run questions did not present concrete answers and is not approval to choose
dispatch/liveness/time/NULL/metadata/D6 mappings. No source activation/freeze/schema/runtime/test
authority, G1/G2 or independent owner sign-off is granted by this policy selection.

Further human choice on2026-10-23: "tôi chốt phương án 1" selects D6's explained business outcome:
valid original-input AI run may succeed, stale business Job FAILED_FINAL/SCRIPT_CONTEXT_STALE/
retryable=false and no new Script/scenes/version. Preserve already failed runs, valid-consent
CANCELLED and publication-first SUCCEEDED/history. No hidden stale-artifact alternative is selected.
Record this choice in the same six paths. Physical run/attempt/input proof, combined-failure
precedence, dispatch/liveness, IO/time/NULL/metadata remain a later technical mapping packet; no
raw-output retention, schema/machine activation, source/test/runtime or G1/G2 is granted.

Further human design interview on2026-10-23 selects pre-call run identity bound to Job/attempt/
accepted input; option A for successful-unpublished metadata-only output; configurable120s default;
option A stale-first joint AI-error precedence; failed unsent cancellation and failed positively
lost observation even when transmission is unknown. The human keeps time recording but defers
token/usage/cost/quota features and approves separate startup/hourly seven-day late-failed metadata
cleanup with possible offline/DB physical lag. Record these exact policies in the same six paths.
This does not approve the preceding detailed DB-clock/latency-NULL proposal, successful-unpublished
metadata lifetime, physical storage/liveness/dispatch proof or activation/tests/runtime/G1/G2.

Further human continuation2026-10-23: "Hãy tiếp sang bước tiếp theo" authorizes preparing the
concrete physical AI-run mapping packet and source audit in the same six documentation paths.
Private carrier/codec/clocks/errors/proof are proposals, not selected policy. Expose any genuine
semantic refinement separately; do not treat continuation as approval of PB-01's admission race,
PB-02's missing observer-loss proof, freeze/activation/G1/G2 or source/test/runtime changes.

Further human async reply2026-10-23: "Chọn mốc cấp quyền gửi như đề xuất" explicitly selects
PB-01 durable admission, cancellation-before-admission suppression versus possible original call
after later cancellation, and120s including the short pre-call gap. Preserve parent CANCELLED/no
publication and original remaining budget. This refines only the logical boundary; exact DB clock/
commit mapping, cross-restart positive-loss proof, other physical choices and G1/G2 remain pending.

Further human2026-10-23: "tôi đồng ý. tiếp theo là gì" accepts the explained DB-failure
simplification: original R1 may be deliberately abandoned on its directly observed required
persistence failure, with stable failed state, no publication/resend, deferred durable failure
until DB returns and a mandatory already-committed-success exception. Record in these six paths.
This revises only that branch's worker-death-proof requirement; unknown restart rows, public
noncancelled Job retry/error, private clock/code and activation/G1/G2 remain unselected.

Further human choice2026-10-23: "A" selects FAILED_RETRYABLE with explicit user retry for the
eligible noncancelled Job after observed DB failure while existing attempts remain; exhausted
budget is FAILED_FINAL. Preserve R1 failed, same Job/input and new R2 on next claim, committed
success/CANCELLED/stale guards. Exact error-code/clock and unobserved restart choices remain open.
Record in the same six paths; no test/runtime/source activation or G1/G2 authority follows.

Further human2026-10-23: "có" accepts intentional abandonment after new BE obtains exclusive
recovery authority, explicitly including loss of old uncommitted results even if received in time.
Preserve committed success/terminal/newer-run/CANCELLED and selected manual-retry/stale policies;
no provider lookup/resend. This changes the scoped requirement from proving physical worker death
to proving exclusive recovery decision and fencing old writers. Record in the same six paths;
prepare/review the mechanism as a proposal, not source activation/runtime/test/G1/G2 permission.

Human continuation2026-10-24: "Hãy tiến hành bước tiếp theo giúp tôi" authorizes the promised
final Test Contract/source-activation/G1 review packet, within the same six documentation paths.
Prepare exact source deltas, guard/preservation witnesses, case mapping and conditional approval
scope. This is not approval of protected wire/generated/validator/test changes, freeze/activation,
fourth test path, executable feature baseline, G1/G2 or Git/DB/provider mutation. Original
frontmatter/protections and historical source pins/cases/packets stay unchanged.

## Out of Scope

FE code, runtime/API implementation, schema/migrations, provider cancellation/billing guarantees, new Job states/error codes, generic RUNNING cancellation, automatic regeneration, test implementation, dependency/Git mutations and changing frozen predecessor bytes. No invented FE/AI reviewer approval. No live/shared database or AI call.

## Allowed Paths

Only the exact task, REVIEW manifest, semantic SOT, registry, current-state and CS-BE planning document above. The planning document is an explicitly approved scope revision, not neutral support or runtime permission.

## Protected Paths

All remaining protected_paths are HARD_PROTECTED. Preserve existing dirty Swagger work and all historical CS-BE acceptance/evidence; only its current plan/summary and explicitly superseded proposal status may be synchronized. Do not rewrite old contracts or validators to conceal incompatibility.

## Implementation Requirements

Separate approved policy from unresolved mapping. REVIEW is not an active wire replacement. Preserve V1/machine contracts and generic cancellation; CANCELLED has no public Error/result. AI direct-await/no-result-tombstone, provider deadline, stable failed closure and separate metadata retention remain. Storage/cleanup, consent HTTP/replay and D6 option1 business terminal behavior are selected, not implemented. Interview policies now select logical identity,120s configurable timeout, metadata-only unpublished IO,
joint-error precedence and pre-dispatch/lost-observation closure; late-failed metadata cleanup is
selected. Exact private binding/codec/liveness/dispatch/clock/NULL/error/storage/proof remain open.
Usage/token/cost/quota features are deferred. Full DN-001 activation/implementation is not complete.

## Stop Conditions

Do not activate selected wire fields/codes or choose grace, liveness proof or AI metadata/error/terminal mappings beyond the explicitly approved interview policies. The future120s default is selected design, not permission to edit current provider defaults. No AI-result durable digest/tombstone, webhook/callback/result queue/provider polling/lookup, raw late IO or indefinite AI late-metadata retention. Command storage/cleanup and consent HTTP/replay are approved design only; machine-source activation and physical AI mapping remain separate. Do not delete actual data, implement SQL/scheduler, mutate immutable predecessors/auth/product code or CS-BE frontmatter/historic matrix/pins. No G1/G2/test/runtime authority follows from this doc revision or reviewer APPROVE.

## Validation Commands

Docs checker; task metadata/current-approved-scope baseline; offline contracts validate/check and boundaries; git diff --check. Assert frozen/wire/generated/runtime/tests, CS-BE frontmatter/31 historical matrix rows/45 steps/six pins and historical packet body preservation; its current entry/plan/summary may synchronize under the explicit six-path revision. Preserve exact original V1 semantic body and prior receipts. Check REVIEW lineage/approved choices/pending boundaries separately; existing contracts CLI does not consume this manifest. Independent read-only review; no runtime tests/DB/browser or behavioral RED for this documentation update.

## Acceptance Criteria

Approved cancellation flow and FE warning/race/refetch/activation notes are concrete and discoverable. Old manifest/wire/generated sources remain unchanged. New amendment is clearly REVIEW, not active or implemented; unresolved decisions have explicit boundaries and the next decision is explained. Applicable validation passes, current-state accurately distinguishes policy from runtime, and all original dirty work is preserved.

## Active teamwork summary

Human selected public wire activation only on2026-10-24. A0 delivered the exact three confirmation
operations/two public schemas, pinned FROZEN successor guard and regenerated public types. Existing
Auth/V1/foundation/internal/fixtures and internal generated bytes are preserved. Independent reviewer
APPROVE_WIRE_ACTIVATION_ONLY found no actionable issue and independently validated contracts/drift.
Tooling baseline33 cases26 PASS/7 failures (one Id oracle corrected to frozen semantics), then nine
new guard/generator cases GREEN. Typecheck/lint (20 existing warnings), contracts and docs/metadata/
boundaries/diff PASS. Full local governance is158/160 PASS after sandbox Git fixture failures; two remaining LF/CRLF
docs-lifecycle tests fail in unchanged HEAD checker/tests outside this scope. Contract cases33/33 PASS. Command-specific TEMP original receipts are not cross-command available; no
original-baseline PASS or dirty-content hash proof is fabricated. HEAD source baseline/initial dirty
inventory and durable task records provide the explicitly limited audit trail.

CS-BE physical/test packet remains a candidate:122 groups+8 aliases; feature tests NOT_WRITTEN,
baseline NOT_RUN. G1/fourth test path/private physical mapping/G2/runtime remain unapproved. No FE,
AI/DB/business source/provider/package/environment/Git mutation or transfer of historical review authority.

## Final Report Format

TASK / TYPE / STATUS / SUMMARY / FILES CHANGED (task-local and initial dirty) / ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES / VALIDATION (actual exits/warnings/limits) / BLOCKERS / FOLLOW-UP TASKS / CURRENT-STATE UPDATED.

## Final report — 2026-10-19

Historical initial cancellation-policy checkpoint below; the later option-B continuation supersedes
only its pending AI-run policy description, not its original evidence or authority boundaries.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL. Requested approved-policy update and FE handoff complete; successor release remains REVIEW, not FROZEN/implemented.
- **SUMMARY:** Added the narrow consented-approval cancellation exception for affected unfinished CONTROL_SCRIPT Jobs. Atomic approval/cancellation, fail-closed consent targeting, late-publication fencing, success-first history preservation, no public result/error for CANCELLED, no automatic regeneration/provider-stop promise. Generic cancelJob and Profile/Angle policies remain unchanged. FE notes specify conditional warning, activation gate, single approved atomic command, acknowledgement/refetch and race handling.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. Initial dirty work is preserved: package-lock.json, package.json, server/README.md, server/src/app/bootstrap/start-backend.ts, server/src/app/server/http.ts, server/src/fastify-app.ts, server/src/app/server/swagger.ts, tasks/BE-SWAGGER-UI-01.md, tasks/CS-BE-01.md, tests/backend-swagger.test.ts, tests/database/backend-swagger.test.ts. The initial current-state was also dirty and receives only this task's factual additions. Own new task was present when the immutable original inventory was captured.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Original-baseline scope/preservation checks bind all five exact task-local paths and309 pre-existing protected hashes. No FE/runtime/AI/DB/Git/dependency mutation. CS-BE-01 hash remains3835bc1b50c72c4af59cf30622832f87612f595ca950889f774bbce08925c310.
- **CONTRACT MODIFICATIONS:** New REVIEW successor manifest and approved-policy/FE sections plus registry. Frozen V1 predecessor remains byte-identical at44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5. Original semantic body is retained verbatim apart from a clearly delimited amendment notice; policy extension is appended. Public/internal OpenAPI, shared schemas, generated types and Auth manifests unchanged. No new HTTP field/endpoint/state/error or AI-run lifecycle is invented.
- **VALIDATION:** node scripts/contracts.mjs validate/check, boundaries, docs, task metadata/original-baseline scope, git diff --check and policy/preservation assertions exit0. Existing focused control-script-contract plus docs-layout governance41/41, exit0/zero skips; this guards old wire and docs integrity, not new runtime behavior. It preceded the warning-only correction; final docs/policy/preservation checks and independent review cover the corrected wording. Initial review NEEDS_CHANGES P2 closed; final independent APPROVE for candidate-r2 only, not freeze/activation or affected-owner sign-off. Docs52/budget32/temporary excess20; existing LF→CRLF warnings on registry/current-state/untouched fastify-app. No behavioral RED or new executable tests for this document-only policy change; CS feature tests/DB/live-provider/browser NOT_RUN. Existing contracts CLI does not consume/validate this new REVIEW policy manifest; lineage/status/approved-boundary integrity is checked separately and this limitation remains explicit.
- **BLOCKERS:** Full successor freeze/activation awaits exact consent wire/replay/race protocol, AI-run lifecycle/timestamps and unconsented stale-completion handling. These choices are not silently supplied by this approved-policy update. No functional implementation is claimed.
- **FOLLOW-UP TASKS:** Next lifecycle decision: what ai_runs records while provider work continues after logical Job cancellation, how it terminates and recovers, and which timestamps/latency are recorded. Separately select the atomic consent transport before FE/BE activation. Then explicitly rebase affected CS-BE-01 acceptance/source pins while preserving old evidence and obtain separate G1/G2 authority. Generic API cancellation remains unchanged until any separately approved revision.
- **CURRENT-STATE UPDATED:** YES; approved partial policy/FE handoff, REVIEW readiness limits and next decisions recorded in place, with no runtime-readiness promotion.
- **EVIDENCE:** Ignored .recut-data/governance/CS-CONTRACT-CANCEL-02/{scope-baseline.json,before.json,policy-verification.json,review-candidate.json,review-candidate-r2.json,review.json,close-verification.json}; focused test log .recut-data/tmp/cs-cancel-contract-checks.log. Original sources/evidence are retained; no secrets recorded.

## Option B continuation report — 2026-10-19

Historical option-B checkpoint; the subsequent original-deadline decision below supersedes only
its pending deadline choice. Its receipts and other unresolved decisions remain unchanged.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL. Explicit human choice B recorded; successor remains REVIEW/HUMAN_APPROVED_PARTIAL.
- **SUMMARY:** An existing in-flight request is observed after consented Control Script Job cancellation. A result valid for its original accepted snapshot closes its AI run succeeded; classified failure/invalid result closes failed. The parent remains CANCELLED, with no Script/version/public error/result or automatic retry/new call. Job cancellation and provider-observation time boundaries are separate; exact deadline/recovery/clock/retention mapping remains open. Normal non-cancelled publication and Profile/Angle semantics unchanged. FE uses public Job/project state, never internal run success as readiness.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All were already dirty from the preceding policy work. The11 pre-existing Swagger/CS paths listed in the initial report remain untouched; the16-path incoming inventory and five pre-edit texts are preserved in ai-run-b-baseline.json/ai-run-b-before.json.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Same exact allowed/protected paths and metadata authority; body authority/STOP revised only to record the explicit B choice. All309 pre-existing protected hashes, original frozen manifest, CS-BE task and prior close receipt preserved. No runtime/FE/AI code, DB/schema/migration, machine/generated contract, dependency or Git mutation.
- **CONTRACT MODIFICATIONS:** REVIEW successor gains approvedAiRunPolicy and the two AI-run/timestamp decisions become PARTIALLY_RESOLVED. Prior approvedPolicy cancellation object is unchanged. Consent wire and unconsented-stale decisions remain UNRESOLVED. No duration, grace window, new error/state/endpoint, recovery algorithm or private-output retention rule is invented.
- **VALIDATION:** Fresh docs, task metadata/current-run scope, offline contracts validate/check, boundaries, git diff --check and preservation/approval-boundary checks exit0. Existing warnings: Markdown52, temporary excess20/budget32 and LF→CRLF warnings on registry/current-state/untouched fastify-app. No new executable tests or behavioral RED for this document-only continuation; prior41/41 is historical only, not rerun B behavior evidence. Independent read-only reviewer APPROVE/no findings for ai-run-b-candidate.json; no freeze, affected-owner sign-off, runtime or G1/G2 approval. Existing CLI validates unchanged V1/wire, not this unregistered REVIEW manifest; separate receipt checks its status/lineage/selected-policy boundaries.
- **BLOCKERS:** Activation/freeze still requires finite request observation and interrupted/late-outcome recovery, private retention/error/clock details, atomic consent wire and unconsented-stale policy. None blocks recording the selected B principle.
- **FOLLOW-UP TASKS:** Choose the observation deadline/cancellation-grace and restart/late-response closure policy next; never requeue the cancelled Job or infer remote abort/no cost from local timeout. Then resolve retention/wire/unconsented-stale details before successor freeze and explicit CS-BE acceptance rebase/G1/G2.
- **CURRENT-STATE UPDATED:** YES; selected B, separate timing concepts and remaining gates/next decision updated in place, no runtime promotion.
- **EVIDENCE:** Retained all prior records; added ai-run-b-baseline.json, ai-run-b-before.json, ai-run-b-candidate.json, ai-run-b-review.json and ai-run-b-close.json under the same ignored task evidence directory. Post-review changes are reporting/current-state only.

## Original deadline continuation report — 2026-10-19

Historical deadline checkpoint; the later interrupted-observation decision below resolves only
the selected recovery outcome, retaining these receipts and other open mappings.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL; REVIEW successor updated from explicit choice "Tôi chọn Giữ hạn chờ gốc".
- **SUMMARY:** Keep the finite deadline originally applied at provider-request dispatch. Logical Job cancellation/repeated consent/restart cannot create a fresh budget; no reset/extension/shortening or separate cancellation grace. Completion/error may arrive earlier.30/5/25 is illustrative only, not an approved timeout value. Parent cancellation/B outcome/FE policies unchanged.
- **FILES CHANGED:** Same five exact allowed paths: tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All were already dirty;16-path incoming inventory and their pre-edit texts retained in original-deadline-baseline.json/original-deadline-before.json. The11 pre-existing Swagger/CS paths named in the initial report remain untouched.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Metadata scope/ownership unchanged; body authority/STOP updated only for the selected deadline rule. All309 protected/pre-existing hashes and prior B close preserved; no runtime/FE/AI/test/DB/schema/migration/dependency/Git mutation.
- **CONTRACT MODIFICATIONS:** Added approvedRequestDeadlinePolicy and matching semantic/registry/current-state decision; old cancellation/FE/B outcome objects preserved except the B composite deadline-resolution pointer. V1 predecessor remains byte-identical; public/internal/schema/generated sources unchanged. REVIEW remains unregistered with existing contracts CLI; no wire/activation/freeze or G1/G2 approval.
- **VALIDATION:** Fresh docs, metadata/current-run scope, contracts validate/check, boundaries, diff and preservation/boundary assertions exit0; independent read-only reviewer APPROVE/no findings for original-deadline-candidate.json. No new/rerun tests, behavioral RED, DB/HTTP/provider calls; original41/41 is historical. Docs52/budget32/excess20 and existing LF→CRLF warnings retained. New REVIEW policy integrity is audited separately from unchanged V1/wire CLI checks.
- **BLOCKERS:** Numeric timeout/configuration selection, precise clock/persistence/timeout mapping, restart/pre-dispatch/late-after-resolution handling, private retention, consent wire and unconsented-stale remain open. No completedAt/failure-code or orphan-run algorithm is invented.
- **FOLLOW-UP TASKS:** Choose interrupted observation/restart recovery next; never requeue/resubmit the CANCELLED parent or restart the original wait budget. Remaining mapping/wire decisions still gate freeze and the explicit CS-BE acceptance rebase/G1/G2.
- **CURRENT-STATE UPDATED:** YES; selected original deadline, remaining recovery details and next decision reflected in place without runtime-readiness promotion.
- **EVIDENCE:** Existing receipts retained. Added original-deadline-baseline.json, original-deadline-before.json, original-deadline-candidate.json, original-deadline-review.json and original-deadline-close.json under the ignored task evidence directory. Post-review changes are report/summary/current-state only.

## Interrupted observation continuation report — 2026-10-19

Historical interrupted-observation checkpoint; the stable-failed decision below resolves only
whether later evidence changes an already failed run. Earlier receipts remain unchanged.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL, successor REVIEW. Explicit choice "Đóng R1 thành failed do gián đoạn" recorded.
- **SUMMARY:** Recovery closes only the attributable running observation whose exact old request can no longer be tracked. R1 failed means observation interrupted, not proof of remote failure/abort/no charge. Parent remains CANCELLED without public Error/result; no provider lookup/resubmission/requeue/new run/artifact, terminal/live/newer-run overwrite or fresh deadline budget. Closure need not wait for the old deadline once interruption is confirmed.
- **FILES CHANGED:** Same five paths: tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All pre-existing dirty; incoming16-path inventory/pre-edit texts captured separately. The11 Swagger/CS paths named earlier remain unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Metadata scope/protections unchanged; body authority/STOP changed only for the explicit recovery choice.309 protected/pre-existing hashes and original-deadline-close receipt preserved. No source/test/FE/AI/DB/schema/generated/Git/dependency mutation.
- **CONTRACT MODIFICATIONS:** Added approvedInterruptedObservationRecovery and matching semantic/registry/current-state rule. Cancellation, FE handoff, B outcomes and original-deadline object preserved except composite resolution pointer. Exact identity/liveness/error/clock/persistence/cost/latency/retention and later provider evidence remain open; no new failure code/time/field is selected. Frozen V1 and public/internal machine contracts remain byte-identical.
- **VALIDATION:** Fresh docs/metadata/new-run scope, contracts validate/check, boundaries, diff and policy/preservation assertions exit0. Independent read-only review APPROVE/no findings for interrupted-run-candidate.json. Markdown52/budget32/excess20 and existing LF→CRLF warnings retained. No new/rerun tests, runtime/DB/HTTP/provider calls or behavioral RED; prior41/41 is historical. Existing CLI checks unchanged V1/wire, not the unregistered REVIEW policy; separate receipts bind the policy/lineage/approval limits.
- **BLOCKERS:** Late-after-closure/timeout handling, private retention, exact interruption/error/clock/persistence and identity/liveness proof, consent wire and unconsented-stale still gate freeze. No active runtime or liveness implementation claimed.
- **FOLLOW-UP TASKS:** Choose whether late valid provider evidence changes an already failed AI run or is recorded separately without changing its terminal state. No such rewrite/retention is authorized yet; parent CANCELLED/no-publication/no-replay invariants remain. Resolve remaining mappings/wire, then explicitly rebase CS-BE acceptance before separate G1/G2.
- **CURRENT-STATE UPDATED:** YES; selected interrupted closure, remaining limits and next decision updated, no runtime promotion.
- **EVIDENCE:** Retain all old records; add interrupted-run-baseline.json, interrupted-run-before.json, interrupted-run-candidate.json, interrupted-run-review.json and interrupted-run-close.json in the ignored task directory. Final post-review edits are reporting/current-state only.

## Stable failed run continuation report — 2026-10-19

Historical stable-failed checkpoint; the later metadata-only choice below selects content class,
without changing failed-state semantics or the earlier receipts.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL; successor REVIEW/HUMAN_APPROVED_PARTIAL. Explicit choice "Giữ R1 failed" recorded.
- **SUMMARY:** Once R1 is validly closed failed, late valid evidence cannot promote it to succeeded, reopen it, reclassify the original failure or replace its closure time. Parent remains CANCELLED; no Script/public result/error, replacement run/attempt, provider lookup/replay/requeue or fresh budget. This does not choose when timeout initially closes a run or authorize late-evidence storage/deletion.
- **FILES CHANGED:** Same five exact paths: tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All initially dirty; incoming16-path inventory/pre-edit texts retained. The11 pre-existing Swagger/CS paths named in the initial report remain unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Scope/protection metadata unchanged; body authority/STOP records only the selected state-preservation decision.309 protected/pre-existing hashes, frozen V1 and prior interrupted-run close preserved. No runtime/FE/AI/test/DB/schema/generated/dependency/Git mutation.
- **CONTRACT MODIFICATIONS:** Added approvedLateFailedRunPolicy and matching semantic/registry/current-state notes. Prior cancellation/deadline/FE policies unchanged; B and interrupted recovery change only their composite resolution pointers. No new audit field/callback endpoint, timeout/error/clock/persistence mapping or retention rule; consent wire/unconsented stale remain unresolved.
- **VALIDATION:** Fresh docs, task metadata/current-run scope, offline contracts validate/check, boundaries, diff and policy/preservation assertions exit0. Independent read-only review APPROVE/no findings for late-failed-candidate.json. Docs52/budget32/temporary excess20 and existing LF→CRLF warnings retained. No tests rerun, behavioral RED, DB/HTTP/provider calls; prior41/41 historical only. Existing CLI checks unchanged V1/wire, not this unregistered REVIEW policy; separate assertions bind its decisions, lineage and approval limits. Review does not imply freeze/activation/affected-owner or G1/G2 approval.
- **BLOCKERS:** Private late-evidence retention, exact identity/liveness/error/clock/persistence, consent wire and unconsented-stale handling still gate freeze/implementation. No runtime capability claimed.
- **FOLLOW-UP TASKS:** Choose private retention of late evidence: no additional retention, sanitized metadata or separately restricted output. Do not infer deletion of existing evidence, new public fields or retention durations. Resolve remaining mappings/wire before freeze and explicit CS-BE acceptance/source-pin rebase with separate G1/G2.
- **CURRENT-STATE UPDATED:** YES; approved stable-failed policy, remaining gates and next retention decision updated in place without runtime promotion.
- **EVIDENCE:** Earlier receipts retained; added late-failed-baseline.json, late-failed-before.json, late-failed-candidate.json, late-failed-review.json and late-failed-close.json in the ignored task directory. Post-review edits are reporting/current-state only.

## Metadata-only continuation report — 2026-10-19

Historical metadata-only checkpoint; the seven-day continuation below selects duration only.
Earlier receipts and unresolved anchor/cleanup/mapping boundaries are preserved.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL; successor REVIEW/HUMAN_APPROVED_PARTIAL. Explicit choice "Chỉ lưu metadata" recorded.
- **SUMMARY:** Only sanitized private metadata may be retained for naturally arriving provider evidence after the exact cancelled Script run was validly closed failed. No raw output/Script/scenes, prompt/secrets/unsanitized errors as late evidence, including diagnostic logs/traces. R1 failed/original closure history and parent CANCELLED preserved; no artifact/provider lookup/replay/replacement/fresh budget. No deletion of prior records or change to other run IO retention.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All five initially dirty; incoming16-path inventory/pre-edit texts retained. The11 pre-existing Swagger/CS paths named in the initial report are unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Same scope/protection metadata; authority/STOP revised only for the human metadata-only selection.309 protected/pre-existing hashes, frozen V1 and prior late-failed close preserved. No runtime/FE/AI/test/DB/schema/generated/dependency/Git mutations.
- **CONTRACT MODIFICATIONS:** Added approvedLateEvidenceRetentionPolicy and matching semantics/registry/current-state; prior selected policies preserved except composite retention-resolution pointers. Exact field/schema/storage/access mechanics, lifetime/cleanup, identity/error/clock/usage/cost mapping remain unresolved. No new public field/callback API, runtime activation or G1/G2 authority.
- **VALIDATION:** Fresh docs, metadata/current-run scope, offline contracts validate/check, boundaries, diff and policy/preservation assertions exit0. Independent read-only r1 review found P3 unapproved finite-lifetime wording; removed only "finite", immutable r2 APPROVE/no remaining findings. Final checks cover that correction and reporting/current-state updates. Docs52/budget32/temporary excess20 and existing LF→CRLF warnings retained. No tests rerun, behavioral RED or DB/HTTP/provider calls; original41/41 remains historical. Existing CLI checks unchanged V1/wire, not this unregistered REVIEW manifest; separate assertions cover its policy/lineage/protection limits. Review is not affected-owner sign-off/freeze/activation.
- **BLOCKERS:** Exact metadata lifetime/cleanup/fields/storage and identity/liveness/error/clock/usage/persistence, consent wire and unconsented-stale handling still gate successor freeze/implementation.
- **FOLLOW-UP TASKS:** Choose metadata retention duration/cleanup next; no numeric period or deletion of prior records inferred. Resolve remaining mappings/wire before freeze and explicit CS-BE acceptance/source-pin rebase with separate human G1/G2.
- **CURRENT-STATE UPDATED:** YES; metadata-only policy, remaining gates and next lifetime decision updated in place without runtime promotion.
- **EVIDENCE:** Prior receipts retained; metadata-only-baseline.json, metadata-only-before.json, metadata-only-candidate.json, metadata-only-candidate-r2.json, metadata-only-review.json and metadata-only-close.json in the ignored task directory. Post-review changes are task summary/report/current-state only.

## Seven-day retention continuation report — 2026-10-19

Historical duration checkpoint; the subsequent BE receipt/recording choice below selects the logical
anchor only, without rewriting this evidence or deciding exact timestamp/duplicate/cleanup mapping.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL; successor REVIEW/HUMAN_APPROVED_PARTIAL. Human selected seven days for the current course project.
- **SUMMARY:** Sanitized private late-evidence metadata has a selected seven-day period. No automatic future duration change, retention anchor/clock/duplicate rule or cleanup implementation is inferred. R1 failed/original failure/closure history, parent CANCELLED and metadata-only/no-publication/no-provider-replay preserved; no existing data deleted now.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All five initially dirty. Incoming16-path inventory/pre-edit texts retained; the11 Swagger/CS paths named in the initial report remain unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Scope/protection metadata unchanged; body authority/STOP revised only for this seven-day choice.309 protected/pre-existing hashes, frozen V1 and prior metadata-only close preserved. No runtime/FE/AI/test/DB/schema/generated/dependency/Git mutation or cleanup/deletion.
- **CONTRACT MODIFICATIONS:** Added approvedLateMetadataRetentionPeriod.durationDays=7 and matching semantic/registry/current-state; earlier selected policies unchanged except four composite duration-resolution pointers. Anchor/clock/day calculation, duplicate expiry, cleanup mechanism/schedule and exact fields/storage/access/mappings remain unresolved. No wire/API/DB field, activation or G1/G2 approval.
- **VALIDATION:** Fresh docs, task metadata/current-run scope, offline contracts validate/check, boundaries, diff and preservation/policy assertions exit0. Independent read-only duration review APPROVE/no findings for retention-seven-days-candidate.json; final edits limited to task summary/report/current-state. Docs52/budget32/temporary excess20 and existing LF→CRLF warnings retained. No tests rerun, behavioral RED, DB/HTTP/provider calls; original41/41 historical only. Existing CLI guards unchanged V1/wire, not this unregistered REVIEW policy; separate assertions cover selected duration, prior policy/preservation and unresolved mapping boundaries. Review does not grant freeze/activation/affected-owner sign-off.
- **BLOCKERS:** Retention anchor/clock/duplicate/cleanup, exact fields/storage and identity/liveness/error/usage/persistence, consent wire and unconsented-stale handling still gate successor freeze/implementation.
- **FOLLOW-UP TASKS:** Choose the seven-day retention starting point next, then exact expiry/cleanup handling. No scheduler/deletion or DB storage is authorized by this duration selection. Resolve remaining mappings/wire before freeze and explicit CS-BE acceptance/source-pin rebase with separate G1/G2.
- **CURRENT-STATE UPDATED:** YES; selected course-project period, remaining gates and next anchor decision updated in place without runtime promotion.
- **EVIDENCE:** Earlier receipts retained. Added retention-seven-days-baseline.json, retention-seven-days-before.json, retention-seven-days-candidate.json, retention-seven-days-review.json and retention-seven-days-close.json under the ignored task evidence directory.

## BE receipt and recording anchor report — 2026-10-19

Historical anchor checkpoint; the duplicate-expiry continuation below selects expiry stability only.
Earlier receipts and unresolved identity/storage/clock/cleanup boundaries remain preserved.

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL; successor REVIEW/HUMAN_APPROVED_PARTIAL. Human selected "Từ lúc BE nhận và ghi metadata".
- **SUMMARY:** Seven-day sanitized late-metadata retention starts at the logical BE receipt-and-recording event, not provider completion, R1 failure or Job cancellation. Exact timestamp/clock/day/transaction/commit mapping and duplicate expiry/cleanup stay open. R1 failed/original closure, parent CANCELLED, metadata-only and no-publication/no-provider-replay preserved; no cleanup/deletion executed.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All five initially dirty; incoming16-path inventory/pre-edit texts retained. The11 Swagger/CS paths named in the initial report are unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Scope/protection metadata unchanged; authority/STOP revised only for the selected logical anchor.309 protected/pre-existing hashes, frozen V1 and prior seven-day close preserved. No runtime/FE/AI/test/DB/schema/generated/dependency/Git mutation, storage design or data deletion.
- **CONTRACT MODIFICATIONS:** Added approvedLateMetadataRetentionAnchor with BE receipt/recording required and matching semantic/registry/current-state. Prior selected policies preserved except five composite anchor-resolution pointers. No first-seen/dedup/expiry reset policy, exact clock or new public/DB field/API is selected. Duration remains7 and successor remains REVIEW.
- **VALIDATION:** Fresh docs, task metadata/current-run scope, offline contracts validate/check, boundaries, diff and policy/preservation assertions exit0. Independent read-only anchor review APPROVE/no findings for retention-be-receipt-candidate.json; final edits are task summary/report/current-state only. Docs52/budget32/temporary excess20 and existing LF→CRLF warnings retained. No tests rerun, behavioral RED, DB/HTTP/provider calls; original41/41 historical only. Existing CLI checks unchanged V1/wire, not the unregistered REVIEW manifest; separate assertions cover selected anchor, duration/policy/preservation and unresolved mapping limits. Review does not grant freeze/activation/affected-owner or G1/G2 approval.
- **BLOCKERS:** Exact timestamp/clock/day/transaction/duplicate/cleanup, fields/storage and identity/liveness/error/usage/persistence, consent wire and unconsented-stale handling still gate successor freeze/implementation.
- **FOLLOW-UP TASKS:** Choose how duplicate late metadata affects expiry, then pin exact clock/persistence and cleanup. No first-seen/reset rule or scheduler/storage is inferred. Resolve remaining mappings/wire before freeze and explicit CS-BE acceptance/source-pin rebase with separate G1/G2.
- **CURRENT-STATE UPDATED:** YES; logical retention anchor, remaining gates and next duplicate-expiry decision updated without runtime promotion.
- **EVIDENCE:** Earlier receipts retained; retention-be-receipt-baseline.json, retention-be-receipt-before.json, retention-be-receipt-candidate.json, retention-be-receipt-review.json and retention-be-receipt-close.json under the ignored task evidence directory.

## Fixed duplicate expiry report — 2026-10-19

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL; successor REVIEW/HUMAN_APPROVED_PARTIAL. Human agreed to preserving initial expiry on the same duplicate result.
- **SUMMARY:** Same duplicate late metadata preserves its original BE recording anchor/expiry; repeated receipt and replay after expiry grant no fresh seven-day window. No inferred collapse of distinct evidence/runs, dedup key/storage/action after expiry or cleanup. Prior metadata-only/seven-day/anchor, R1 failed/original closure, Job CANCELLED and no provider replay/publication preserved. Read-only explanations of Error/retryable, AI-run and timestamps do not select pending policy mappings.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md. All five initially dirty; incoming16-path inventory/pre-edit texts retained. The11 Swagger/CS paths named in the initial report remain unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Scope/protection metadata unchanged; body authority/STOP revised only for the explicit duplicate-expiry agreement.309 protected/pre-existing hashes, frozen V1 and prior anchor-close preserved. No runtime/FE/AI/test/DB/schema/generated/dependency/Git mutation or data deletion.
- **CONTRACT MODIFICATIONS:** Added approvedLateMetadataDuplicateExpiry and matching semantic/registry/current-state. Earlier approved policy objects unchanged except two duplicate-expiry resolution pointers. No evidence identity/dedup key/matching, storage update/post-expiry action, cleanup/error/timestamp mapping or public/DB field/API is selected. REVIEW/G1/G2 unchanged.
- **VALIDATION:** Fresh docs, metadata/current-run scope, offline contracts validate/check, boundaries, diff and policy/preservation assertions exit0. Independent read-only duplicate-expiry review APPROVE/no findings for retention-duplicate-fixed-candidate.json; final edits limited to task summary/report/current-state. Docs52/budget32/temporary excess20 and existing LF→CRLF warnings retained. No tests rerun, behavioral RED, DB/HTTP/provider calls; original41/41 historical only. Existing CLI guards unchanged V1/wire, not this unregistered REVIEW policy; separate assertions cover new choice and policy/lineage/preservation. Review is not freeze/activation/affected-owner/G1/G2 approval.
- **BLOCKERS:** Private interrupted-run diagnostic and timestamp persistence mapping, metadata evidence identity/dedup/storage/cleanup, run liveness, consent wire and unconsented-stale still gate successor freeze/implementation.
- **FOLLOW-UP TASKS:** Resolve minimal interrupted-run diagnostics and timestamp mapping, then remaining metadata dedup/storage/cleanup and consent/unconsented-stale protocol. CANCELLED public Job has no Error and is not retried; do not infer a private R1 error code/retryable field from explanatory examples. Explicit CS-BE acceptance/source-pin rebase and separate G1/G2 remain necessary before implementation.
- **CURRENT-STATE UPDATED:** YES; selected fixed duplicate expiry, unresolved diagnostics/time boundaries and next work reflected in place without runtime promotion.
- **EVIDENCE:** Earlier receipts retained; retention-duplicate-fixed-baseline.json, retention-duplicate-fixed-before.json, retention-duplicate-fixed-candidate.json, retention-duplicate-fixed-review.json and retention-duplicate-fixed-close.json in the ignored task evidence directory.

## Direct-await/no-tombstone revision report — 2026-10-20

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT with explicit BE-plan documentation synchronization / PARTIAL. Requested documentation/plan update complete; successor remains REVIEW/HUMAN_APPROVED_PARTIAL.
- **SUMMARY:** Recorded human-approved direct await/no tombstone, no durable result-redelivery ingress/digest ledger/callback/queue/polling and no indefinite metadata exception. Preserve exact lifecycle guards, cancelled Job/no publication, stable failed run, original deadline and seven-day naturally observable metadata. Narrow earlier post-cleanup fingerprint recognition to actual direct internal processing; retain original expiry for an existing receipt. Command idempotency/replay remains separate. Current CS-BE revision3 supersedes older active tombstone/optional-fence/claimed NULL/liveness proposals without rewriting historical packet bodies.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. All six were initially dirty; incoming16-path inventory retained. The10 other dirty Swagger/package paths remain byte-identical: package-lock.json, package.json, server/README.md, server/src/app/bootstrap/start-backend.ts, server/src/app/server/http.ts, server/src/fastify-app.ts, server/src/app/server/swagger.ts, tasks/BE-SWAGGER-UI-01.md, tests/backend-swagger.test.ts, tests/database/backend-swagger.test.ts.
- **ALLOWED PATH VIOLATIONS:** NONE under the explicit2026-10-20 six-path authority revision and its newly captured baseline; old baseline bindings were not reused as if unchanged.
- **PROTECTED PATH MODIFICATIONS:** One explicitly approved documentation scope revision: tasks/CS-BE-01.md moved from this task's protected paths into exact allowed paths for plan synchronization only. No other protection lowered or product/protected source modified. Its own BE frontmatter/31 historic rows/45 steps/six pins and historical revision2 packet body remain unchanged.514 outside inventory files and80 prior JSON receipts preserved.
- **CONTRACT MODIFICATIONS:** REVIEW manifest adds approvedDirectAwaitScope and narrows duplicate-expiry scope; matching semantic/registry/current-state/plan text updated. Frozen V1 predecessor/raw semantic body, Auth/wire/schema/generated inputs preserved. No endpoint/field/error/timeout/storage choice, physical cleanup or freeze/activation is invented; existing contracts CLI still guards V1/wire, not this unregistered REVIEW manifest.
- **OUT-OF-SCOPE CHANGES:** NONE. No runtime/FE/AI/test/DB/schema/migration/package/Git mutation or actual data deletion; no browser/server/container/provider call. Old proposal/test/review receipts stay historical.
- **VALIDATION:** Fresh docs, CONTRACT metadata/current-approved-scope, BE metadata, offline contracts validate/check, boundaries and git diff --check exit0; separate policy/scope/514-file/80-receipt/V1-body/31-row45-step6-pin assertions PASS. Initial read-only review NEEDS_CHANGES: P2 explicit applicable-successor freeze/activation or approved V1 scope split before dependent acceptance/runtime; P3 stale unchanged-CS-task validation text. Both corrected in immutable r2; independent reviewer APPROVE/no remaining findings. Post-review edits are summaries/reports/current-state gate prose only. Docs52/budget32/temporary excess20; existing LF→CRLF warnings retained. No product tests/behavioral RED or DB/race/TTL/deletion/liveness proof claimed.
- **TEST CONTRACT / BASELINE / COVERAGE:** Historical Test Contract revision1 remains PROPOSED;31 rows and prior12+11 proposed case tables retained as historical. Six current CS-DS design groups PLANNED, not executable tests. Four Script feature test files remain absent/NOT_WRITTEN; feature baseline/final NOT_RUN. G1/G2 NOT_APPROVED.
- **BLOCKERS:** Exact execution-loss proof/private errors/time/storage/cleanup, shared consent wire and unconsented-stale policy remain open. Dependent acceptance/runtime requires applicable successor FROZEN+activation authority or an explicitly approved unchanged-V1 scope split, then exact G1 and later G2; no blanket freeze of unrelated optional mappings.
- **FOLLOW-UP TASKS:** Use CS-BE direct-await revision3 to finish one minimal mapping packet, bind approved acceptance sources and obtain exact test-first scope. Do not reopen tombstone or durable redelivery work; do not infer implementation permission from this human doc request or review verdict.
- **CURRENT-STATE UPDATED:** YES; current policy/scope, remaining blockers, fresh verification and next test-first sequence updated in place with no runtime-readiness promotion.
- **EVIDENCE:** Ignored .recut-data/governance/CS-CONTRACT-CANCEL-02/direct-await-{before,baseline,candidate,candidate-r2,review-r1,review,close}.json. New baseline follows the explicit metadata revision; previous five-path hash and all original bytes/receipts retained. Temporary helpers removed after verified close.

## JSONB command replay selection report — 2026-10-22

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL. Human storage selection and documentation sync complete; successor remains REVIEW and protocol/runtime delivery is not complete.
- **SUMMARY:** Recorded option B for business command replay in existing JSONB because the DB structure is fixed. New table/column/index/schema/migration work and the separate replay-table task are not selected. CS-BE current entry/D7 now give a proposed original-target/saved-snapshot/project-lock protocol, immutable/private projection obligations and six planned JSONB cases. Approved-no-op and consent-before-any-Script carriers are explicitly not solved by creating fake artifacts or changing approved content/input. Historical table proposal/A6 snapshot retained and labelled superseded for storage only; no new independent review verdict claimed.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. All six were pre-existing dirty paths. New ignored baseline/before/validation/candidate/close JSON evidence lives only in .recut-data/governance/CS-CONTRACT-CANCEL-02/jsonb-replay-20261022-r1/.
- **OTHER PRE-EXISTING DIRTY PATHS PRESERVED:** README.md; package.json; package-lock.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; server/src/app/server/swagger.ts; tasks/BE-DEVELOPER-GUIDE-01.md; tasks/BE-SWAGGER-UI-01.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts. Initial dirty set18;514 outside inventoried files and104 prior CS receipts retained. Original source/frontmatter/Test Contract/plan sections and old D7 body remain intact apart from explicitly permitted current planning/status notices.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Exact six-path authority/protections unchanged. No runtime/FE/AI/test/checker/schema/migration/dependency/.env/Git mutation, SQL execution, cleanup or provider call.
- **CONTRACT MODIFICATIONS:** REVIEW manifest adds approvedCommandReplayStorage plus a partially resolved JSONB mapping item; semantic/registry/current-state and current plan reflect the human choice. Prior approved manifest policies remain unchanged; V1 predecessor SHA25644c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5, public/internal OpenAPI, schemas/generated and generic cancellation remain unchanged. No new wire field/code, freeze/activation or implementation permission.
- **VALIDATION:** Docs; CONTRACT and BE metadata; scope against this run's original520-file baseline; offline contracts validate/check; boundaries; diff; separate JSONB-policy/preservation assertions all exit0. Scope exactly six paths. Existing control-script-contract and docs-layout governance41/41 PASS, zero skips. Separate assertions retain old policy objects,104 receipts, CS-BE frontmatter/31-group Test Contract/45-step plan/six pins, old D7 body, F1/F2/F3 and current .env/HEAD/stashes. Existing Markdown52/budget32/excess20 and LF-to-CRLF warnings remain. Existing CLI/guard tests validate V1/wire/docs integrity, not activation or feasibility of this REVIEW JSONB protocol. New independent A6 review NOT_RUN; old verdicts remain bound to old hashes.
- **TEST CONTRACT / BASELINE / COVERAGE:** Historical revision1 and original acceptance retained; six CS-JB groups are PLANNED only. Feature tests NOT_WRITTEN; feature baseline NOT_RUN. No transaction/race/restart/cleanup or live DB/provider proof is claimed. Source rebinding and exact G1 remain required before executable acceptance; G2 remains separate.
- **BLOCKERS:** Storage medium is selected. Exact JSONB carriers/lookup/locking/immutability/privacy/retention, approved no-op/no-Script consent, other lifecycle/error/clock/cleanup/consent-wire/unconsented-stale mappings still need reviewed design and proof. Applicable successor freeze/activation or approved unchanged-V1 slice, G1 and G2 remain unopened.
- **FOLLOW-UP TASKS:** Finish the minimal JSONB protocol within existing columns, with no automatic replay-table fallback or new migration task. Then bind approved acceptance, obtain exact G1 test scope and baseline, and later exact G2 runtime paths. Do not reopen result tombstones or provider redelivery.
- **CURRENT-STATE UPDATED:** YES, selected JSONB/no DB change, pending physical proof, latest offline gates and next step updated in place; no runtime readiness promotion.

## Detailed JSONB protocol design report — 2026-10-22

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT design / PARTIAL. Item1's concrete design proposal is complete for human review; implementation/contract activation is not complete or approved.
- **SUMMARY:** Proposed one existing CONTROL_SCRIPT Job payload sidecar for save and consent receipts. Mandatory Script.jobId and retained fork provenance resolve save's original carrier; an existing consent-target J1 handles projects with no Script. Specified envelope/structural request identity, versioned domain outcomes, project-wide lookup and locking, transactional effects/receipt, read-only replay and crash windows, public/private/input/time isolation, architecture ports, retention/growth tradeoff and13 future acceptance groups. No approved Script row or fake Job is needed for receipt storage. Source audit exposes why generic createJob whole-payload comparison and updateJobStatus cannot be blindly reused. Exact physical mapping remains PROPOSED, not human/A6-approved.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six existing dirty paths only; new ignored baseline/before/validation/candidate/close evidence under .recut-data/governance/CS-CONTRACT-CANCEL-02/jsonb-protocol-design-20261022-r1/.
- **OTHER PRE-EXISTING DIRTY PATHS PRESERVED:** README.md; package.json; package-lock.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; server/src/app/server/swagger.ts; tasks/BE-DEVELOPER-GUIDE-01.md; tasks/BE-SWAGGER-UI-01.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts. Initial dirty set18. Original520-file inventory retained;514 outside paths and109 earlier receipts preserved. Original CS-BE frontmatter/31-group Test Contract/45-step plan/six pins, F1/F2/F3 and prior storage sketches preserved.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Metadata scope/protections unchanged. No source/test/checker/schema/migration/dependency/.env/Git mutation, new table/index, real API/server/worker/SQL/AI execution, or deletion/cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW-only proposedCommandReplayProtocol details and matching planning/semantic/registry/current-state text. Human-approved JSONB storage direction and all existing approved policy objects remain unchanged; exact carrier/key selection still false pending review. Prior V1/Auth/public/internal schemas/generated/accepted SQL remain unchanged. No new consent wire, namespace binding, response field, lifecycle/error/clock choice or freeze/activation/G1/G2 approval.
- **VALIDATION:** Offline docs, both task metadata, original current-run baseline scope (six paths), contracts validate/check, boundaries, diff and proposal/preservation assertions exit0. Existing docs-layout17/17 PASS, zero skips. Read-only source/frozen-fixture witness validates mandatory generation/fork job references and closed DTOs; shows input digest unchanged when a separate in-memory sidecar is appended and whole-payload equality no longer matches. This is an illustrative source consistency check, not real Postgres updates, timestamp preservation, duplicate API handling or restart/durability proof. Existing41/41 contract/docs run is historical, not rerun as a new full suite. Markdown52/budget32/excess20 and pre-existing LF-to-CRLF warnings remain.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original acceptance preserved. CS-RP-001..013 are PLANNED / NOT_WRITTEN / NOT_RUN; no executable feature tests. Feature baseline NOT_RUN; no design-model output is classified as behavioral RED/GREEN. Real transaction/race/restart/input/provider/projection cases are acceptance obligations after exact G1/G2, not preconditions that prevent authoring tests.
- **BLOCKERS:** Human review of Job-sidecar protocol, consent wire/operation binding/historical replay eligibility and other item2 lifecycle/error/clock/metadata-cleanup/D6 decisions remain. No claim that all DN-001 or current DB execution behavior is resolved. New independent A6 review NOT_RUN; prior verdicts stay hash-bound and historical.
- **FOLLOW-UP TASKS:** Review this written protocol's carrier/input/public-history isolation. If accepted, record only that narrow design approval, finish required item2 mappings and bind an applicable activated or explicitly approved unchanged-V1 slice for exact G1 tests/baseline, then G2 implementation. No replay-table fallback or new migration task.
- **CURRENT-STATE UPDATED:** YES, detailed design proposed, static evidence/limits and review/test-first next step updated; no runtime/readiness promotion.

## Seven-day business-command replay decision — 2026-10-22

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Human approved duration, not the expiry protocol or runtime.
- **SUMMARY:** Record seven days for successful command request/result snapshots. Separate it from AI late-metadata retention. Preserve frozen V1 and historical no-TTL proposals as historical; exact start/clock/renewal, expired-key recognition/response and cleanup remain unresolved. Deleting a complete receipt loses proof that an opaque key was seen; neither silent re-execution nor a retained command marker/new error is approved.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. All six were already dirty. The12 other initial dirty paths are preserved; new ignored evidence is in .recut-data/governance/CS-CONTRACT-CANCEL-02/command-replay-seven-days-20261022-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Original-baseline scope reports six allowed paths;514 outside file hashes and68 earlier task receipts are unchanged. No source/test/schema/migration/dependency/.env/Git edits or data cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW successor gains approvedCommandReplayRetentionPeriod and duration-resolution pointers. FROZEN V1/machine/generated contracts and prior AI/cancellation choices unchanged. No wire/key/error/marker/carrier approval or activation.
- **VALIDATION:** Fresh docs, both task metadata, original current-run baseline scope, contracts validate/check, boundaries, diff and preservation assertions exit0.514 outside files/68 earlier task receipts, original BE historical plan/matrix/pins/frontmatter, approved AI policies and .env/HEAD/stashes unchanged. Existing Markdown52/budget32/excess20 and LF-to-CRLF warnings remain. Earlier17/17 and41/41 suites are historical, not rerun; contract CLI checks V1/wire drift, not activation or semantic completeness of this REVIEW manifest. No feature test, behavioral baseline or runtime/DB/AI execution.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45-step plan/six pins and13 proposed replay cases preserved. Expiry cases await policy; feature tests NOT_WRITTEN, baseline NOT_RUN. No independent review rerun.
- **BLOCKERS:** Expired-command behavior and reliable recognition after deleting snapshots, retention start/clock/renewal/cleanup, carrier/consent/other lifecycle mappings, activation and G1/G2.
- **FOLLOW-UP TASKS:** Choose expired-command behavior plus the mechanism that makes it enforceable; then complete retention anchor/cleanup and remaining minimal contract mappings before exact G1 test scope/baseline and G2 runtime. Do not assume an unseen opaque key is provably expired.
- **CURRENT-STATE UPDATED:** YES; seven-day command duration and remaining next decision recorded without runtime promotion.

## Expired-command option A decision — 2026-10-22

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Option A is approved; runtime/activation remains absent.
- **SUMMARY:** Remove request/result snapshots after the selected seven-day lifetime; retain minimal API-command scope/key/processed-expiry information with the project lifetime. Reject expired-key re-execution, including changed target/body. New keys are fresh commands subject to existing guards, even for similar content. Transport retry retains its key; no automatic new execution follows expiry. This does not introduce AI-result tombstones or delete Script/Job/run history.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. All six were initially dirty; the12 other dirty paths are preserved. New ignored records are under .recut-data/governance/CS-CONTRACT-CANCEL-02/command-replay-option-a-20261022-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths only;514 outside file hashes/72 old task receipts preserved. No source/test/schema/migration/dependency/.env/Git changes or actual data cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW successor records approvedExpiredCommandPolicy and matching retention pointers. Frozen V1/machine/generated/AI policies stay unchanged. Private codec/carrier, exact expiry clock/error/cleanup and activation remain unapproved.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and option-A/preservation assertions exit0.514 outside files/72 old task receipts, original BE frontmatter/31 groups/45 steps/six pins/13 replay cases, prior AI policies and .env/HEAD/stashes unchanged. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. Prior duration/design suites are historical, not rerun; contract CLI checks V1/wire drift, not REVIEW activation or expiry behavior. No executable feature test, runtime/DB/AI execution or independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45-step historical plan/six pins and13 proposed replay cases preserved. Eight CS-EX acceptance groups added as PLANNED/NOT_WRITTEN/NOT_RUN, with unresolved error/clock expectations explicitly deferred. Feature baseline NOT_RUN; no behavioral RED/GREEN claim.
- **BLOCKERS:** Retention anchor/clock/renewal, exact expired-command response and marker codec/carrier/cleanup, other consent/liveness/terminal mappings, successor activation and G1/G2.
- **FOLLOW-UP TASKS:** Review fixed seven-day deadline anchored to the original successful commit as a recommendation; then exact response/codec/cleanup and remaining minimal contract mappings before G1 tests/baseline and G2 runtime. Do not silently inherit the AI metadata anchor.
- **CURRENT-STATE UPDATED:** YES; approved option A and remaining next decision updated without runtime promotion.

## Fixed replay deadline and response proposal — 2026-10-22

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Logical anchor/no-renewal approved; exact expired-command response remains proposed.
- **SUMMARY:** Seven days from the first successful atomic command/result recording; repeats, HTTP delivery/failure, restart or cleanup cannot restart the deadline. Physical clock/field/precision/transaction mapping is separate. Preserve option-A minimal marker/project lifetime and no re-execution. Prepare preferred409 IDEMPOTENCY_KEY_EXPIRED/retryable=false in the existing Error envelope, with409 IDEMPOTENCY_CONFLICT as a reviewed alternative; neither wire choice is approved.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six initially dirty documentation paths;12 other dirty paths preserved. New ignored evidence: .recut-data/governance/CS-CONTRACT-CANCEL-02/command-replay-fixed-deadline-20261022-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and76 earlier task receipts preserved. No source/test/schema/migration/dependency/.env/Git edit or actual cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW successor records approvedCommandReplayDeadlinePolicy, approved retention pointers and proposedExpiredCommandResponse. Frozen V1/machine/generated and prior AI/cancellation/option-A semantics unchanged. No new active field/code, source/test authority, freeze/activation or G1/G2.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and deadline/preservation assertions exit0.514 outside files/76 old task receipts, original BE authority/31 groups/45 steps/six pins/13 replay and eight expiry groups, prior AI/option-A semantics and .env/HEAD/stashes preserved. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. Contract CLI checks V1/wire integrity, not REVIEW activation or deadline/error behavior; earlier suites remain historical. No feature baseline, executable test, DB/runtime/AI execution or independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45-step plan/six pins/13 replay cases and eight CS-EX groups preserved. CS-EX-008 logical variants clarified, exact physical/error oracle pending; feature tests NOT_WRITTEN, baseline NOT_RUN.
- **BLOCKERS:** Exact expired-command response, physical clock/field mapping, marker codec/carrier/atomic cleanup and remaining consent/liveness/terminal decisions; activation and G1/G2.
- **FOLLOW-UP TASKS:** Human review of the concrete preferred409/code/retryable response; then physical clock/codec/cleanup and remaining minimal contract mapping before exact G1 tests/baseline and G2 runtime. Rejecting an old key must never automatically mint a replacement key/request.
- **CURRENT-STATE UPDATED:** YES; fixed logical deadline and next response proposal updated without runtime promotion.

## Approved expired response and cleanup review packet — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Expired-command response selected; physical storage/clock/cleanup packet proposed.
- **SUMMARY:** Record409 IDEMPOTENCY_KEY_EXPIRED/retryable=false in the existing Error shape, without private data or automatic replacement key/execution. Prepare one review packet for existing Job JSONB/versioned replayable-expired codec, trusted DB recording time, project-locked atomic compaction and startup/hourly maintenance with stop/drain. Explain that DB recording time may precede actual commit and physical snapshot deletion can lag logical expiry while offline, failing or backlogged. No claim of strict physical seven-day maximum.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. All six initially dirty;12 other initial dirty paths preserved. New ignored evidence is under .recut-data/governance/CS-CONTRACT-CANCEL-02/command-replay-response-cleanup-20261022-r1/, captured before the local date rolled to2026-10-23.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and80 earlier task receipts preserved. No source/test/schema/migration/dependency/.env/Git edits, scheduler/SQL execution or data cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedExpiredCommandResponse and proposedReplayStorageCleanupPacket; historical response proposal retained. Old approved AI/deadline/option-A semantics and frozen V1/machine/generated remain unchanged. Carrier/codec/clock refinement/cadence/deletion-lag acceptance and activation remain open; no G1/G2.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and response/proposal/preservation assertions exit0.514 outside files/80 old task receipts, original BE authority/31 groups/45 steps/six pins/13 replay/eight expiry cases, prior AI/deadline/option-A policies, historical response proposal and .env/HEAD/stashes retained. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. CLI checks V1/wire integrity, not REVIEW activation or actual error/clock/cleanup behavior; prior suites remain historical. No executable feature tests, DB/runtime/AI calls or new independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45-step plan/six pins/13 replay cases/eight CS-EX groups retained. Maintenance/clock/lag variants remain PLANNED/NOT_WRITTEN/NOT_RUN pending packet approval; feature baseline NOT_RUN.
- **BLOCKERS:** Review combined packet's carrier/codec/recording-time refinement and physical cleanup lag; remaining consent/liveness/terminal mappings, explicit activation and G1/G2.
- **FOLLOW-UP TASKS:** Review the complete storage/clock/cleanup packet as one design decision. If selected, record only that scope, complete remaining minimal consent/lifecycle mappings and explicit activation/acceptance binding, then G1 tests/baseline and exact G2 runtime. Do not treat this proposal as implementation approval.
- **CURRENT-STATE UPDATED:** YES; approved response and combined-packet next step recorded without runtime promotion.

## Storage/clock/cleanup design approved — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Storage/clock/cleanup design selected; full cancellation contract/runtime not complete.
- **SUMMARY:** Record approval of existing Job JSONB carrier, original generation/consent association, versioned replayable/expired shape, DB recordedAt/expiresAt in a transaction that must commit, fixed seven elapsed days and startup/hourly bounded atomic maintenance with stop/drain. The pre-commit recording-time refinement and possible physical deletion lag are accepted. Expired409/new-key guards/markers/history/input/timestamps remain. Prepare two consent transport directions using existing API source facts, without selecting fields/endpoints or historical replay policy.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six initially dirty documentation paths;12 other dirty paths preserved. New ignored evidence is in .recut-data/governance/CS-CONTRACT-CANCEL-02/command-replay-cleanup-approved-20261023-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and84 earlier task receipts preserved. No source/test/schema/migration/dependency/.env/Git changes or scheduler/SQL/provider/data cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedReplayStorageCleanupPolicy and accepted mapping pointers, preserving its historical proposal; full proposed protocol is only partially approved because consent mapping remains open. Earlier logical first-commit language is explicitly refined to DB receipt-write time in a transaction that commits, not an exact physical commit instant. No V1/machine/generated/AI policy rewrite, activation or G1/G2.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and approval/preservation assertions exit0.514 outside files/84 old task receipts, original BE authority/31 groups/45 steps/six pins/13 replay/eight expiry cases, historical proposals and .env/HEAD/stashes retained. Prior AI/business policies unchanged except explicitly selected storage/clock/cleanup pointers. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. CLI checks V1/wire integrity, not REVIEW activation or actual cleanup behavior. Prior suites remain historical; no executable feature test, DB/runtime/AI proof or new independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45 steps/six pins/13 replay/eight expiry groups retained. Selected storage/clock/cleanup variants remain PLANNED/NOT_WRITTEN/NOT_RUN until exact G1; feature baseline NOT_RUN.
- **BLOCKERS:** Consent transport/field/precondition and historical replay eligibility, remaining AI-run liveness/terminal mappings, explicit successor activation and G1/G2. Storage design no longer waits a business choice; real SQL/concurrency/restart/privacy proof remains an acceptance obligation.
- **FOLLOW-UP TASKS:** Select extend-existing confirmation versus dedicated atomic confirmation as a transport direction, then finish exact consent mapping and remaining minimal lifecycle decisions before activation/G1 tests/baseline/G2 runtime. No separate cancel-then-confirm implementation.
- **CURRENT-STATE UPDATED:** YES; approved storage slice and next consent proposal reflected without runtime promotion.

## Existing confirmation API extension selected — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Transport direction selected; exact wire/race/replay and runtime remain incomplete.
- **SUMMARY:** Extend existing confirmProductProfile/confirmCreativeSetup/confirmCreativeAngle operations for one atomic approval/bound-Job cancellation. No dedicated new endpoint or separate cancel+confirm sequence. Prepare optional controlScriptCancellationConsent with candidate jobId/expectedAttempt/expectedContextDigest and scoped key; fields/header and queued-to-first-running recommendation remain proposals. Preserve effective-change trigger, F2/new-J2 protection, no client input overrides and the already selected storage/cleanup slice.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six initially dirty documentation paths;12 other initial dirty paths preserved. New ignored evidence is in .recut-data/governance/CS-CONTRACT-CANCEL-02/consent-extend-confirmation-20261023-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and88 earlier task receipts preserved. No machine/generated/source/test/schema/migration/dependency/.env/Git edits or SQL/provider/cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedConsentTransportDirection and proposedConsentRequestMapping, preserving the original alternatives. Consent wire moves to PARTIALLY_RESOLVED for direction only; no exact new body/header/error/ack field, endpoint count increase, activation or G1/G2.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and transport/source/preservation assertions exit0.514 outside files/88 old task receipts, all earlier approved policies, original BE authority/31 groups/45 steps/six pins/13 replay/eight expiry cases and .env/HEAD/stashes retained. Source witness confirms three unchanged no-body/no-key confirmation operations and existing public Job-attempt/contextDigest fields; it is not runtime/compatibility proof. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. CLI checks V1/wire integrity, not activation or consent behavior; earlier suites historical. No feature baseline, executable test, DB/runtime/AI proof or new independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45 steps/six pins/13 replay/eight expiry cases retained. Consent progression/header/replay/error variants remain PLANNED/NOT_WRITTEN/NOT_RUN until reviewed mapping and exact G1; feature baseline NOT_RUN.
- **BLOCKERS:** Initial queued-to-running consent policy, exact binding/body/header/errors/ack/historical replay, remaining AI liveness/terminal mapping and activation/G1/G2. Existing-confirmation versus dedicated-endpoint choice is resolved.
- **FOLLOW-UP TASKS:** Choose whether the same Job/context may start its initial execution while the confirmation warning is open without asking again; then finish the exact consent packet and remaining lifecycle mapping before activation/tests/runtime. Do not implicitly include retry/replacement executions in initial progression.
- **CURRENT-STATE UPDATED:** YES; selected API direction and concrete next race question recorded without runtime promotion.

## Initial-start policy approved and consent wire packet prepared — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Initial-start consent selected; exact wire/replay and remaining physical AI mapping still open.
- **SUMMARY:** Same Job/input/context may start its first execution while the warning is open without another warning; different Job/current context/retry/replacement requires refreshed consent. Preserve atomicity/publication-first/history and original AI observation policy. Prepare one closed-body/key/error/200-DTO/post-effect-context replay packet, including strict fresh versus committed replay distinction and no new J2 mutation. Packet field/error/replay choices are proposals only.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six initially dirty documentation paths;12 other dirty paths preserved. New ignored evidence is in .recut-data/governance/CS-CONTRACT-CANCEL-02/consent-initial-start-approved-20261023-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and92 earlier task receipts preserved. No machine/generated/source/test/schema/migration/dependency/.env/Git edit or SQL/provider/cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedConsentInitialStartPolicy and proposedConsentWirePacket; historical request/race proposal and prior approved policies retained. No exact body/header/new consent error/ack/replay approval, active contract/freeze or G1/G2.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and policy/packet/source/preservation assertions exit0.514 outside files/92 old task receipts, all prior approved policies, historical request draft, original BE authority/31 groups/45 steps/six pins/13 replay/eight expiry cases and .env/HEAD/stashes retained. Source witness confirms unchanged no-body confirmation operations and existing200 DTO references; not HTTP/runtime proof. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. CLI checks V1/wire integrity, not REVIEW activation or proposed consent behavior. Prior suites historical; no executable feature tests, DB/runtime/AI proof or independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45 steps/six pins/13 replay/eight expiry groups retained. Consolidated consent variants PLANNED/NOT_WRITTEN/NOT_RUN, exact first-execution physical predicate still separate; feature baseline NOT_RUN.
- **BLOCKERS:** Review consolidated body/header/error/200/post-effect replay packet; exact worker/run admission/liveness/time/terminal mapping, explicit activation and G1/G2. Initial queued-to-first-running business choice is resolved.
- **FOLLOW-UP TASKS:** Review the consolidated consent packet as one request/response/replay design; then finish remaining AI-run mapping and bind approved active acceptance before G1 tests/baseline and exact G2 runtime. No automatic new key/execution on a stale or expired consent response.
- **CURRENT-STATE UPDATED:** YES; selected initial-start policy and wire-packet next step updated without runtime promotion.

## Consent wire/replay design approved; AI mapping frontier — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Consent HTTP/replay design selected; active contract/runtime and remaining AI mapping incomplete.
- **SUMMARY:** Record packetv1 optional body/key/consent-key errors/existing200/per-operation post-effect replay selection. Same-context J2 is untouched and changed relevant upstream references reject stale replay; normal downstream progression does not stale an upstream ack. Preserve initial-start/publication-first/storage/cleanup choices. Audit existing ai_runs/jobs columns and Foundation ID-only completion helpers to identify actual remaining identity/dispatch/liveness/time/NULL/metadata/D6 mapping without silently selecting it.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six initially dirty documentation paths;12 other dirty paths preserved. New ignored evidence is in .recut-data/governance/CS-CONTRACT-CANCEL-02/consent-wire-approved-20261023-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and96 earlier task receipts preserved. No machine/generated/source/test/schema/migration/dependency/.env/Git changes or SQL/provider/cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedConsentWirePolicy, selected consent/replay pointers, source-only remainingAiRunMappingInventory and a still-PROPOSED D6 recommendation. Historical proposedConsentWirePacket retained. Old approved AI/storage semantics unchanged except explicit consent-selection pointers; no new AI terminal policy, active wire/freeze/G1/G2.
- **VALIDATION:** Fresh final docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff and policy/source/preservation checks exit0.514 outside files/96 earlier task receipts, historical wire proposal, original BE authority/31 groups/45 steps/six pins/13 replay/eight expiry cases and .env/HEAD/stashes retained. Prior approved policies preserved except explicit consent-selection pointers. Initial static audit wording regex exited1 although the scope text correctly excluded AI/G1/G2; replaced with exact full-scope equality and rerun0, without policy changes or behavioral RED claims. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. CLI checks unchanged V1/wire integrity, not activation/behavior; source witness is not SQL proof. Prior suites historical; no executable feature test, DB/runtime/AI proof or independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45 steps/six pins/13 replay/eight expiry cases retained. HTTP policy selected, physical mapping and active acceptance/test scope still pending; executable tests NOT_WRITTEN, feature baseline NOT_RUN.
- **BLOCKERS:** Physical run/attempt/input binding and dispatch/pre-dispatch/liveness; AI closure/private errors/time/NULL/usage/cost/late metadata mapping; D6 unconsented-stale terminal choice; explicit activation/independent review/G1/G2.
- **FOLLOW-UP TASKS:** Review D6 FAILED_FINAL/SCRIPT_CONTEXT_STALE/retryable=false recommendation and its separately scoped run-outcome proposal, then consolidate remaining technical AI mappings. No unrestricted raw-output retention or inferred provider abort. Bind active acceptance before G1 tests/baseline and G2 runtime.
- **CURRENT-STATE UPDATED:** YES; approved consent design and actual remaining AI frontier reflected without runtime promotion.

## D6 option 1 business policy approved — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. D6 business choice resolved; technical mapping/activation/runtime incomplete.
- **SUMMARY:** Record valid original-input run success with stale business Job FAILED_FINAL/SCRIPT_CONTEXT_STALE/retryable=false, no new Script/scenes/version and no retry of immutable stale input. Preserve failed-run stability, consent-CANCELLED, publication-first success and all existing artifact/history. Do not select hidden stale-Script storage, raw IO retention or technical execution/time/metadata mapping.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six initially dirty documentation paths;12 other dirty paths preserved. New ignored evidence is in .recut-data/governance/CS-CONTRACT-CANCEL-02/d6-option-one-approved-20261023-r1/.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. Six allowed documentation paths;514 outside file hashes and100 earlier task receipts preserved. No machine/generated/source/test/schema/migration/dependency/.env/Git edit or SQL/provider/cleanup.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedUnconsentedStalePolicy and selected D6/progress pointers. Prior approved policies and historical proposedUnconsentedStalePolicy retained. No full freeze/source activation/G1/G2 or hidden stale-artifact/raw-output grant.
- **VALIDATION:** Fresh docs, both task metadata, original local-baseline scope, contracts validate/check, boundaries, diff, D6/preservation and frozen-Job contract-model witness checks exit0.514 outside files/100 old task receipts, all earlier approved policies, historical D6 proposal, original BE authority/31 groups/45 steps/six pins/13 replay/eight expiry rows and .env/HEAD/stashes retained. Witness accepts FAILED_FINAL/context-stale/no-result shape and rejects SUCCEEDED without an artifact; it is not feature behavior, SQL proof or baseline. Markdown52/budget32/excess20 and existing LF-to-CRLF warnings remain. CLI checks unchanged V1/wire integrity, not activation. Prior suites historical; no executable feature test, DB/runtime/AI proof or new independent review.
- **TEST CONTRACT / BASELINE / COVERAGE:** Original31 groups/45 steps/six pins/13 replay/eight expiry rows retained. D6 policy selected; physical predicate/combined failure/IO/time/metadata assertions await technical mapping and exact G1. Tests NOT_WRITTEN, baseline NOT_RUN.
- **BLOCKERS:** Exact run/attempt/input association and guard; dispatch/pre-dispatch/observer-loss; private error/IO/closure/deadline/latency/NULL/usage/cost and late metadata map; independent review/source activation/G1/G2. D6 terminal business choice no longer blocks.
- **FOLLOW-UP TASKS:** Prepare the remaining AI-run mapping as one source-grounded packet within existing schema and direct-await/no-tombstone scope, then bind active acceptance for G1 tests/baseline and exact G2 runtime. Do not reopen selected HTTP/storage/D6 choices or infer sender/liveness facts from missing markers.
- **CURRENT-STATE UPDATED:** YES; selected option1 and precise remaining technical frontier recorded without runtime promotion.

## AI-run design interview selections recorded — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL. Human policy selections recorded; exact physical protocol/activation incomplete.
- **SUMMARY:** Record distinct pre-call execution identity, metadata-only successful-unpublished output, configurable120s future default, stale-first joint AI errors, failed proven-unsent/proven-lost ambiguous-send closure and separate late-failed metadata startup/hourly cleanup. Keep time recording; defer token/usage/cost/quota features. Do not infer approval of exact DB-clock/latency-NULL mapping, successful-unpublished metadata lifetime or loss-proof mechanism.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six already dirty paths. New ignored recording/check/evidence artifacts only under .recut-data/governance/CS-CONTRACT-CANCEL-02/ai-interview-policy-20261023-r1/.
- **PRE-EXISTING PATHS PRESERVED:** README.md; package-lock.json; package.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; tasks/BE-DEVELOPER-GUIDE-01.md; server/src/app/server/swagger.ts; tasks/BE-SWAGGER-UI-01.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts. Original514 outside files and104 prior task receipts remain unchanged; original BE body/cases/steps/pins are a byte-identical prefix. Historical manifest policy objects/packets and task metadata preserved.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No source/test/schema/migration/environment/dependency/Git/DB/provider/data deletion.
- **CONTRACT MODIFICATIONS:** REVIEW manifest adds approvedAiRunInterviewPolicy and updates current remaining inventory/authority; semantic SOT/registry/BE plan track the explicit human selections. V1/public/internal/schema/generated/auth remain unchanged. No full activation/freeze, independent reviewer approval, public wire or runtime implementation.
- **VALIDATION:** Fresh docs, both task metadata, original-local-baseline scope, contracts validate/check, boundaries, whitespace and policy/preservation assertions exit0. Scope six paths, zero violations;514 outside files/104 earlier receipts preserved. Existing CLI validates unchanged V1/wire, not activation of REVIEW. Markdown52/budget32/excess20 and existing LF-to-CRLF notices remain. Initial evidence-status diagnostic exited1 because the async snapshot was not yet finished; before.json had been written, no product edits occurred, and the completed snapshot/before binding check reran exit0. This is not behavioral RED. Final reporting recheck and exact hashes stored in validation/close evidence.
- **TEST CONTRACT / BASELINE / COVERAGE:** Selected design additions only; eight planned CS-AI-POL assertions, executable feature tests NOT_WRITTEN and baseline NOT_RUN. No real PostgreSQL/race/restart/TTL/privacy proof. Independent review NOT_RUN in this recording round; old approvals do not transfer.
- **BLOCKERS:** Exact existing-column carrier/codec/first-execution guard, dispatch/deadline and positive owner-loss proof, private diagnostic/clock/NULL/allowlist/storage/atomic cleanup protocol and successful-unpublished metadata lifetime; independent review/source activation/acceptance/G1/G2.
- **FOLLOW-UP TASKS:** Prepare one concrete source-grounded physical AI-run packet; present only genuinely unresolved product decisions rather than quiz already agreed behavior. Bind active acceptance before G1 tests/pre-code baseline and exact G2 runtime.
- **CURRENT-STATE UPDATED:** YES; selected policies, actual unchanged provider defaults and remaining proof/activation boundaries replace affected current facts in place.

## Physical AI-run packet revision3 — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT PREPARE / PARTIAL. Concrete proposal and scoped independent review complete; full recovery readiness remains unresolved.
- **SUMMARY:** Prepared run-local config/head/input projection, source-pinned retry counter, project->Job->run lock/CAS, separate run/publication decisions, proposed clocks/private errors/NULL and bounded late-metadata cleanup, plus16 planned proof cases. Human explicitly selected PB-01 durable admission as cancellation/deadline anchor, including possible original call after later cancellation and pre-call time inside120s. PB-02 requires a real positive owner-loss/deadline protocol; not solved by a proposed port or absence/locks.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six already dirty paths only. New ignored baseline/before/source audits/candidate/packet revisions/review/check/validation/close records under .recut-data/governance/CS-CONTRACT-CANCEL-02/ai-physical-packet-20261023-r1/; prior records never overwritten.
- **PRE-EXISTING PATHS PRESERVED:** README.md; package-lock.json; package.json; server/README.md; server/src/app/bootstrap/start-backend.ts; server/src/app/server/http.ts; server/src/fastify-app.ts; tasks/BE-DEVELOPER-GUIDE-01.md; server/src/app/server/swagger.ts; tasks/BE-SWAGGER-UI-01.md; tests/backend-swagger.test.ts; tests/database/backend-swagger.test.ts.514 outside files/110 earlier task receipts and14 audited source hashes unchanged; original BE document remains a byte-identical prefix, preserving cases/steps/pins/earlier packets.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No source/test/schema/migration/dependency/environment/Git/DB/provider or data deletion.
- **CONTRACT MODIFICATIONS:** REVIEW adds proposedAiRunPhysicalPacket and approvedAiRunDispatchAdmissionPolicy; only the latter is the new explicit human-selected logical refinement. Earlier approved/historical policy objects preserved. Codecs/clock/NULL/error/retention are engineer proposals, not implicit human approval. V1/public/internal/schema/generated/auth unchanged; no source activation/freeze/G1/G2.
- **VALIDATION:** Fresh docs, both metadata, original-local-baseline scope, contracts validate/check, boundaries, whitespace and packet/preservation assertions exit0; final post-review/reporting recheck recorded in validation.json. Scope six paths, zero violations; docs52/budget32/excess20 and existing LF-to-CRLF notices. Existing contract CLI checks V1/wire, not REVIEW activation. Source discovery first used a nonexistent legacy path/Windows wildcard and was corrected via rg --files. A guarded documentation edit first exited1 before product writes due a nonexistent replacement target; fixed sequentially, rerun exit0 and source-audit record preserved. These are tooling diagnostics, not behavioral RED.
- **INDEPENDENT REVIEW:** REVIEW_WITH_OPEN_DECISIONS for exact LF packet SHA25607ba611ba26d75b1b5542ff67ab9079e06219def0ea673fbc6113444ad40e485. Fixed locale-dependent input presentation, misleading network-only latency and stale PB-01 pending wording. No additional material contradiction; PB-02 remains. Reviewer made no edits/tests/DB/provider calls; no old approval transferred.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:**16 CS-PM design cases PLANNED/NOT_WRITTEN; feature baseline NOT_RUN. Original31 groups/45 steps/six pins and prior cases unchanged. Documentation/source checks are not API/SQL/race/restart/TTL/privacy proof.
- **BLOCKERS:** PB-02 exact supported owner-loss evidence and original deadline/early-observation reconciliation; remaining physical codec/clock/error/retention proposal approval, explicit source/acceptance activation and exact G1/G2.
- **FOLLOW-UP TASKS:** Resolve PB-02 by engineering an actual supported ownership/loss-evidence protocol before claiming full lifecycle readiness. Do not reask selected PB-01 or ask the human to invent a lock algorithm. Then approve/bind the physical packet and active acceptance before G1 tests/baseline and exact G2 runtime; no separate implementation begins now.
- **CURRENT-STATE UPDATED:** YES; proposed physical packet, selected admission refinement, scoped review and genuine remaining blocker replace affected current facts in place.

## Observed DB-failure abandonment recorded — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL.
- **SUMMARY:** Record deliberate abandonment on directly observed required persistence failure, stable failed state after reconnect, committed-success reconciliation and exact other-run/terminal/CANCELLED guards. Prepare noncancelled Job retry/error alternatives as proposals, not selected policy.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six already dirty paths; new ignored baseline/before/record/check/validation/close artifacts only in .recut-data/governance/CS-CONTRACT-CANCEL-02/ai-db-failure-policy-20261023-r1/.
- **PRE-EXISTING WORK PRESERVED:**12 other dirty paths unchanged (README/package files, Swagger source/tests/task and backend-guide work);514 outside files/126 earlier task receipts unchanged. Full prior BE document/physical-packet body, original cases/steps/pins/frontmatter and historical manifest policies preserved. Prior scoped review remains historical, with no approval transferred to this delta.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No source/test/schema/migration/dependency/environment/Git/DB/provider/data changes.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedAiRunDatabaseFailurePolicy and proposedNoncancelledJobDbFailureMapping. Public Job retry/error and unobserved restart recovery remain unselected; no new public fields/codes or V1/wire/generated/auth changes. No activation/freeze/G1/G2.
- **VALIDATION:** Docs, both metadata, original-local-baseline scope, contracts validate/check, boundaries, diff and policy/preservation assertions exit0; final report/current-state recheck recorded in validation.json. Six deltas, zero violations;514 outside files/126 receipts retained. Existing CLI checks V1/wire, not REVIEW activation. Markdown52/budget32/excess20 and existing LF-to-CRLF notices remain. New independent review NOT_RUN; old exact-hash review does not apply to this policy delta.
- **TEST CONTRACT / BASELINE / COVERAGE:** Four new CS-DBF cases PLANNED/NOT_WRITTEN; feature baseline NOT_RUN. No API/SQL/race/reconnect/restart/privacy proof or source implementation.
- **BLOCKERS:** Noncancelled public Job state/error/retry decision; unobserved restart recovery; exact physical code/clock/codec integration and fresh review/activation/acceptance/G1/G2.
- **FOLLOW-UP TASKS:** Present retryable-with-explicit-user-retry versus final-failure alternatives for a current noncancelled Job after storage failure. Preserve cancellation/terminal/stale-context policies; do not ask the human to invent ownership algorithms. Then address unobserved restart separately.
- **CURRENT-STATE UPDATED:** YES; direct storage-fault selection and separate remaining choices replace current facts in place, no runtime promotion.

## Manual retry after observed DB failure — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT documentation / PARTIAL.
- **SUMMARY:** Human A selects FAILED_RETRYABLE/explicit user retry for the eligible current noncancelled Job within existing attempts, preserving failed R1/same Job/input and creating R2 on next claim; exhausted final. Preserve committed success/CANCELLED/stale policies. Exact error-code/clock mapping remains a proposal; restart intentional abandonment after exclusive worker transfer is proposed separately, not selected.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six already dirty paths; new ignored evidence only in .recut-data/governance/CS-CONTRACT-CANCEL-02/db-failure-retry-approved-20261023-r1/.
- **PRE-EXISTING WORK PRESERVED:**12 unrelated dirty paths unchanged;514 outside files/132 earlier task receipts, complete prior BE body/cases/steps/pins/physical packet, manifest historical approvals and task frontmatter preserved.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No source/test/schema/migration/dependency/environment/Git/DB/provider/data mutation.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedNoncancelledJobDbFailureRetryPolicy and proposedRestartAbandonmentPolicy; no new public field/code, V1/wire/generated/auth change, activation/freeze/G1/G2. Existing INTERNAL_ERROR is still an engineer mapping proposal, not literal-code approval from A.
- **VALIDATION:** Fresh docs/both metadata/original-local-baseline scope/contracts validate/check/boundaries/diff/policy-preservation exit0; six deltas/zero violations,514 outside files/132 receipts retained. Report/current-state recheck in validation.json. Markdown52/budget32/excess20 and existing LF-to-CRLF notices retained. Existing CLI checks V1/wire, not REVIEW activation. New independent review NOT_RUN; earlier exact-hash review does not approve these deltas.
- **TEST CONTRACT / BASELINE / COVERAGE:** Three CS-DBR cases PLANNED/NOT_WRITTEN, feature baseline NOT_RUN; no API/SQL/race/ownership/TTL/privacy proof.
- **BLOCKERS:** Unselected restart abandonment business policy and actual exclusive worker/stale-writer fencing; remaining exact physical mappings, fresh review/source-acceptance activation/G1/G2.
- **FOLLOW-UP TASKS:** Present intentional abandonment after exclusive worker-role transfer, explicitly disclosing loss of uncommitted old results and preserving committed successes; user is not asked to design the lock algorithm. Integrate/test the ownership mechanism only after exact authority and approval.
- **CURRENT-STATE UPDATED:** YES; manual retry selected and restart choice/proof boundaries replace affected current facts; no runtime promotion.

## Restart abandonment approved and revocation v2 reviewed — 2026-10-23

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT PREPARE / PARTIAL. Selected business simplification and reviewed technical proposal; implementation/activation remain separate.
- **SUMMARY:** Human accepts failed predecessor runs after exclusive recovery authority, including loss of old uncommitted/in-time results; committed success/terminal/newer-run/CANCELLED and explicit manual retry preserved. Proposed per-execution transaction revocation uses finite boot inventory and shared guarded project->Job->run writers, avoiding physical-death proof/global session leadership. Independent review found and fixed REC-01: active J2 does not block exact cancelled-J1/R1 run-only closure.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six already dirty paths. New ignored baseline/before/packet/candidate/review/check/validation/close artifacts only in .recut-data/governance/CS-CONTRACT-CANCEL-02/restart-abandonment-approved-20261023-r1/; earlier records never overwritten.
- **PRE-EXISTING WORK PRESERVED:**12 unrelated dirty paths;514 outside files/138 earlier task receipts/8 source hashes (including read-only installed driver types), complete prior BE body/physical packets/cases/steps/pins and task metadata unchanged. Current pending inventory updated in place; historical approvals/proposals preserved.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No source/test/schema/migration/dependency/environment/Git/DB/provider or data mutation.
- **CONTRACT MODIFICATIONS:** REVIEW adds approvedRestartAbandonmentPolicy and proposedExecutionRevocationProtocol; current inventory/registry/semantics/plan synchronized. Human selects only business policy; private mechanism/codes/clocks/codec not auto-approved. Earlier death-proof requirement is superseded only for the selected takeover path; no blanket pool/restart failure. V1/public/internal/schema/generated/auth remain unchanged; no full activation/freeze/G1/G2.
- **VALIDATION:** Fresh docs/both metadata/original-local-baseline scope/contracts validate/check/boundaries/diff/policy-preservation exit0; final reporting/current-inventory recheck stored in validation.json. Scope six deltas/zero violations,514 outside files/138 receipts/8 source hashes preserved. Markdown52/budget32/excess20 and existing LF-to-CRLF notices remain. Existing CLI checks V1/wire, not REVIEW activation; no feature or DB proof.
- **INDEPENDENT REVIEW:** Initial NEEDS_REVISION at packetf3bafa09 for REC-01; corrected candidate-Job head/attempt guard and CS-OWN-002/006/008. Final REVIEW_WITH_PROOF_PENDING at exact LF SHA256c013740c7b1ffc0d046e49d877b06ffcee2cedf93c7827709f8102d338c1fb3d. No further material mechanism-design question; required real SQL/fault/race proof remains. Reviewer read-only, no edits/tests/DB/provider or activation/G1/G2 approval.
- **TEST CONTRACT / BASELINE / COVERAGE:**11 CS-OWN cases PLANNED/NOT_WRITTEN; feature baseline NOT_RUN. Original and later historical cases remain intact. Real serialized orders/live-old-writer/inventory/commit-reconciliation/startup/drain/metadata proof must follow explicit G1.
- **BLOCKERS:** Proposed physical/private mechanism, clock/error/codec/retention mapping needs approval and source/acceptance activation/binding; no SQL proof or exact G1/G2 authority yet. No remaining need to infer physical death for this scoped intentional takeover.
- **FOLLOW-UP TASKS:** Consolidate reviewed physical/private mapping and final Test Contract/source activation proposal for human approval, then exact G1 API/unit/owned-PostgreSQL tests/pre-code baseline before G2 runtime. Do not reopen selected abandonment/manual retry/admission business choices or invent extra infrastructure.
- **CURRENT-STATE UPDATED:** YES; selected restart policy, reviewed execution-revocation proposal and actual remaining approval/proof gates replace affected facts in place, no runtime promotion.

<a id="activation-and-g1-proposal-20261024"></a>
## Contract activation and conditional G1 proposal — PREPARE, 2026-10-24

**Task remains CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL.** Human requests the next preparation
step, not source activation, freeze, executable feature tests or G1/G2. The following concrete
scope/patch/test commitment is for one review and explicit authorization. Do not ask to choose
another execution method; A0 writer/read-only reviewers was already supplied.

### Reviewable source delta and compatibility

wire-delta.json in the ignored G1 evidence round is a JSON Patch preview produced entirely in
memory: exactly three existing POST confirmation operations replaced and two public OpenAPI
components added. It changes no canonical file, DB, generated type or runtime. Added schemas:
ControlScriptCancellationConsent (required jobId/expectedAttempt/expectedContextDigest, closed)
and ConfirmWithControlScriptCancellationRequest (optional nested consent, closed). Request body
is optional. Idempotency-Key is conditional on consent; standard OpenAPI cannot enforce the body/
header relationship, so the header is string plus explicit conditional documentation/extensions.
Runtime acceptance must enforce its approved ASCII1..128 pattern when consent is present.

Preserve the three200 DTOs/default responses, global security/Auth_v2, all other23 operations in the26-operation
inventory, foundation49 definitions, internal AI IO, accepted migrations and all immutable
predecessors. No new public path/ack/run telemetry or FE source change. Valid no-body/{} no-consent
behavior remains when no effective changed approval needs cancellation. Closed invalid bodies
are422, missing/invalid conditional key400, declared consent/replay conflicts409. No automatic
new key, generation or replacement call. Five Script operations remain contract-only after this
activation: contract delivery is not runtime delivery.

### Why activation tooling must change before the feature baseline

Verified scripts/contracts.mjs:validateControlScriptFreeze unconditionally compares all old
operation digests to immutable V1; runContracts loads only V1 plus Auth_v1/v2, not the cancellation
manifest. validateSuccessorFreeze is specifically the Auth chain. The in-memory candidate's
schemas compile, but each changed operation is correctly rejected by the current old freeze guard.
These static guard witnesses are NOT behavioral RED, test execution, permission or activation.

Proposed validator support (only after explicit scope approval): keep the Auth validation chain,
reviewed Auth constants, all original V1 definitions/components/inventory/security and operation
pins immutable. Add a separate cancellation feature-successor validator and explicit active-source
registration. Only a reviewed/pinned FROZEN cancellation manifest may authorize the exact three
known predecessor-to-successor operation digests and two exact added component digests. REVIEW,
unregistered/forged manifests, altered old hashes or additional override paths grant no bypass.
No broad allowlist, accepting arbitrary manifest-provided digests or weakening the old guard.

Generation preservation is part of the same explicit scripts/contracts.mjs proposal: in generate
mode read an existing output and skip write only if normalizeNewlines(current) equals
normalizeNewlines(generated). Otherwise use the existing generated write path (including missing
output); do not manually edit/restore types or skip all AI generation unconditionally. Current
internal-ai.ts has468 CRLF lines while the generator emits LF; an in-memory witness confirms
normalized equality but different bytes. Future governance regression must assert unchanged CRLF
output is byte-identical after generation, changed public output is generated and check mode
still rejects real type drift. No canonical generator/type file was changed by this preparation.

Freeze-time source representation proposal: add an activation record with exact predecessor V1
raw hash, coexisting immutable Auth_v2 raw/security hash, the three old/new operation member
digests, two component member digests, unchanged foundation/internal/fixture hashes, selected
policy-member closure and the approved physical acceptance-section digest. Pin the reviewed
activated manifest digest outside itself in the explicit verifier, as the existing Auth guard
does; do not invent a self-validating hash or rewrite old reviewed constants. After activation,
runtimeImplemented=false is a freeze-time fact and stays immutable; actual delivery is current-state.

### Exact authority revision proposed, not applied

| Future phase | Exact new file permissions / preservation |
|---|---|
| CONTRACT activation | Existing six docs plus contracts/openapi/public.json, scripts/contracts.mjs, tests/governance/control-script-contract.test.mjs and authorized generated outputs below |
| Generated outputs | contracts/generated/public.ts and contracts/generated/internal-ai.ts via existing generator only; internal-ai output must remain byte-identical because its source/schema is unchanged |
| Protected forever in this activation | contracts/frozen/control-script-v1.json, auth-contract-v1/v2.json, contracts/schemas/foundation.json, contracts/openapi/internal-ai.json, runtime/business/DB/FE/AI/package/env/Git and unrelated checkers/tests |
| G1 test-only scope after activation | tasks/CS-BE-01.md plus tests/control-script.test.ts, tests/control-script-domain.test.ts, tests/control-script-application.test.ts and tests/database/control-script.test.ts |
| G2 | Separate later exact runtime-path revision; never inferred from activation/G1/RED or reviewer approval |

Current frontmatter/protected_paths/generated_paths remain unchanged. On explicit approval only,
record the human scope revision, narrow family protections solely for these enumerated files
while preserving all other inventoried paths, declare both generated outputs, and capture a new
authority baseline before edits. CONTRACT owns the SHARED validator and explicitly scoped GOV
regression support according to existing ownership; this is not business runtime authority or
permission to modify scope/docs/boundary checkers. Do not thaw frozen predecessors. G1's fourth
application-unit file needs explicit allowed_paths addition; source protection remains intact.

### Activation work units — future execution only

- [ ] A1 Write guard regressions in the existing governance test file against isolated canonical
  copies: exact reviewed active candidate accepted; three paths only; new components pinned;
  invalid/REVIEW/unregistered/forged manifest rejected; arbitrary operation/Auth/Id/Job/Error/
  ArtifactRef/AI/schema/inventory changes still rejected. Add normalized-equal CRLF output byte-
  preservation and changed-public generation regressions. Source: wire delta and selected policies.
- [ ] A2 Run meaningful governance baseline against the current guard; record its expected
  inability to activate the reviewed candidate without rewriting current source. This is a future
  authorized tooling baseline, separate from current static model witnesses and feature baseline.
- [ ] A3 Implement only the explicit feature-successor/registration/operation-override guard;
  retain unchanged Auth/V1 behavior. Add the minimal normalized-equal no-write generator branch.
  Re-run all targeted guard/generation tests with no skip/weakened oracle.
- [ ] A4 Apply exact reviewed wire patch; freeze/register the successor using the approved
  policy/private mapping and exact hashes. Do not add unrelated cleanup/error/runtime fields.
- [ ] A5 Run contracts validate, authorized generation and drift; verify internal-ai generated
  bytes/foundation/fixtures/predecessors/security and unrelated operations unchanged.
- [ ] A6 Run governance/metadata/scope/boundaries/diff, review final source hashes/consumers,
  update current-state and the activation report. No runtime claim or FE activation follows.
- [ ] A7 Bind the actual FROZEN/source/generated/acceptance hashes and revised BE test authority
  before G1; never use this preview as an active oracle or overwrite historical source pins.

Future activation validation commands (not executed for activation now):
~~~powershell
node --test tests/governance/control-script-contract.test.mjs
node scripts/contracts.mjs validate
node scripts/contracts.mjs generate
node scripts/contracts.mjs check
node scripts/check-boundaries.mjs
node scripts/check-task-scope.mjs --task CS-CONTRACT-CANCEL-02 --baseline <new-approved-activation-baseline>
git diff --check
~~~

The placeholder above is an evidence path generated only after authority revision, not an
unresolved business choice. Current actual validation is read-only docs/metadata/original-baseline
scope/contracts validate/check/boundaries/diff and static patch/preservation witnesses only.

### Human approval target and limits

Review this activation proposal, the exact wire delta, and CS-BE-01-G1-R1 physical/test candidate.
Requested future authorization is: approve those design mappings; revise exact CONTRACT scope
and freeze/activate the reviewed source delta, then conditionally grant the four-file G1 test-only
scope after activation gates pass. It includes no runtime/G2/schema/provider install/live call/
shared-Neon/Git permission. The current user request has NOT supplied that authorization.

Plan self-review: original31 groups map to tests; all current CC/DS/PF/JB/RP/EX/PM/DBF/DBR/OWN
families and8 policy aliases have explicit disposition/selected overrides; superseded REV2 is historical. Fake
ports do not duplicate business logic; provider boundary is raw/injected and independent. Both
real DB serial orders, J1/J2 distinction, commit-unknown, two expiry policies and API registration
controls are required. Missing modules/setup remain UNAVAILABLE, never invented behavioral RED.
Case coverage/final GREEN and SQL proof remain future obligations, not this plan's output.

<!-- activation-plan-20261024:end -->

## Final acceptance/activation review candidate — 2026-10-24

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT PREPARE / PARTIAL. Review candidate complete; human mapping/scope approval, activation/G1/G2 and feature proof remain separate.
- **SUMMARY:** Consolidated CS-BE-01-G1-R1 with122 required source groups plus8 policy aliases,31 original-row overrides, four exact test files, raw BE validation/DI/clock/private mapping proposals, independent UUID/digest vectors and honest baseline classifications. Prepared exact in-memory three-operation/two-component wire patch and narrowly pinned feature-successor/normalization-preserving generation proposal, without modifying canonical sources.
- **FILES CHANGED:** tasks/CS-CONTRACT-CANCEL-02.md; contracts/frozen/control-script-cancellation-v1.1.json; docs/product/control-script-contract.md; contracts/README.md; docs/report/current-state.md; tasks/CS-BE-01.md. Six already dirty documentation paths. New ignored baseline/before/patch/bindings/fixture/typegen witnesses/candidates/reviews/check/validation/close artifacts only in .recut-data/governance/CS-CONTRACT-CANCEL-02/g1-acceptance-packet-20261024-r1/; original records never overwritten.
- **PRE-EXISTING WORK PRESERVED:**12 unrelated dirty paths and514 outside files/150 earlier task receipts/15 pinned source hashes unchanged. Complete prior BE document/cases/45 steps/six pins/physical packets preserved as a byte-identical prefix, task metadata unchanged. Existing REVIEW/FROZEN approved objects and prior scoped reviews retained without transferred approval.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No canonical wire/generated/validator/feature-test/runtime/schema/migration/package/environment/Git/DB/provider mutation or feature baseline.
- **CONTRACT MODIFICATIONS:** REVIEW adds proposedFinalAcceptancePacket/proposedActivationDelta and current remaining inventory. Five-entry wire patch and source-scope revisions are proposals only. V1/Auth/foundation/internal/fixtures/generated sources untouched. Fourth test path and exact activation/generated scope not yet authorized; no full freeze/activation/G1/G2.
- **VALIDATION:** Fresh docs/both metadata/original-local-baseline scope/contracts validate/check/boundaries/diff/packet-policy-preservation exit0; six deltas/zero violations,514 outside files/150 receipts/15 source hashes retained. Static candidate schemas and two UUID fixture schema/arithmetic witnesses pass; existing old guard rejects each of three changed operations as expected. Static in-memory typegen confirms normalized-equal internal output differs only in raw newline bytes; no output write. These are not feature/SQL evidence or behavioral RED. Final report/current-state recheck stored in validation.json. Markdown52/budget32/excess20 and existing LF-to-CRLF notices retained.
- **TOOLING DIAGNOSTIC:** Initial preparation read attempted baseline.json before the asynchronous snapshot command finished, exiting1 before before.json or product edits. Waited for snapshot exit0, then recaptured/matched before inventory exit0 before any six-path edits. This is setup/evidence timing, not feature RED; later dependent checks awaited completion.
- **INDEPENDENT REVIEW:** R2 NEEDS_REVISION for generator LF rewrite versus unchanged internal-ai CRLF byte preservation; verified source/current468 CRLF lines and in-memory generated equality. R3 proposal adds minimal normalized-equal no-write behavior plus governance regressions and8-alias mapping. Final REVIEW_CANDIDATE_READY_FOR_HUMAN_APPROVAL_WITH_PROOF_PENDING at acceptance SHA256c5a3e4bca5769e49a986dd2472d33c2b5103f34e0ee768fe61a00c137e9b4fcd and activation SHA256c09327494d8fc8a0b27528864c4cef7e950e427c75cafe5196a966b37ee414a6. No further material design question; reviewer read-only, no tests/DB/provider/activation/G1/G2 approval.
- **TEST CONTRACT / BASELINE / COVERAGE:** CS-BE-01-G1-R1-r3 CANDIDATE, not active/FROZEN. Required source groups/aliases mapped; all executable feature test files NOT_WRITTEN, baseline/final NOT_RUN. Missing runtime seam is UNAVAILABLE, not RED; actual route404 can be RED only after authenticated/owned/prerequisite/container controls pass. Real API/domain/application/SQL/race/restart/privacy GREEN remains future acceptance.
- **BLOCKERS:** Human approval of the concrete physical/private mapping and exact CONTRACT activation scope, then actual FROZEN registration/generation/source binding and explicit four-file G1. Current source protection and separate G2 remain.
- **FOLLOW-UP TASKS:** Present one reviewable authorization target: approve design mappings and exact activation/guard/generation scope, then conditionally execute G1 test-only/baseline after activation checks pass. Do not ask for another execution method or infer runtime/FE/schema/Git/live/shared-Neon authority. Keep exact G2 source proposal separate.
- **CURRENT-STATE UPDATED:** YES; reviewed candidate/readiness and actual remaining approval/activation/proof gates replace current facts, no runtime promotion.

### Resume checkout verification — 2026-10-24

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT PREPARE / PARTIAL. Final candidate retained; activation, G1 and G2 remain unapproved.
- **SUMMARY:** Resumed on feat/add-swagger-ui at HEAD fd925d14398bf7937d46ba01ca7fb5febd8006a7. Both reviewed candidate section hashes still match. Fourteen of15 source pins match raw bytes; server/src/fastify-app.ts differs only by LF-to-CRLF conversion, with identical LF-normalized content. The prior e19ffbe HEAD/ownership baseline is historical and cannot validate this checkout; it was not rewritten.
- **FILES CHANGED:** This resume updates only this existing task report and docs/report/current-state.md, both already dirty. The six preparation paths reported above remain the total candidate scope; three unrelated dirty guide paths are preserved.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE in this resume. No source, test, wire, generated, schema, package, environment or Git mutation.
- **CONTRACT MODIFICATIONS:** NONE in this resume. REVIEW proposal and source bindings remain unchanged; the raw-byte newline difference must be explicitly bound during approved activation, rather than silently changing an old pin.
- **VALIDATION:** Fresh docs, both task metadata checks, current-HEAD/current-authority snapshot scope, contracts validate/check, boundaries and whitespace exit0 before this report update; final docs/scope/whitespace and preservation results are recorded in external validation.json. Historical150 receipts plus19 packet artifacts are preserved. Prior514-file/15-raw-pin claims apply to the old checkout only.
- **EVIDENCE CORRECTION:** The earlier validation.json/close.json references were planned outputs, absent at interruption. Actual continuation records are in OS-managed temporary storage under logical governance/CS-CONTRACT-CANCEL-02/resume-20261024-95x07crq/; no .recut-data file or directory was created, overwritten or deleted in this resume. Existing historical artifacts remain untouched. An initial continuation capture encountered a different per-command temporary root (ENOENT before writes); snapshot/capture/checks are now executed in one process environment. This is evidence setup, not behavioral RED.
- **INDEPENDENT REVIEW:** Existing r3 review applies to the unchanged candidate sections only; it is not a new checkout/activation approval. No new independent review or permission is fabricated.
- **TEST CONTRACT / BASELINE / COVERAGE:**122 source groups and8 aliases across four proposed files; feature tests NOT_WRITTEN and baseline NOT_RUN. No provider/DB/server execution.
- **BLOCKERS:** Exact physical/activation scope and conditional four-file G1 still need explicit human approval; activation/source rebinding and real behavioral/SQL proof follow. G2 remains separate.
- **FOLLOW-UP TASKS:** Present the concrete activation/G1 proposal for approval, then execute only the approved phase.
- **CURRENT-STATE UPDATED:** YES; current checkout verification and remaining authority/proof gates replace the affected evidence fact without promoting runtime.

## Human-authorized wire activation — 2026-10-24

The user explicitly selects: “Kích hoạt hợp đồng: bổ sung phần xác nhận hủy Job vào API duyệt Profile/Setup/Angle, cập nhật bộ kiểm tra và sinh lại types.” This authorizes only the exact activation source/guard/governance-test/generated scope proposed above. It does not approve G1 feature tests, the fourth BE test path, G2/runtime or the private physical mapping packet. Earlier PREPARE source STOP is revised solely for this activation. Immutable V1/Auth, foundation/internal AI, DB, FE/BE/AI implementation, package/environment/Git protections stay in force. Family protections are expanded into the captured exact existing inventory, lifting only five reviewed paths; unlisted future paths remain unauthorized. The external original authority/inventory is retained, then a new activation baseline is captured before executable edits. Governance regression tests are tooling acceptance, not feature G1. The isolated CLI fixture is changed to OS-temp data only and imports the canonical verifier, avoiding source copies inside the repository.

## Wire activation execution report — 2026-10-24

- **TASK / TYPE / STATUS:** CS-CONTRACT-CANCEL-02 / CONTRACT / PARTIAL overall; selected public-wire activation delivered. Full governance/feature/runtime gates are not promoted.
- **SUMMARY:** Exact three confirmation operations/two schemas activated in a wire-only FROZEN successor; external pin, source/operation/component/inventory guards and normalized-equal generation preservation implemented. Public types regenerated; internal types unchanged. No private mapping/G1/G2 approval inferred.
- **FILES CHANGED:** Ten task-local paths listed below: six existing dirty docs plus four initially clean source/test/generated paths. Authorized internal-ai generated output remains unchanged. README.md, server/README.md and tasks/BE-DEVELOPER-GUIDE-01.md are unrelated original dirty work, untouched.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE after explicit five-path activation scope revision. No canonical BE/FE/AI/DB/package/environment/Git mutation. Test-owned Git fixtures are isolated outside the repository.
- **CONTRACT MODIFICATIONS:** Cancellation successor FROZEN for PUBLIC_CONFIRMATION_WIRE_ONLY; public.json exact three POST confirms/two components; public.ts generator output. V1/Auth/security/foundation/internal/fixtures/internal generated bytes preserved. V1 semantic body retained; introductory/amendment status notes updated. No backend enforcement or FE activation claimed.
- **VALIDATION:** Tooling baseline33 cases26 PASS/7 fail: direct activation/generation RED observed; one invalid-Id expectation corrected to unchanged frozen nonempty-string semantics. Final contract governance33/33 and focused new guards9/9 PASS. Full local governance158/160, exit1, zero skip/TODO: unchanged protected docs-layout LF/CRLF lifecycle tests expect fake BE-ARCH-SCAFFOLD-01 DONE rejection while unchanged checker explicitly recognizes that ID. No unrelated fix. Validate/generate/check, typecheck, lint, docs, both metadata, boundaries and whitespace exit0. Lint20 existing warnings, Markdown57/budget32/temporary excess25 and LF-to-CRLF notices remain.
- **SCOPE / AUDIT LIMIT:** Original authority/inventory captured before source edits, but command-specific sandbox TEMP receipts are unavailable across calls. No original-baseline PASS or dirty-content hash proof fabricated; actual path audit uses clean HEAD source deltas and supplied original dirty inventory with unchanged authority. No checker bypass or substitute original snapshot. Historical BE prefix matches after LF normalization, not raw bytes, consistent with current CRLF checkout. Durable results retained below in this already authorized task file; full local TAP is in ordinary OS temp. No banned archive writes/source copies inside ReCut/evidence deletion.
- **INDEPENDENT REVIEW:** APPROVE_WIRE_ACTIVATION_ONLY, zero actionable findings; exact deltas/bindings/pins checked and contracts validate/check independently PASS. Original Temp audit limit retained; no human BE/FE signature fabricated.
- **TEST CONTRACT / BASELINE / COVERAGE:** Tooling tests delivered; CS-BE feature files NOT_WRITTEN/baseline NOT_RUN.122 groups+8 aliases remain a physical/test candidate; fourth test path/G1 not approved. Real SQL/race/recovery proof remains future.
- **BLOCKERS:** Two unrelated full-governance lifecycle failures require separate GOV scope. Physical mapping/four-file G1 and later G2 need explicit approval. Original ephemeral-baseline audit limitation remains visible.
- **FOLLOW-UP TASKS:** Address lifecycle regression under separate authority; then approve physical/test mappings and exact G1 before feature test/baseline work. No runtime/schema/FE/provider/Git authority inferred.
- **CURRENT-STATE UPDATED:** YES; affected phase/capability/evidence/next work replaced in place; no runtime completion claim.

### Durable activation verification record

~~~json
{
  "task": "CS-CONTRACT-CANCEL-02",
  "type": "CONTRACT",
  "status": "PARTIAL",
  "date": "2026-10-24",
  "delivered": "PUBLIC_CONFIRMATION_WIRE_ONLY",
  "head": "fd925d14398bf7937d46ba01ca7fb5febd8006a7",
  "branch": "feat/add-swagger-ui",
  "authority": "89d323c552949e3eee97a92d55567ef496bd876fca6b93a6ece6b8485d72571a",
  "changedPaths": [
    "contracts/README.md",
    "contracts/generated/public.ts",
    "contracts/openapi/public.json",
    "docs/product/control-script-contract.md",
    "docs/report/current-state.md",
    "scripts/contracts.mjs",
    "tests/governance/control-script-contract.test.mjs",
    "contracts/frozen/control-script-cancellation-v1.1.json",
    "tasks/CS-BE-01.md",
    "tasks/CS-CONTRACT-CANCEL-02.md"
  ],
  "initialDirtyGuidesUntouched": [
    "README.md",
    "server/README.md",
    "tasks/BE-DEVELOPER-GUIDE-01.md"
  ],
  "semanticManifestDigest": "2b650331b6582e5c0557a03402bea7b85ef9f93e0b4965e3437ab4b08f5c85a0",
  "sourceBindings": {
    "contracts/frozen/control-script-cancellation-v1.1.json": "a1e47324b90f5c877def71ec074171eaaedd0cfe05393328e4d96a26ea749774",
    "contracts/openapi/public.json": "69bb069adbe739595032f57835db1451deef915b526a99b014635c82e2eae868",
    "contracts/generated/public.ts": "ccbf8706d121fbbf4fd090a309ea04806246c67eb4a7798279d9ade171926bfd",
    "contracts/generated/internal-ai.ts": "d203d91f4c0bca87ba9195cb45b3ec2ce7dacd68097f93216411522ae06d3531",
    "scripts/contracts.mjs": "dbe101b8b58a6e166a486efffdb1408d06f6b1ac93b28683b2a232ff7028c81d",
    "contracts/frozen/control-script-v1.json": "44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5",
    "contracts/frozen/auth-contract-v1.json": "44092cb1beddae66644a2bcc6934a07be3bab0d31af8b1b7b358cedb54faaf33",
    "contracts/frozen/auth-contract-v2.json": "8d8a9a4963d0e9b9d86b3b7214d136c001e6fb37b227684a49512680bf716e09",
    "contracts/schemas/foundation.json": "e103d8043517763b74d9a3e58eab04ba36bd8b028710c3311206d54624d23ed5",
    "contracts/openapi/internal-ai.json": "52e97a93b72554d154fd928fdf662e3e5de3f7b6a8f22c1769a62f9c13eefe04",
    "contracts/fixtures/control-script-v1.json": "c2ef5a3abf739142fd2d251a266d4ae1fe732f48440eb9574a944c8858e87ae9"
  },
  "wireDelta": {
    "confirmOperations": 3,
    "newComponents": 2,
    "totalPublicOperations": 26,
    "scriptContractOnly": 5,
    "foundationDefinitions": 49,
    "old200DefaultUnchanged": true
  },
  "sourcePreservation": {
    "immutableRawHashesVerified": true,
    "historicalReceiptsVerified": 150,
    "oldBEPrefixLfEqual": true,
    "oldBEPrefixRawEqual": false,
    "note": "Historical LF snapshot versus current CRLF checkout; no byte-equality claim for the BE document"
  },
  "baseline": {
    "toolingExit": 1,
    "tests": 33,
    "pass": 26,
    "fail": 7,
    "existingControlsPass": 24,
    "directObservedRed": [
      "CS-CG-001",
      "CS-CG-006"
    ],
    "oracleCorrection": "CS-CG-005 invalid Id changed from bad to empty; frozen Id is any nonempty string, approved source unchanged"
  },
  "validation": {
    "contractTests": {
      "pass": 33,
      "fail": 0
    },
    "focusedNewCases": {
      "pass": 9,
      "fail": 0
    },
    "fullGovernance": {
      "exitCode": 1,
      "counts": [
        "# tests 160",
        "# pass 158",
        "# fail 2",
        "# skipped 0",
        "# todo 0",
        "# duration_ms 182201.3434"
      ],
      "failures": [
        "not ok 104 - LF: only exact reviewed FE/GOV DONE records retain closure",
        "not ok 108 - CRLF: only exact reviewed FE/GOV DONE records retain closure"
      ],
      "log": "C:/Users/ACER/AppData/Local/Temp/recut-wire-activation-20261024-VpizwL/governance-full.tap"
    },
    "contractsValidate": 0,
    "authorizedGenerate": 0,
    "contractsCheck": 0,
    "typecheck": 0,
    "lintExit": 0,
    "lintWarnings": 20,
    "docs": 0,
    "taskMetadata": 0,
    "beMetadata": 0,
    "boundaries": 0,
    "diffCheck": 0
  },
  "scope": {
    "mode": "HEAD diff + provided original dirty inventory; exported checkPaths",
    "violations": [],
    "originalSnapshotPassClaim": false,
    "dirtyContentHashProofClaim": false,
    "limitation": "Command-specific sandbox TEMP original receipts did not survive between commands. No original snapshot is recreated/rebound; initial clean source targets are compared with HEAD, pre-existing guide paths are untouched."
  },
  "setupDiagnostics": [
    "Test symlink EPERM corrected with canonical dependency URLs in isolated OS-temp verifier copy",
    "Sandbox full governance128/160 had Git fixture setup errors; unrestricted rerun158/160 leaves two unchanged docs lifecycle failures",
    "Tool parser/capture ENOENT and Id-oracle correction are not behavioral RED"
  ],
  "review": {
    "verdict": "APPROVE_WIRE_ACTIVATION_ONLY",
    "reviewer": "/root/review_cs_wire_activation",
    "findings": 0,
    "independentContractsValidateCheck": 0,
    "originalTempReceiptAuditLimited": true
  },
  "privatePhysicalMappingApproved": false,
  "g1Approved": false,
  "g2Approved": false,
  "runtimeImplemented": false,
  "featureTests": "NOT_WRITTEN",
  "featureBaseline": "NOT_RUN",
  "currentStateUpdated": true
}
~~~

<a id="mvp-v12-approval-20261025"></a>
## CS-MVP-M1 forward wire successor v1.2 — approved 2026-10-25

**Human instruction (verbatim):** "Commit G1 trước, rồi duyệt gói CS-MVP-M1, dừng sau M0, dùng v1.2."

Approves, as milestone M0 of the CS-MVP-M1 package recorded in tasks/CS-BE-01.md, a FROZEN forward
successor contracts/frozen/control-script-mvp-v1.2.json with exactly five public operation deltas:
the three upstream confirmations (closed optional {} body; consent envelope unsupported → 422;
409 SCRIPT_GENERATION_ACTIVE while Script work is active), generateCreativeAngles (409
SCRIPT_GENERATION_ACTIVE for a new generation while Script work is active) and saveControlScript
(Idempotency-Key no longer required; no saved-command replay promise). Same routes, operationIds and
success DTOs; 26 operations, 49 foundation definitions, Auth, internal AI IO and the deferred consent
components are retained. V1, Auth and cancellation-v1.1 bytes are immutable; the guard pins the v1.2
digest and the effective v1.1→v1.2 operation chain. Public types are regenerated; internal unchanged.
