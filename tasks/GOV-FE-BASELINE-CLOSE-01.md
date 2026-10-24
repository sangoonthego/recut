---
task_id: GOV-FE-BASELINE-CLOSE-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: governance-newline-and-frontend-baseline-closure
status: DONE
allowed_paths:
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - tests/governance/task-scope.test.mjs
  - tests/governance/markdown-fixture.mjs
  - tasks/GOV-FE-BASELINE-CLOSE-01.md
  - tasks/FE-BASELINE-01.md
  - tasks/README.md
  - docs/report/current-state.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - public/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/fixtures/**
  - vitest.config.ts
  - package.json
  - package-lock.json
  - scripts/check-task-scope.mjs
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/FE-BASELINE-01.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/engineering/design-system.md
  - docs/report/current-state.md
referenced_contracts: []
---

# GOV-FE-BASELINE-CLOSE-01

## Objective

Explicit human attachment 7020147d-fa35-410b-9a97-07ed3e91ba00 authorizes narrow governance/test-infrastructure repair and review of FE-BASELINE-01 closure. No product implementation or Git mutation.

## Context

Original develop / HEAD 9bf16bcd981d979361b3998a55f1283eb7bce508. Eighteen pre-existing dirty FE baseline paths are preserved in the original immutable scope inventory. Current-state and FE task may receive only evidence-backed closure corrections. Reading map: task lifecycle/execution; architecture placement/ownership; QA static/visual acceptance; design preservation only. No frozen sources need mutation.

## Audit Before Change

Fresh unmodified governance run exit1:114 PASS/8 FAIL out of122. Seven docs tests fail before assertions at taskExample line17; template-role test gets0 instead of6 at line112. Template and both failing test files normalize identically to HEAD; raw CRLF template fails LF regex, Git LF template matches. Capture scope before repair. Read-only FE runner review; no credentials loaded.

## Scope

Canonical newline handling at the governance fixture extraction boundary, LF/CRLF positive and fail-closed negatives; existing lifecycle policy review and truthful baseline disposition. Any DONE adjustment must be supported by existing policy and valid acceptance evidence, not a blanket exemption or historical baseline rewrite.

## Out of Scope

Production source, contracts, migrations, frontend behavior/refactoring and defect-test changes; dependencies, backend workers, shared database mutations, live AI and Git commit/push/merge. Do not close BE-ARCH-SCAFFOLD-01.

## Allowed Paths

Exact governance tests/helper, conditional docs checker/lifecycle clarification, own specification, reviewed FE closure metadata and current-state are listed above. New helper is GOV-owned test infrastructure, not a new runtime module. Checker source remains protected because it already parses CRLF correctly; no scope-policy repair is needed.

## Protected Paths

Frontmatter protections are HARD_PROTECTED. Preserve the original dirty FE sources/tests/config and all task authority fields. Immutable ignored evidence: .recut-data/governance/GOV-FE-BASELINE-CLOSE-01/scope-baseline.json.

## Implementation Requirements

Reproduce all eight original failures before repairs; no changed expected assertions. Normalize only CRLF in template parsing, never file inventories/hashes. Test both newline styles for mandatory sections, metadata, owners, protected paths, frozen-contract authority, original scope drift, missing/DRAFT authority and unreviewed DONE transitions. Independent reviewer remains read-only. Record exact new versus pre-existing paths and known twenty defects/visual limits.

## Stop Conditions

STOP any new semantic governance decision not supported by the lifecycle SOT; retain PARTIAL and report the exact approval needed. Stop after validation/review, with no FE product fixes.

## Validation Commands

npm run test:governance; npm run docs:check; npm.cmd run task:check -- --task GOV-FE-BASELINE-CLOSE-01 --baseline .recut-data/governance/GOV-FE-BASELINE-CLOSE-01/scope-baseline.json; npm run test:frontend; npm run lint; npm run typecheck; npm run boundaries:check; npm run contracts:validate; npm run contracts:check; git diff --check. No DB/live-provider/full-stack E2E commands.

## Acceptance Criteria

All eight causes individually verified; LF/CRLF valid fixtures accepted with meaningful negatives preserved; required gates honestly reported; no protected/contract/production change; independent review; FE baseline DONE only with actual acceptance and existing lifecycle review authority. Otherwise retain precise PARTIAL disposition and do not invent evidence.

## Final Report Format

User sections A–E and standard task fields: exact paths, exits/totals/warnings, closure limits, scope/current-state, independent review and smallest follow-up. No report family.

## Active teamwork summary

Orchestrator owns all edits/evidence; baseline_review is an independent read-only reviewer, no implementation delegation. Original122 tests freshly yielded114 PASS/8 FAIL before test changes. Original failing docs cases207,245,277,291,301,310,324 all failed at template extraction17 with null; role case110 failed at112 with0/6. CRLF working template and both failing test files normalize identically to unchanged HEAD; original Git LF template matches. This establishes pre-existing checkout newline sensitivity, not eight parser/policy defects.

Smallest fix: shared GOV fixture extractor normalizes CRLF only and retains the exact role grammar. Parser, raw inventory hashes, authority bindings and template untouched. Fresh governance130/130 PASS, exit0 after newline fix and eight new LF/CRLF tests. Positive/negative checks cover all mandatory sections, owner/type/contract/protection, original dirty scope drift, missing/DRAFT authority and unreviewed lifecycle. Narrow lifecycle review retains only this task and FE-BASELINE-01 via complete reviewed specification hashes and a completed GOV dependency, separate from historical baselineTasks. Existing lifecycle SOT plus this human prompt supply authority; no blanket DONE exemption, no BE task closure or budget change.

Fresh frontend118 PASS/20 TODO across11 files, exit0. Read-only portability review confirms unchanged discovery, one worker, credential-free envDir, public mocks, fresh QueryClient/storage/store resets and portable path/output configuration. No ignored governance artifact dependency. Existing browser artifacts:20/20 historical mocked cases,160 PNG/160 layout JSON; not rerun here. Canonical Geist/golden equivalence remains unverified; mobile Script435/365px and Variants392/365px defects remain. Lint exit0/10 existing warnings, typecheck/boundaries/contracts validate/check/docs/diff exit0. Docs35, approved permanent budget32 plus temporary reviewed task excess3. Original scope snapshot PASS; baseline retains raw initial hashes/HEAD/authority and cannot be overwritten. Independent reviewer approved cause, patch, guards, runner and narrow lifecycle authority; final reviewed records are subject to final regression verification.

Final expanded governance136/136 PASS, exit0, no skips/TODOs, including six new exact closure tests in LF/CRLF. Altered acceptance/scope/evidence/metadata, missing/fake/incomplete governing review and unrelated DONE are rejected. Independent read-only review PASS for actual retained records and baseline eligibility; reviewer independently checked387 protected production/test/config hashes. Orchestrator checked358 production/media/contract/DB hashes and both original FE/GOV authority bindings unchanged. Final original-inventory scope: eight approved deltas, zero violations. Current-state updated in place only after applicable gates PASS. Final factual-record digest rebinding preserves the original inventory and is followed by governance/docs/scope/diff revalidation.

Task-local expected changes: scripts/check-docs.mjs; tasks/README.md; tests/governance/docs-layout.test.mjs; tests/governance/task-scope.test.mjs; new tests/governance/markdown-fixture.mjs; own task; evidence-only closure edits to pre-existing tasks/FE-BASELINE-01.md and docs/report/current-state.md. Eighteen original dirty FE paths are distinguished by immutable inventory; no other initial file changed. No paths removed, product/contract/schema/test-FE/config edits, DB mutations, live AI, dependency or Git changes.20 known FE defects remain future individually authorized work; no new production readiness claim. Stop at governance/closure boundary.
