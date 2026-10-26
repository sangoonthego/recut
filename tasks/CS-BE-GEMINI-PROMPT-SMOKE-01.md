---
task_id: CS-BE-GEMINI-PROMPT-SMOKE-01
task_type: INTEGRATION
owner: SHARED
feature: One bounded live Gemini prompt-mode Control Script journey on owned PostgreSQL
status: PARTIAL
allowed_paths:
  - tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md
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
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - database/README.md
  - ai/README.md
  - docs/report/current-state.md
  - tasks/README.md
  - tasks/CS-BE-GEMINI-CONFIG-01.md
  - server/src/app/composition/backend.ts
  - ai/providers/control-script-gemini.ts
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
  - contracts/frozen/control-script-v1.json
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: Record the new bounded live verification outcome and its remaining limits in the affected snapshot
    intent_preserved: Documentation only; preserve Phase A/B offline and all historical evidence, never claim broader live quality
    validation: Sanitized live report, original scope and hashes, docs/metadata/diff checks
---

## Objective

Human authorization 2026-10-26, verbatim: "tiếp tục với phase C".
Execute the supplied Phase C: one live request, gemini-3.5-flash-lite, prompt mode,
through the actual project Control Script API/worker/BE boundary on an owned Testcontainers
PostgreSQL. Record Job result, scene count, BE validation, precise failures and latency.
No extra request, retry, runtime/prompt fix or output repair is authorized.

## Context

feat/control-script-be at HEAD6e2bb8b. Phases A/B are implemented but uncommitted.
Phase B defaults to fake and activates Gemini only via explicit environment selection.
Use canonical composeApp with an explicit owned DatabaseContext and explicit dev/fake-upstream
environment; do not read/use DATABASE_URL or start the normal application against .env.
The old schema-mode smoke returned400; preserve its task and evidence unchanged.

## Audit Before Change

Docker sandbox probe: Access is denied; official tool escalation read-only probe succeeds:
Engine28.4.0, existing recut-local-postgres-1 healthy. Never mutate that existing container.
Record immutable scope plus every pre-existing dirty file hash before the smoke. Current
dirty work includes Phase A/B, earlier smoke/tasks, current-state and CLAUDE.md; all source,
tests, task records and .env.example must remain byte-identical.

## Scope

Temporary external-OS-TEMP runner importing canonical source, Testcontainers-owned DB
and existing migrations, synthetic Product -> approved Profile/Setup -> selected Angle
through API/fake upstream workers; Script uses actual Phase B Gemini environment selection.
Guard the official generateContent endpoint to one POST, inspect sanitized response/request
shape without altering it, then read Job/state/run/Script and cleanup owned resources.

## Out of Scope

Source/test/contract/schema/prompt/.env changes, dependency installation, shared Neon/local
Compose data, distributed workers, frontend/browser, Git mutation, automatic model repair or
extra generation. Never print/persist the key, auth token, DB password or connection URI.
No new worktree/source copy or .recut-data. Do not start the ordinary dispatcher/listener.

## Allowed Paths

Only this task plus declared neutral current-state support; harness/results stay in OS TEMP.

## Protected Paths

All runtime/AI/tests/contracts/DB/dependencies/env and prior task records are hard protected.

## Implementation Requirements

No product implementation. Privately read only GEMINI_API_KEY from parsed .env; explicitly
construct all other environment values, pass the owned DB, never import .env wholesale.
Use Phase B's existing SDK30s deadline / BE120s worker deadline / max8192 output tokens.
Global fetch observation is test-only, captures the existing SDK request unchanged and
delegates once to the original fetch. One owned Script worker tick, no retry/cancel command.
On success read the generated Script; optional read/replay/confirm use existing APIs and
must not dispatch another model request. On failure stop generation and report exact fields.

## Test Contract

Verification-only, no runtime edits/TDD RED required. Frozen MVP v1.2/internal v1 remain unchanged.

| Case ID | Given / action | Expected evidence |
|---|---|---|
| CS-GPL-001 | Owned container/migrations, synthetic APIs, fake upstream ticks | Approved actual Profile/Setup/selected Angle, no shared DB access |
| CS-GPL-002 | Actual Phase B Gemini env selection and one Script tick | Exactly1 POST to configured official model endpoint, JSON MIME, no responseJsonSchema, correct prompt version |
| CS-GPL-003 | Gemini output crosses existing parser/Ajv/BE boundary | Schema/domain PASS and published draft, or unmodified failure with exact paths/reasons and no published Script |
| CS-GPL-004 | Job/read/version/replay and optional confirmation after success | Honest non-simulated provenance/input digest, physical run/scenes/Job match; no extra model call |
| CS-GPL-005 | Finally close resources and compare original inventory | Owned app/pool/container closed, existing container retained, all protected dirty hashes unchanged |

## Stop Conditions

Stop after the first dispatched model request regardless of outcome. No paid retry or
policy relaxation. Stop for required runtime/schema/test edits or a non-owned data target.
Docker/network unavailability is NOT_RUN, never content failure/PASS. Any automatic approval
review rejection must be reported with its stated action/reason; do not bypass restrictions.

