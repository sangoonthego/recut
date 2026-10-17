---
task_id: BE-DOCS-CLEANUP-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Consolidate completed backend Auth and Job documentation only
status: DONE
allowed_paths:
  - docs/implementation/auth-be-plan.md
  - docs/implementation/job-regression-be-plan.md
  - docs/implementation/job-regression-remediation-plan.md
  - docs/implementation/backend-plan.md
  - docs/index.md
  - docs/report/current-state.md
  - .agents/teamwork/coder_auth_1/BRIEFING.md
  - .agents/teamwork/coder_auth_1/DISPATCH.md
  - .agents/teamwork/coder_auth_1/handoff.md
  - .agents/teamwork/coder_auth_1/progress.md
  - .agents/teamwork/coder_auth_1/task.md
  - .agents/teamwork/tester_auth_1/BRIEFING.md
  - .agents/teamwork/tester_auth_1/DISPATCH.md
  - .agents/teamwork/tester_auth_1/handoff.md
  - .agents/teamwork/tester_auth_1/progress.md
  - .agents/teamwork/tester_auth_1/skills/backend_SKILL.md
  - .agents/teamwork/tester_auth_1/skills/testing_SKILL.md
  - .agents/teamwork/tester_auth_1/task.md
  - .agents/teamwork/tester_verify_auth_1/BRIEFING.md
  - .agents/teamwork/tester_verify_auth_1/DISPATCH.md
  - .agents/teamwork/tester_verify_auth_1/handoff.md
  - .agents/teamwork/tester_verify_auth_1/progress.md
  - .agents/teamwork/tester_verify_auth_1/skills/backend_SKILL.md
  - .agents/teamwork/tester_verify_auth_1/skills/testing_SKILL.md
  - .agents/teamwork/tester_verify_auth_1/task.md
  - .agents/teamwork/architect_acceptance_1/BRIEFING.md
  - .agents/teamwork/architect_acceptance_1/DISPATCH.md
  - .agents/teamwork/architect_acceptance_1/handoff.md
  - .agents/teamwork/architect_acceptance_1/progress.md
  - .agents/teamwork/architect_acceptance_1/task.md
  - .agents/teamwork/architect_plan_1/BRIEFING.md
  - .agents/teamwork/architect_plan_1/DISPATCH.md
  - .agents/teamwork/architect_plan_1/handoff.md
  - .agents/teamwork/architect_plan_1/progress.md
  - .agents/teamwork/architect_plan_1/task.md
  - .agents/teamwork/architect_remediation_1/BRIEFING.md
  - .agents/teamwork/architect_remediation_1/DISPATCH.md
  - .agents/teamwork/architect_remediation_1/handoff.md
  - .agents/teamwork/architect_remediation_1/progress.md
  - .agents/teamwork/architect_remediation_1/task.md
  - .agents/teamwork/coder_fix_1/BRIEFING.md
  - .agents/teamwork/coder_fix_1/DISPATCH.md
  - .agents/teamwork/coder_fix_1/handoff.md
  - .agents/teamwork/coder_fix_1/progress.md
  - .agents/teamwork/coder_fix_1/task.md
  - .agents/teamwork/orchestrator_1/BRIEFING.md
  - .agents/teamwork/orchestrator_1/DISPATCH.md
  - .agents/teamwork/orchestrator_1/handoff.md
  - .agents/teamwork/orchestrator_1/progress.md
  - .agents/teamwork/tester_baseline_1/BRIEFING.md
  - .agents/teamwork/tester_baseline_1/DISPATCH.md
  - .agents/teamwork/tester_baseline_1/handoff.md
  - .agents/teamwork/tester_baseline_1/progress.md
  - .agents/teamwork/tester_baseline_1/skills/testing/SKILL.md
  - .agents/teamwork/tester_baseline_1/task.md
  - .agents/teamwork/tester_verify_1/BRIEFING.md
  - .agents/teamwork/tester_verify_1/DISPATCH.md
  - .agents/teamwork/tester_verify_1/handoff.md
  - .agents/teamwork/tester_verify_1/progress.md
  - .agents/teamwork/tester_verify_1/skills/testing/SKILL.md
  - .agents/teamwork/tester_verify_1/task.md
  - .agents/teamwork/victory_auditor_1/BRIEFING.md
  - .agents/teamwork/victory_auditor_1/DISPATCH.md
  - .agents/teamwork/victory_auditor_1/handoff.md
  - .agents/teamwork/victory_auditor_1/progress.md
  - .agents/teamwork/victory_auditor_1/task.md
  - .agents/teamwork/victory_auditor_2/BRIEFING.md
  - .agents/teamwork/victory_auditor_2/DISPATCH.md
  - .agents/teamwork/victory_auditor_2/handoff.md
  - .agents/teamwork/victory_auditor_2/progress.md
  - .agents/teamwork/victory_auditor_2/task.md
  - tasks/BE-DOCS-CLEANUP-01.md
