---
task_id: DB-SNAPSHOT-REPAIR-01
task_type: BE
owner: BE
feature: Repair the Drizzle snapshot parent chain without changing accepted SQL or schema
status: DONE
allowed_paths:
  - database/migrations/meta/0005_snapshot.json
  - docs/report/current-state.md
  - tasks/DB-SNAPSHOT-REPAIR-01.md
protected_paths:
  - database/migrations/*.sql
  - database/migrations/meta/_journal.json
  - database/migrations/meta/0000_snapshot.json
  - database/migrations/meta/0001_snapshot.json
  - database/migrations/meta/0002_snapshot.json
  - database/migrations/meta/0003_snapshot.json
  - database/migrations/meta/0004_snapshot.json
  - database/schema/**
  - server/**
  - src/**
  - ai/**
  - contracts/**
  - scripts/**
  - tests/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - database/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - drizzle.config.ts
referenced_contracts: []
---

# Repair the snapshot parent chain

## Objective

Retain every snapshot and repair only the parent reference in snapshot 0005, then revalidate migration history and preservation of accepted SQL/schema.

## Context

Explicit human authorization on 2026-10-18: keep snapshots, correct the discussed prevId and test again. This is an exact exception for snapshot lineage metadata, not permission to regenerate historical snapshots, alter accepted SQL/schema, or mutate a database. Initial HEAD: 0ef298210eb3e51f11f6aa058716ac60d98d746c; initial tracked and non-ignored untracked worktree changes: NONE.

## Audit Before Change

Read the DB safety/metadata guide, owner routes and checker. Existing SQL 0005 creates exports and already has a journal entry. Snapshot 0004 has 22 tables; 0005 preserves all 22 table definitions and adds only public.exports. Existing installed Drizzle checker groups snapshots by prevId; 0000 and 0005 both claim the zero parent. Preserve pre-edit content hashes and snapshot JSON in ignored .recut-data/governance/DB-SNAPSHOT-REPAIR-01/. Runtime migration code reads SQL/journal; no application source or provider behavior is changed.

## Scope

Change only 0005.prevId from the zero UUID to 0004.id, 94a51808-8f4c-45bb-b385-20bc4358c598. Keep 0005.id and every other JSON value and every snapshot file. Necessary documentation is this task and replacement of the affected current-state blocker/gate/next step. Local ignored evidence is validation output, not product scope.

## Out of Scope

SQL/schema/journal changes, snapshot deletion/regeneration, data repair, database connections/migration/reset, shared Neon, Docker startup, dependencies, application behavior, contract/FE/AI work, governance checker changes, Git staging/commit/push.

## Allowed Paths

Exactly the three frontmatter paths. No supporting product edits are needed.

## Protected Paths

All frontmatter protections remain hard protections. Original content inventory must establish SQL, journal, schema and snapshots 0000-0004 preservation.

## Implementation Requirements

Use a minimal text patch. Validate the complete six-snapshot linear chain, unique IDs, the zero parent only at 0000, and no additional semantic delta in 0005. Preserve original evidence and authority. Existing docs checker lifecycle restrictions are separate GOV scope; do not bypass them to claim administrative closure.

## Test Contract

Application/domain behavior change: N/A, metadata-only repair. Reuse the installed Drizzle checker instead of writing tests that mirror the one-line implementation. Metadata acceptance cases:

| Case ID | Given / when | Required result | Baseline |
|---|---|---|---|
| DBSR-TC-001 | Existing snapshot folder; run npm.cmd run db:check | No collision, exit 0 | RED: exit 1, exact 0000/0005 parent collision, before repair on 2026-10-18 |
| DBSR-TC-002 | Parse all six ordered snapshots and journal | Unique IDs, one root, every successor points to its predecessor, six matching SQL files | Root/0005 link incorrect before repair |
| DBSR-TC-003 | Compare original byte hashes and parsed 0005 | All protected inputs byte-identical; only 0005.prevId differs | Capture before repair; then compare |

## Stop Conditions

HARD_STOP if another JSON/SQL/schema/journal change, destructive operation, database access or governance-policy change is necessary. Diagnose routine validation issues within three cycles; report independent limits without weakening tests or guards.

## Validation Commands

npm.cmd run db:check; local read-only lineage/semantic/hash assertions; npm.cmd test; npm.cmd run contracts:validate; npm.cmd run contracts:check; npm.cmd run boundaries:check; npm.cmd run docs:check; node scripts/check-task-scope.mjs --task DB-SNAPSHOT-REPAIR-01 --validate; task scope capture/comparison against the original baseline; git diff --check. SQL execution/database tests are N/A because SQL/schema/journal are unchanged and byte preservation is explicitly verified.

## Acceptance Criteria

DBSR-TC-001..003 pass, all six snapshots retained and original SQL/journal/schema preserved. No DB/provider calls or unrelated edits. Update only currently affected facts after passing verification. Report any governance lifecycle closure limitation separately from metadata repair.

## Final Report Format

All standard fields from tasks/README.md; Test Contract, baseline and case coverage. Distinguish verified metadata repair from task lifecycle closure and historical database runtime evidence.

## Active teamwork summary

One orchestrator owns all writes. Pre-edit db:check reproduced exit 1 on the exact parent collision. The one-field repair and DBSR-TC-001..003 pass; contracts validate/check, boundaries and full Node 86/86 pass. Restricted Node run initially had 16 environment-limited failures (JWKS/loopback unavailable and temporary-file EPERM); the identical unrestricted run exits 0 with zero failures/skips. Focused documentation tests pass 15/15 unrestricted; the initial sandbox run was 8/15 because seven temporary Git fixtures could not write .git/config. At the repair checkpoint a DONE closure attempt made docs checking exit 1 with "Additional task requires lifecycle review: tasks/DB-SNAPSHOT-REPAIR-01.md". Independent read-only review PASS with no findings, independently recomputing all 16 preserved hashes and the six-snapshot chain. Final PARTIAL-state metadata/scope/docs/diff checks passed at that checkpoint; no checker or tests were weakened. Review did not independently execute CLI/tests or assess live DB state. GOV-LIFECYCLE-REVIEW-01 subsequently supplies separately authorized exact DONE recognition and closes that administrative restriction.

## Final report — 2026-10-18

- **TASK:** DB-SNAPSHOT-REPAIR-01.
- **TYPE:** BE, DB-owned metadata repair.
- **STATUS:** DONE after GOV-LIFECYCLE-REVIEW-01; at the original repair checkpoint PARTIAL only for administrative closure, with snapshot repair VERIFIED.
- **SUMMARY:** Retained all six snapshots; changed only 0005.prevId to 0004.id. Drizzle history validation changed from reproducible exit1 collision to exit0. No database connection, SQL execution or data mutation.
- **FILES CHANGED:** database/migrations/meta/0005_snapshot.json; docs/report/current-state.md; tasks/DB-SNAPSHOT-REPAIR-01.md. Original user/pre-existing dirty paths: NONE. The new task was the only task-owned dirty path at baseline capture. Ignored local evidence: .recut-data/governance/DB-SNAPSHOT-REPAIR-01/{scope-baseline.json,before.json,metadata-verification.json,node-test.log,node-test-unrestricted.log,docs-layout.log,docs-layout-unrestricted.log}.
- **ALLOWED PATH VIOLATIONS:** NONE; original-baseline comparison PASS with exactly three approved paths.
- **PROTECTED PATH MODIFICATIONS:** NONE; SHA-256 comparison preserves all 16 non-target database/schema/config inputs, including six accepted SQL files, journal and earlier snapshots. Snapshot 0005 has only the explicitly approved prevId semantic delta.
- **CONTRACT MODIFICATIONS:** NONE.
- **OUT-OF-SCOPE CHANGES:** NONE.
- **VALIDATION:** Pre-edit npm.cmd run db:check exit1, exact 0000/0005 collision; post-edit exit0. Metadata assertions exit0, DBSR-TC-001..003 PASS. npm.cmd test in sandbox exit1, 70/86 PASS with 16 environment-limited Auth/temporary-file failures; unchanged unrestricted rerun exit0, 86/86 PASS, zero skips. contracts:validate, contracts:check and boundaries:check exit0. Focused docs-layout tests: sandbox exit1, 8/15 with seven Git-fixture permission failures; unchanged unrestricted rerun exit0, 15/15 PASS. docs checker with ACTIVE/PARTIAL exit0 (48 Markdown, temporary excess16 over budget32); DONE attempt exit1 on lifecycle rule. Final task metadata/original-baseline scope/diff checks exit0. Independent read-only review PASS; no findings. Git warns that docs/report/current-state.md LF will become CRLF on next Git write; no SQL/schema line endings changed. No runtime/DB schema change, so isolated PostgreSQL execution, UI/build/typecheck/lint and live-provider gates are N/A for this metadata-only scope.
- **BLOCKERS:** NONE after GOV-LIFECYCLE-REVIEW-01. The original lifecycle refusal remains recorded above; no snapshot defect remains.
- **FOLLOW-UP TASKS:** NONE for snapshot repair; required narrow GOV recognition is now supplied by GOV-LIFECYCLE-REVIEW-01.
- **CURRENT-STATE UPDATED:** YES; replace active snapshot failure, preserve historical merge results and unrelated readiness limits.
- **TEST CONTRACT / BASELINE / CASE COVERAGE:** Inline metadata contract above; pre-edit CLI RED observed before patch; DBSR-TC-001..003 PASS. Application behavior changes/cases N/A.

## Governance closure — 2026-10-18

GOV-LIFECYCLE-REVIEW-01 reviews the original repair evidence and admits this exact DONE ID. Original scope/protection metadata is unchanged apart from status. Its current baseline captures the already corrected snapshot as protected pre-existing work and verifies byte preservation; this closure makes no additional database or metadata edit. Fresh governance results are recorded in that GOV task, separately from the original 15-test repair checkpoint.
