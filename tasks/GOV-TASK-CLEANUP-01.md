---
task_id: GOV-TASK-CLEANUP-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: task-record-retirement
status: PARTIAL
allowed_paths:
  - tasks/GOV-TASK-CLEANUP-01.md
  - tasks/AUTH-BE-PLAN-01.md
  - tasks/AUTH-DOCS-01.md
  - tasks/AUTH-GIT-SPLIT-01.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - contracts/**
  - docs/**
  - scripts/**
  - tests/**
  - .recut-data/**
  - .agents/**
  - tasks/_templates/**
  - tasks/evidence/**
  - tasks/README.md
  - AGENTS.md
  - CLAUDE.md
  - package.json
  - package-lock.json
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - .agents/skills/testing/SKILL.md
referenced_contracts: []
---

# GOV-TASK-CLEANUP-01

## Objective

Retire only individually verified obsolete, committed task records to reduce task Markdown clutter without changing governance, product behavior, canonical decisions, or other team work. Human authorization: user request GOV-TASK-CLEANUP-01, 2026-10-22. The human label GOVERNANCE_MAINTENANCE maps to the supported machine type GOVERNANCE_POLICY.

## Context

The branch is `develop`, HEAD `c37d600dc5a13d58caf2848bb63be9f8952f9669`. Before this task there were 33 `tasks/<ID>.md` records: 19 DONE, four FROZEN, eight PARTIAL, one ACTIVE, one BLOCKED. Initial dirty paths were `package.json`, `package-lock.json`, `scripts/check-boundaries.mjs`, `scripts/check-docs.mjs`, `tests/governance/architecture-boundaries.test.mjs`, `tests/governance/docs-layout.test.mjs`, and untracked `tasks/AUTH-GUARD-01.md` and `tasks/GOV-AUTH-GUARD-CLOSE-01.md`. All are excluded from this task's edits. A pre-change hash inventory of 566 tracked/nonignored-untracked paths was captured in the running audit. The permanent `.recut-data/` ban applies.

## Audit Before Change

Read the global and Claude rules, task retention/execution policy, ownership/current-state routes, lifecycle checker and scope checker, all 33 task headers, task dependencies, candidate full content, and exact ID/path references in tasks, docs, scripts, tests, contracts and root instructions. Git content hashes of all three proposed deletions equal `HEAD` blobs; no user edit would be discarded. The canonical tech-stack authentication section retains the A0 logout decision, Auth v2 trust/expiry direction, and separate FE integration gate. `scripts/check-docs.mjs` lists these historical IDs for status recognition of *present* records; it does not require their files. Other references to the candidates are incidental historical prose/path reports, not required reading or Markdown links. No active task reads any candidate. Full reference and gate checks must be repeated after deletion.

## Scope

Delete at most the three exact candidates below after baseline validation and immutable Git recovery checks. Create this evidence record. No README link change is needed because it has no candidate link. Preserve all other task records and original dirty work.

### Complete pre-deletion classification

`File` is `tasks/<Task ID>.md` in every row. `Refs` names the strongest identified incoming reference; “history” means incidental retained task text, “registry” means lifecycle recognition for a present record, and “none” means no operational incoming reference. This is a classification of all 33 original task files, before adding this record.

| Task ID / file | Status | Refs | Classification | Reason | Proposed action |
|---|---|---|---|---|---|
| AUTH-BE-01.md | DONE | AUTH-REMEDIATION-PLAN-01 required reading | KEEP_DEPENDENCY | Open remediation authority | Retain |
| AUTH-BE-02.md | DONE | tech-stack, contracts, AUTH-GIT-SPLIT-01 | KEEP_DEPENDENCY | Live backend auth proof and published link | Retain |
| AUTH-BE-PLAN-01.md | DONE | registry; AUTH-MERGE-01 history | DELETE_CANDIDATE | Superseded plan; selected decisions in tech-stack; exact committed blob | Delete |
| AUTH-CONTRACT-01.md | FROZEN | frozen Auth history | KEEP_DEPENDENCY | Frozen authority | Retain |
| AUTH-CONTRACT-ACTIVATE-03.md | FROZEN | frozen Auth history | KEEP_DEPENDENCY | Frozen authority | Retain |
| AUTH-CONTRACT-GUARD-02.md | DONE | QA Markdown link | KEEP_DEPENDENCY | Referenced contract guard evidence | Retain |
| AUTH-CONTRACT-REPAIR-04.md | FROZEN | tech-stack Markdown link | KEEP_DEPENDENCY | Active Auth v2 freeze | Retain |
| AUTH-DOCS-01.md | DONE | registry; AUTH-MERGE-01 history | DELETE_CANDIDATE | Superseded routing task; canonical docs retain decisions; exact committed blob | Delete |
| AUTH-GIT-SPLIT-01.md | DONE | registry; AUTH-BE-02 and AUTH-MERGE-01 history | DELETE_CANDIDATE | Merged branch-packaging history; Git object retains full evidence | Delete |
| AUTH-GUARD-01.md | DONE | GOV-AUTH-GUARD-CLOSE-01 required reading | KEEP_DEPENDENCY | Untracked, reviewed closure evidence | Retain |
| AUTH-MERGE-01.md | DONE | current-state/merge history | KEEP_EVIDENCE | Unique integration and conflict-resolution proof | Retain |
| AUTH-PLAN-02.md | DONE | AUTH-BE-PLAN-01 history; FE direction | KEEP_EVIDENCE | Auth cross-owner planning context for next integration | Retain |
| AUTH-REMEDIATION-PLAN-01.md | PARTIAL | current-state | KEEP_ACTIVE | Unresolved remediation | Retain |
| AUTH-REVIEW-01.md | DONE | AUTH-CONTRACT-01 and AUTH-BE-01 required reading | KEEP_DEPENDENCY | Frozen approval chain | Retain |
| BE-ARCH-SCAFFOLD-01.md | DONE | GOV-LIFECYCLE-REVIEW-01 required reading | KEEP_EVIDENCE | Reviewed scaffold proof | Retain |
| BE-DEVELOPER-GUIDE-01.md | DONE | tasks/README retention policy | KEEP_EVIDENCE | Source of approved retention decision | Retain |
| BE-DOCS-CLEANUP-01.md | DONE | AUTH-GIT-SPLIT-01 history | KEEP_EVIDENCE | Unique deleted-guide provenance/recovery | Retain |
| CA-AI-REAL-01.md | PARTIAL | current-state | KEEP_ACTIVE | Incomplete AI work | Retain |
| CS-AI-GEMINI-01.md | PARTIAL | current-state | KEEP_ACTIVE | Incomplete integration | Retain |
| CS-AI-LIVE-01.md | PARTIAL | current-state | KEEP_ACTIVE | Incomplete AI work | Retain |
| CS-CONTRACT-01.md | FROZEN | Control Script checker | KEEP_DEPENDENCY | Frozen contract authority and checker-required path | Retain |
| DB-SNAPSHOT-REPAIR-01.md | DONE | GOV-LIFECYCLE-REVIEW-01 required reading | KEEP_EVIDENCE | Reviewed DB repair proof | Retain |
| DOC-REDESIGN-IMPL-01.md | DONE | current-state/history | KEEP_EVIDENCE | Cross-layer design provenance | Retain |
| FE-BASELINE-01.md | DONE | reviewed closure and GOV-FE-BASELINE-CLOSE-01 | KEEP_DEPENDENCY | Digest-bound evidence required by checker | Retain |
| FE-REGRESSION-PATHS-01.md | PARTIAL | current-state | KEEP_ACTIVE | Open FE workflow | Retain |
| FE-REMEDIATION-ARCH-01.md | PARTIAL | current-state | KEEP_ACTIVE | Open FE remediation | Retain |
| GOV-AUTH-GUARD-CLOSE-01.md | DONE | reviewedDoneTasks | KEEP_EVIDENCE | Untracked security/governance closure proof | Retain |
| GOV-FE-BASELINE-CLOSE-01.md | DONE | reviewed closure | KEEP_DEPENDENCY | Digest-bound FE closure evidence | Retain |
| GOV-LIFECYCLE-REVIEW-01.md | DONE | GOV-AUTH-GUARD-CLOSE-01 required reading | KEEP_EVIDENCE | Lifecycle approval provenance | Retain |
| JOB-REGRESSION-BE-01.md | PARTIAL | current-state | KEEP_ACTIVE | Incomplete backend regression | Retain |
| JOB-REGRESSION-PLAN-02.md | PARTIAL | current-state | KEEP_ACTIVE | Incomplete planning | Retain |
| RECUT-DATA-BAN-01.md | ACTIVE | AGENTS, tasks/README | KEEP_ACTIVE | Active storage migration authority | Retain |
| TASK-ARCH01.md | BLOCKED | current-state | KEEP_ACTIVE | Blocked architecture task | Retain |

### Recovery anchors

| Deleted path | HEAD blob SHA-1 | Last relevant commit |
|---|---|---|
| tasks/AUTH-BE-PLAN-01.md | `b1627fad4fe4007359b89afb4e03f7e7ecdc316c` | `0ef298210eb3e51f11f6aa058716ac60d98d746c` |
| tasks/AUTH-DOCS-01.md | `9c7f5cbcf0db7fe7d7e4f7775d9e7e494b237992` | `0ef298210eb3e51f11f6aa058716ac60d98d746c` |
| tasks/AUTH-GIT-SPLIT-01.md | `5998ecfa2c70ded35c1254baaf3734004ce59dba` | `0ef298210eb3e51f11f6aa058716ac60d98d746c` |

Read without mutating the checkout: `git show HEAD:tasks/AUTH-BE-PLAN-01.md` (substitute the other exact path). The immutable blob hashes above also permit `git cat-file blob <hash>`.

## Out of Scope

No feature/runtime, FE/BE/AI, contract, database, migration, security, governance-validator, unrelated test/document, branch, commit, push, stash, reset, merge, checkout, or other cleanup action. No recursive deletion or replacement archive.

## Allowed Paths

This task record and the three explicit deletion paths in frontmatter. `tasks/README.md` reference maintenance is authorized by the prompt only if actually needed; it is not needed or allowed by this task's exact scope.

## Protected Paths

All paths listed in frontmatter, plus all active/blocked/untracked task records and original dirty paths. Other task files remain unchanged.

## Implementation Requirements

Verify each complete file is the unchanged committed blob, has no active required reading or live link, retains no unique current decision, and is safely recoverable. Delete each individually. Retain incidental historical mentions so original reports remain truthful. Do not alter checker semantics to accommodate cleanup.

## Stop Conditions

Stop deletion if a candidate fails any dependency, recovery, dirty-work or canonical-decision check. Keep this task open if lifecycle DONE recognition needs separate governance authorization; do not modify `scripts/check-docs.mjs` under this task.

## Validation Commands

`node scripts/check-docs.mjs`; `node scripts/check-boundaries.mjs`; `node scripts/contracts.mjs validate`; `node scripts/contracts.mjs check`; `npm.cmd run test:governance`; `node --test tests/governance/architecture-boundaries.test.mjs`; `node scripts/check-task-scope.mjs --task GOV-TASK-CLEANUP-01 --validate`; scope baseline comparison; exact reference/link audit; `git diff --check`; final status and content-hash comparison. No database-mutating or provider tests.

## Acceptance Criteria

Only proven safe records are deleted (maximum 20), original team work and active authority survive byte-for-byte, decisions and evidence remain accessible, no required references break, all applicable governance/contracts/scope checks pass, and no runtime/contract/database file changes result from this task.

## Final Report Format

Report baseline, complete classification, each deletion/recovery anchor, retained records, remaining references, commands/exits, exact diff and status. Explicit fields: `TASK_CLEANUP_STATUS`, `ORIGINAL_TASK_COUNT`, `DELETED_TASK_COUNT`, `REMAINING_TASK_COUNT`, `ACTIVE_TASKS_PRESERVED`, `GOVERNANCE`, `BROKEN_REFERENCES`, `RUNTIME_CHANGED`, `CONTRACT_CHANGED`, `DATABASE_CHANGED`, `UNRELATED_WORK_PRESERVED`, and `CURRENT_STATE_UPDATED`.

## Active teamwork summary

Single orchestrator; no delegated implementation. Inventory and deletion plan are recorded above. The stable pre-change scope snapshot is stored in OS-managed temporary storage under `scope/GOV-TASK-CLEANUP-01/20261022-stable-pre-delete.json`. An earlier sandbox-local snapshot of the same pre-delete state is inaccessible across sandbox instances; it was not used for comparison.

## Execution report — 2026-10-22

- **Retirement result:** Deleted only the three classified candidates, individually. Every deleted working file matched its `HEAD` Git blob before removal; all three blobs remained readable with `git cat-file -e HEAD:<path>`. The complete original files remain recoverable with `git show HEAD:<path>`. Original task count 33, deleted 3, new required cleanup evidence record 1, remaining count 31 (net reduction 2). Classification: KEEP_ACTIVE 10, KEEP_DEPENDENCY 11, KEEP_EVIDENCE 9, DELETE_CANDIDATE 3, NEEDS_REVIEW 0.
- **References:** The only remaining exact candidate mentions outside this report are lifecycle status-list strings in `scripts/check-docs.mjs`, the historical handoff sentence in `tasks/AUTH-BE-02.md`, and the historical scope/report lines in `tasks/AUTH-MERGE-01.md`. No surviving task `required_reading`, operational Markdown link, current-state, contract, test or runtime file requires a deleted path. `node scripts/check-docs.mjs` confirms the live Markdown reference graph. These incidental historical mentions are retained to avoid rewriting evidence or protected tooling.
- **Baseline and comparison:** Initial dirty paths are listed in Context; all eight pre-existing dirty files retained their original SHA-256 bytes. Stable pre-deletion scope snapshot comparison PASS with exactly four task-local changes (this record and the three deletions). Branch/HEAD stayed `develop` / `c37d600dc5a13d58caf2848bb63be9f8952f9669`.
- **Validation after deletions:** `node scripts/check-docs.mjs` exit 0 (54 effective first-party Markdown, 22 temporary authorized task excess); `node scripts/check-boundaries.mjs` exit 0; `node scripts/contracts.mjs validate` exit 0 for public/internal-ai; `node scripts/contracts.mjs check` exit 0 for public/internal-ai; `node scripts/check-task-scope.mjs --task GOV-TASK-CLEANUP-01 --validate` exit 0; `node scripts/check-task-scope.mjs --task GOV-TASK-CLEANUP-01 --baseline scope/GOV-TASK-CLEANUP-01/20261022-stable-pre-delete.json` exit 0; `node --test tests/governance/architecture-boundaries.test.mjs` exit 0, 106/106; `npm.cmd run test:governance` exit 0, 213/213; `git diff --check` exit 0. Full pre-deletion governance baseline also passed 213/213 after the required summary was added. An earlier authoring-stage docs check and simultaneous governance run failed because this new record initially lacked its mandatory teamwork summary; both passed after repair and before deletion.
- **Closure limitation:** The separate exact-ID lifecycle review required by `tasks/README.md` and `scripts/check-docs.mjs` has not been authorized for GOV-TASK-CLEANUP-01. Changing that checker is outside this task's protected scope. Therefore this evidence record remains PARTIAL although the approved cleanup operations and all their validation have completed. No lifecycle guard was weakened. A separately authorized governance review is the only remaining closure step.
- **Current-state:** Not updated: `docs/**` is explicitly protected by this cleanup request. This task changes historical records only, not the product gate facts.

TASK_CLEANUP_STATUS = BLOCKED (record DONE recognition only; safe retirement completed)
ORIGINAL_TASK_COUNT = 33
DELETED_TASK_COUNT = 3
REMAINING_TASK_COUNT = 31
ACTIVE_TASKS_PRESERVED = YES
GOVERNANCE = PASS
BROKEN_REFERENCES = 0
RUNTIME_CHANGED = NO
CONTRACT_CHANGED = NO
DATABASE_CHANGED = NO
UNRELATED_WORK_PRESERVED = YES
CURRENT_STATE_UPDATED = NO
