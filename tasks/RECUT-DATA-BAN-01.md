---
task_id: RECUT-DATA-BAN-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: canonical-delivery-and-permanent-temporary-directory-ban
status: ACTIVE
allowed_paths:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/report/current-state.md
  - tasks/RECUT-DATA-BAN-01.md
  - tasks/evidence/RECUT-DATA-BAN-01.json
  - scripts/check-task-scope.mjs
  - tests/governance/task-scope.test.mjs
  - tests/governance/docs-layout.test.mjs
  - docs/engineering/tech-stack.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - scripts/check-docs.mjs
  - scripts/check-boundaries.mjs
  - scripts/contracts.mjs
  - tests/frontend/**
  - tests/e2e/**
  - tests/fixtures/**
  - tests/database/**
  - package.json
  - package-lock.json
  - tasks/FE-BASELINE-01.md
  - tasks/GOV-FE-BASELINE-CLOSE-01.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts: []
---

# RECUT-DATA-BAN-01

## Objective

Explicit human revision on 2026-10-13 (attachment79daa854-e043-4ecf-a3d0-2d7cac05219c and following permanent-ban request) authorizes local final FE commit/merge and removal only after all six phases, canonical verification and preservation. Prohibit future .recut-data creation and nested worktrees/source copies; route implementation to canonical src/server/ai. No remote push.

## Context

Canonical root D:/saves/PBL/PBL6/recut, branch develop, HEAD9bf16bcd981d979361b3998a55f1283eb7bce508. Registered temporary worktree .recut-data/fe-remediation-arch-01 uses fe/remediation-arch-01 at the same HEAD. Both have uncommitted work. Original canonical24 dirty paths were logged before policy edits; the immutable original FE scope manifest remains in the worktree and is not overwritten. Do not infer permission to commit unrelated work. Cross-checks disclose Git-worktree LF/CRLF differences rather than altering recorded hashes.

Human approval to resolve integration/governance blockers explicitly authorizes narrow storage checker/tests migration and separate local commits of only verified BASELINE_APPROVED original24 files. It also authorizes finishing Phase4–6 in the existing registered FE worktree before final FE commit/merge. This is a sole continuation exception, never permission to create another banned directory/tree. Original immutable evidence remains preserved; user authorization is recorded rather than silently downgrading protection. FE product changes remain governed by FE-REMEDIATION-ARCH-01, not this GOV task. Remote push remains forbidden.

## Audit Before Change

Read task execution/ownership, inspect both Git identities/history/status, search .recut-data references in instructions/scripts/tests/docs, inspect checker path validation and governance fixture locations. No secret content, production/DB/provider execution or destructive inspection.

## Scope

Canonical agent ban/task guide, narrow storage checker/test migration, portable evidence inventory and exact baseline classification/local Git preservation. Audit all17 evidence groups before storage changes. Preserve original manifests byte-identically outside the repository, retain portable authoritative task/approval metadata in Git, and validate fresh-clone governance without requiring historical ephemeral files. Do not create another worktree, nested repository or duplicate source tree.

## Out of Scope

No business/schema/contracts/Auth/dependencies or remote writes. No blanket commit of dirty baseline, stash/reset/force-removal, deletion of required evidence or checker bypass.

## Allowed Paths

Explicitly approved global/adapter agent instructions, execution guide/current-state, storage checker and its task-scope/docs-layout fixtures, obsolete current stack storage convention and portable JSON preservation ledger. Existing historical SHA-bound task specifications, scope expectations and owner rules are not rewritten. Exact24 baseline originals may be staged into separate local commits only after content/owner classification; mixed newer policy changes are excluded from that baseline commit.

## Protected Paths

The latest human revision explicitly authorizes the two storage test files and scope checker under this GOV task, superseding only their earlier protection for this purpose. All other original protections remain. No scope/hash/owner/negative-test weakening. Preserve all uncommitted/unmerged FE and prior task evidence; no auto-retention exemption for unrelated DONE tasks.

## Implementation Requirements

Ban creation/recreation at canonical/temporary/test locations. OS-managed external temporary storage is the requested future destination; do not invent a passing CLI command while the checker rejects it. Preserve original immutable manifests byte-identically and their Git root/HEAD/authority bindings when an approved migration is implemented. Historical mentions do not grant recreation permission.

## Stop Conditions

Stop staging any UNKNOWN/OTHER_DEVELOPER/GENERATED/TEMPORARY file. Stop final FE merge/cleanup before six-phase acceptance and canonical validation. Stop storage migration for missing authoritative evidence, hash mismatch, secret exposure or loss of fail-closed reproducibility. Current evidence remains in17 governance groups until external preservation and integration are verified; no deletion before clean/merged worktree proof. Do not use force or indiscriminate git add -A.

## Validation Commands

npm.cmd run task:check -- --task RECUT-DATA-BAN-01 --validate; npm.cmd run docs:check; git diff --check. Original inventory/Git/blob staging review; external snapshot positive/negative path/hash/HEAD/authority tests; full npm.cmd run test:governance after fixtures no longer create a banned name. Canonical final FE/static/contracts/browser gates under FE authority. No DB/provider execution or new banned directory.

## Acceptance Criteria

Six FE phases verified in canonical source, classified baseline/approved FE local commits and safe merge, clean merged temporary worktree officially removed without force, required evidence preserved outside repository with portable authoritative records, exact .recut-data deleted and absent after safe validations, agent ban and reproducible fail-closed governance PASS. No completion claims from instruction edits alone.

## Final Report Format

Exact canonical/branch/worktree identities, task phase status, actual commands/exits, local Git actions, evidence/protected blockers and every user acceptance flag. No cleanup or canonical FE delivery claim until verified.

## Active teamwork summary

Latest checkpoint: all six FE worktree phases VERIFIED, frontend250 PASS/8 TODO/browser80/static/build and independent review PASS. Explicit human narrow INTEGRATION approval resolves obsolete source inspection via tests/error-handling.test.ts plus its task only; immutable539-entry baseline/delta2 reviewed, original assertions/neighbor BE tests unchanged, focused12/full70/GOV138 PASS. Local test-only commit7bb6391; no FE source commit/merge/cleanup yet.151 UI originals byte-preserved as100 content-addressed external blobs; original33 governance hashes/bindings/authority metadata unchanged. Reviewed three canonical GOV metadata changes are ready for local commit. No force/push or source/data deletion.

Orchestrator owns source/Git/evidence; independent reviewers read-only. Human exact approval removes prior integration/storage authority blockers. Original24 classified BASELINE_APPROVED before staging;22 direct hashes and two recoverable mixed-document originals independently verified. Canonical6e1fd11 and FE preservationc4d960d contain only those original Git blobs; all FE drafts and newer policy remain separate. Inventory17 canonical groups32JSON plus immutable FE scope preserved33/33 with byte-identical external copies. Tracked JSON ledger retains original artifact digests/HEAD/authority/ownership and unique review/reconciliation records; ordinary governance has no historical archive dependency. New logical OS-temp storage and migrated tests: full governance138 PASS, zero skip/TODO; docs/scope against reviewed6e1fd11/diff exit0. Independent read-only GOV review PASS: all33 original/archive hashes and7 portable approval records match; scope/HEAD/authority/ownership/delta/cache guards unchanged. Final cleanup still pending; no source/evidence deletion. FE Phases1–3 VERIFIED; Phase4 final guard source review/focused22/22 PASS, full gates pending; Phases5–6 pending. No remote push, schema/BE/AI mutation or premature cleanup.
