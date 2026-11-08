---
task_id: QWEN-CHILD-P1-01
task_type: INTEGRATION
owner: SHARED
feature: Bounded all-Qwen CeraVe browser acceptance on an isolated Neon child branch
status: PARTIAL
allowed_paths:
  - tasks/QWEN-CHILD-P1-01.md
  - tests/e2e/qwen-live-server.ts
  - tests/e2e/qwen-live.spec.ts
  - docs/report/current-state.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - public/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: true
supporting_changes:
  - path: tests/e2e/qwen-live-diagnostics.ts
    necessity: The single approved Script retry failed frozen schema validation, but keyword-only diagnostics cannot identify which required or typed field was rejected.
    intent_preserved: Test-only allowlisted structural field identifiers; no model text, values, provider message, validator relaxation or live request.
    validation: Offline malformed/schema/semantic/redaction fixtures, typecheck and focused lint.
  - path: tests/qwen-live-diagnostics.test.ts
    necessity: The field allowlist needs positive missing/type cases and negative secret-path redaction proof before any later bounded live run.
    intent_preserved: Offline-only regression using synthetic fixtures; no product behavior, DB or network change.
    validation: Pre-code RED and final focused Node tests with unchanged negative cases.
  - path: tests/backend-qwen-script-provider.test.ts
    necessity: P0 requires a regression at the real Backend provider boundary that distinguishes transient HTTP 503 from parsed but frozen-schema-invalid required/type output.
    intent_preserved: Synthetic injected transport only; keep current codes, retryability, strict schema, zero automatic retry and no fake fallback; no provider call or product behavior change.
    validation: Run the existing and two new Case-ID Backend Qwen tests, offline diagnostics, typecheck and affected boundary checks.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - server/README.md
  - ai/README.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

The user selected “Cho phép 3 lượt trên nhánh con” on 2026-11-01 for a single real CeraVe project through Product → Setup → Angle → Script, allowing at most one Qwen request for each of Product, Angle and Script with no retry. This task adapts the existing guarded browser harness to the separately created Neon child branch and runs the bounded acceptance once. A failed phase stops later phases.

## Context

The existing QWEN-LIVE-E2E-01 harness proves the path on an owned Testcontainer. Previous live budgets are consumed and must remain intact. The ignored `.env` contains a pooled Neon endpoint distinct from the prior shared-dev endpoint and explicit dev Auth/Qwen selectors; its pretask SHA-256 is DA4E80D1717A93A894D3557C4C0669E6EF7BEA543DFF98D79E6FB2AC8ECBDEC7. Read-only preflight must reconfirm the endpoint, schema prefix, fixed dev owner and absence of pending Jobs. The child branch contains user-intentional admin_audit_log and a seventh migration; no migration will run. Original test-harness hashes: qwen-live-server.ts 7778260EE7D7537196F8037313096257B5D5BE9A1D7205C519D7BCD53E8480F1; qwen-live.spec.ts 4F128222F060D19CE4A7A0FC553E2EDCB0E00CB38F22D1D64E23F55CAEDCC508. Preserve all unrelated dirty paths.

## Audit Before Change

Trace the browser path, guarded Qwen fetch, ledger, Backend composition, Job lifecycle and teardown before modifying the test harness. Preserve original dirty files and hashes.

## Scope

Add an exact opt-in `child-live` mode to the test-only harness with an independent durable OS-temp stage-claim ledger. It must load only the ignored child-branch connection/key, reject shared-dev/production/wrong endpoint, perform no migration or cleanup of database rows, and compose Qwen for all three stages. The existing browser spec must assert real provenance, persisted Job/artifact IDs, explicit confirmation and reload in the same project. It may print safe project ID and stage status only, never provider payloads, secrets or customer input.

## Out of Scope

No provider/prompt/validator/product source change, public/internal contract, Auth/security or migration change, data reset/deletion, shared-dev worker/write, automatic/manual retry, additional live request after a consumed claim, project-list API, media or deployment. Only the already public CeraVe example is sent.

## Allowed Paths

