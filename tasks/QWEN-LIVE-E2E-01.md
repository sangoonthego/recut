---
task_id: QWEN-LIVE-E2E-01
task_type: INTEGRATION
owner: SHARED
feature: Bounded Qwen Product, Angle and Control Script browser integration
status: PARTIAL
allowed_paths:
  - tasks/QWEN-LIVE-E2E-01.md
  - server/src/app/composition/backend.ts
  - tests/backend-qwen-script-provider.test.ts
  - tests/qwen-live-budget.test.ts
  - tests/e2e/qwen-live-budget.ts
  - tests/e2e/qwen-live.config.ts
  - tests/e2e/qwen-live-server.ts
  - tests/e2e/qwen-live-teardown.ts
  - tests/e2e/qwen-live.spec.ts
  - docs/report/current-state.md
protected_paths:
  - ai/**
  - contracts/**
  - database/**
  - src/**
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
    necessity: The live Script Job returned AI_SCRIPT_OUTPUT_INVALID, which covers both schema and business-semantic rejection and does not identify a cause.
    intent_preserved: A test-only diagnostic extracts allowlisted validation categories without storing model text, inputs or credentials; it makes no additional live call and never weakens validation.
    validation: Offline fixtures prove schema and semantic categories plus redaction; rerun relevant harness and scope checks.
  - path: tests/qwen-live-diagnostics.test.ts
    necessity: The test-only diagnostic must be verified against controlled valid, malformed, schema-invalid and semantic-invalid responses before any future use.
    intent_preserved: Offline-only test coverage; no network or database access and no product behavior changes.
    validation: Run the focused Node test together with budget and Script composition regressions.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - server/README.md
  - ai/README.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/product/pipeline-contract.md
  - docs/product/control-script-contract.md
  - contracts/README.md
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-mvp-v1.2.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

The user requested the cited live-provider Product → Angle → Script E2E on isolated PostgreSQL using the source-backed CeraVe form, then explicitly selected Qwen instead of Gemini for Script. Connect the existing Qwen Script adapter at the backend composition boundary, retaining all existing public/internal contracts and default Fake behavior. Execute at most one actual Qwen request for each of Product Profile, Creative Angle and Control Script, with no automatic or manual network retries; a failed phase consumes its request and must not be retried under this authority.

## Context

Existing Product and Angle backend provider selectors already support Qwen. The AI-owned Qwen Script adapter exists but Backend currently selects Fake or Gemini only. Existing FE pages consume the public API, and the existing fake-only browser harness owns a PostgreSQL Testcontainer. The current `.env` can target Neon shared-dev; never pass its database URL to this task. Prior individual live budgets are exhausted and remain unchanged; this is new human-authorized bounded task scope. Original dirty inventory/hashes were captured before source changes; `server/src/app/composition/backend.ts` and current-state were already dirty and must be preserved.

## Audit Before Change

Trace the approved CeraVe prefill, FE Product/Setup/Angle/Script workflow, all three backend composition/provider paths, Job retry rules, provenance, frozen Script output boundary, existing isolated browser harness, SDK transport and cleanup. Capture a task-bound original scope snapshot before product implementation. Verify key presence without displaying it.

## Scope

Only extend Backend composition to explicitly select the existing AI-owned Qwen Script provider using the server-only `XKIRO_API_KEY`; add focused test-first coverage and a purpose-built, explicitly opted-in isolated browser harness. Exercise real UI → backend jobs → owned PostgreSQL, including persistence, `simulated=false`, approved artifact identity and reload. Read only the necessary Qwen credential; never load the shared database settings or log secrets, raw provider payloads or unnecessary user data. The only live input is the existing public CeraVe example. Keep a persistent OS-temporary attempt ledger that is claimed before each request so a process restart or repeated test command cannot silently exceed the one-per-stage budget.

## Out of Scope

No new product UX, AI prompt/validator/provider edits, Gemini calls, schema/migration/public or internal contract change, new dependencies, credentials or `.env` changes, deployment, shared-dev worker/mutation, real customer data, retries beyond the authorized one request per stage, video/Variant work or unreviewed repository cleanup.

## Allowed Paths

Only frontmatter expected paths; any necessary neutral support must be recorded before modification. The existing dirty Backend composition file may receive only the scoped Qwen Script selector; preserve its prior content and behavior.

## Protected Paths

Frontmatter paths are HARD_PROTECTED. No frozen contract, AI provider/prompt, frontend, database, package or environment file is modified.

## Implementation Requirements

Keep existing Fake and Gemini selections and failure semantics unchanged. Qwen must fail closed if its key is missing and must not silently fall back to Fake. Use the existing Script provider adapter/boundary and canonical validation. The harness must explicitly construct its entire backend environment with only a verified loopback Testcontainers database URI, choose Qwen for the three stages, prevent external calls until explicitly live-authorized, enforce exactly one durable claim per stage before transmission, and never allow a repeated test process to spend another request. It must stop its own worker/listeners/container and remove only its own verified temporary bundle. Browser evidence must distinguish each phase's actual result and survive failures without inventing later success.

## Test Contract

Sources: frozen Script MVP v1.2; existing Script provider boundary; current Product/Angle and Job contracts; user-selected CeraVe input. No schema or API change.

| Case | Given / when | Required result and database effect |
|---|---|---|
| QLE-001 | Fake/default or existing Gemini composition | Prior selection, no startup network/DB work; unchanged regressions. |
| QLE-002 | Script provider `qwen` with/without a key | Explicit Qwen descriptor, simulated=false; missing key fails before startup without leaking secret. No DB IO. |
| QLE-003 | Qwen Script with mocked valid frozen output | Exactly one mocked transport call; existing Script schema, provenance and backend result boundary pass. No DB IO. |
| QLE-004 | Qwen Script malformed, rejected or transient response | Existing error classification; no Fake fallback or unvalidated artifact. No DB IO. |
| QLE-005 | Test budget guard sees unexpected host, unapproved phase, duplicate or restarted phase | Refuse before outgoing transport; persistent per-phase claim is atomic and does not include credentials. |
| QLE-006 | Owned PostgreSQL, CeraVe UI and authorized live run | At most one Qwen call per phase; assert real Job/artifact provenance, ownership and hard-reload recovery for every completed phase; later phases remain NOT_RUN on failure. |
| QLE-007 | Missing key, missing runtime or exhausted claim | Preflight stops safely with no shared DB mutation or unauthorized live request. |

Write Case-ID tests and capture their pre-code behavior before changing Backend composition. Existing fake/Gemini regressions are GREEN controls. Setup failure is not behavioral RED.

## Stop Conditions

HARD_STOP on a needed frozen contract/AI provider/claim-policy/security change, shared-dev write, unbounded or duplicate live request, private data exposure, wrong destination, or unavailable authorization. A model failure is recorded as a failed phase, never repaired by weakening validation or exceeding budget. Continue safe independent phases/tests when prerequisites permit.

## Validation Commands

Focused test-first Backend composition and budget guard tests; existing Script composition and Qwen adapter regressions; TypeScript, focused lint, contracts validate/check, boundaries, task metadata and original-baseline scope; fake-provider isolated browser control; one explicitly opted-in live owned-PostgreSQL browser run with a durable request ledger. Inspect truthful per-stage Job/provenance and verify owned resource cleanup. Report any pre-existing docs/diff failures separately.

## Acceptance Criteria

Qwen selection works only when explicitly configured and all existing defaults/contract boundaries remain intact. A bounded browser run attempts Product, Angle and Script in sequence with a maximum of one Qwen request each; each successful phase is persisted and restored with `simulated=false`. If a prerequisite or provider fails, later stages are NOT_RUN and the task remains PARTIAL; no retries or synthetic success. Original dirty content and shared-dev data remain untouched.

## Explicit human revision — Script diagnostic, 2026-10-29

After the original three-request budget was exhausted and the Script Job failed, the user explicitly selected “Đồng ý thêm 1 lượt (Khuyến nghị)” for at most one additional live Qwen Script request with the public CeraVe example on owned PostgreSQL. This is a narrow exception to the original one-Script-request ceiling: Product and Angle for this diagnostic are simulated, their prior Qwen requests are not repeated, and the additional Script request has a separate durable one-claim budget with zero retries. Capture only the prepared allowlisted diagnostic categories; do not retain raw provider content or credentials. The original live results and their exhausted ledger remain unchanged. This diagnostic does not itself prove the complete all-live journey, and it grants no AI prompt, validator, contract, schema, shared-dev or other protected-path modification.

## Explicit human revisions — Script diagnostics and verification, 2026-10-30–31

On 2026-10-30 the user authorized one more Script-only CeraVe diagnostic on owned PostgreSQL, with simulated Product/Angle and no retry. The `recut-qwen-script-diagnostic-02-budget` ledger consumed its single `script.claim` on 2026-10-31. The Script Job failed final with `AI_SCRIPT_OUTPUT_INVALID`; the allowlisted diagnostic was `semantic-invalid: scene-order`. The response was schema-valid, but exact scene order values were not retained. This observation cannot prove that the model used one-based numbering. The user then narrowed an intervening branch-creation request to guidance only, so the temporary diagnostic-02 harness mode and related documentation edits were reverted; the already consumed external request and OS-temp claim remain historical facts.

After a separate AI-owned offline repair under QWEN-AI-01, the user explicitly selected “Cho phép 1 request kiểm chứng” on 2026-10-31. This authorizes **one** further live Qwen Script request only, with the public CeraVe example, simulated Product/Angle, an owned PostgreSQL Testcontainer, a new durable `recut-qwen-script-diagnostic-03-budget` one-claim ledger, zero retries and allowlisted diagnostics. It does not authorize another all-live journey, shared-dev/child-branch mutation, a provider/validator/contract change, or a second call after failure. The first three Script claims remain consumed and unchanged.

## Final Report Format

Use every standard field in tasks/README.md, including exact task-local/support paths, test contract/baseline/case coverage, per-stage live attempts and provider result, isolated DB target, budget/cleanup evidence, initial dirty preservation, current-state update and smallest follow-up.

## Active teamwork summary

Owner: QWEN-LIVE-E2E-01 orchestrator. Status: PARTIAL. User selected Qwen for all three AI stages; the run was limited to one actual request per stage and no retries. Backend composition now supports explicit `RECUT_SCRIPT_PROVIDER=qwen` via the existing Qwen Script adapter and server-only key, retaining Fake default, Gemini and existing validation. Before product code, QLE-002/003/004a/004b were behavioral RED 0/4 because Backend rejected the Qwen selection; unchanged Fake/Gemini and AI adapter controls were GREEN 13/13. After the change, combined Script/Qwen/Fake/Gemini/budget/diagnostic/Product regressions passed 29/29, including the schema-valid semantic-rejection and Script-only budget controls. App/foundation TypeScript, focused lint, contracts validate/check, boundaries, metadata, task-local diff and original task-bound scope comparison passed. The pre-code snapshot `scope/QWEN-LIVE-E2E-01/baseline.json` was captured in host OS temporary storage; earlier unrelated dirty work, including Backend Angle activation, remained baseline content.

The explicitly isolated browser harness first passed its mocked Qwen transport (1/1); the prior Fake browser control also passed (2/2). On 2026-10-29 one live browser run used the existing public CeraVe prefill and a dedicated migrated PostgreSQL Testcontainer, with explicit Qwen selectors and no `.env` database configuration. Product Profile: one live Qwen request, Job succeeded, approved Profile persisted and survived browser reload, provenance `simulated=false`. Creative Angle: one live Qwen request, Job succeeded, three validated candidates persisted, ONE was selected and survived reload, provenance `simulated=false`. Control Script: one live Qwen request; Job ended `FAILED_FINAL` with `AI_SCRIPT_OUTPUT_INVALID`, so Script approval/reload and whole-journey acceptance did not pass. No Gemini request and no shared-dev mutation. The raw provider output was not retained, so this code could mean either canonical content schema rejection or later Script semantic rejection; its exact cause is unknown. Three durable OS-temp stage claims remain consumed. A duplicate live preflight exited 1 before starting a database or contacting a provider. The owned container, listeners and temporary bundle were removed; no existing stopped containers were removed. Reported provider usage/cost was unavailable; one sample per successful stage does not establish reliability.

After the failure, two exact test-only support files were recorded above to classify future responses with allowlisted schema/semantic categories and no model text, input or key. They were verified with offline fixtures and the mocked Qwen browser journey (1/1); they were not present during the first failed live call and cannot explain it retroactively. A separate Script-only diagnostic mode recreates CeraVe Product/Angle with explicitly simulated providers and permits only the Script stage in its guarded transport. Its mocked browser dry run passed 1/1; no-ack live preflight failed before startup and the Script-only guard rejected Product/Angle requests offline. At the prior checkpoint its separate live budget was not authorized or consumed; the explicit human revision above authorized one additional Script request. The original live budget guard and claims remain in place. Existing landing-language/TOOL docs and unrelated Magnific/Sidebar whitespace gates remain outside this task. Do not weaken the frozen validators or fabricate a live success.

The user-approved Script-only diagnostic was run once on 2026-10-29: Product and Angle used simulated providers and were not sent to Qwen; the separate durable ledger contains exactly one `script.claim`. The Script Job ended `FAILED_RETRYABLE`/`AI_PROVIDER_ERROR`, and the then-current safe diagnostic reported `unavailable`; no raw response, HTTP status or exception detail was retained, so the exact transport/provider cause and whether the remote service received the request cannot be determined. This is a distinct observation from the earlier `FAILED_FINAL`/`AI_SCRIPT_OUTPUT_INVALID`, whose schema-vs-semantic cause remains unknown. No retry was performed. The owned database container, listeners and bundle were removed. After this attempt, the test-only diagnostic was enhanced to record only numeric 4xx/5xx HTTP status or a sanitized transport/abort category for future authorized runs, without retaining model text or exception messages. The final combined offline Script/provider/budget/diagnostic regressions passed 32/32; foundation typecheck, focused lint, contracts check, boundaries, task metadata and original-baseline scope passed, and the simulated-upstream/mock-Script browser dry run passed 1/1. `docs:check` still exits 1 on the pre-existing landing-language/TOOL errors; task-local tracked diff check exits 0. These later diagnostics cannot classify the already-completed live attempt. No additional live request is authorized.

Task-local files: `server/src/app/composition/backend.ts`, `tests/backend-qwen-script-provider.test.ts`, `tests/qwen-live-budget.test.ts`, `tests/qwen-live-diagnostics.test.ts`, `tests/e2e/qwen-live-budget.ts`, `tests/e2e/qwen-live-diagnostics.ts`, `tests/e2e/qwen-live.config.ts`, `tests/e2e/qwen-live-server.ts`, `tests/e2e/qwen-live-teardown.ts`, `tests/e2e/qwen-live.spec.ts`, `tasks/QWEN-LIVE-E2E-01.md`, and `docs/report/current-state.md`. The two diagnostic files are the recorded support. Original dirty inventory contained 86 files; postflight hashing found changes only to the two task-authorized pre-existing paths `server/src/app/composition/backend.ts` and `docs/report/current-state.md`, with all other original hashes preserved. No AI provider, frontend, contract, database schema/migration, package or `.env` file changed in this task.

2026-11-01 continuation: the user-authorized one-request `diagnostic-live-03` mode used simulated Product/Angle and an owned PostgreSQL Testcontainer. Its offline budget/diagnostic cases passed 10/10, Qwen AI/Backend diagnostic cases passed 15/15, typecheck/contracts/boundaries/task metadata/lint passed (10 unrelated existing warnings), and diagnostic-mock browser dry run passed 1/1. The live browser run passed 1/1: one Qwen Script Job succeeded, its draft was confirmed, approved Script/provenance `xkiro-qwen` with `simulated=false` persisted and survived reload. The harness accepted either raw-valid Script or a raw `scene-order` mismatch that the AI adapter's narrow one-based projection repaired; it did not print or retain which category occurred. Therefore the successful output cannot be attributed specifically to the projection. The OS-temp `recut-qwen-script-diagnostic-03-budget` contains only `script.claim`; no Product/Angle claims, retries or further provider requests were made. The owned container/bundle were removed and ports 39831/4183 closed. The local child-branch `.env` hash stayed unchanged and no child/shared-dev write was part of this live run. Full all-live Product→Angle→Script acceptance remains NOT VERIFIED and needs separately bounded request authority.

