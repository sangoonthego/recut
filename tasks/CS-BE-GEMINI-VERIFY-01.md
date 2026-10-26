---
task_id: CS-BE-GEMINI-VERIFY-01
task_type: INTEGRATION
owner: SHARED
feature: Fresh pre-commit regression and HTTP journey through real Control Script generation
status: PARTIAL
allowed_paths:
  - tasks/CS-BE-GEMINI-VERIFY-01.md
protected_paths:
  - server/**
  - ai/**
  - src/**
  - tests/**
  - contracts/**
  - database/**
  - scripts/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - CLAUDE.md
  - tasks/CS-AI-GEMINI-01.md
  - tasks/CS-AI-GEMINI-PROMPT-01.md
  - tasks/CS-BE-GEMINI-CONFIG-01.md
  - tasks/CS-BE-GEMINI-SMOKE-01.md
  - tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - database/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - tasks/README.md
  - tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
  - package.json
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/frozen/control-script-v1.json
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: Replace affected verification readiness with the fresh pre-commit outcomes
    intent_preserved: Only verified gates and limits; historical A/B/C evidence remains, no runtime or policy change
    validation: Fresh suite/live evidence, original inventory, docs/metadata/scope/diff checks
---

## Objective

Human authorization 2026-10-26, verbatim: "Hãy test tổng thể lại từ đầu đến tạo control script để tôi commit".
Run fresh regression/static checks plus a fresh project -> Profile -> Setup -> Angle ->
Control Script journey before the human commits. In the context of the just-completed live
Gemini Phase C, authorize exactly one new live Gemini request, no retry, same explicit
gemini-3.5-flash-lite/prompt configuration, isolated synthetic data and owned Testcontainers.
The previous Phase C request budget/evidence remains closed and untouched.

## Context

Branch feat/control-script-be, HEAD6e2bb8b. A/B implementation and earlier verification docs
are uncommitted. Initial Git status has14 paths including unrelated CLAUDE.md. Preserve all
original source/tests/docs/task bytes except this task's affected current-state support.
Docker official escalated preflight succeeds, Engine28.4.0, recut-local-postgres-1 healthy.
Normal backend startup/.env DATABASE_URL is never a fixture. No Git staging/commit/push/merge.

## Audit Before Change

Load package scripts and actual suite isolation. Root and database tests own Testcontainers;
ordinary suites use fake/mocked providers. Explicitly clear inherited provider/key/DB selection
for offline subprocesses; never load .env there. Only the bounded live runner privately reads
the Gemini key and passes an owned DB plus explicit env to composeApp.
Capture immutable pre-run scope, all13 protected dirty path hashes and a private .env hash.
The current-state file is also dirty; preserve A/B/C and replace only fresh affected facts.

## Scope

Verification-only: four Script files, root Node suite, all DB tests, four offline AI files,
typecheck/lint/ai:check/boundaries/contracts validate/check, full governance, isolated
api-contracts, docs/metadata/scope/diff. Run frontend tests/build as broader regression where
available, without claiming unimplemented FE Script integration. New live journey uses actual
loopback HTTP and canonical composition, controlled manual worker ticks and one provider POST.

## Out of Scope

Runtime/prompt/test/contract/schema/env/dependency changes, shared Neon or existing local DB
mutation, .recut-data/worktrees/copies, automatic retries, another live model/provider,
browser/Google login/production certification or Git mutation. Do not weaken tests or fix
unrelated failures. No normal dispatcher against unknown queued work.

## Allowed Paths

Only this task and declared affected current-state documentation support. Temporary runners,
inventories and logs use OS-managed TEMP outside the repository.

## Protected Paths

All sources/tests/configs/previous tasks are hard-protected. CLAUDE.md remains unrelated.
Do not hand-edit generated build artifacts or rewrite earlier verification claims.

## Implementation Requirements

No product code. Use official escalation for Docker/loopback tests and the explicitly
authorized one-request live journey; use stable permitted TEMP after sandbox temp EPERM.
Fresh runner has a unique persistent dispatch sentinel, preserves old Phase C evidence,
no response repair and existing SDK30s/worker120s/max8192 limits. Finally close app/pool and
only the owned container. Redact secrets and never print/copy connection URLs or tokens.

## Test Contract

Verification matrix v1, no behavioral code/TDD RED. Frozen MVP v1.2/internal v1 unchanged.

| Case ID | Check / existing test mapping | Expected evidence |
|---|---|---|
| CS-GV-001 | Four Script suites incl domain/application/API/DB |185/185 pass, no skip/cancel |
| CS-GV-002 | npm test and db:test, offline env/provider isolation | All root/DB tests pass, no paid call |
| CS-GV-003 | Four AI evaluation files plus ai:check | Offline validity/error/default/prompt coverage passes |
| CS-GV-004 | Type/lint/boundaries/contracts/docs/governance/api inventory | Report actual counts, exact failures/warnings; preserve known LF/CRLF lifecycle failures separately |
| CS-GV-005 | Fresh real HTTP journey, actual Phase B env selection | One Gemini request; schema/domain/BE/storage/provenance/Job/read/replay/confirm pass or exact failure recorded |
| CS-GV-006 | Cleanup and immutable inventory/scope | Original13 dirty hashes and .env unchanged; only2 documentation deltas; existing container retained |
| CS-GV-007 | Frontend test/build regression | Actual results only, no FE Script/browser acceptance inferred |

## Stop Conditions

Stop the model portion after its one dispatch regardless of outcome. Stop for any required
runtime/test/contract fix, unexpected meaningful regression or secret/ownership problem;
complete independent safe gates and report the exact failure. The two known docs-layout
LF/CRLF reviewed-lifecycle failures may remain, disclosed with unchanged assertions; never
call full governance PASS when they fail. No further live request on failure.

## Validation Commands

node --import tsx --test --test-concurrency=1 tests/control-script-domain.test.ts
tests/control-script-application.test.ts tests/control-script.test.ts tests/database/control-script.test.ts;
npm.cmd test; npm.cmd run db:test; four AI evaluation files; npm.cmd run ai:check;
npm.cmd run typecheck; npm.cmd run lint; node scripts/check-boundaries.mjs;
node scripts/contracts.mjs validate; node scripts/contracts.mjs check; npm.cmd run db:check;
npm.cmd run test:governance; separate node --test tests/governance/api-contracts.test.mjs;
npm.cmd run test:frontend; npm.cmd run build; node --check <TEMP>/project-smoke.mjs;
official escalated node --import tsx <TEMP>/project-smoke.mjs;
docs:check; task metadata; original OS-temp snapshot/baseline; git diff --check.

## Acceptance Criteria

Fresh evidence for all required gates and one full HTTP/API/DB journey. Disclose every
failure/unavailable gate and exact warnings; never claim all-green if known governance
failures remain. Source/test/env bytes preserved and no commit by agent. Human gets the
result, artifact, exact commit-related paths and unrelated dirty work identification.

## Final Report Format

All standard fields plus actual suite counts, Case coverage, unchanged dirty inventory,
live budget/latency/validation/cleanup, known failures and minimal follow-up. Keep PARTIAL
for administrative lifecycle and any known red gates; current-state records verified reality.

## Active teamwork summary

Fresh core verification: Script185/185, root Node257/257, DB68/68, offline AI66/66 PASS.
Governance165/167 retains exactly the known LF/CRLF lifecycle failures. New real HTTP
journey reached Gemini once but failed on malformed provider JSON; no Script was published.
No repair/retry or runtime edits. Frontend250 PASS/8 TODO and build PASS; final documentation
and original-scope handoff record the red live finding instead of claiming commit readiness.

## Execution ledger

Ruling: Treat this contextual retest request as one new bounded Gemini journey — the user
asks to repeat through Script creation after successful Phase C — never reuse the old budget
or dispatch more than one new call.
Ruling: Use owned DB and real loopback HTTP with manual ticks — prove transport and canonical
backend behavior without processing arbitrary queued work — browser/FE behavior remains unverified.
Ruling: Preserve pre-existing sources and CLAUDE.md; do not stage or commit — the user will
commit — report pending feature paths separately from unrelated edits.

## Fresh runtime finding — 2026-10-26

Exactly one new Gemini prompt call returned200/STOP but raw line13 contains:

~~~text
.      "voiceOver": "Cùng nhìn gần hơn vào Nuvia Cream.",
~~~

JSON.parse: "Expected double-quoted property name in JSON at position262 (line13 column1)".
Replaying the captured input/text through the real adapter/wrapper with one mocked fetch,
zero network and no repair reproduces AI_SCHEMA_INVALID. Ajv/content validation cannot run
before parsing; report contentSchema=FAIL includes syntax failure, not an Ajv-keyword finding.
Raw SHA256:7D825E7AF9BAA40FCCCF832364896918F9FC9C3B68923DC369624169E8813FCD.
JSON MIME alone did not guarantee syntax in this response; previous Phase C PASS is separate.

## Final report — 2026-10-26

TASK: CS-BE-GEMINI-VERIFY-01 / TYPE: INTEGRATION / STATUS: PARTIAL.
SUMMARY: Fresh unchanged-code regression passed; latest real HTTP happy path failed on model
JSON syntax. The backend safely rejected it, with zero Scripts/scenes and no retry/repair.
FILES CHANGED: this task + declared current-state support; all13 originally dirty code/test/task
paths and private.env identical. ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS /
CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE; final original-scope replay exactly2 docs.

| Validation command/check | Exit | Result |
|---|---|---|
| Four Script files, --test-concurrency=1 |0|185/185,75200.9099ms |
| npm.cmd test |0|257/257,85719.8514ms |
| npm.cmd run db:test |0|68/68 owned PostgreSQL,58891.2441ms |
| Four AI files |0|66/66 offline,2157.2993ms |
| npm.cmd run test:frontend |0|17 files/250 pass/8 existing TODO,258.41s;12 DialogContent warnings |
| npm.cmd run build |0|2666 modules/38.66s; old Browserslist + >500kB chunk warnings |
| typecheck; lint; ai:check; boundaries; contracts validate/check; db:check |0 each|Lint0 errors/20 old warnings; simulation only |
| npm.cmd run test:governance |1|165/167,271672.5827ms; exact old LF/CRLF lifecycle failures below |
| Dedicated api-contracts after governance |0|11/11,13960.9767ms |
| Fresh HTTP runner syntax/live execution |0/1|health200,unauthenticated401,13/13 expected authenticated APIs; one200/STOP but malformed model response |
| Captured-response replay / syntax diagnostic |0 each|One mock/zero network; failure reproduced at position262,line13,column1 |
| Docker pre/postflight and owned cleanup |0|Engine28.4.0; app/pool/container removed; existing recut-local-postgres-1 healthy |
| Hash/key audit; docs; metadata; immutable baseline; diff |0 each|13/13 dirty + .env unchanged;682 evidence/build files key-free; docs62/budget32/excess30;2 docs paths |

Runtime regression suites have0 fail/skip/cancel; counts overlap and are not summed. Frontend retains8 TODO.
Governance failures: "LF: only exact reviewed FE/GOV DONE records retain closure" and the matching
"CRLF: only exact reviewed FE/GOV DONE records retain closure"; unchanged assertion at
 tests/governance/docs-layout.test.mjs:372, matching prior develop/M0/M4 evidence.
Model gemini-3.5-flash-lite/prompt, actual Phase B env selection, no injected provider; request
JSON MIME/max8192/no vendor schema. SDK30s/worker120s, one new request/zero retries.
Job a4654891-3eb6-4592-9395-438f739fde9b: FAILED_FINAL/AI_SCHEMA_INVALID,attempt1,retryable=false;
1 failed Run,0 Script/scenes; rebuilt stored digest matches. Latency2547ms Gemini/2568ms Run/
8090ms total; tokens4544 prompt/715 output/5259 total, monetary cost unknown. No generated-script.json.
TEST CONTRACT / BASELINE: inline verification v1, frozen MVPv1.2/internalv1 unchanged;
HEAD6e2bb8b, immutable CS-BE-GEMINI-VERIFY-01-initial-20261026.json before testing, no source edits.
CASE COVERAGE:001/002/003/006 PASS;004 PARTIAL (two old GOV failures);005 FAIL (live syntax);
007 PASS with8 existing TODO. No broader browser/Google/production acceptance.
BLOCKERS: latest live generation is not stable; AI reliability remediation and old GOV failures
need separate authorization/ownership. Rejection itself matches approved policy.
FOLLOW-UP TASKS: human may commit tested integration with this disclosed limitation or authorize
AI remediation; further live calls need a new budget. No automatic fix, dependency or Git action.
CURRENT-STATE UPDATED: YES. Evidence: OS TEMP recut-gemini-precommit-20261026, per-command logs/
exit JSON, report.json/provider-text.txt/malformed-output-diagnostic.json/offline replay.

## Pending paths for the human's commit review

No staging/commit performed. Relevant pending implementation/documentation paths, beyond
this verification's own two-file delta:

- ai/providers/control-script-gemini.ts
- ai/prompts/control-script-gemini.ts (new)
- ai/evaluation/control-script-gemini.test.ts
- ai/README.md
- server/src/app/composition/backend.ts
- tests/backend-control-script-provider.test.ts (new)
- .env.example (empty names/comments only)
- docs/report/current-state.md
- tasks/CS-AI-GEMINI-01.md (earlier diagnostics)
- tasks/CS-BE-GEMINI-SMOKE-01.md (earlier schema-mode smoke)
- tasks/CS-AI-GEMINI-PROMPT-01.md
- tasks/CS-BE-GEMINI-CONFIG-01.md
- tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
- tasks/CS-BE-GEMINI-VERIFY-01.md

CLAUDE.md is an unrelated pre-existing edit and is not part of the Gemini implementation
verified here. Do not imply its review/approval or include it blindly with feature changes.
.env remains ignored/private and must not be committed. Generated dist is not source delivery.

Final documentation/audit gates: npm.cmd run docs:check exit0 (62 effective Markdown,
budget32, authorized temporary excess30); metadata --validate exit0; immutable original
--baseline CS-BE-GEMINI-VERIFY-01-initial-20261026.json exit0, exactly2 changed documentation
paths, zero violations; git diff --check exit0 (existing LF/CRLF notices only). Original
implementation/test/private-env hashes remain unchanged. No Git staging/commit was performed.
