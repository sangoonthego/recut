---
task_id: CS-BE-GEMINI-SMOKE-01
task_type: INTEGRATION
owner: SHARED
feature: Isolated real Gemini Control Script backend verification
status: PARTIAL
allowed_paths:
  - tasks/CS-BE-GEMINI-SMOKE-01.md
protected_paths:
  - server/**
  - ai/**
  - src/**
  - tests/**
  - contracts/**
  - database/**
  - scripts/**
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - AGENTS.md
  - CLAUDE.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - database/README.md
  - docs/report/current-state.md
  - tests/database/control-script.test.ts
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
generated_paths: []
supporting_changes: []
---

## Objective

Human request on 2026-10-25: "hãy thử với chính dự án" after explicitly selecting
gemini-3.5-flash-lite and observing a successful real hello response. This opens a new isolated
backend verification, distinct from the older AI-only smoke's no-BE/no-DB execution scope.
No product/provider activation or runtime source change is authorized or planned.

## Context

The same key/model passed the isolated hello probe. Backend default is still fake; this test
uses the already-supported provider option only inside a disposable canonical composition.

## Audit Before Change

Read the canonical backend guide, backend/testing/AI skills, database safety, current-state and
the existing Control Script PostgreSQL suite. Preserve the initially dirty AI task by hash.

## Scope

Use canonical composeApp and Fastify injection, a suite-owned PostgreSQL Testcontainer only,
and existing optional controlScript.provider injection. Exercise project/product/Profile/Setup/
Angle APIs and fake upstream workers, then accept and execute one CONTROL_SCRIPT Job with real
Gemini gemini-3.5-flash-lite. At most one Gemini POST, SDK retries zero, no manual retry/fallback.
If successful, verify Job/artifact/provenance/scene persistence, GET version, same-key replay and
confirm/readiness. If it fails, retain the exact safe failure/validation evidence without changing
output, tests or validation expectations. This is API/DB proof, not browser/FE or production proof.

## Out of Scope

Only this task may change in the repository. Put the temporary runner/results in OS-managed TEMP.
Read the current key directly from .env without printing/copying it. Never load DATABASE_URL into
application configuration; pass the owned DatabaseContext and an explicit fake-upstream/dev-auth
environment. No shared Neon/Compose mutation, .env/source/contract/schema/dependency changes,
branch, worktree, push, merge or PR. Stop real generation after its first failure; no safety-rule
relaxation or automatic extra request. Close app/database and stop only the owned test container.
Preserve the existing dirty tasks/CS-AI-GEMINI-01.md byte-for-byte.

## Allowed Paths

Only tasks/CS-BE-GEMINI-SMOKE-01.md; the runner/artifacts live outside the repository in OS TEMP.

## Protected Paths

Runtime, tests, AI adapters, contracts, schema/migrations, .env, dependencies and governance
sources stay unchanged, as declared in frontmatter.

## Implementation Requirements

No implementation change. Use existing composeApp, route handlers, workers, validators and
Postgres adapters; explicit real Script provider injection, fake upstream providers, one POST.

## Stop Conditions

No extra live request after a generation failure. Stop if the smoke needs runtime/test/contract
changes or a non-owned database; report observed status rather than repairing product behavior.

## Validation Commands

Baseline: feat/control-script-be at 6e2bb8b. Evidence directory:
C:\Users\ACER\AppData\Local\Temp\recut-project-gemini-smoke-20261025.
Pre-existing dirty task hash is retained in preexisting-task.sha256 there.
Docker preflight outside the sandbox: Engine28.4.0, one existing healthy recut-local-postgres-1;
that existing container is not a test target. The integration runner will use official tool
permission escalation for Docker/network access. Record live request count, provider/Job outcomes,
physical DB summary, schema/domain findings and cleanup. A failed or unavailable stage is not PASS.

## Acceptance Criteria

One canonical API/DB journey reaches a genuinely generated, non-simulated Script and approved
readiness, with exactly one Gemini call; otherwise record the failing Job/provider/validation
stage and zero successful publication honestly. Cleanup must close only owned resources.

## Final Report Format

TASK: CS-BE-GEMINI-SMOKE-01 / TYPE: INTEGRATION / STATUS: PARTIAL.
SUMMARY: Original schema-mode project smoke at6e2bb8b:13/13 expected2xx/schema-valid APIs,
fake upstream approvals, then one real gemini-3.5-flash-lite call. HTTP400 INVALID_ARGUMENT:
"Request contains an invalid argument." JobFAILED_FINAL/AI_PROVIDER_ERROR, retryable=false,
attempt1;1 failed Run,0 scripts/scenes; rebuilt accepted-input digest matches. No retry.
FILES CHANGED: this task only. ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS /
CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES: NONE. Prior task hash unchanged:
ABB466A218C84BB7DFF67C45727BDA160F8CF135E870C0F88E6D95A21E16DE70.
VALIDATION: task metadata and runner syntax exit0 (initial missing headings corrected);
runner exit1,15335ms total/2336ms Run; app/pool/owned container cleanup PASS.
Offline SDK interception exit0/zero network: contents/systemInstruction/generationConfig,
JSON MIME/max8192, vendor schema1936 bytes; valid projected JSON Schema does not prove vendor
acceptance or which field caused400. Model docs mention structured output; compatibility issue
is a hypothesis, not established cause. Sources inspected without further generation:
https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite and
https://ai.google.dev/api/generate-content.
CASE COVERAGE: one attempted Script, no publication. Version/replay/confirm/readiness and
browser/default activation NOT_RUN after failure. Earlier hello PASS does not validate this request.
BLOCKERS: generic provider rejection, offending parameter unknown.
FOLLOW-UP TASKS: separately authorized diagnostics; no validator/schema/output relaxation.
CURRENT-STATE UPDATED: NO, no successful integration/implementation promotion at that checkpoint.
Evidence: OS TEMP recut-project-gemini-smoke-20261025, report.json/accepted-input.json/
request-shape.json/project-smoke.mjs. Owned recut_gemini_smoke_test removed; no shared DB target.

Ruling: Use existing provider injection in canonical composeApp with an owned Testcontainer —
the user asks to test the project after a successful hello; this exercises actual handlers,
workers and persistence without changing default wiring — cost if wrong: it is API/DB proof,
not browser proof, and generated test data is not retained in the running application.

Ruling: Keep Profile/Angle fake and permit exactly one real Script POST — isolates the requested
capability and cost — cost if wrong: this is not a full live-AI upstream workflow.

Ruling: Stop generation after HTTP400 and inspect the SDK request only with a mock transport —
the task caps paid calls and forbids changing validators to force a pass — cost if wrong: exact
server-side offending parameter is still unknown and needs a separately scoped diagnostic.

## Active teamwork summary

One orchestrator, no subagents. Isolated API/DB/live-provider attempt completed with HTTP400;
Job failure/persistence and cleanup captured. No runtime edits or second live request.