Only the exact expected paths in frontmatter. Test harness support must not alter product semantics or other live modes.

## Protected Paths

All protected_paths are HARD_PROTECTED.

## Implementation Requirements

Preserve existing fake/Gemini/Qwen modes and frozen validation. The child-mode URL must be taken explicitly from the ignored `.env`, checked against the prior shared-dev host, and never logged. Preflight must refuse pending Jobs; one OS-temp claim precedes each network request. The test leaves business rows and claim evidence intact and cleans only its own listener/bundle.

## Test Contract

| Case | Given / when | Expected result and data effect |
|---|---|---|
| QCP-001 | Missing ack, wrong endpoint, used budget or pending Job | Refuse before startup/provider request; zero child-branch mutation. |
| QCP-002 | One accepted CeraVe browser journey | One new child-branch project, Product/Angle/Script Jobs/artifacts, all Qwen provenance simulated=false, explicit confirmations and hard-reload recovery; at most one stage claim/request each. |
| QCP-003 | Any stage fails | Report real terminal Job/error and safe diagnostic; later stages NOT_RUN, no retry or fake fallback. |
| QCP-004 | Test exit or failure | Stop owned listeners and bundle; retain durable claim ledger and all child-branch business rows for inspection. |
| QCP-005 | Approved single retry of the same FAILED_RETRYABLE Script Job | Exactly one new Script claim/request, same Job ID and project, attempt 2; if successful, approved Qwen Script persists and reloads without any new Product/Angle request. |
| QCP-006 | Approved one new Script generation after the prior Job is FAILED_FINAL at attempt 2 | Require the exact child branch and existing CeraVe project with approved Qwen Product/ONE Angle, zero Scripts and no pending work; create a new Job with a distinct ID and at most one Script-only Qwen claim/request. On valid output, confirm and reload; on failure, retain safe structural diagnostics and stop without retry. |
| QCP-007 | Synthetic HTTP 503 and synthetic parsed required/type-invalid Script content through the Qwen Backend boundary | 503 stays AI_PROVIDER_ERROR/retryable with one transport call; invalid schema content must be AI_SCHEMA_INVALID/final under the frozen Script SOT with one transport call. Diagnostics report only HTTP status or allowlisted structural fields, never raw values; no fake fallback or DB/provider call. |
| QCP-008 | The user approves one request to retry the newer FAILED_RETRYABLE Script Job in the existing CeraVe project | Exact Job `0c3b221e-db34-4fb1-9f55-8c1bbeda2ab1` is at attempt 1/AI_PROVIDER_ERROR; preflight rejects any different or additional pending work. One new Script-only claim precedes transport, retry keeps the Job ID and reaches attempt 2. On valid Qwen output, draft is saved, explicitly confirmed and reloads with Qwen provenance; on any failure stop with safe diagnostic and no second request. |

Before the live call, run offline budget/diagnostic checks and existing Testcontainer mock flow. A setup failure is not behavioral RED. No success claim follows from build or HTTP 200 alone.

## Stop Conditions

HARD_STOP on ambiguous target, wrong branch, queued/retryable preexisting work, secret exposure, unbounded/duplicate request, unsupported data mutation or a required protected-path change. Do safe independent checks first.

## Validation Commands

Typecheck, focused lint/budget/diagnostic cases, contracts check, boundaries, task metadata, task-local diff; explicit `child-live` browser once with zero Playwright retries; read-only postflight counts/provenance/claim/cleanup.

## Acceptance Criteria

Full acceptance requires all three stages in one child-branch project with approved Script and reload. Otherwise PARTIAL with exact last successful stage.

## Explicit human revision — one Script retry, 2026-11-01

