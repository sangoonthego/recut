---
task_id: GOV-AUTH-GUARD-CLOSE-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: auth-guard-lifecycle-test-closure
status: DONE
allowed_paths:
  - scripts/check-docs.mjs
  - tasks/GOV-AUTH-GUARD-CLOSE-01.md
  - tasks/AUTH-GUARD-01.md
protected_paths:
  - scripts/check-boundaries.mjs
  - scripts/check-task-scope.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - tests/governance/docs-layout.test.mjs
  - src/**
  - server/**
  - ai/**
  - database/**
  - contracts/**
  - docs/**
  - .recut-data/**
  - .agents/**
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
  - tasks/AUTH-GUARD-01.md
  - tasks/GOV-LIFECYCLE-REVIEW-01.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - .agents/skills/testing/SKILL.md
referenced_contracts: []
---

# GOV-AUTH-GUARD-CLOSE-01

## Objective

Resolve exactly two governance lifecycle test failures and verify AUTH-GUARD-01 closure.
Explicit human authority: attachment bc2998c3-774d-4b66-b4fa-dededd3db162, 2026-10-22.
The original phase authorized test repair only. The explicit FINAL CLOSURE revision below
authorizes exactly two reviewed DONE IDs; runtime, dependency and canonical Git mutations remain excluded.

## Human authority revision — FINAL CLOSURE, 2026-10-22

The human explicitly approved scripts/check-docs.mjs only to recognize DONE for AUTH-GUARD-01
and GOV-AUTH-GUARD-CLOSE-01. Current allowed paths are exactly the checker and these two task
records. This replaces the original test-edit permission and lifts only this task's protection
of scripts/check-docs.mjs for that exact purpose. Tests, other checkers, canonical docs, runtime,
contracts, databases, migrations and secrets remain outside the revised execution scope.
AUTH-GUARD-01's historical mutation authority remains unchanged; this GOV task owns its closure.
Record both statuses/evidence only after all current closure checks succeed; rerun full governance
after the last edit. Preserve prior RED/BLOCKED evidence as historical, not current acceptance.
Original pre-revision snapshot and complete three-file records are immutable OS-temp evidence at
scope/GOV-AUTH-GUARD-CLOSE-01/20261022-final-closure-original.json and
scope/GOV-AUTH-GUARD-CLOSE-01/20261022-final-closure-original-records.json.
Bind that original inventory to this explicitly reviewed new authority without replacing its hashes.

## Context

Reviewed baseline: develop, HEAD c37d600dc5a13d58caf2848bb63be9f8952f9669.
Initial dirty paths: package.json, package-lock.json, scripts/check-boundaries.mjs,
tests/governance/architecture-boundaries.test.mjs and tasks/AUTH-GUARD-01.md.
All five are pre-existing work; capture immutable content hashes and preserve their bytes.
The package files contain an unrelated dependency update. Do not install or alter dependencies.

## Audit Before Change

Read mandatory governance/ownership routes, current-state gates, AUTH-GUARD-01 and the
approved GOV-LIFECYCLE-REVIEW-01 authority. Read the checker and affected fixtures.
The two failures are in tests/governance/docs-layout.test.mjs, original definition line363,
assertion line372: LF and CRLF "only exact reviewed FE/GOV DONE records retain closure".
Each independently reproduced with exit1, 0pass/1fail before implementation.
Both checker and affected test match HEAD, so the stale expectations predate AUTH-GUARD-01.
The reviewed lifecycle change accepted BE-ARCH-SCAFFOLD-01 but missed this negative fixture.
Classification: STALE_TEST_EXPECTATION. CRLF normalization is correct; both encodings fail
because the negative fixture incorrectly names an explicitly approved DONE ID.

## Scope

The original phase repaired the two LF/CRLF cases. Final closure only adds the two explicitly
reviewed IDs to reviewedDoneTasks using its existing exact-match, DONE-only convention.
Preserve rejection of unknown/lookalike/DRAFT records and all metadata/dependency/link/summary
guards. Verify these in deterministic external temporary fixtures without editing repository tests.
Update the two task statuses/closure evidence only after every applicable gate passes.

## Out of Scope

FE/BE/AI Auth, SDK initialization, Google login, contracts, database, shared services, secrets,
checker semantics beyond the two exact DONE IDs, all repository tests in this revision,
canonical documentation, migrations and repository history.

## Allowed Paths

Exactly scripts/check-docs.mjs, tasks/AUTH-GUARD-01.md and this task record under the human
FINAL CLOSURE revision. Task records permit closure metadata/status/evidence; the checker permits
only the two exact reviewed DONE IDs. No supporting path expansion or repository test edit.

## Protected Paths

All metadata protections apply, especially the unchanged Auth checker and its106 tests.
Other test files are outside scope. The permanent .recut-data ban applies to every operation.

## Implementation Requirements

Original phase: first capture a new immutable pre-edit OS-temp scope baseline. In only the two existing cases,
verify actual approved BE-ARCH-SCAFFOLD-01 evidence alongside the reviewed FE/GOV records,
and replace its stale negative fixture with unreviewed lookalike BE-ARCH-SCAFFOLD-02.
Keep the unknown-ID assertion, both tests, encoding loop and all security assertions.
Do not derive expected reviewed IDs from the checker implementation.
Final revision: preserve a pre-revision manifest/records, record new authority, prove exact DONE
refusal before the two-ID change, then verify acceptance and unchanged negative guards afterward.
Use the existing reviewedDoneTasks convention; preserve every other byte of checker logic.

## Stop Conditions

Stop on any additional checker/policy change, protected edit or unapproved lifecycle ID.
The original missing-authority blocker is resolved only by the explicit human revision above.
Retain BLOCKED on any failed closure gate; never infer approval for future/prefix-matching tasks.

## Validation Commands

- node --test --test-name-pattern='^LF: only exact reviewed FE/GOV DONE records retain closure$' tests/governance/docs-layout.test.mjs
- node --test --test-name-pattern='^CRLF: only exact reviewed FE/GOV DONE records retain closure$' tests/governance/docs-layout.test.mjs
- node --test tests/governance/architecture-boundaries.test.mjs
- node scripts/check-boundaries.mjs
- node scripts/contracts.mjs validate
- node scripts/contracts.mjs check
- npm.cmd run test:governance
- node scripts/check-task-scope.mjs --task GOV-AUTH-GUARD-CLOSE-01 --validate
- node scripts/check-task-scope.mjs --task GOV-AUTH-GUARD-CLOSE-01 --snapshot scope/GOV-AUTH-GUARD-CLOSE-01/20261022-before-edit.json
- node scripts/check-task-scope.mjs --task GOV-AUTH-GUARD-CLOSE-01 --baseline scope/GOV-AUTH-GUARD-CLOSE-01/20261022-before-edit.json
- git diff --check
- git status --short

Final closure additionally runs node scripts/check-docs.mjs, exact-ID LF/CRLF temporary fixture
probes and comparison against the reviewed-authority binding of the original final-closure manifest.

Governance Git fixtures need OS-temp permissions outside the restricted sandbox. No DB/E2E,
provider calls, dependency installs or production actions. Record actual exits and warnings.

## Acceptance Criteria

Both reproduced failures fixed using approved policy; full governance100% and focused106/106;
contract validation/drift PASS; LF/CRLF equivalent; protected and initial dirty bytes preserved;
scope/metadata PASS; no runtime/contract/security changes; no unresolved lifecycle blocker.
Only then close AUTH-GUARD-01 according to the repository lifecycle policy.

## Final Report Format

One report here: root cause, exact changes, policy verification, command exits/results,
security/scope review and final decision, including all standard tasks/README.md fields.
Record GOV_CLOSE_STATUS, ROOT_CAUSE, FULL_GOVERNANCE, BOUNDARY_TESTS, AUTH_GUARD_STATUS,
POLICY_WEAKENED, CONTRACT_CHANGED, RUNTIME_CHANGED, UNRELATED_WORK_PRESERVED and NEXT_TASK.
Current-state update is outside this task's explicitly allowed paths. Do not start AUTH-FE-01.

## Active teamwork summary

Single orchestrator; no delegated implementation. The stale LF/CRLF cases are repaired. The
explicit human FINAL CLOSURE revision adds only two exact reviewed DONE IDs to the docs checker.
The LF/CRLF lifecycle probe passes 32/32, boundary passes 106/106, and the first full governance
run after the checker change passes 213/213. AUTH-GUARD-01 and this GOV task are closed after
their applicable gates; the final post-record governance rerun is reported at delivery.

## Original-phase report — historical BLOCKED decision before FINAL CLOSURE authority

### 1. Root Cause Analysis

ROOT_CAUSE = STALE_TEST_EXPECTATION. Both original failures independently exited1 at the
same assertion. GOV-LIFECYCLE-REVIEW-01 explicitly approved exact BE-ARCH-SCAFFOLD-01 DONE
recognition; the LF/CRLF block still expected that ID to be rejected. The checker and affected
test were unchanged from HEAD before this task, so AUTH-GUARD-01 did not introduce these errors.
The fixture normalizes CRLF to LF before selecting the requested encoding; no encoding defect
was found. A sandbox restriction on temporary Git repositories is an execution constraint,
resolved with authorized OS-temp fixture execution, not the root cause of either assertion.

### 2. Changes

tests/governance/docs-layout.test.mjs: only the two existing cases in the encoding loop.
Add the actual approved BE-ARCH-SCAFFOLD-01 file to the positive fixture; replace its obsolete
negative fixture with unreviewed lookalike BE-ARCH-SCAFFOLD-02. The unknown-ID rejection and
all negative assertions remain. Diff:3 additions/2 deletions. No skip, deleted test or new helper.
tasks/GOV-AUTH-GUARD-CLOSE-01.md: exact authority, pre-edit audit, validation and this report.
No status or body edit to tasks/AUTH-GUARD-01.md because its closure gate remains unresolved.

### 3. Policy Verification

DONE recognition for BE-ARCH-SCAFFOLD-01 is correct under the approved GOV lifecycle review,
not a checker defect. Unknown/lookalike IDs remain rejected in both encodings. Current docs
validation has zero failures, count56/budget32/temporaryExcess24; active/open tasks may exceed
the steady-state budget without increasing that budget or retiring authority.
Separate closure constraint: neither AUTH-GUARD-01 nor GOV-AUTH-GUARD-CLOSE-01 occurs in
baselineTasks, reviewedDoneTasks or the exact reviewedClosures map. tasks/README.md requires
separate lifecycle review for other new DONE tasks. scripts/check-docs.mjs lines100-102 would
reject either new DONE status. Current authorization permits tests and task records only.
Do not convert green tests into unauthorized checker edits or a falsely accepted DONE status.

### 4. Validation

All checks below are current executions, not copied historical PASS claims.

| Check | Exit | Result |
|---|---|---|
| Original exact LF test, before edit | 1 | 0pass/1fail, stale rejection assertion |
| Original exact CRLF test, before edit | 1 | 0pass/1fail, same assertion |
| Repaired exact LF test | 0 | 1pass/0fail/0skip |
| Repaired exact CRLF test | 0 | 1pass/0fail/0skip |
| node --test tests/governance/architecture-boundaries.test.mjs | 0 | 106pass/0fail/0skip |
| node scripts/check-boundaries.mjs | 0 | Boundary rules PASS; runtime indirection retains manual-review limitation |
| node scripts/contracts.mjs validate | 0 | Public/internal-ai PASS |
| node scripts/contracts.mjs check | 0 | Public/internal-ai drift PASS |
| npm.cmd run test:governance | 0 | Official package script:213pass/0fail/0skip |
| node scripts/check-task-scope.mjs --task GOV-AUTH-GUARD-CLOSE-01 --validate | 0 | Metadata PASS |
| Scope snapshot command above, before test edit | 0 | Immutable OS-temp baseline captured,6 initial dirty paths |
| Scope baseline comparison command above | 0 | Affected test and task reporting only; path scope PASS |
| checkDocumentation(process.cwd()) | 0 | No failures; temporary Markdown excess24 retained |
| git diff --check | 0 | PASS |
| git status --short | 0 | Five original dirty paths plus only this record and affected test |

Governance fixtures execute outside the restricted sandbox because they initialize isolated
Git repositories in OS-managed temporary directories. No shared DB/E2E/provider/network command,
dependency install, build, Git mutation or deployment was run. The official full governance
command is also the final gate after source/status/report edits; retain its actual exit/result.

### 5. Security Review

Auth checker, its106 tests and AUTH-GUARD-01 evidence match original SHA-256 bytes.
The exact adapter owner/root named Auth imports, privileged credential checks, data/admin SDK
rejections and existing FE/BE/AI restrictions are preserved; no frontend adapter was created.
POLICY_WEAKENED = NO. CONTRACT_CHANGED = NO. RUNTIME_CHANGED = NO.

### 6. Scope Review

Compared565 original tracked/nonignored paths by SHA-256 and absence. Only the authorized test
changed; this task record is the sole added path. No original path was removed. The five initial
dirty paths, including unrelated package.json/package-lock.json updates, remain byte-identical.
The immutable task-specific snapshot retains original dirty paths, HEAD and authority binding.
ALLOWED PATH VIOLATIONS = NONE. PROTECTED PATH MODIFICATIONS = NONE.
OUT-OF-SCOPE CHANGES = NONE. CONTRACT MODIFICATIONS = NONE.
CURRENT-STATE UPDATED = NO: canonical docs are outside explicit task scope and closure is blocked.

### 7. Final Decision

TASK = GOV-AUTH-GUARD-CLOSE-01. TYPE = GOVERNANCE_POLICY. STATUS = BLOCKED.
SUMMARY = Stale expectations repaired,213/213 governance PASS without checker/runtime changes; exact new DONE
recognition remains outside approved paths. FILES CHANGED = the two paths in section2 only.
GOV_CLOSE_STATUS = BLOCKED. ROOT_CAUSE = STALE_TEST_EXPECTATION.
FULL_GOVERNANCE = PASS. BOUNDARY_TESTS = PASS. AUTH_GUARD_STATUS = BLOCKED.
POLICY_WEAKENED = NO. CONTRACT_CHANGED = NO. RUNTIME_CHANGED = NO.
UNRELATED_WORK_PRESERVED = YES. NEXT_TASK = BLOCKED.

BLOCKER TYPE: HARD_STOP, missing exact GOV lifecycle-recognition authority.
WHY IT IS HARD STOP: Closing either new task as DONE is rejected by the existing approved
checker; the current task forbids expanding edits beyond tests and task records.
EXACT DECISION REQUIRED: Authorize scripts/check-docs.mjs to recognize only AUTH-GUARD-01
and GOV-AUTH-GUARD-CLOSE-01 as reviewed DONE after current gates pass, with exact-ID tests
and every unrelated/DRAFT/metadata/dependency/security guard preserved.
OPTION A: Explicitly approve that narrow additional path and exact two IDs; validate recognition
and rerun governance before setting the two status fields to DONE.
OPTION B: Retain both BLOCKED with the completed test repair and green verification evidence.
IMPACT OF EACH: A resolves administrative closure without runtime changes; B preserves current
scope but does not satisfy the no-governance-blocker acceptance criterion.
SAFE WORK COMPLETED BEFORE STOP: Independent RED reproduction, minimal two-case repair,
full213/213 and focused106/106 tests, contract/boundary/metadata/scope checks and preservation review.
FILES UNCHANGED DUE TO BLOCKER: scripts/check-docs.mjs and tasks/AUTH-GUARD-01.md.
BLOCKERS = exact closure recognition, GOV owner. FOLLOW-UP TASKS = only the narrow decision
above; no implementation or new task file is authorized by this proposal. Do not start AUTH-FE-01.

## Final closure report — 2026-10-22

The human explicitly authorized scripts/check-docs.mjs and the two task records, and only
AUTH-GUARD-01 and GOV-AUTH-GUARD-CLOSE-01 for DONE recognition. The original pre-revision
manifest, all 566 file entries and complete checker/task-record bytes remain immutable in
OS-managed temporary evidence. The reviewed-authority binding retains that exact original
inventory/head and records both old/new authority hashes; no original manifest was replaced.

The existing `reviewedDoneTasks.includes(task.task_id)` exact matching and `status === 'DONE'`
check remain intact. Checker comparison against its original CRLF bytes confirms only the
review comment and two approved IDs changed. In LF/CRLF isolated fixtures before the edit,
4 exact-ID DONE cases failed and 28 negative cases passed. After the edit all 32/32 pass:
both exact IDs accept DONE; near IDs, DRAFT, malformed metadata, absent dependency, duplicate
summary and broken link still fail. The repository governance tests were not edited in this
FINAL CLOSURE revision. The earlier two stale LF/CRLF fixes remain in their original authorized
test file with 3 additions/2 deletions.

Post-checker validation: official `npm.cmd run test:governance` exit0, 213/213 PASS, zero skips;
`node --test tests/governance/architecture-boundaries.test.mjs` exit0, 106/106 PASS;
`node scripts/check-boundaries.mjs` exit0; `node scripts/contracts.mjs validate` and
`node scripts/contracts.mjs check` exit0, public/internal-ai PASS; `node scripts/check-docs.mjs`
exit0, 56 effective Markdown/budget32/temporary excess24 warning; task metadata, reviewed
original-inventory scope, `node --check scripts/check-docs.mjs` and `git diff --check` exit0.
The final full-suite rerun after closure records is reported at delivery. No DB/E2E/provider,
dependency install, build, deployment or canonical Git mutation was performed.

TASK = GOV-AUTH-GUARD-CLOSE-01; TYPE = GOVERNANCE_POLICY; STATUS = DONE.
SUMMARY = Stale lifecycle fixtures repaired, exact approved DONE IDs registered, all closure
gates verified; security restrictions and unrelated work preserved.
FILES CHANGED IN FINAL REVISION = scripts/check-docs.mjs,
tasks/AUTH-GUARD-01.md and this task record. The earlier authorized test delta remains separate.
ALLOWED PATH VIOLATIONS = NONE; PROTECTED PATH MODIFICATIONS = NONE;
CONTRACT MODIFICATIONS = NONE; OUT-OF-SCOPE CHANGES = NONE.
BLOCKERS = NONE; FOLLOW-UP TASKS = AUTH-FE-01, not started.
CURRENT-STATE UPDATED = NO: canonical docs are outside the three explicit final-closure paths.

GOV_CLOSE_STATUS = DONE; AUTH_GUARD_STATUS = DONE; FULL_GOVERNANCE = PASS;
BOUNDARY_TESTS = PASS; CONTRACTS = PASS; LIFECYCLE_DONE_RECOGNITION = PASS;
POLICY_WEAKENED = NO; RUNTIME_CHANGED = NO; UNRELATED_WORK_PRESERVED = YES;
NEXT_TASK = AUTH-FE-01. Static runtime-indirection, key provenance and bundle-content
limitations from AUTH-GUARD-01 remain follow-up review obligations, not closure failures.
