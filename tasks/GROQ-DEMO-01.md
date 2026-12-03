---
task_id: GROQ-DEMO-01
task_type: INTEGRATION
owner: SHARED
feature: Temporary Groq demo provider
status: PARTIAL
allowed_paths:
  - ai/providers/qwen-chat.ts
  - ai/providers/creative-angle-qwen.ts
  - ai/capabilities/creative-angle-real.ts
  - ai/providers/control-script-qwen.ts
  - server/src/integrations/ai/qwen-product-intelligence.ts
  - server/src/integrations/ai/provider-factory.ts
  - server/src/integrations/ai/creative-angle.ts
  - server/src/app/composition/backend.ts
  - server/src/integrations/ai/model-route.ts
  - server/src/shared/kernel/provider-route.ts
  - server/src/shared/persistence/close-unavailable-run.ts
  - server/src/modules/control-script/application/use-cases/control-script-service.ts
  - server/src/modules/control-script/adapters/outbound/ai/provider.ts
  - server/src/workflows/creative-angle/service.ts
  - server/src/workflows/generate-product-profile/service.ts
  - tests/database/control-script.test.ts
  - tests/e2e/control-script-server.ts
  - tests/groq-demo.test.ts
  - .env
  - tasks/GROQ-DEMO-01.md
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
referenced_contracts:
  - contracts/schemas/foundation.json
---

## Objective
User explicitly requested temporary replacement of Qwen for the demo after a successful Groq gpt-oss-20b probe. Wire Profile, Angle and Script to the existing validated JSON adapters with accurate provider/model provenance.

## Context
The shared owner label represents the recorded AI and Backend scope. The original
owner spelling is preserved in Git at `f49dcada6560ee318210cecd15c8bc0747d59df6`.

Existing Qwen tasks protect other owners and cannot authorize this integration. This new user request authorizes the declared AI/BE wiring and three ignored local provider selectors. No credential value is recorded. Qwen remains selectable.

## Audit Before Change
Checkout already contains substantial unrelated dirty work. No immutable pre-code snapshot was captured for this integration; do not claim original-baseline scope verification or test-before-code RED.

## Scope
Add explicit groq selection using GROQ_API_KEY, fixed official Groq endpoint and openai/gpt-oss-20b. Reuse validated selection/Script behavior, including server Angle template checks. Preserve the existing Qwen path.

## Out of Scope
No DB writes, migration, public contract changes, automatic fallback, provider-key edits, live project generation or business-state reset.

## Allowed Paths
Exact frontmatter paths. Existing provider adapter names are retained to avoid a broad refactor.

## Protected Paths
All frontmatter protected paths remain unchanged by this task.

## Implementation Requirements
No secrets in output. Groq output records provider=groq, actual model and simulated=false. Use bounded completion tokens, low reasoning and zero SDK retries. Backend must be restarted by its terminal owner to activate updated environment.

## Test Contract
2026-11-06 Step 4 full verification revision: user approved three additional live calls on saved CeraVe input, no shared DB publication/approval. GROQ-006 requires a Groq semantic failure to persist its allowlisted reason and publish no Script. Verify normal generation/edit/confirmation/reload using isolated existing browser/DB suites. Correct prompt provenance left by withdrawn strict-schema experiment.
2026-11-06 Script regeneration incident cc14f02d-3213-4c5e-b136-b6586c8c8034: at most two user-authorized Groq calls on read-only saved input, no Job creation. GROQ-005 verifies Script-only strict model decoding, canonical role enum, snapshot-bound evidence fields and value slots, and continued rejection of invalid provider output. Preserve the read-only older Script and normal publication gates.
2026-11-06 regeneration incident: user authorized at most two Qwen Max calls on the saved input for 47874efb-df34-40dd-a7cc-d57bcd75cf18. ROUTE-004 tests the observed Vietnamese hydration synonym and exact trailing non-claim wording, plus rejection of an actual guarantee and of hydration without an approved benefit. No lifecycle or public contract change.
2026-11-06 human routing revision: opt-in automatic real-model failover within one running Product, Angle or Script Job attempt, at most one request per distinct model. Authorize the three worker services, Script provider port/adapter, AI/BE chat adapters, shared/kernel/provider-route.ts, Backend composition and its private persistence helper as exact support for recording each dispatch. No automatic Job retry, schema change or fallback on invalid content. Route Product Flash/Groq/Max, Angle and Script Max/Groq/Flash. All routed Angle calls must provide distinct authored rationales. Isolated mocked transport and failure-path tests precede source edits. No live inference budget requested.
2026-11-06 incident revision: user authorized at most two read-only-input Groq calls, one reproduction and one post-fix check, for job bc35ccaf-22ea-4953-9093-d250044b81c4. GROQ-004 must preserve distinct authored reasoning and project confirmed setup anchors when omitted, through the real Backend validator. Preserve rejection of generic/duplicated or unsafe output.
2026-11-06 explicit human revision for Step 3: Groq may author the whyFits field for each selected eligible type in the same request. Preserve the exact-template check for every other field and for all Qwen candidates. No contract, historical batch, UI or live-budget change. GROQ-003: mocked distinct reasons survive AI and Backend validation; reject reused rationales and unsafe claims before persistence. Verify VI/EN and sparse input. Support: shared AI quality validator, existing Groq adapter/BE wrapper/tests and current-state.
GROQ-001: injected transport asserts endpoint/model/token settings; Product, Angle and Script pass existing validation with Groq provenance; invalid Script JSON is rejected. Existing Qwen tests remain green. No DB effects.

## Stop Conditions
No silent provider fallback or validator weakening. Real full-workflow success requires separate observed evidence.