After the original three claims were consumed and Script received HTTP 503, the user said “oke hãy làm cho tôi” in response to the exact proposal: at most **one additional Qwen Script request** by retrying the same FAILED_RETRYABLE Job in project `7220aef3-42c7-4917-81e4-d349c7c55091`, with no Product/Angle repeat and no further automatic/manual retry. This narrow revision supersedes only the original no-retry ceiling for that one Job. A separate OS-temp `recut-qwen-child-script-retry-01-budget` must atomically claim `script` before transport; original three claims remain consumed. Preflight must require the same child endpoint, exactly that retryable Script Job at attempt 1, no other active/retryable work, approved Qwen Product/ONE Angle, and no Script artifact. The browser retry must use the existing public Job operation, verify the same Job ID and then, only on success, confirm and hard-reload the approved Script. No migration, provider/validator/frozen contract edit, new project, data deletion, shared-dev write, or second request is authorized. If provider or validation fails, stop and retain the Job/data/claim as evidence.

## Explicit human revision — safe field diagnostics, 2026-11-01

After the one approved retry returned schema-invalid Qwen content with only `required` and `type` categories, the user instructed the previously proposed next work: add safe diagnostics that identify which frozen fields are missing or have the wrong type, then add offline regression tests. This revision authorizes only the two test-only supporting paths recorded above. Structural paths must be built from a static allowlist of ControlScriptContent fields, with scene/evidence indexes generalized and a bounded output length. Never log actual field values, unknown property names, JSON pointers from model text, raw responses or secrets. Do not alter the frozen schema, AI provider/prompt, Backend validator, Job lifecycle or child-branch data, and do not make another live Qwen request under this revision. The already failed response was discarded and cannot be diagnosed retroactively.

## Explicit human revision — one new Script generation, 2026-11-03

The user selected “Cho phép 1 request Qwen” for the exact proposal after the prior Script Job became FAILED_FINAL: at most one **new** Qwen Script request in existing project `7220aef3-42c7-4917-81e4-d349c7c55091` on the isolated Neon child branch, with no retry. This authorizes a test-only `child-script-new` mode in the already expected harness/spec paths, an independent durable OS-temp budget `recut-qwen-child-script-new-01-budget` that atomically claims `script` before transport, and one browser invocation with Playwright retries zero. The mode must refuse Product/Angle transport, any wrong/shared-dev endpoint, missing explicit acknowledgement, pre-existing queued/running/retryable work, a Script artifact, or a prior Script Job other than FAILED_FINAL attempt 2 with AI_SCRIPT_OUTPUT_INVALID. Product/Angle must remain approved with Qwen provenance and exactly ONE selected Angle. If the new response passes frozen schema/semantic/persistence, explicitly confirm and hard-reload; otherwise record only the existing allowlisted category/reasons/structural fields and stop. Preserve all database rows, old budgets, `.env`, contract/provider/validator sources, and no automatic/manual second request. Authorization is a request ceiling, not a promise of success or permission to modify AI product behavior.

## Explicit human revision — offline P0 diagnosis before any new live budget, 2026-11-03

The user requested P0 first: keep HTTP 503 provider/gateway failures separate from parsed Script output rejected with `required/type`, validate both paths offline against the existing frozen contract, and add regression if data is at fault. All live ceilings remain spent; this revision authorizes **no** Qwen request, retry, DB mutation, prompt/provider/validator change, or new schema. Use the existing QWEN-CHILD-P1-01 integration authority for test-only diagnostics, with the exact Backend test supporting path recorded above. The already discarded schema-invalid response cannot be reconstructed; synthetic invalid content proves fail-closed handling, not the missing field of that historical response. After verification, report whether any code defect was actually reproduced and identify the exact live budget/decision needed for the next CeraVe attempt. The current `FAILED_RETRYABLE` Job must not be retried under spent authority.

## Explicit human revision — one newer-Job retry request, 2026-11-03

