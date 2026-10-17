---
task_id: AUTH-GIT-SPLIT-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Move approved Backend Auth work to its feature branch and split code/document commits
status: DONE
allowed_paths:
  - tasks/AUTH-GIT-SPLIT-01.md
  - tasks/AUTH-BE-02.md
  - tasks/AUTH-REMEDIATION-PLAN-01.md
  - tasks/AUTH-CONTRACT-REPAIR-04.md
  - docs/report/current-state.md
  - docs/engineering/tech-stack.md
  - docs/implementation/auth-remediation-plan.md
  - docs/implementation/auth-be-plan.md
  - docs/index.md
  - docs/implementation/backend-plan.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - database/**
  - contracts/**
  - scripts/**
  - tests/**
  - .agents/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - skills-lock.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - tasks/AUTH-BE-02.md
  - tasks/AUTH-CONTRACT-REPAIR-04.md
  - tasks/BE-DOCS-CLEANUP-01.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
---

# AUTH-GIT-SPLIT-01

## Objective

Stash the current work, create a correctly named Backend Auth branch and record exactly two local commits: functional code/tests/machine contracts, then documentation and approved BE document cleanup.

## Context

Explicit human request on 2026-10-16 authorizes stash, branch creation and two commits. The earlier BE-only cleanup boundary still applies; no new FE/AI/product implementation or security decision is authorized. Do not merge, rebase, push or rewrite history.

## Audit Before Change

Original branch feat/backend-foundation-p0, HEAD 81a55b44ba1c83817f6d670c59c18023f85eaada. An immutable operational manifest and original bytes for dirty files were captured before stash in ignored .agent-runs/AUTH-GIT-SPLIT-01/. All 634 original non-ignored file hashes were verified after transfer; Git CRLF conversions were restored to original bytes only after proving content equivalence. The original branch and pre-existing stash remain intact.

## Scope

Package approved AUTH-CONTRACT/BE changes already present, without new implementation. Code commit: 17 Auth/source/dependency/contract/test paths in the operational manifest. Document commit: existing Auth/BE docs, task evidence, approved copied-BE Markdown removals and this task. Keep local agent logs and separate skill installations in a residual stash, outside feature commits.

## Out of Scope

New runtime behavior, FE/AI changes, schema/migrations, provider configuration, credentials, global 30-file consolidation, remote actions and deletion of existing stashes.

## Allowed Paths

The exact paths above permit necessary Auth documentation alignment after verification. Staging already approved source/contract deltas is a Git packaging action, not new authority to modify protected implementation. One extra EOF blank line in tests/auth.test.ts was removed for the staged whitespace gate before this task's content checkpoint; no assertion changed.

## Protected Paths

Protected source and frozen contracts retain approved contents. No source edits are permitted after the content checkpoint. Local metadata operations stash/switch/add/commit follow the explicit request; ignored environment/runtime data remains in place and no whole-tree add/reset/clean is used.

## Implementation Requirements

Preserve a full transfer stash, create codex/backend-auth-hardening from the original HEAD, restore and verify original content, then stash unrelated local notes/skills separately. Stage exact source paths for code and Markdown paths for docs. Replace the ignored local Auth audit link with the same historical evidence embedded in its existing task; reconcile obsolete numeric Auth proposals with frozen v2 without changing approved semantics. Close the remaining BE documentation dependency only after actual branch checks pass; Google/browser A0 remains separate.

## Stop Conditions

Do not resolve a stash conflict by discarding work or broaden implementation. Diagnose test/environment failures; never weaken meaningful gates. Preserve the old branch pointer, the pre-existing stash and ignored environment bytes. Any genuine new product/security/external decision needs explicit authority.

## Validation Commands

Fresh Node tests, owned PostgreSQL db:test, full governance, contracts validate/check, typecheck, boundaries, portable Markdown links, staged whitespace, exact commit path classification, old-branch/stash preservation and clean final worktree. The later content baseline is a pre-commit documentation checkpoint; it does not replace the original pre-stash operational manifest or attest historical source-task scope.

## Acceptance Criteria

New branch has exactly two commits after the original HEAD; the first contains no Markdown and the second contains only Markdown, including approved deletions. All selected gates pass with skips reported. Original unrelated work is recoverable from retained stashes. No push/merge/history rewrite; final report identifies branch, commits and stash handles.

## Final Report Format

TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS, CURRENT-STATE UPDATED. Actual Git object IDs and preservation proof belong to the ignored operational run report; Git history retains both commit identities.

## Final Report

- TASK: AUTH-GIT-SPLIT-01
- TYPE: GOVERNANCE_POLICY
- STATUS: DONE; this record is sealed by the documentation commit after the verified code commit.
- SUMMARY: Stashed and restored the approved work onto codex/backend-auth-hardening from original HEAD 81a55b44ba1c83817f6d670c59c18023f85eaada. Created code commit b4b5b9af63ea92882e0bbd50d3f75a648f21314f (17 source/dependency/machine-contract/test files); the following commit contains exactly the 72 Markdown paths in the reviewed document group, including approved BE-copy deletions. No new runtime implementation or global 30-file consolidation.
- FILES CHANGED (packaging-local documentation): tasks/AUTH-GIT-SPLIT-01.md; tasks/AUTH-BE-02.md; tasks/AUTH-REMEDIATION-PLAN-01.md; docs/report/current-state.md; docs/engineering/tech-stack.md; docs/implementation/auth-remediation-plan.md; docs/implementation/auth-be-plan.md; docs/index.md; docs/implementation/backend-plan.md; tasks/AUTH-CONTRACT-REPAIR-04.md (one excess EOF blank line only; metadata/report body unchanged). Other staged deltas are pre-existing work under their original approved source/contract/BE-cleanup tasks, not new implementation by this Git task.
- ALLOWED PATH VIOLATIONS: NONE in the reviewed pre-code documentation checkpoint. Post-code checkpoint isolates this final task report and EOF-only hygiene in the already selected Auth approval document; a reviewed rebound copy preserves the original baseline files/HEAD and records the necessary exact-path allowance. The pre-stash operational manifest independently records initial dirty files, source content, branch and existing stashes; later checkpoints do not replace it.
- PROTECTED PATH MODIFICATIONS: No new protected runtime/contract semantics. Original source content was restored and compared before selecting commits. The only source-format adjustment removes one excess EOF blank line from tests/auth.test.ts; assertions are unchanged. Ignored environment bytes and the old branch pointer remain unchanged.
- CONTRACT MODIFICATIONS: No new decisions or edits; the code commit records the already-approved Auth v1/v2 manifests, active public security and validator/generated synchronization work. Documentation now reflects the approved 900s/5s/30s policy instead of old proposals.
- OUT-OF-SCOPE CHANGES: NONE committed. Seventy-two local agent-log/skill files remain recoverable in residual stash fad9232056beb349653bd5f2c78427143f7f473f; full transfer stash 7697a5c783032adf8d35b59aa2ce76e962863dff and pre-existing stash 04ba58230070b89ff038fca6339df3a7ac58d91a are retained.
- VALIDATION: Fresh Node 74/74, owned PostgreSQL DB 38/38 and governance 115/115 PASS, all with zero skips; contracts validate/check, typecheck and boundaries PASS. Markdown file links PASS on the feature branch, and the ignored audit reference is now durable in its original task. Staged code whitespace and exact 17-file classification PASS. Final documentation whitespace/group and clean-tree checks seal the second commit; Git history and ignored final-report.json retain actual commit IDs.
- BLOCKERS: NONE for branch packaging or BE Auth. A0 Google/browser integration remains PARTIAL under its separate owners; original historical reports remain labeled as snapshots.
- FOLLOW-UP TASKS: No automatic push/merge. The maintainer can publish/review this branch separately; preserve residual stash when returning to unrelated local tooling/notes.
- CURRENT-STATE UPDATED: YES, BE Auth DONE and actual feature-branch documentation gate PASS; no FE/AI completion claim.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