## Validation Commands
node --import tsx --test tests/groq-demo.test.ts tests/qwen-product-profile.test.ts ai/evaluation/qwen-adapters.test.ts
npm run typecheck
npm run boundaries:check
npm run contracts:check

## Acceptance Criteria
Selectable Groq for three capabilities, preserved Qwen behavior and validation, safe local configuration. Distinguish offline adapter proof from live workflow proof.

## Final Report Format
Standard task report fields in tasks/README.md.

## Active teamwork summary
Final Step 4 verification: 27/27 focused AI/adapter tests, 31/31 isolated PostgreSQL lifecycle tests and 2/2 focused DB tests after route change PASS. Chrome generation/edit/save/confirm/reload passed at 375 dark and 1440 light after using port39833; fake providers and owned PostgreSQL only. Two real Groq checks passed on saved CeraVe input, one Max check failed evidence-mismatch. Budget3/3 used, zero shared writes. Lint, boundaries, contracts and smoke pass; foundation typecheck retains three pre-existing Qwen E2E errors. Build reports existing large-chunk warning. Current-state updated. Runtime restart is still needed; no existing Job or historical Script was rewritten.
Step 4 final investigation: bounded live check passed Groq twice on the current CeraVe snapshot (three scenes, fifteen seconds), while Max failed evidence validation. Route Script now prefers Groq then Max then Flash based on those observed results. GROQ-006 reproduced missing Groq diagnostics before code and passed afterward. The browser test harness accepts a scoped port override after its default port collided with an existing server.
Script incident cc14f02d: first replay returned schema-invalid END scene (distinct from the historical semantic error). Strict decoding experiment failed HTTP400. User extended budget by two calls; provider reported ambiguous anyOf discriminator, then after simplifying it reported root array instead of object. All 4 authorized calls consumed, no database writes. Strict decoding experiment was withdrawn from runtime after failed live acceptance. Retained conservative scene guidance and END-role rejection regression. Script creation remains unresolved; original semantic output is unavailable. No live success is asserted.
ROUTE-004: original Max Job FAILED_FINAL without an output snapshot. Read-only project metadata showed six prior Angle rows. V3 live reproduction returned HTTP 200/stop but failed claim-safety; focused reproduction was RED (422). V4 passed 40/40 affected tests and the second authorized live request returned three accepted choices on the same saved input. Budget 2/2 exhausted. Contract drift, boundaries, focused lint, AI smoke and diff checks passed. Typecheck retained the three known Qwen E2E errors. No project writes, historical rewrite or switch of provider.
Routing revision verified: baseline Max selection returned the Flash ID (exit 1). ROUTE-001/002/003 cover ordering, bounded transport fallback, no retry on validation failure, both Qwen models' authored reasons and all three worker paths with real persisted provider/model history. The DB fixture proved 7 calls/7 runs for 3 successful Jobs on attempt 1. The initial full DB regression exposed strict model-version comparison against legacy fake output; the check now applies only to routed models. Final focused suites 51/51 and isolated PostgreSQL 47/47, boundaries, contract drift, AI smoke and focused lint passed. Foundation typecheck retains three baseline Qwen E2E harness errors. Local env hash reconstruction verified only three selector lines changed. Authenticated model catalogs returned 200 and list all three IDs. No live inference, shared DB writes or migration. Backend restart remains with terminal owner.
2026-11-06 GROQ-004: the stored Groq v2 failed Run had no response or diagnostics. First authorized replay returned HTTP 200/stop and three whyFits validation errors (missing platform and duration). Offline GROQ-004 failed with 422 before the repair. Groq v3 writes the reason; the adapter supplies trusted context and checks the authored length before composition. Second live replay on the same input passed the Backend validator for three candidates, HTTP 200/stop. Budget 2/2 consumed, zero DB writes. Focused tests 37/37, lint, contracts, boundaries and AI smoke passed; foundation typecheck retained three prior Qwen E2E errors. Current-state updated. Backend restart/new UI job still required to persist a batch.
2026-11-06 Angle revision: before implementation the Groq integration and new GROQ-003 case failed against the legacy selection-only prompt/response (exit 1). After implementation, mocked provider rationales reached validated candidates, repeated prose was rejected, and forged clinical claims failed Backend validation. Focused suites 36/36, lint, boundaries, AI smoke and contract drift passed. Foundation typecheck still reports the three pre-existing Qwen E2E harness errors. No live AI call, DB write, public contract change or historical batch rewrite. Current-state updated; live quality remains pending.
2026-11-05 user revision: diagnose and repair the Groq Step 4 adapter within the existing scope. One explicitly approved Groq replay of the saved input, with read-only DB access and no job creation, exhausted the one-request budget. Backend rejected that replay with cta-mismatch and evidence-mismatch. The historical failed run has no output or diagnostic. GROQ-002 must resolve explicit source and CTA slots from the current snapshot, pass the real Backend result validator and reject fabricated evidence. No further live request or project mutation.
GROQ-002 reproduced both validation issues before the adapter change (exit 1). The revised Groq prompt and slot resolver passed the same Backend validator, rejected fabricated evidence and rejected an unknown pointer. Focused suites passed 25/25, as did focused lint, AI smoke, contract drift and module boundaries. Post-fix live acceptance is pending.
9/9 focused offline tests passed. A synthetic live Product adapter call passed canonical validation with provider=groq, model=openai/gpt-oss-20b and simulated=false; live Angle/Script and the persisted workflow were not run. Three local selectors changed to groq. Contract drift, boundaries and focused lint passed. Full typecheck retains three errors in untouched tests/e2e/qwen-live-server.ts. No backend restart or DB mutation performed. Current-state updated with these limits; original-baseline scope verification unavailable.
