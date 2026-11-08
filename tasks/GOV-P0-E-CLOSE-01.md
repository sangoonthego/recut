---
task_id: GOV-P0-E-CLOSE-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Exact SHA-bound retained P0-E lifecycle pair
status: DONE
allowed_paths:
  - tasks/GOV-P0-E-CLOSE-01.md
  - tasks/RECUT-P0-E-GENERATION-PREPARATION.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - server/**
  - src/**
  - database/**
  - public/**
  - ai/**
  - .recut-data/**
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .env*
  - package.json
  - package-lock.json
  - scripts/check-boundaries.mjs
  - scripts/check-task-scope.mjs
  - scripts/contracts.mjs
  - scripts/prepare-generation.mjs
  - scripts/prepare-generation.test.mjs
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - tasks/RECUT-P0-C-GOLDEN-FIXTURE.md
  - tasks/GOV-P0-C-VERIFY-CLOSE-01.md
  - tasks/RECUT-GOLDEN-V2-ENRICHMENT.md
  - tasks/RECUT-P0-D-LOCAL-FOUNDATION.md
  - tasks/GOV-P0-D-BOUNDARY-01.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - tasks/RECUT-P0-E-GENERATION-PREPARATION.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/generation-context.ts
---

## Objective

Recognize only the complete reviewed retained-DONE pair RECUT-P0-E-GENERATION-PREPARATION
and GOV-P0-E-CLOSE-01 by normalized whole-record SHA-256, after technical gates PASS.

## Context

Explicit human approval2026-10-28: "Phê duyệt closure hẹp" to the exact question allowing
one GOV record, docs checker/tests and this two-record closure only. No business code,
contract, dependency, filesystem boundary or compiler exception is authorized. This new
authority lifts only the exact docs checker/test protections for lifecycle recognition;
P0-E's source/protected/owner scope and prior completed closures remain unchanged.

## Audit Before Change

Observed HEAD043b74065ef4b5578d8f2e9ae539aa89ad5259e6. GOV raw pre-mutation inventory
is in host OS TEMP scope/GOV-P0-E-CLOSE-01/master-original-20261028.json,
SHA-25632f1d9aa35db44155e14a5e18949b3ec7846c8ad993c40e0e7b512e9ec785372.
Original P0-E master SHA-256cc2029dcf1878b2ed7295dfe0de059e472b2b2735f9a551167f66d64a870e78a
remains immutable across external commits. Capture task-bound snapshot before checker edits.
P0-E128, predecessors112, affected AI/backend179 and full governance305 all PASS,
724 distinct cases; root typecheck PASS, no inherited exception. Three cross-reviews approved.

## Scope

Only exact allowed paths. Main is sole writer; a separate agent reviews the GOV change
read-only. Preserve baselineTasks/reviewedDoneTasks, FE/P0-C/P0-D pins and coupled checks.
Add only exact P0-E/GOV pair pins with CRLF normalization, and LF/CRLF positive/negative tests.

## Out of Scope

General DONE recognition, future/lookalike IDs, Markdown budget/retirement changes,
business or contract edits, P0-D/Golden changes, dependency/typecheck/FS exceptions,
Git mutation, upload, paid provider calls, Python, models, GPU or P0-F implementation.

## Allowed Paths

Exact frontmatter paths only. Existing P0-E task may change closure status/summary only,
never its scope authority. Current-state update is narrow completion support.

## Protected Paths

All listed protections are hard. No previous completed task or closure pin may change.
No original baseline replacement or assertion weakening.

## Implementation Requirements

Whole normalized task hashes bind scope, acceptance, actual validation and limitations.
Both records must match and be DONE. Missing/edited/ACTIVE/DRAFT members invalidate the
other DONE member; arbitrary/future IDs never inherit recognition. Preserve all other rules.

## Stop Conditions

Stop for broader lifecycle/owner/contract/FS/compiler changes, lost baseline evidence,
unexpected protected drift, fabricated test/runtime/rights claims or Git mutations.
Repair/revalidate up to three cycles per issue without weakening meaningful tests.

## Validation Commands

node --test --test-name-pattern=GOV-P0E tests/governance/docs-layout.test.mjs
node --test --test-concurrency=1 tests/governance/*.test.mjs
npm.cmd run docs:check
npm.cmd run boundaries:check
node scripts/check-task-scope.mjs --task GOV-P0-E-CLOSE-01 --validate
git diff --check

Use canonical long Windows TEMP for isolated Git fixtures. Verify original scope attribution,
whole retained hashes and unchanged P0-E/previous authority. Post-pin regression belongs in
current-state/chat; record only actually executed results.

## Acceptance Criteria

Exact coupled pair recognized, LF/CRLF positives and fail-closed lifecycle negatives PASS;
full governance and applicable metadata/docs/boundary/diff/scope gates PASS. Independent
review approves. No general rule, frozen/product/dependency or protected drift.

## Final Report Format

Standard tasks/README fields plus the P0-E fourteen-section final chat report. Report
technical readiness separately from conditional GPU/rights gates and lifecycle acceptance.

## Active teamwork summary

Explicit narrow human approval2026-10-28 recorded before mutation. Only this one new GOV
record, exact P0-E closure metadata, docs checker/tests and current-state changed.
New lifecycle tests demonstrated0/4behavioralRED before checker support, then4/4PASS with
LF/CRLF complete-pair positives and future/DRAFT/stale evidence/scope/ACTIVE/missing-member
fail-closed negatives. No assertions, historical lists, previous pins, budgets or rules weakened.
Independent read-only code review APPROVED; final whole-record recalculation and post-pin
full regression are reported in current-state/chat, not fabricated here in advance.

P0-E source technical evidence:128/128 focused,112/112 predecessor,179/179 AI/backend,
305/305 pre-closure governance;724 distinct cases, zero skips. Root typecheck PASS with
no exception, lint0errors/11existingwarnings, contracts/AI/boundaries/metadata/docs PASS.
Original pre-P0-E/GOV inventories remain immutable; external Git commits are attributed
separately. This orchestrator made no Git mutation and no product/contract/dependency changes.
Whole task text is pinned with CRLF normalization only; closure requires both exact DONE
members. These hashes record review, not runtime/GPU/rights verification.

TASK: GOV-P0-E-CLOSE-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE.
SUMMARY: Exact retained two-record lifecycle acceptance under explicit human approval.
FILES CHANGED: Only the five exact frontmatter paths, with existing P0-E/current-state
completion edits distinguished from new checker/test/one GOV record.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE outside the explicit
exact docs-checker/test revision authority. CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES.
BLOCKERS: NONE for local technical/governance acceptance; GPU/rights conditions remain.
FOLLOW-UP TASKS: Separate P0-F only; no general lifecycle or runtime permission.