After the offline schema/error-map correction, the user selected “Cho phép 1 request Qwen” for the exact proposal to retry **only** Job `0c3b221e-db34-4fb1-9f55-8c1bbeda2ab1` in existing CeraVe project `7220aef3-42c7-4917-81e4-d349c7c55091` on the isolated Neon child branch. The Job was FAILED_RETRYABLE/AI_PROVIDER_ERROR at attempt 1 after provider HTTP 503. This revision permits one new test-only `child-script-retry-02` harness mode, with a distinct durable OS-temp `recut-qwen-child-script-retry-02-budget` containing at most one `script.claim`, one public retry command against the same Job ID, no Product/Angle call, no Playwright/provider auto retry, and no migration/reset/delete. Preflight must require the same child endpoint/dev owner, approved Qwen Profile and exactly ONE selected Angle, no Script row, exactly this one retryable Job at attempt 1 with AI_PROVIDER_ERROR and no other queued/running/retryable work. If Qwen returns valid content, confirm the draft and hard-reload the approved Script; if provider/schema/semantic output fails, stop and retain the real Job/AI Run and allowlisted diagnostics. This authorization does not permit a second request, an alternative model, provider/prompt/validator change, or rewriting historical Job codes. The prior retry/new-generation ledgers remain immutable.

## Final Report Format

Every standard report field in tasks/README.md plus per-stage request/Job outcome, child-branch target classification, ledger, data counts, original-dirty preservation, current-state update and smallest follow-up.

## Active teamwork summary

Owner: QWEN-CHILD-P1-01 orchestrator. Status: PARTIAL. The user authorized at most one live Qwen request for each of Product, Angle and Script on the isolated Neon child branch, with no retries and no shared-dev write. A test-only `child-live` mode now reads the exact ignored `.env` for the pooled child endpoint and Qwen key, rejects the former shared-dev host, requires explicit acknowledgement and an existing dev owner with zero pending Jobs, runs no migration, and uses an independent OS-temporary one-claim-per-stage ledger. Existing modes remain intact. The frontend/browser harness uses the real public CeraVe prefill and records the new project ID without logging the provider payload or credentials. Preflight showed one user, two projects, two Jobs and two AI Runs; all earlier Jobs were succeeded. The `.env` hash stayed DA4E80D1717A93A894D3557C4C0669E6EF7BEA543DFF98D79E6FB2AC8ECBDEC7.

The no-ack preflight exited 1 before startup. The budget/diagnostic unit suite passed 10/10 outside sandbox (initial sandbox run failed four setup cases with ENAMETOOLONG from a nested TEMP path, not behavioral RED). Typecheck and focused harness lint passed. The unchanged owned-Testcontainer mocked Qwen browser control passed 1/1. Exactly one `child-live` browser run then created project `7220aef3-42c7-4917-81e4-d349c7c55091` on the child branch. Product Profile: one Qwen request, Job SUCCEEDED attempt 1, approved Profile persisted/reloaded with simulated=false. Creative Angle: one Qwen request, Job SUCCEEDED attempt 1, three candidates persisted, ONE explicitly selected and reloaded with simulated=false. Control Script: one Qwen request, provider HTTP 503; Job FAILED_RETRYABLE attempt 1 with AI_PROVIDER_ERROR, AI Run failed, zero Script rows and no approval. Playwright exited 1 on its honest success oracle. No retry was sent; Product/Angle/Script claims are each present exactly once in `recut-qwen-child-p1-01-budget`. The previous consumed ledgers remain unchanged.

Read-only postflight: one user, three projects, five Jobs, five AI Runs; this project is ANGLE_SELECTED/current_stage 4 with Product/Angle succeeded AI Runs, one selected Angle and failed Script AI Run. The owned bundle was removed, ports 39831/4183 have zero listeners, and no owned PostgreSQL Testcontainer remained. The failed retryable Script Job is not auto-claimed by the current worker because it claims only QUEUED jobs. The original two test-harness file hashes and initial dirty checkout were recorded above; no protected source/contract/schema/environment file was edited by this task. This run did not establish the full Product→Angle→Script acceptance or broad Qwen reliability. A further live Script retry requires new explicit request authority; project-list API remains a separate CONTRACT dependency. Current-state records this qualified result.

Final static gates: typecheck, focused harness lint, contracts check, boundaries and task metadata exit 0; task-local tracked diff check exit 0. `docs:check` exits 1 on pre-existing landing-language/TOOL task metadata and links, without a new QWEN-CHILD-P1-01 diagnostic. Case coverage: QCP-001 PASS (no-ack rejection, wrong host/duplicate budget unit controls and read-only pending-Job preflight); QCP-002 PARTIAL (Product/Angle PASS, Script FAIL); QCP-003 PASS (terminal failure reported without retry); QCP-004 PASS (owned listener/bundle cleanup and retained claims/business rows). No additional live call is authorized by the three-stage selection.

