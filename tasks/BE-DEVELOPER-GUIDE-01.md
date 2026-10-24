---
task_id: BE-DEVELOPER-GUIDE-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: backend-developer-guidance
status: DONE
allowed_paths:
  - server/README.md
  - AGENTS.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - tasks/BE-DEVELOPER-GUIDE-01.md
supporting_changes:
  - path: README.md
    necessity: The user requested persistent backend startup guidance after AUTH_MODE prevented local startup.
    intent_preserved: Documentation only on the resumed working branch; preserve auth, runtime, contracts, environment and restored CS work.
    validation: Source/configuration audit, existing docs tests, metadata and original local-baseline scope checks.
protected_paths:
  - server/src/**
  - src/**
  - ai/**
  - contracts/**
  - database/**
  - .agents/**
  - CLAUDE.md
  - server/AGENTS.md
  - scripts/check-task-scope.mjs
  - scripts/check-boundaries.mjs
  - tests/governance/task-scope.test.mjs
  - tests/fixtures/**
  - tasks/_templates/**
  - tasks/BE-ARCH-SCAFFOLD-01.md
  - tasks/DOC-REDESIGN-IMPL-01.md
  - tasks/CS-CONTRACT-01.md
  - tasks/CA-AI-REAL-01.md
  - tasks/CS-AI-GEMINI-01.md
  - tasks/CS-AI-LIVE-01.md
  - tasks/JOB-REGRESSION-BE-01.md
  - tasks/JOB-REGRESSION-PLAN-02.md
  - tasks/TASK-ARCH01.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
  - .neon/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/backend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
referenced_contracts: []
---

# Backend developer guide and context routing

## Objective

Create a practical server/README.md, route Backend agents to it before the backend skill, and admit it under the lean documentation policy. No business implementation.

## Context

Explicit human authorization: attachment e40e4ad5-1e50-447b-9260-5455a5761571, 2026-10-13. Permanent Markdown budget may increase to 31–32; choose 32 to retain the guide and its approved task evidence. Existing approved tasks remain unchanged. Initial HEAD 017379772df4e9d6fe5af45580d88681b8ebc9c5, branch chore/lean_docs, 192 pre-existing dirty status entries. Effective Markdown before task creation: 31. server/README.md is currently absent due to an earlier uncommitted deletion; create newly approved content at that exact path, not historical restoration.

## Audit Before Change

Read global/task execution, backend skill, architecture placement/ownership/catalog, current-state and docs checker/tests; inspect actual scaffold and npm commands. Record immutable original inventory before implementation and preserve all unrelated changes, including pre-existing demo edits. No scoped server AGENTS currently exists. Distinguish working target foundation from retained legacy workflows and future Script.

## Scope

Seven-section concise guide; one BE route row in AGENTS; exact permanent README registration, budget 32 and this reviewed guide task's retention in the docs checker; focused positive/negative regressions. Keep arbitrary unreviewed DONE tasks and unauthorized Markdown rejected.

Necessary supporting documentation: tasks/README.md must reflect the approved budget. The exact server/README.md ownership row must be DOCS before server/**, otherwise the existing GOV checker treats this documentation as BE product code. Add only that row; preserve every original row/order and all server source ownership. This is neutral documentation registration needed by the approved guide, not a product-boundary revision. Record the original inventory plus immutable reviewed ownership binding; never replace original evidence or alter the scope checker. Current-state records this verified documentation/governance result, not new runtime readiness.

## Out of Scope

Runtime/FE/AI/providers/contracts/schema/migrations, scoped AGENTS, dependencies/secrets, workers, live calls, Git writes, broad lifecycle policy changes, and changing or closing BE-ARCH-SCAFFOLD-01 or any other existing task approval.

## Allowed Paths

Exact frontmatter paths only; architecture edit restricted to the single documentation ownership row. Backend skill remains unchanged because it already defers routing to global AGENTS and has no conflicting rule.

## Protected Paths

Frontmatter hard protections win. All source/config and other task approvals remain byte-identical; no semantic or implementation changes.

## Implementation Requirements

Prefer 500–800 estimated tokens (UTF-8 bytes/4 heuristic, not a tokenizer measurement). Show the conditional target tree/layer responsibilities, a FUTURE-only Control Script placement example, inward dependencies/prohibitions, actual legacy paths and safe existing validation commands. Link authoritative placement/ownership/task/contracts/QA; do not duplicate frozen specifications or invent endpoints. Route approved task/ownership → README → backend skill → relevant sections/source/contracts/tests → expand as necessary. Keep negative docs guards; reviewed guide retention is an exact ID only, not permission for arbitrary DONE files or closing earlier tasks.

## Test Contract

Business testcase-first: N/A, documentation/governance only. Pre-change docs PASS at 31/budget30; focused docs-layout tests 11/11 PASS. Author focused regressions for mandatory guide, budget32/exact reviewed task retention, ordered router and no scoped/per-module README proliferation. Preserve existing unauthorized Markdown/broken-link/open-task deletion/unreviewed-DONE negative tests.

## Stop Conditions

Repair narrow docs/tests issues within three cycles. HARD_STOP if runtime/contracts/secrets, existing task approvals, broad policy weakening or new product authority becomes necessary. Do not continue into Script.

## Validation Commands

npm.cmd run docs:check; npm.cmd run test:governance; npm.cmd run boundaries:check; npm.cmd run contracts:check; focused node --test tests/governance/docs-layout.test.mjs; npm.cmd run task:check -- --task BE-DEVELOPER-GUIDE-01 --validate; original-inventory task scope; git diff --check. No DB/worker/live AI/migration commands executed.

## Acceptance Criteria

Concise discoverable accurate guide; backend skill unchanged unless conflict exists; honest before/after counts; exact approved documentation ownership/checker updates with negative guards intact; applicable checks PASS; current-state updated after verification. Stop at documentation boundary.

## Final Report Format

Standard task fields plus files/content/token estimate/router/current-vs-target/checks/counts/blockers and all requested BE_DEVELOPER_GUIDE flags. Distinguish task-local changes from initial dirty work and disclose original versus reviewed scope binding.

## Active teamwork summary

GOV orchestrator; DONE. Created the seven-section Backend guide (799 estimated tokens, normalized UTF-8 bytes/4, not tokenizer measurement), with conditional target tree, layer responsibilities, FUTURE-only Script placement, dependency prohibitions, legacy distinctions and safe commands/references. AGENTS BE row now routes approved task/ownership → README → existing backend skill → relevant sections/source/contracts/tests, expanding only as needed. Skill unchanged; no scoped/per-module README family.

Docs checker registers server/README.md, budget32 and this exact human-reviewed guide task; arbitrary/unreviewed DONE and earlier scaffold DONE remain rejected. The documentation ownership row is the only architecture change; all57 original rules/order and source ownership preserved. Task-retention prose aligned to budget32. Effective count31 before creation →33 after (32 approved baseline + one existing open scaffold task); no task retired or existing approval changed.

Pre-change docs-layout11/11 PASS. New regression baseline10 PASS/5 FAIL: four new acceptance assertions failed and the route simulation could not read the missing guide (setup absence, not behavioral RED). After implementation, one size assertion failed at824 estimated tokens; text shortened to799 without dropping required sections/guards. Focused15/15 and full governance122/122 PASS, zero skips; docs/boundaries/contracts drift/metadata/lint/diff PASS, exit0. Lint keeps ten pre-existing warnings; Git notes LF→CRLF normalization for the newly restored README. No DB/worker/live-provider/build/UI calls; no runtime/contracts/schema/config edits.

Original scope-baseline.json is immutable. Its CLI comparison rejects the approved new documentation ownership hash, as designed. reviewed-baseline.json records the authorization/reason/original SHA and binds the identical ORIGINAL inventory to the new ownership hash under tasks README governance-rebinding policy; it never captures post-change files. Reviewed-binding CLI scope PASS, eight authorized deltas, zero violations. Unrelated initial dirty work, backend source and other task metadata remain preserved; current-state updated only for this verified guide/governance outcome. Prior BE-ARCH-SCAFFOLD-01 closure still needs separate GOV lifecycle authority. Stop; no Control Script implementation.

## Approved maintenance — local startup on the resumed branch, 2026-10-22

**Authority:** The user requested README guidance, reverted the edits because develop was the wrong branch, then requested returning to the unfinished branch, popping the saved work and continuing. This maintenance applies that existing documentation request on fix/db-snapshot-task-lifecycle. Historical completion above is preserved; CS-BE-01 CONTRACT/G1/G2 boundaries are unchanged.

**Scope:** README.md is the exact neutral supporting path recorded above. Edit its existing startup section, link it from server/README.md and record the result here. Preserve the existing Swagger usage link and all other restored work. No runtime/tests/checkers/contracts/schema/config changes, dependency installation, DB/provider execution, commit or push.

**Baseline:** HEAD e19ffbedac1e52cc50b26441c9dd3e481fd542d5,16 pre-existing restored dirty paths. All16 were verified against the pre-stash raw backup; CS-BE candidate SHA256 remains fca99f70c17c9ed90e3db06c085237bee7af27387f08626eaeb09b52858b57fa. Intended stash0e348f7 was popped only after verification; the three unrelated stashes remain. Original inventory is .recut-data/governance/BE-DEVELOPER-GUIDE-01/readme-local-resume-20261022/before.json; preservation.json records environment and stash hashes. Never overwrite old inventories or report them as current acceptance.

**Acceptance:** Document persistent dev auth/token/local Compose settings, safe handling of a non-local .env, environment precedence, startup order, health and common errors. Keep all seven guide sections and the unchanged800-token heuristic limit. Only documentation/source checks are performed; no claim that a server or DB was started.

**Maintenance report:**

- **TASK / TYPE / STATUS:** BE-DEVELOPER-GUIDE-01 maintenance / GOVERNANCE_POLICY / DONE for the requested documentation. Historical completion evidence above remains historical.
- **SUMMARY:** Added persistent local AUTH_MODE/token/Compose settings, credential and environment precedence guidance, startup/health commands and troubleshooting to the existing root README. Backend guide links to it, preserves its Swagger usage link and all seven architecture sections, and is791 estimated tokens under the unchanged800 limit.
- **FILES CHANGED:** README.md (exact neutral support), server/README.md and tasks/BE-DEVELOPER-GUIDE-01.md. The16 restored dirty paths are the pre-existing baseline; server/README.md is the only intentional overlap. Other restored paths remain unchanged.
- **ALLOWED PATH VIOLATIONS / PROTECTED PATH MODIFICATIONS / CONTRACT MODIFICATIONS / OUT-OF-SCOPE CHANGES:** NONE. No new runtime/test/checker/.env/schema/migration/dependency edits. Git actions were only the explicit branch/stash restoration, not commits/pushes.
- **VALIDATION:** docs check, task metadata and scope against the original local inventory exit0; scope reports exactly the three documented paths with explicit README support. Existing docs-layout17/17 PASS, zero skips, on this branch. README sample is accepted by actual auth parsing with matching local DB credentials/fake provider; all11 PowerShell blocks parse, none executed. git diff --check exit0 with pre-existing LF-to-CRLF notices. Markdown52/budget32/temporary excess20 remains. The earlier develop suite and its two unrelated failures are not results for this branch.
- **PRESERVATION:** Reviewed CS-BE-01 SHA256 remains fca99f70c17c9ed90e3db06c085237bee7af27387f08626eaeb09b52858b57fa; current .env hash and all three unrelated stashes match the captured baseline. No DB/server/provider started. No new feature tests or baseline execution; G1/G2 remain unopened.
- **BLOCKERS:** NONE for README maintenance. CS-BE-01 separately retains its CONTRACT/DB decisions and approval gates.
- **FOLLOW-UP TASKS:** Continue CS-BE-01 from its reviewed PREPARE_FIX packet; obtain the outstanding replay-storage choice before a separate DB design/migration scope. No schema or accepted migration changes are implied.
- **CURRENT-STATE UPDATED:** NO, documentation-only maintenance; no implementation/readiness fact changed.
