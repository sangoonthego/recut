---
task_id: JOB-REGRESSION-BE-02
task_type: BE
owner: BE
feature: Complete Job proof and prevent stale retry after cancellation
status: DONE
allowed_paths:
  - tasks/JOB-REGRESSION-BE-02.md
  - server/src/shared/persistence/postgresProductProfileRepository.ts
  - tests/job-regression.test.ts
  - tests/database/job-regression.test.ts
  - docs/report/current-state.md
protected_paths:
  - tasks/JOB-REGRESSION-BE-01.md
  - docs/quality/job-regression-test-contract.md
  - docs/quality/job-regression-remediation-test-contract.md
  - server/src/workflows/generate-product-profile/mappers.ts
  - server/src/workflows/generate-product-profile/service.ts
  - server/src/fastify-app.ts
  - server/src/main.ts
  - server/src/shared/persistence/postgresCreativeAngleRepository.ts
  - server/src/workflows/creative-angle/**
  - contracts/**
  - database/**
  - src/**
  - ai/**
  - .agents/**
  - scripts/**
  - tests/fixtures/**
  - docs/architecture/**
  - docs/engineering/**
  - docs/implementation/ownership.md
  - AGENTS.md
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - tasks/README.md
  - tasks/JOB-REGRESSION-BE-01.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/engineering/api-contract.md
  - docs/engineering/tech-stack.md
  - docs/engineering/development-conventions.md
  - docs/quality/qa-strategy.md
  - docs/quality/backend-test-contract.md
  - docs/quality/job-regression-test-contract.md
  - docs/quality/job-regression-remediation-test-contract.md
  - docs/implementation/job-regression-remediation-plan.md
  - docs/report/current-state.md
  - server/AGENTS.md
  - server/src/AGENTS.md
  - server/src/shared/README.md
  - server/src/workflows/generate-product-profile/README.md
  - tests/README.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

## Objective

Complete real PostgreSQL evidence for existing cancel/mapper repair and make retry eligibility
atomic so a stale FAILED_RETRYABLE snapshot cannot revive a cancelled Job. Keep existing API semantics.

## Context

Prepared on 2026-10-08 after the user requested a detailed plan following independent code review.
Activated on 2026-10-08 by the explicit human directive to implement JOB-REGRESSION-BE-02
within this scope and acceptance. Authorization includes isolated Testcontainers/fake-AI baseline,
test remediation, observed DB races and minimal atomic retry repair after a real PostgreSQL RED.
BE-01 remains historical PARTIAL; do not rewrite its missing DB baseline as RED.

Review evidence: 57/57 root tests PASS with workspace TEMP/host loopback; contracts/types/boundaries
PASS; lint 0 errors/10 existing warnings. Docker server unavailable. These are previous-review results,
not runs by this task. A repository simulation demonstrated stale retry CANCELLED → QUEUED;
real PostgreSQL reproduction and all new cases are NOT_RUN.

## Audit Before Change

Read scoped rules/README and frozen sources; trace ownership, requeue, cancel, claim and DTO/error
mapping. Inspect complete testcase files, especially leftover queued fixtures and loose race branches.
Record commit/dirty worktree and new content baseline. Protect all prior migration/governance/source
work. Pin both matrix hashes and contract revision; never print DATABASE_URL or use shared Neon.

## Scope

- Correct scenario mapping: separate negative validator guard from JR-TC-001 positive cancel.
- Isolate DB fixtures per case, use valid success/error artifacts and assert history/no-write effects.
- Replace uncontrolled race test with bounded, observable DB coordination for both winner orders.
- Write stale retry/cancel regression before modifying requeueProductProfileJob.
- Make retry eligibility atomic, preserving same-ID/input/budget, replay and existing status codes.
- Run all original JR-TC-001..015 and additive JRR-TC-001..010 requirements; update verified state/report.

## Out of Scope

New API/schema/migrations, RUNNING cancellation, paid/live providers, frontend, Control Script,
global queue/worker recovery redesign, bulk data repair, extra lifecycle product decisions and refactors.
No repair of unrelated compatibility-wrapper/UUID/stale-input findings.

## Allowed Paths

Only five primary paths above. Keep fixture/barrier helpers in task test files; record neutral support
only if truly necessary under execution policy. Do not modify hard-protected sources to run tests.

## Protected Paths

Original BE-01/v1 oracle and repaired mapper are read-only. New acceptance matrix cannot be weakened
to fit implementation. No machine-contract or migration changes. Evidence is local ignored
.agent-runs/job-regression-be-02; scope review distinguishes test artifacts from product files.

## Implementation Requirements

1. Author/revise tests and run baseline before new runtime edit. Record GREEN for existing correct
   cancel/mapper behavior; record new retry race RED only if it actually executes. Setup failure is UNAVAILABLE.
2. Requeue must check ownership/type and authoritative state at mutation. Prefer transaction/row
   lock consistent with cancel, or equivalent conditional update plus authoritative reread/classification.
   Preserve QUEUED/RUNNING/SUCCEEDED replay; CANCELLED/FAILED_FINAL → 409 JOB_NOT_RETRYABLE; foreign/missing → 404.
3. Only eligible FAILED_RETRYABLE → QUEUED clears current stage/errors. Retry does not increment
   attempt or create Job/artifact; claim increments attempt. Keep identity, payload, timestamps on replay,
   existing failure history and budget. Do not alter API errors or authorize resurrection.
4. DB suite uses owned Testcontainers exclusively. Reset fixtures between cases, await all workers/
   actors before teardown, never use .env/Neon or globally clear another DB. Seed non-empty history
   to prove preservation, not just zero-to-zero counts.
5. Race tests identify each backend PID/target Job, observe actual lock waits, use bounded barriers
   and validate every result branch. No arbitrary sleeps, random-only concurrency or test-private
   product hooks. Temporary lock coordination is confined to fixture DB; no schema-trigger workaround.
6. Retain existing negative validator test under a separate guard title/ID. Add real service + mapper
   HTTP positive test; DB JR-TC-001 remains required for persistence proof.

## Test Contract

Original [v1](../docs/quality/job-regression-test-contract.md) is unchanged;
[additive agreement](../docs/quality/job-regression-remediation-test-contract.md), revision v1, defines
JRR-TC-001..010 and corrections to mapping/coverage. Scenario READY, new automation/baseline NOT_RUN.
Record both hashes, actual test titles/commands and case-level baseline/final evidence in run artifacts.
Do not count an HTTP negative test as positive cancel or manufacture historical baseline proof.

Execution pins at activation (HEAD `ff3a94a283a73eb154c7bcd1deed70e42dd7b849`, public spec 0.1.0):

- Original JR v1 SHA-256: `344603a2f12d8bf8c2cb7c58ac7ad5ac78021b41633a647942c6be4f1a797d52`.
- Additive JRR v1 SHA-256: `ab0fe825c3b9a6f31bb04ce4577d7dcb9348dc26647d50351e38a940dacdad80`.
- Public OpenAPI SHA-256: `854e519fa7f55eb4782de27a37cfadc826cfef8cee8bb7edd9c91fcdb70ad01b`.
- Foundation schema SHA-256: `e103d8043517763b74d9a3e58eab04ba36bd8b028710c3311206d54624d23ed5`.

Both matrices, BE-01 report and mapper remain byte-identical to the new initial snapshot.
Authorship/baseline/final status here supersedes this task's planning-only NOT_RUN statements;
the original historical BE-01 and frozen case documents are intentionally unchanged.

## Stop Conditions

Use AUTO_RESOLVE for harness/import/fixture/TEMP/loopback and bounded test failures; supporting neutral
work follows policy. HARD_STOP for contract/security changes, protected files, shared/production DB,
destructive user data, new eligibility/worker architecture or cross-owner implementation.
Missing Docker permits independent baseline/test preparation but not DONE. Unproven barrier ordering
is verification failure, not an acceptable replacement by stress-only or fake tests.
Known docs:check failure in pre-existing .agents/teamwork links is a separate GOV dependency;
do not modify these protected artifacts or weaken the checker. Independent BE work can proceed,
but record the unresolved full gate instead of claiming it PASS.

## Validation Commands

```powershell
node --import tsx --test tests/job-regression.test.ts
node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
npm.cmd run test
npm.cmd run db:test
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run ai:check
npm.cmd run boundaries:check
npm.cmd run docs:check
npm.cmd run db:check
npm.cmd run build
npm.cmd run task:check -- --task JOB-REGRESSION-BE-02 --baseline .agent-runs/job-regression-be-02/scope-baseline.json
git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check
```

Use process-local Git trust and fresh snapshot per execution plan. DB commands above must retain
isolated harness, not db:migrate/db:reset on current .env. Workspace TEMP/host-loopback recovery is
documented in plan; report each command and warning accurately.

## Acceptance Criteria

- Correct positive cancel HTTP/schema and real DB error clearing/history checks PASS.
- All original and additive required cases mapped and PASS, including deterministic race orderings.
- Real PostgreSQL stale retry regression fails before new runtime edit and passes after it; no resurrection.
- Running/succeeded replay, ownership, attempts/input, success/error mapping and history unchanged.
- Focused/full required gates PASS, no protected/unrelated delta. Docker/race proof unavailable → PARTIAL.
- Current-state records empirical completed P0 via BE-02 only after required final proof; preserve BE-01
  historical PARTIAL report. No retroactive claim that BE-01 had a missing baseline or DB PASS.

## Final Report Format

Standard TASK/TYPE/STATUS/SUMMARY, exact FILES CHANGED, scope/protected/contract/out-of-scope fields,
VALIDATION, BLOCKERS/FOLLOW-UP and CURRENT-STATE UPDATED. Add matrix hashes, BASELINE, case mapping,
final results, actor ordering diagnostics and scope comparison limits. Future counts are not fixed;
report actual tests, not legacy 12/12 as proof of expanded coverage.

## Execution Report — 2026-10-08 (historical PARTIAL; closure below)

- TASK: JOB-REGRESSION-BE-02; TYPE: BE; STATUS: PARTIAL (runtime/required case proof PASS;
  full acceptance retains the pre-existing protected documentation gate failure).
- SUMMARY: Positive HTTP cancel and separate negative validator guard corrected. DB fixtures reset
  per test; complete row/history/input snapshots and real success artifacts validated. Independent
  actor PIDs and observed PostgreSQL lock graph prove both retry/cancel and claim/cancel orders.
  Minimal retry transaction locks the owned/type-qualified Job and classifies authoritative state.
  Same ID/input/budget/replay/mapper/API preserved; no adjacent implementation.
- FILES CHANGED (task-local): this task; `server/src/shared/persistence/postgresProductProfileRepository.ts`
  (only requeue method); `tests/job-regression.test.ts`; `tests/database/job-regression.test.ts`.
  All were present in the reviewed dirty baseline; task activation was explicitly authorized.
  Local ignored evidence resides at `.agent-runs/job-regression-be-02/`.
- ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
  OUT-OF-SCOPE CHANGES: NONE in repository/product. Environment recovery only: stopped Docker's two
  zero-byte IPC sockets were preserved by checked local directory rename, then Docker started;
  no images/volumes/config/database reset. Workspace TEMP/TMP and Docker named pipe are process-local.
- BASELINE: unit/HTTP 13/13 GREEN; real PostgreSQL 15/17 GREEN, 2 behavioral RED before runtime edit.
  JRR-TC-006: actual persisted QUEUED after successful CANCELLED response, expected CANCELLED.
  JRR-TC-010: second overlapping retry changed updatedAt instead of unchanged replay. First DB
  setup attempt was UNAVAILABLE, not RED. Root sandbox run 57/58 (loopback fetch failure);
  permitted host rerun 58/58. No fabricated historical BE-01 SQL baseline.
- CASE COVERAGE: every JR-TC-001..015 and JRR-TC-001..010 reviewed/mapped and final PASS. Exact
  file/title/command/assertion mapping and actor ordering diagnostics: local `case-review.md`,
  `case-results.json`, `actor-ordering.json`, `report.md`; raw outputs and source hashes retained.
- VALIDATION: focused unit 13/13; focused PostgreSQL 17/17; retry lifecycle alone 1/1;
  full Node 58/58; full PostgreSQL 33/33; contracts validate/check, lint, typecheck, AI smoke,
  boundaries, DB journal check, build, fresh baseline task scope and git diff whitespace checks PASS.
  Lint: 0 errors/10 existing Fast Refresh warnings. Build: 2643 modules, existing stale caniuse-lite
  and >500 kB chunk warnings. `docs:check` FAIL (exit 1): 11 pre-existing local links in two protected
  `.agents/teamwork` files. Task-local copied Markdown evidence was renamed to text snapshots to
  retain original bytes without treating moved historical links as authored documentation.
- SCOPE MODE/LIMITS: original immutable content/HEAD/authority/ownership baseline comparison,
  including re-edits to initially dirty paths; four final task-local paths. Activation reviewed
  against preserved DRAFT. Local path evidence excludes ignored/external writes and is not CI or
  whole-worktree cleanliness. Every other tracked/non-ignored baseline path preserved.
- BLOCKERS: documentation link dependency, GOV owner; BE-02 cannot edit its hard-protected files.
  DB/race proof is available and PASS. No backend runtime blocker remains.
- FOLLOW-UP TASKS: separately authorize GOV-only link repair in `.agents/teamwork/ORIGINAL_REQUEST.md`
  and `.agents/teamwork/tester_verify_1/skills/testing/SKILL.md`, preserving historical content/authority;
  then rerun docs/scope/diff and review final acceptance before BE-02 DONE/current-state closure.
- CURRENT-STATE UPDATED: NO. The human directive requires full final verified acceptance first;
  the original current-state byte hash and BE-01 historical PARTIAL report remain unchanged.

## Closure Report — 2026-10-09

- TASK: JOB-REGRESSION-BE-02; TYPE: BE; STATUS: DONE.
- AUTHORIZATION: "bạn hãy thực hiện tiếp giúp tôi" explicitly resumes the proposed GOV link repair
  followed by BE-02 final closure/current-state update. No product scope or protected-path downgrade.
- SUMMARY: GOV-LINK-REPAIR-01 resolved the only remaining docs dependency in its separate authority.
  All 25 required cases and source-bound final DB/types/build evidence verified; no runtime/test edits
  during closure. Original pre-runtime RED, initial snapshots and historical reports retained.
- FILES CHANGED (closure-local): tasks/JOB-REGRESSION-BE-02.md; docs/report/current-state.md.
  Earlier BE-02 implementation still has its four recorded deltas. The two teamwork files and GOV
  task specification belong only to GOV-LINK-REPAIR-01, not to BE source scope.
- ALLOWED PATH VIOLATIONS: NONE; PROTECTED PATH MODIFICATIONS: NONE under BE closure authority;
  CONTRACT MODIFICATIONS: NONE; OUT-OF-SCOPE CHANGES: NONE. BE-01/matrices/mapper unchanged.
- VALIDATION: docs:check PASS after eleven link-only GOV fixes; metadata, closure task scope and
  diff PASS. Independently rerun review: unit/HTTP 13/13 and focused PostgreSQL 17/17, no skipped/
  cancelled tests. Retained implementation commands: full Node 58/58, full DB 33/33, retry alone
  1/1; contracts/lint/types/AI/boundaries/db check/build PASS. Runtime/tests hashes still match final
  evidence, so unchanged expensive suites were not repeated for this documentation-only closure.
  Warnings retained: ten Fast Refresh, stale caniuse-lite and bundle >500 kB. No new warning suppressed.
- SCOPE MODE/LIMITS: original .agent-runs/job-regression-be-02/scope-baseline.json is preserved;
  separate closure-20261009-scope-baseline.json captures the completed GOV changes before BE edits.
  Combined review partitions original manifest delta by exact GOV vs BE authority. The original
  standalone BE path checker cannot attribute later authorized GOV edits; no bypass or broadened
  protected paths used. Scope remains local path/content evidence, excluding ignored/external writes.
- EVIDENCE: .agent-runs/job-regression-be-02/closure-20261009-evidence.json and scope comparison;
  .agent-runs/job-regression-review-20261009 unit/DB logs; GOV exact-byte and original-baseline proof.
- BLOCKERS: NONE for this task. FOLLOW-UP TASKS: Prepare CS-BE-01 scope/testcase agreement before
  implementation; unrelated legacy/API/real-Angle activation findings remain separate.
- CURRENT-STATE UPDATED: YES, in-place verified P0 status, validation, blockers and next BE step.