2026-11-01 one-request revision result: Before changing the test-only harness, the offline budget suite passed 4/4 and FE `CS-FE-005` confirmed the UI retry uses the same Job ID. Read-only child-branch preflight verified exactly one FAILED_RETRYABLE CONTROL_SCRIPT Job in project `7220aef3-42c7-4917-81e4-d349c7c55091` at attempt 1 with AI_PROVIDER_ERROR, approved Qwen Product/ONE Angle and zero Script rows; no other active/retryable Job. A new `child-script-retry` mode requires its own acknowledgement and `recut-qwen-child-script-retry-01-budget`, rejects Product/Angle transport, creates no project and runs no migration. Missing acknowledgement exited 1 before startup. Typecheck, focused harness lint and task metadata passed. The user-approved browser run used the existing FE “Thử lại cùng Job” action; the Job retained ID `a1767de4-cdbe-47b9-bea9-2e2ccedfe5f9` and consumed exactly one Qwen Script request. The vendor response parsed but failed frozen content schema (safe diagnostic `schema-invalid: required, type`), so the Job ended FAILED_FINAL/AI_SCRIPT_OUTPUT_INVALID at attempt 2. Playwright exited 1 on its unchanged success requirement; no Script was saved or confirmed, and there was no second retry.

Postflight read-only counts: 1 user, 3 projects, 5 Jobs, 6 AI Runs, 0 Script rows for this project. Product/Angle AI Runs remain succeeded; both Script AI Runs are failed with their distinct error codes. The new retry ledger contains only `script.claim`, previous three-stage claims remain, OS-temp bundle is gone, ports 39831/4183 have zero listeners and `.env` hash remains DA4E80D1717A93A894D3557C4C0669E6EF7BEA543DFF98D79E6FB2AC8ECBDEC7. FE Script regressions passed 21/21 including FAILED_FINAL action safety; offline budget/diagnostic 10/10 and task metadata passed. QCP-005 is PARTIAL: one guarded request/same Job/attempt 2 passed, approved Script/reload failed on real vendor output. No further live request is authorized. A fresh generation Job would require a separately scoped AI diagnosis and new explicit request budget; do not weaken the validator or fabricate Script acceptance. Current-state records this failure and updated next step.

Safe-field diagnostic continuation under the explicit 2026-11-01 revision: QLE-DIAG-007 was behavioral RED (6/7 tests passed) before test-only implementation because no structural fields were reported. The diagnostic now maps only frozen `ControlScriptContent` field names, generalizes scene/evidence indexes to `*`, and caps reported fields at 12; unknown property names/model values remain excluded. QLE-DIAG-008 confirms the transport forwards the original response unchanged while the callback reports only allowlisted fields. Final focused budget/diagnostic 12/12, typecheck, focused lint and task metadata passed, exit 0. Initial supporting-file SHA-256 values were 0E205AFBA030086E3296F116D8D4B21995B498E7C6764FE5DA15FECA4EEE6E06 and AF72D194C3018831D1D7CE3C6536BF0328ACCB22A2164072DB307069F37B0489. This instrumentation cannot reconstruct the discarded attempt-2 response; no provider, frozen validator, DB or live request changed. The next live generation requires a new explicit request budget and separate AI-owner decision based on future allowlisted evidence.

