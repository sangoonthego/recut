---
task_id: GOV-P0-F-CLOSE-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Exact SHA-bound P0-F local handoff closure pair
status: DONE
allowed_paths:
  - tasks/GOV-P0-F-CLOSE-01.md
  - tasks/RECUT-P0-F-KAGGLE-BUNDLE-01.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - docs/report/current-state.md
protected_paths:
  - ai/**
  - contracts/**
  - server/**
  - src/**
  - database/**
  - public/**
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
  - tasks/RECUT-P0-E-GENERATION-PREPARATION.md
  - tasks/GOV-P0-E-CLOSE-01.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - tasks/RECUT-P0-F-KAGGLE-BUNDLE-01.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/generation-context.ts
---

## Objective

Recognize only the reviewed complete DONE pair RECUT-P0-F-KAGGLE-BUNDLE-01 and
GOV-P0-F-CLOSE-01 by normalized whole-record SHA-256. Local handoff completion
does not promote GPU execution or video quality.

## Context

Explicit human approval2026-11-04: "Phê duyệt closure hẹp" to the exact question
authorizing one GOV record, docs checker/tests and only this SHA-bound pair after
gates PASS. This lifts only those exact checker/test protections for closure;
no ZIP/runtime/business/contract/dependency or general lifecycle change is allowed.

## Audit Before Change

HEAD043b74065ef4b5578d8f2e9ae539aa89ad5259e6. Original P0-F inventory remains
immutable in OS TEMP scope/RECUT-P0-F-KAGGLE-BUNDLE-01/original-20261104.json,
SHAa7b1989eb7c3967e9d6180fd46db6ad0e36089bddbcbdd9b9a184e4b9401b72b.
Capture separate task-bound GOV snapshot before checker edits. Existing dirty P0-E
checker/tests/records retain their prior semantics and pins. Local ZIP already exists:
5035076bytes, SHA153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734.
P0-F40/40, predecessors240/240 and pre-close governance309/309 PASS; root typecheck,
lint0errors/11existingwarnings, contracts/AI/boundaries/docs and original scope PASS.
Three independent source reviews approved; no model download/GPU execution occurred.

## Scope

Only exact allowed paths. Main owns records/current-state; a disjoint agent may add
exact checker pins and lifecycle tests, and another reviews without edits.
Preserve historical lists, previous pins, all other lifecycle/ownership guards and budget.

## Out of Scope

Runtime/ZIP edits, generic DONE exceptions, future IDs, retirement, source/dependency
changes, contract/typecheck exceptions, uploads, external effects or GPU inference.

## Allowed Paths

Exact frontmatter. P0-F record changes only closure status/summary, not scope authority.
Current-state records actual verified local handoff and separate GPU limitations.

## Protected Paths

Listed paths remain hard protected. All previous completed task bytes and closure pins
are immutable. Never replace original evidence or manufacture execution results.

## Implementation Requirements

Both exact complete records must be DONE and match SHA-256 after CRLF-to-LF only.
Missing, altered, ACTIVE/DRAFT counterparts reject the other DONE member. Unknown
or lookalike future IDs receive no approval. Tests cover LF/CRLF and fail-closed cases.

## Stop Conditions

Broader lifecycle/owner/contract/FS/compiler changes, unexpected protected drift,
lost original evidence, fabricated GPU/rights claims or Git mutation. Repair and
revalidate at most three cycles per issue without weakening meaningful assertions.

## Validation Commands

node --test --test-name-pattern=GOV-P0F tests/governance/docs-layout.test.mjs
node --test --test-concurrency=1 tests/governance/*.test.mjs
npm.cmd run docs:check
npm.cmd run boundaries:check
node scripts/check-task-scope.mjs --task GOV-P0-F-CLOSE-01 --validate
git diff --check

Use native long Windows OS TEMP for isolated Git fixtures. Preserve both scope
snapshots and independently compare whole-record pins/previous authority.

## Acceptance Criteria

Exact coupled pair accepted; LF/CRLF positives and meaningful negatives PASS.
Full governance, metadata/docs/boundary/diff/scope checks PASS; independent review
approves. No source/ZIP/contract/dependency or previous closure drift.

## Final Report Format

Standard tasks/README fields and human P0-F A-G report directly in chat. Actual ZIP
path/bytes/SHA and GateA PASS remain separate from conditional/unvalidated GateB.

## Active teamwork summary

Human exact-pair approval recorded before mutation. Only this one new GOV record,
P0-F closure status/summary, exact checker/tests and current-state support changed.
New LF/CRLF lifecycle cases demonstrated0/4RED from missing recognition and then4/4PASS
with both complete SHA-bound records. Future/lookalike DONE, DRAFT, edited evidence/scope,
ACTIVE and missing counterparts fail closed; existing pins/lists/budgets remain intact.
The initial RED was the fixture's lifecycle precheck refusal, not a GPU/runtime failure.
Independent read-only GOV code review and final post-pin full regression are reported
in current-state/chat after execution; no unrun result is claimed by this record.

Technical evidence preceding closure:40/40 P0-F,240/240 P0-D/P0-E/Golden and309/309
frozen/governance,589distinct cases, zero skips. Local GateA PASS: persistent ZIP27files,
5035076bytes,SHA153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734;
safe extraction and original18-file exact preservation verify. Root typecheck PASS,
lint0errors/11existingwarnings, contracts/AI/boundaries/docs/metadata/diff PASS.
Three source reviews approve local handoff. No models downloaded or GPU/video executed.

Original661-file inventory comparison attributes17changed/new source paths to P0-F/GOV;
only .gitignore/current-state/check-docs/docs-layout differ among pre-existing files.
P0-F pre-GOV task scope12paths PASS; separate GOV baseline5paths PASS. Original evidence,
prior P0-E bytes/pins, contracts, Golden, dependencies, runtime payload and ZIP remain
preserved. Record hashes normalize CRLF only and attest review, not GPU fit or fidelity.

TASK: GOV-P0-F-CLOSE-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE.
SUMMARY: Human-authorized exact two-record local-handoff lifecycle recognition.
FILES CHANGED: Five exact frontmatter paths, preserving pre-existing P0-E checker/tests
and attributing narrow additions separately. ALLOWED PATH VIOLATIONS: NONE.
PROTECTED PATH MODIFICATIONS: NONE outside explicitly approved checker/test revision.
CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES.
BLOCKERS: NONE for local handoff/closure; GPU fit/execution and visual quality unverified.
FOLLOW-UP TASKS: Separate authorized Kaggle smoke and manual rubric review only.
