---
task_id: BE-TEST-FIRST-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Backend testcase-first acceptance workflow
status: DONE
allowed_paths:
  - tasks/BE-TEST-FIRST-01.md
  - AGENTS.md
  - server/AGENTS.md
  - tasks/README.md
  - tasks/_templates/BE-task.md
  - docs/quality/backend-test-contract.md
  - docs/quality/examples/control-script-testcases.md
  - docs/quality/qa-strategy.md
  - docs/engineering/development-conventions.md
  - docs/implementation/backend-plan.md
  - docs/index.md
  - docs/report/current-state.md
  - tests/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
protected_paths:
  - src/**
  - server/**/*.ts
  - ai/**
  - database/**
  - contracts/**
  - tests/*.test.ts
  - tests/database/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/governance/**
  - tests/fixtures/**
  - scripts/**
  - public/**
  - docs/architecture/**
  - docs/implementation/ownership.md
  - docs/implementation/implementation-roadmap.md
  - docs/product/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - tasks/README.md
  - tasks/_templates/BE-task.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - docs/engineering/development-conventions.md
  - docs/report/current-state.md
  - server/AGENTS.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-v1.json
---

## Objective

Require backend agents to prepare a source-grounded testcase acceptance contract and automated
test baseline before implementing behavioral changes, then prove implementation against those
scenarios without weakening expected behavior to fit the code.

## Context

Explicit user authorization on 2026-10-08: "thêm vào khi code backend thì hãy chuẩn bị các testcase
trước như 1 hợp đồng để khi agent code có thể dựa vào không làm sai so với kịch bản".
This authorizes workflow/governance, task template and local backend/testing skill alignment.
It does not authorize API/schema/lifecycle changes or Control Script runtime implementation.
Current dirty changes belong to BE-PLAN-01 and DB-MIGRATION-META-01; capture their exact contents
before edits and preserve them outside the minimal requested documentation alignment.

## Audit Before Change

Read root/scoped instructions, QA, task/template conventions, skills and frozen Script semantics.
Distinguish acceptance scenarios from wire authority and real RED/GREEN evidence from schema-only
fixtures. Inspect existing governance checks; do not add documentation-mirroring tests or a framework.

## Scope

One canonical backend testcase workflow, Given/When/Then matrix requirements, baseline and case
traceability; short links in root/scoped guidance, BE template, task/development/QA docs and skills.
Provide a Control Script scenario checklist derived from frozen semantics, not an active BE task.

## Out of Scope

Business implementations, authoring/executing Script runtime tests, machine-contract mutation,
DB/model/network effects, retroactively changing completed task evidence or adding test frameworks.

## Allowed Paths

Only the exact frontmatter paths. Substantial procedure lives in the QA SOT; entry points link to it.

## Protected Paths

Runtime, wire schemas/generated code, accepted DB history, model code, test implementations,
credentials and unrelated governance remain read-only. Existing staged/untracked work is preserved.

## Implementation Requirements

Apply to new behavior-changing BE tasks; reuse meaningful existing tests for preserved behavior.
Define case IDs, source references, fixtures, Given/When/Then, public result, DB effects and test
mapping before product code. Author relevant tests and run a meaningful pre-change baseline.
Record infrastructure errors/unavailable checks honestly; permit independent available-test work.
Case changes require approved-intent evidence, not implementation convenience. Preserve frozen
contract precedence and routine repair autonomy; do not require repeated human permission for
scenarios already determined by an approved task/contract. Shared Neon is not a test fixture target.

## Stop Conditions

Routine link/template/skill validation repairs are AUTO_RESOLVE. Do not invent missing product
semantics or broaden protected paths. The written matrix does not grant runtime mutation authority.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run test:governance
    npm.cmd run task:check -- --task BE-TEST-FIRST-01 --validate
    npm.cmd run task:check -- --task BE-TEST-FIRST-01 --baseline .agent-runs/be-test-first-01/scope-baseline.json
    python C:/Users/ACER/.codex/skills/.system/skill-creator/scripts/quick_validate.py .agents/skills/backend
    python C:/Users/ACER/.codex/skills/.system/skill-creator/scripts/quick_validate.py .agents/skills/testing
    git diff --check

Inspect case-source consistency and protected paths. No business/DB/browser tests or live AI calls
are needed for this governance/documentation-only change.

## Acceptance Criteria

- One linked QA SOT and BE task template define the pre-code testcase contract and baseline.
- Backend/testing skills and the general backend plan invoke the same process.
- Cases trace to approved semantics and include positive, negative, state/persistence and relevant concurrency/recovery assertions.
- Expected outcomes are not silently rewritten; unavailable execution is not presented as PASS/RED.
- A frozen-Script checklist is available, explicitly not proof of implemented endpoints/tests.
- Documentation/governance/skill/scope gates PASS and current-state records adoption only.

## Final Report Format

Use the standard task report with exact changed paths, actual validation, baseline preservation,
no contract/runtime modifications and CURRENT-STATE UPDATED status.

## Delivery Report

- TASK: BE-TEST-FIRST-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE.
- SUMMARY: Added canonical BE Test Contract preparation/baseline/coverage rules, linked them from
  agent/task/development guidance and skills, and prepared a 24-case frozen-Script starter checklist.
- FILES CHANGED: AGENTS.md; server/AGENTS.md; tasks/README.md; tasks/_templates/BE-task.md;
  docs/quality/backend-test-contract.md; docs/quality/examples/control-script-testcases.md;
  docs/quality/qa-strategy.md; docs/engineering/development-conventions.md;
  docs/implementation/backend-plan.md; docs/index.md; docs/report/current-state.md;
  tests/README.md; .agents/skills/backend/SKILL.md; .agents/skills/testing/SKILL.md;
  tasks/BE-TEST-FIRST-01.md.
- ALLOWED PATH VIOLATIONS: NONE; reviewed content baseline preserves prior BE plan/migration work
  except the explicitly authorized minimal plan/registry/current-state documentation alignment.
- PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.
- VALIDATION: docs:check PASS; task metadata/baseline scope PASS; git diff --check PASS; both
  skill-creator quick validations PASS; unchanged governance suite PASS 104/104 via sequential
  runner with isolated task-local TEMP/TMP. The initial sandbox/parallel run was 93/104: Git fixture
  config writes were denied and the API subprocess timed out. The API test passed alone; isolated
  sequential rerun resolved infrastructure failures without assertion/source changes.
- LIMITS: Script scenarios are SPECIFIED, automated mapping NOT_WRITTEN and baseline/final NOT_RUN.
  No product/DB/browser test or live AI operation is claimed by this policy task. Path checking
  does not prove testcase semantics or chronological test-first execution.
- BLOCKERS: NONE for policy adoption. FOLLOW-UP TASKS: derive CS-BE-01 with its final test matrix
  and automated baseline when implementation is assigned; no runtime task activated here.
- CURRENT-STATE UPDATED: YES; governance adoption and actual validation only, feature status preserved.