2026-11-03 one-new-request revision result (QCP-006 PARTIAL): Pre-code current harness hashes were `B6D462C6062317707EF007338A97EABA9A25C0FAEA8CE51A69054A93003D6321` and `7E8E6BBFF32F6A85078D0146B5D9E45DFB8DBC599EA872A06DA43D3E6BEC53EF`; `.env` remained `DA4E80D1717A93A894D3557C4C0669E6EF7BEA543DFF98D79E6FB2AC8ECBDEC7`. An OS-temp `scope/QWEN-CHILD-P1-01/new-script-2026-11-03.json` snapshot was reopened with zero changes before harness edits. The new `child-script-new` mode requires exact ACK, isolated child URL, no pending/retryable work, the same dev-owned CeraVe project, exactly one approved Angle, two successful Qwen upstream AI Runs, zero Script rows and the original FAILED_FINAL attempt-2 AI_SCRIPT_OUTPUT_INVALID Job. Missing ACK exited 1 before startup. A fresh independent OS-temp budget did not exist before the run; the transport guard allowed Script only. Offline budget/diagnostic12/12, typecheck, focused lint, contracts check, boundaries and baseline-bound scope PASS before the live invocation. Playwright ran only QCP-006 with retries=0; it created new Job `0c3b221e-db34-4fb1-9f55-8c1bbeda2ab1`, consumed exactly one Qwen Script request, then failed the success oracle because the vendor/gateway returned HTTP 503. New Job is FAILED_RETRYABLE/AI_PROVIDER_ERROR at attempt1; safe diagnostic `provider-http-error; http-503; fields:none`; there was no output to inspect and no retry/approval. Read-only child postflight: 1 user, 3 projects, 6 Jobs, 7 AI Runs, 1 selected Angle and zero Scripts for this project. The separate read-only project-list service call returned this project at `resumeStep=control-script`. New budget contains only `script.claim`; `.env` hash unchanged; bundle teardown succeeded and ports39831/4183 had zero listeners. The new request ceiling is exhausted. Full Product→Angle→Script all-live acceptance remains unverified; no provider/prompt/validator/contract source changed.

2026-11-03 retry-02 result (QCP-008 PARTIAL): The user approved one Qwen request on the newer FAILED_RETRYABLE Job only. Read-only preflight confirmed child owner, ANGLE_SELECTED project, 2 successful Qwen upstream Runs, exactly ONE selected Angle, zero Scripts and only Job `0c3b221e-db34-4fb1-9f55-8c1bbeda2ab1` pending at attempt1/AI_PROVIDER_ERROR. Before harness edits, qwen-live-server/spec hashes were `1AB51EE2B45010EB22951DC2C200542F1B0B1973FE7023E1895381C31927B208` and `EDBDDBE437F674AC5448C8DE722AD4076FB0BF56E60D319DEC0826CE5AFD83E5`; `.env` hash was unchanged at `DA4E80D1717A93A894D3557C4C0669E6EF7BEA543DFF98D79E6FB2AC8ECBDEC7`. OS-temp `scope/QWEN-CHILD-P1-01/retry-02-2026-11-03.json` reopened with zero changes before code. New `child-script-retry-02` mode requires exact ACK, exact Job ID and state, a fresh independent budget, Script-only transport and fake upstream provider selectors. Missing ACK exited1 before startup; offline Qwen/budget/diagnostic22/22, typecheck, lint, contracts check, boundaries and baseline-bound scope PASS before live. Playwright ran only QCP-008 with retries=0, kept the same Job ID, consumed one Script request and failed the unchanged success oracle because vendor/gateway returned HTTP 429 before content. Safe diagnostic: `provider-http-error; http-429; fields:none`. Job remains FAILED_RETRYABLE/AI_PROVIDER_ERROR at attempt2; no draft, confirmation or reload. Read-only child postflight: 1 user, 3 projects, 6 Jobs, 8 AI Runs, 1 selected Angle, 0 Scripts; two failed Runs for the newer Job have no output snapshot. New budget contains only `script.claim`, `.env` hash unchanged, owned bundle removed and ports39831/4183 have no listeners. Subsequent unmetered GET `/v1/models` returned HTTP200 with the configured model present, and GET `/v1/usage` returned HTTP200 with positive free-token allowance and no exhausted plan spend window. These probes do not identify the earlier 429's precise cause. No Product/Angle call, no second request, no shared-dev write, no provider/prompt/validator/contract change. The one-request ceiling is exhausted and full all-live CeraVe Script acceptance remains unverified.