## Validation Commands

Docker read-only official escalated preflight; task metadata and immutable TEMP scope snapshot;
node --check <TEMP>/project-smoke.mjs; offline guard/harness dry-run checks if needed;
node --import tsx <TEMP>/project-smoke.mjs through official Docker/network escalation;
read sanitized result/output and actual run/Job counts; owned cleanup and original hashes;
docs/metadata/original-baseline scope/diff. No broad suite rerun for documentation-only changes.

## Acceptance Criteria

One actual prompt-mode request is measured through the project and existing validation.
Success requires a genuinely published non-simulated Script and correct physical Job/run/scenes;
failure is recorded honestly with precise available provider/schema/domain evidence. One sample
does not prove overall model quality. Cleanup and preservation must be verified.

## Final Report Format

All standard fields, case coverage, actual exits, one-request budget, model/mode/prompt/config,
latency/tokens when supplied, failures and limits; PARTIAL pending separate GOV lifecycle.

## Active teamwork summary

Phase C live verification PASS: exactly1 request, Gemini200, JobSUCCEEDED, one approved
15-second/3-scene Script; schema/domain/BE/provenance/storage/read/replay/confirm verified.
All owned resources closed; existing PostgreSQL retained; original dirty hashes12/12 and
private .env unchanged. Documentation/scope handoff, no runtime edits or extra requests.

## Execution ledger

Ruling: Exercise actual Phase B environment selection rather than inject a replacement provider —
this verifies the application's chosen path — keep the existing30s SDK timeout, which may end a slow call.
Ruling: Use Fastify inject and explicit worker ticks on an owned container — isolate one request
without shared data or a background dispatcher — this is API/DB verification, not browser/listener proof.
Ruling: Use official escalation for Docker/network after sandbox denial — the user authorized
the bounded live test — no sandbox-bypass helper or shared database is allowed.

## Final report — 2026-10-26

TASK: CS-BE-GEMINI-PROMPT-SMOKE-01 / TYPE: INTEGRATION / STATUS: PARTIAL (administrative lifecycle).
SUMMARY: Actual Phase B env selection, no injected provider;1 Gemini prompt call,0 retries,
HTTP200/STOP.17/17 schema-valid API operations;15s/3-scene Vietnamese Script passed schema/domain/
BE boundary, current context and rebuilt accepted digest. Published1 Script/3 scenes/1 succeeded
Run; exact version read, same-key replay without another call, confirm -> approved readiness.
FILES CHANGED: this task and declared current-state support. ALLOWED PATH VIOLATIONS /
PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE.
No runtime/test/AI/env/dependency/Git changes; original dirty hashes12/12 and private.env identical.

| Validation | Exit | Result |
|---|---|---|
| Docker sandbox / official escalated preflight |1/0|Access denied only in sandbox; Engine28.4.0; existing PostgreSQL retained |
| metadata; immutable snapshot; syntax; final scope/docs/diff |0 each|Snapshot initial-20261026.json; exact2 docs paths; docs61/budget32/excess29 |
| Live runner |0|One request,17 APIs,CS-GPL-001..005 all5 PASS; total7226ms |
| Request/response, storage, read/replay/confirm |0|JSON MIME/max8192/no vendor schema/example present;200/STOP; attempt1 SUCCEEDED; no repair |
| Cleanup/postflight/hash/key checks |0|App/pool/container closed; owned cf1b492d absent, existing DB healthy;12/12 hashes, .env and12 evidence files key-free |

Model gemini-3.5-flash-lite; prompt control-script-openai-v1+gemini-prompt-json-v1;
configuration control-script-gemini-prompt-json-v1; simulated=false. Limits SDK30s/worker120s.
Latency2661ms Gemini/2748ms Run; reported tokens4551 prompt/689 output/5240 total; monetary cost unknown.
"Trải nghiệm Nuvia Cream trực quan": HOOK0–4s, DEMO4–11s, CTA11–15s; exact CTA "Tìm hiểu sản phẩm".
Job f89f4125-0192-495b-b3b8-f302cd20ebbb; Script c4cd2deb-185c-4b21-9dde-a663b57af7bc.
TEST CONTRACT / BASELINE / CASE COVERAGE: verification-only CS-GPL-001..005 all PASS; original
HEAD6e2bb8b/dirty inventory, no retrospective RED or broad suite rerun.
BLOCKERS: none for this one sample. No general quality, browser/listener/distributed/production claim.
FOLLOW-UP TASKS: human content review; further live calls require a new budget. CURRENT-STATE UPDATED: YES.
Evidence: OS TEMP recut-gemini-prompt-phase-c-20261026; report/generated-script/provider-content/
provider-text/accepted-input/request-shape/run.log; private records removed with owned DB.
Persistent live-request.dispatched prevents rerun dispatch. Runner SHA256:
6E8B664C4A53164331DB93D3C1012FC8E96487E7EB851D056F54F2F4EE675EBE.
Later [pre-commit verification](CS-BE-GEMINI-VERIFY-01.md#fresh-runtime-finding--2026-10-26)
failed on malformed model JSON; this successful historical sample is not a stability claim.