protected_paths:
  - AGENTS.md
  - CLAUDE.md
  - README.md
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - scripts/**
  - tests/**
  - .agents/skills/**
  - docs/architecture/**
  - docs/engineering/**
  - docs/design/**
  - docs/product/**
  - docs/quality/**
  - docs/implementation/auth-plan.md
  - docs/implementation/auth-remediation-plan.md
  - docs/implementation/implementation-roadmap.md
  - docs/implementation/ownership.md
  - docs/implementation/slices/README.md
  - tasks/AUTH-CONTRACT-01.md
  - tasks/AUTH-CONTRACT-REPAIR-04.md
  - tasks/CS-CONTRACT-01.md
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
  - server/README.md
  - docs/quality/qa-strategy.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-v1.json
---

# BE-DOCS-CLEANUP-01

## Objective

Condense completed BE Auth and Job retry/cancel documentation; delete redundant BE-run paperwork while preserving original task reports, oracles and unique audit evidence.

## Context

Human authorization on 2026-10-16 explicitly narrows cleanup to completed BE work. This replaces the unapproved DOC-CONSOLIDATE-01 repository-wide proposal. The previous 30-file allocation cannot be applied across other owners under this narrowed authorization. No governance script, skill, frozen source, FE/AI documentation or future product implementation is authorized.

## Audit Before Change

Capture HEAD, initial dirty paths, all original non-ignored file hashes, exact BE-role provenance and byte-for-byte backups of every affected document in ignored .agent-runs/BE-DOCS-CLEANUP-01/. The original broad proposal remains unapplied and is marked superseded.

## Scope

Six existing documentation paths, this task record and the exact redundant BE role files enumerated in allowed_paths. Role task/dispatch sources bind them to AUTH-BE-01 or JOB-REGRESSION-BE-01. Unique reports, architect guidelines and original official task metadata/reports remain in place. Shared index/current-state edits are restricted to their existing BE Auth/Job text and corresponding links.

## Out of Scope

Global Markdown-budget enforcement, changes to shared governance/tools, CONTRACT evidence, FE/AI work, database or runtime changes, secrets, dependencies, commit/push and unrelated local work.

## Allowed Paths

Only the exact paths above. Removed Markdown names are copied BRIEFING/DISPATCH/progress/handoff/task/skill documents from the BE roles recorded in plan.json. Live inbound-link targets are retained automatically.

## Protected Paths

All paths outside the exact approved set must match initial hashes. Within backend-plan, sections after A0 remain unchanged; within shared registry and current-state, non-BE sections remain byte-identical. Existing task metadata, testcase expectations and every unique role report stay unchanged.

## Implementation Requirements

Consolidate current BE behavior/evidence into auth-be-plan and job-regression-be-plan. Keep the old Job remediation path as a short compatibility pointer because original required_reading refers to it. Preserve legacy Auth heading anchors used by other owners without editing their documents. Back up all deletions before unlinking exact verified in-workspace regular files; never delete a directory recursively.

## Stop Conditions

Do not implement the rejected global plan or edit another owner's material to force 30 files or a green global docs gate. Classify incidental validation failures; report pre-existing external-owner link failures accurately. New semantic/product/security or data decisions require authority.

## Validation Commands

Task metadata and reviewed original scope baseline; focused link/anchor and dependency checks; original-file hash comparison outside scope; original task metadata and report hashes; preserved shared-section comparisons; git diff --check for task-local documents; unchanged global docs:check to identify residual outside-owner failures.

## Acceptance Criteria

BE guides are shorter and accurate against existing verified evidence; redundant copied BE files are removed with backups; no new broken references arise; official task reports/test oracles/unique evidence remain; all other original files and non-BE document sections retain their original bytes. Report actual before/after counts without claiming the global 30-file target is reached.

## Final Report Format

TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS, CURRENT-STATE UPDATED.

## Final Report

- TASK: BE-DOCS-CLEANUP-01
- TYPE: GOVERNANCE_POLICY
- STATUS: DONE (completed BE documentation scope only).
- SUMMARY: Condensed verified Backend Auth and Job retry/cancel guidance, corrected stale BE-only routing/status and removed 65 redundant BE-run copies. The rejected/unapproved global 30-file proposal was superseded and its apply script disabled. The revised user instruction authorizes completed BE work only.
- FILES CHANGED: Exactly the 72 paths enumerated in allowed_paths: six existing guides/index/state paths plus this task, and 65 deleted copied .agents/teamwork Markdown paths. No other original file changed. The Job remediation path remains a short compatibility reference; original task reports/test oracles/unique role evidence stay at their existing paths.
- ALLOWED PATH VIOLATIONS: NONE; original HEAD/task-authority/ownership-bound local content comparison PASS. The checker measures paths/content, not semantic correctness, ignored files or external effects.
- PROTECTED PATH MODIFICATIONS: NONE. 627 original files outside the exact scope match pre-change SHA-256, including runtime, tests, machine contracts, FE/AI, shared governance/scripts and skills. Within backend-plan/index/current-state, all non-BE sections match their original bytes.
- CONTRACT MODIFICATIONS: NONE.
- OUT-OF-SCOPE CHANGES: NONE.
- VALIDATION:
  - Task metadata and reviewed initial scope baseline PASS.
  - Focused BE-document file/anchor checks PASS; all legacy headings retained; zero new broken links.
  - 65 removed-copy backups match original bytes; all nine unique reports/blueprints and all 38 original task documents are byte-identical.
  - Original docs:check improved from 30 to 6 broken links, exit 1 only for .agents/teamwork/tester_verify_guard_1/skills/testing/SKILL.md. This CONTRACT/GOV-run copy is unchanged and outside the user's narrowed BE scope. No validator was weakened.
  - Task-local git diff whitespace checks PASS; only standard LF/CRLF conversion warnings. Untracked authored documents were checked directly.
  - No runtime tests rerun for documentation-only changes; their original source/test hashes and previous Auth/DB results are preserved.
- COUNTS: Non-ignored Markdown present 259 -> 195 (65 copies removed, one mandatory task record added). Tracked Markdown still present 157 -> 111; 46 tracked deletions await normal Git staging/commit. The Git index/history were not changed. The repository-wide 30-file goal is not claimed under BE-only authority.
- BLOCKERS: NONE for this BE cleanup. Six existing external-owner documentation links remain red globally and are reported separately.
- FOLLOW-UP TASKS: CONTRACT/GOV owner may repair its six copied-skill links separately. Google/browser work remains owner-separated. No FE/AI/contract implementation or next BE feature was started.
- CURRENT-STATE UPDATED: YES, only existing BE Auth text and observed residual documentation-link count. Other sections are byte-preserved.

## Recovery evidence

Exact deletion list, BE task provenance, original dirty baseline and SHA values are in ignored .agent-runs/BE-DOCS-CLEANUP-01/plan.json. Every affected original is retained under original/ with the .md.snapshot suffix. verification.json records preservation and link checks; scope-baseline.json remains immutable. Original bytes can be recovered without touching unrelated work. These local backups are run evidence, not a new canonical source for a fresh clone.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
