---
task_id: GOV-LIFECYCLE-REVIEW-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Recognize exactly reviewed completed tasks without a general DONE exemption
status: DONE
allowed_paths:
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - tasks/README.md
  - tasks/BE-ARCH-SCAFFOLD-01.md
  - tasks/DB-SNAPSHOT-REPAIR-01.md
  - tasks/GOV-LIFECYCLE-REVIEW-01.md
  - docs/report/current-state.md
protected_paths:
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - scripts/check-task-scope.mjs
  - scripts/check-boundaries.mjs
  - server/**
  - src/**
  - ai/**
  - contracts/**
  - database/**
  - tests/database/**
  - tests/fixtures/**
  - tasks/_templates/**
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - scripts/check-docs.mjs
  - scripts/check-task-scope.mjs
  - tests/governance/docs-layout.test.mjs
  - tasks/BE-ARCH-SCAFFOLD-01.md
  - tasks/DB-SNAPSHOT-REPAIR-01.md
referenced_contracts: []
---

# Reviewed completion recognition

## Objective

Recognize the exact reviewed task completions, preserve documentation guards and close the two administrative PARTIAL records after verification.

## Context

Human approval on 2026-10-18: "toi dong y chinh", approving the preceding bounded design: review completion evidence and register specifically approved tasks, while unrelated DONE tasks remain rejected. This task records explicit GOV revision authority; previous BE/DB tasks did not authorize changing their protected checker. Register BE-ARCH-SCAFFOLD-01, DB-SNAPSHOT-REPAIR-01 and this exact GOV task only. No general completion inference or automated trust of a report's PASS text.

Initial HEAD is 0ef298210eb3e51f11f6aa058716ac60d98d746c. Pre-existing changes are database/migrations/meta/0005_snapshot.json, docs/report/current-state.md and untracked tasks/DB-SNAPSHOT-REPAIR-01.md from the completed snapshot repair. Keep the database file byte-identical; edit the two documents only as needed for approved closure and current facts.

## Audit Before Change

Read the global/task execution and first-match GOV ownership routes, complete affected checker and relevant regression fixtures, and both closure targets. BE architecture task records focused 12/12, Node 70/70 and isolated DB 34/34 with source review; merged acceptance records Node 86/86 and isolated DB 39/39. Retained legacy capabilities are an approved scope limit, not unfinished scaffold implementation. Snapshot repair records CLI RED-to-GREEN, exact JSON delta and 16 preserved hashes, Node 86/86 and docs-layout 15/15. Review original evidence without presenting historical DB runs as fresh. Capture immutable original inventory/content before checker/test edits.

## Scope

Add an explicit list of three reviewed DONE IDs beside the existing historical baseline, recognized only when status is DONE. Preserve baselineTasks and its historical meaning; do not widen DRAFT acceptance. Keep metadata, filename, dependency, summary, link, frozen-authority, deletion and unknown-task guards. Update only task status/closure prose, preserving old authority metadata and original evidence. Align the lifecycle paragraph and current-state with the exact review.

## Out of Scope

Generic auto-DONE, self-declared approval metadata, new task registry formats, budget increases, task deletion/retirement, business/source/DB/provider changes, schema or contract edits, accepting arbitrary completed tasks, retrospective fabrication of tests, dependency installation, Git commits/index changes or external actions.

## Allowed Paths

Exactly the seven frontmatter paths. Local ignored evidence under .recut-data/governance/GOV-LIFECYCLE-REVIEW-01/ is audit output, not product authority.

## Protected Paths

Frontmatter hard protections win. Preserve the pre-existing snapshot edit, original task authority fields, accepted SQL/schema/contracts, ownership registry and unrelated task status. Historical refusals and original verification chronology remain readable in closure records.

## Implementation Requirements

Do not infer test truth from task prose. A human-reviewed exact ID allows retained DONE status; all existing structural guards still execute. A reviewed ID in DRAFT remains rejected. Similar IDs/prefixes are not approved. This task may reach DONE only after its own tests, scope verification and independent read-only review pass. Governing scope/owner/protection fields of the two old tasks remain unchanged.

## Test Contract

GOV checker behavior changes only; no application Test Contract needed. Source oracle: approved bounded design, existing lifecycle policy and negative tests. Test-before-checker-edit:

| Case ID | Given / when | Required result | Baseline |
|---|---|---|---|
| GOV-LC-001 | Each of the three reviewed actual task files changes to DONE in an isolated fixture | Documentation accepted with valid metadata/links | NOT_RUN; must reproduce rejection before checker edit |
| GOV-LC-002 | Unknown or lookalike task ID declares DONE | Still rejected for lifecycle review | Existing negative coverage; expand exact-match cases |
| GOV-LC-003 | Reviewed task has DRAFT status, malformed metadata, missing dependency, duplicate summary or broken link | Still rejected | Add guard coverage before implementation |
| GOV-LC-004 | Review final working tree and original inventory | Only seven approved path deltas; pre-existing database edit byte-identical; old task authority unchanged | Capture before edits |

## Stop Conditions

HARD_STOP for expanded completion authority, business/security/contracts/DB edits, rewriting old evidence or deleting authority. Routine fixture/environment issues are diagnosed and retried up to three cycles, never weakening tests. Use unrestricted local fixture runs when sandbox cannot create temporary Git repositories; no shared services/DB are needed.

## Validation Commands

Focused docs-layout regression RED then GREEN; full governance suite; npm.cmd test; docs checker; contracts validate/check; boundaries; syntax checks of changed JS; task metadata and original-baseline comparison; SHA-256 and parsed task-authority preservation; git diff --check. Isolated database execution is N/A: no SQL/schema/runtime changes; preserve and label previous DB evidence. Source review is read-only and cannot promote live readiness.

## Acceptance Criteria

GOV-LC-001..004 PASS. Exact reviewed DONE tasks accepted, unknown/lookalike/DRAFT/invalid documents still rejected. The two old tasks and this GOV task can close without modifying their original scope. Current-state removes only administrative blockers, retains legacy and live-readiness limits and records actual tests/warnings.

## Final Report Format

All standard tasks/README.md fields, original dirty paths vs task-local deltas, actual RED/GREEN chronology, case coverage, historical-vs-fresh evidence and independent review limits. Stop before CS-BE-01 or other feature work.

## Active teamwork summary

One orchestrator writes. Original full inventory and eight relevant file contents captured before test/checker edits. GOV-LC-001 reproduced the actual missing DONE recognition before implementation: focused run exit1, 16/17 PASS, one expected assertion failure. After the exact DONE-only list and unchanged structural guards, focused run exit0, 17/17 PASS. Existing negative oracle was revised only for the explicitly approved IDs; unknown and lookalike refusals remain. Full governance 135/135 and full Node 86/86 PASS, zero failures/skips. Contracts validate/check, boundaries, syntax, docs, task metadata and original-baseline scope checks PASS. Independent read-only review reports no actionable findings and independently verifies preserved hashes/authority/intent. The ignored original BE architecture inventory is absent here; no replacement is created. Its versioned task blob 37bc0f81b2ad6af79fe91819012223245a1178c6 and merged runtime acceptance are retained historical evidence, not a fresh replay of that old scope run.

## Final report — 2026-10-18

- **TASK:** GOV-LIFECYCLE-REVIEW-01.
- **TYPE:** GOVERNANCE_POLICY, owner GOV.
- **STATUS:** DONE after applicable verification and independent review.
- **SUMMARY:** Added exact DONE-only recognition for BE-ARCH-SCAFFOLD-01, DB-SNAPSHOT-REPAIR-01 and this GOV task. Closed the two administrative PARTIAL records. Historical baseline, generic task refusal, metadata/link/authority guards and budget32 remain unchanged. Acceptance checks outside this checker still determine whether completion is justified.
- **FILES CHANGED (task-local):** scripts/check-docs.mjs; tests/governance/docs-layout.test.mjs; tasks/README.md; tasks/BE-ARCH-SCAFFOLD-01.md; tasks/DB-SNAPSHOT-REPAIR-01.md; tasks/GOV-LIFECYCLE-REVIEW-01.md; docs/report/current-state.md. Initial pre-existing paths: database/migrations/meta/0005_snapshot.json, docs/report/current-state.md and untracked tasks/DB-SNAPSHOT-REPAIR-01.md. The database file is untouched by GOV; overlapping documents receive only approved closure/current-fact changes. Original snapshot also contains the newly derived GOV task as task-owned dirty authority. Evidence: .recut-data/governance/GOV-LIFECYCLE-REVIEW-01/ contains original scope/content, preservation results and actual test logs; it is ignored local evidence, not external task authority.
- **ALLOWED PATH VIOLATIONS:** NONE; original-baseline comparison identifies exactly seven allowed task-local deltas.
- **PROTECTED PATH MODIFICATIONS:** NONE. Pre-existing corrected snapshot is byte-identical. Both old task authority metadata and complete pre-summary intent/Test Contract bodies are unchanged except status. baselineTasks text is unchanged. No real Git index/HEAD/ownership changes.
- **CONTRACT MODIFICATIONS:** NONE.
- **OUT-OF-SCOPE CHANGES:** NONE.
- **VALIDATION:** Focused docs regression RED exit1, 16/17 with GOV-LC-001 exact behavioral refusal; GREEN exit0, 17/17. Full test:governance exit0, 135/135; npm.cmd test exit0, 86/86; no skips. contracts:validate, contracts:check, boundaries:check, node --check for both changed JS files, docs checker, all three task metadata checks, original-baseline scope comparison, semantic/hash preservation assertions and git diff --check exit0. Fixture/runtime suites run unrestricted because previous session runs demonstrated sandbox temporary-Git/loopback/rename restrictions. Docs: 49 effective Markdown, temporary excess17 over unchanged budget32. Git reports the existing current-state LF-to-CRLF normalization warning. Fresh PostgreSQL/live-provider/UI/build/typecheck/lint runs are N/A: no application, SQL/schema, dependency or TypeScript change; historical DB proof is not promoted.
- **BLOCKERS:** NONE for reviewed completion recognition or the two administrative closures.
- **FOLLOW-UP TASKS:** No additional lifecycle mechanism is authorized; future DONE IDs still need review. Separately authorize CS-BE-01/Test Contract for the next backend feature, as already recorded in current-state.
- **CURRENT-STATE UPDATED:** YES; remove the two resolved administrative blockers, retain legacy/live readiness limits, preserve prior test chronology and record this exact GOV result.
- **CASE COVERAGE:** GOV-LC-001 PASS (exact three IDs); GOV-LC-002 PASS (unknown/lookalike rejection); GOV-LC-003 PASS (DRAFT, metadata, dependency, duplicate summary and broken-link guards); GOV-LC-004 PASS (seven-path original scope and preservation).
- **REVIEW / LIMITS:** Independent read-only review PASS, no actionable findings. Reviewer independently verified preservation and RED/GREEN logs, but ran no tests. Declined fresh PostgreSQL/live readiness and replay of the absent old BE inventory: these remain outside GOV scope, with versioned historical evidence explicitly identified, no invented run or broader migration claim. Final report wording and final DONE-state checks are orchestrator-owned.
