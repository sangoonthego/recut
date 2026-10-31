---
task_id: GOV-P0-C-VERIFY-CLOSE-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Narrow Golden Fixture verification and lifecycle closure
status: DONE
allowed_paths:
  - tasks/GOV-P0-C-VERIFY-CLOSE-01.md
  - scripts/check-boundaries.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - tasks/RECUT-P0-C-GOLDEN-FIXTURE.md
  - docs/report/current-state.md
protected_paths:
  - ai/**
  - contracts/**
  - server/**
  - src/**
  - database/**
  - public/**
  - .recut-data/**
  - .agents/**
  - AGENTS.md
  - CLAUDE.md
  - scripts/check-task-scope.mjs
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - package.json
  - package-lock.json
  - .env*
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - .agents/skills/testing/SKILL.md
  - tasks/RECUT-P0-C-GOLDEN-FIXTURE.md
referenced_contracts: []
---

## Objective

Close the two P0-C governance gates without changing fixture/business behavior: an exact
authoring-only filesystem allowance and reviewed completion for P0-C and this GOV record.

## Context

Explicit human revision, 2026-10-27: answer "Cho phép GOV closure hẹp" approves exactly this
one additional task, node:fs only at the three existing P0-C authoring/verifier/test files,
tests retaining the AI production prohibition, focused P0-C typecheck instead of the root
check missing Swagger, and DONE recognition for only the two records after other gates PASS.
No AGENTS, contract, backend, dependency or business behavior changes are authorized.
This is a new P0-C exception; P0-B's digest-specific freeze exception is not inherited.
Canonical branch feat/data_process_v1, HEAD17802f8085b6188c0a3572c31456235035393178.

## Audit Before Change

P0-C original-baseline scope PASS before this GOV phase. Preserve that immutable baseline
and capture a separate pre-policy GOV baseline, including all existing P0-B/P0-C dirty bytes.
Current boundary checker rejects node:fs at precisely build-golden-serum-fixture.ts,
generation-context-package.ts and generation-context-fixtures.test.ts under ai/evaluation/.
Fixture27, frozen contracts107 and affected regressions179 PASS. Focused P0-C compilation
exits0; root exits2 with only three TS2307 diagnostics for @fastify/swagger and swagger-ui.
The existing docs checker requires exact reviewed lifecycle authority for new DONE records.

## Scope

Seven exact paths in frontmatter. Keep the filesystem allowance to node:fs at the three
named files; reject other AI paths, filesystem entry points and imports of these tools from
other AI files. Preserve business/storage dependency guards even in those three files.
Bind the two exact DONE records to complete normalized-text SHA-256 and to each other;
retain historical lifecycle behavior, DRAFT/lookalike and document validity guards.
Update closure evidence and affected current-state facts only after applicable checks PASS.

## Out of Scope

All application/AI behavior, fixture bytes, S01-S03, P0-D implementation, dependencies,
general filesystem/lifecycle exemptions, frozen contracts, AGENTS and other task records.
No Git staging, commits, worktrees, DB/network/provider calls or banned temporary storage.

## Allowed Paths

Only the seven frontmatter paths. Existing P0-C hard protections remain unchanged; this
separate GOV authority owns checker/test modifications and closure of the two records.

## Protected Paths

Frontmatter protections are hard. All original dirty content outside closure documents must
remain byte-identical. No permission to alter the task checker or any ownership matrix.

## Implementation Requirements

Use source-grounded positive/negative governance tests and preserve their pre-policy result.
No generic evaluation-directory exemption. No bare fs or fs/promises workaround. Exact DONE
recognition must fail for missing, ACTIVE/DRAFT, stale evidence or altered scope in either
record. LF and CRLF normalize identically. Keep typecheck failure visible and scoped.

## Stop Conditions

Stop affected operations for any need to change protected business/contract/dependency files,
broaden approval, weaken tests or lose original evidence. Complete safe independent checks.

## Validation Commands

node --test tests/governance/architecture-boundaries.test.mjs tests/governance/docs-layout.test.mjs
node --test tests/governance/*.test.mjs
node --import tsx --test ai/evaluation/generation-context-fixtures.test.ts
npm.cmd run boundaries:check
npm.cmd run docs:check
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run lint
node scripts/check-task-scope.mjs --task GOV-P0-C-VERIFY-CLOSE-01 --validate
node scripts/check-task-scope.mjs --task GOV-P0-C-VERIFY-CLOSE-01 --snapshot scope/GOV-P0-C-VERIFY-CLOSE-01/baseline.json
node scripts/check-task-scope.mjs --task GOV-P0-C-VERIFY-CLOSE-01 --baseline scope/GOV-P0-C-VERIFY-CLOSE-01/baseline.json
git diff --check

Focused P0-C typecheck is the exact strict noEmit invocation over the builder, verifier and
fixture tests recorded in P0-C's final evidence; root failure remains an environment limitation.

## Acceptance Criteria

All new guard/lifecycle tests PASS, applicable full governance and P0-C gates PASS, original
scope and byte-preservation audits PASS, three P0-C reviews and independent GOV review clear.
Only then close the two records with the newly approved compiler exception and rerun final gates.

## Final Report Format

One orchestrator-owned summary here; report exact GOV paths, RED/GREEN, actual exits/warnings,
separate original P0-C/GOV scope evidence and compiler exception in the P0-C chat report.

## Active teamwork summary

Primary is sole writer. Human narrow approval above and the later user-photo revision in P0-C
remain separate authorities: AI revised its own fixture, GOV revised only its seven exact paths.
The final IMAGE MD image/context/manifest remain unchanged during this closure phase.

Pre-policy architecture/docs suite131/131 PASS outside sandbox. New filesystem cases initially
2/6 PASS and4 behavioral RED; lifecycle0/4 RED for exact DONE refusal. Final FS01-FS08 PASS,
LC01-LC02 LF/CRLF4/4 PASS and full governance297/297 PASS, zero skips. A new negative assertion
was corrected to accept either parse or lifecycle rejection of the counterpart's path when
metadata is invalid; it still requires rejecting the unchanged counterpart's DONE record.
Independent reviews A lifecycle, B package/guard and C architecture/scope APPROVED. Review
found query/fragment, file-URL and percent-escaped direct-import bypasses; targeted Node URL
normalization and FS07-FS08 close them without changing other resolver rules. This detective
guard is not a runtime security sandbox; computed/runtime indirection remains review territory.

Full first attempt275/295 (20 failures): two new over-specific diagnostic assertions plus18
environment errors from Windows short TEMP alias TUANNG~1. Fixed assertions preserve the
negative oracle; unmodified contracts/route probes pass with canonical long TEMP/TMP. Final
full297/297 PASS. Earlier sandbox Git-config denial is setup-unavailable, never behavioral RED.
Root compile exit2 is the exact three missing-Swagger diagnostics recorded in P0-C; focused
strict compile exit0 is approved only for this P0-C/GOV closure. Contracts validate/check,
ai:check, boundaries, lint (11 pre-existing warnings), docs (74files/budget32/excess42), both
task metadata and diff checks PASS. No dependency, business behavior or frozen contract change.

Initial original GOV baseline three-path PASS is historical; its disposable payload was lost
on executor reset, so no fresh original replay is asserted. Photo revision uses the separately
captured immutable host-TEMP inventory (AI6paths PASS before later mixed deltas). A bound
layered audit attributes AI7/GOV3 later deltas without weakening either task's hard protections;
the mixed single-task CLI comparison fails as expected. Whole delivery15paths is covered by
the two tasks; seven unrelated immutable P0-B files retain their original raw hashes. Closure
metadata/current-state/pins are checked against scope/GOV-P0-C-VERIFY-CLOSE-01/closure-phase-20261027.json,
captured before these final document changes, not a replacement original baseline.

TASK: GOV-P0-C-VERIFY-CLOSE-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE.
FILES CHANGED: exactly seven frontmatter paths, shared P0-C task/current-state included.
ALLOWED PATH VIOLATIONS: NONE in attributed scopes. PROTECTED PATH MODIFICATIONS: NONE
under GOV authority. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.
CURRENT-STATE UPDATED: YES. BLOCKERS: NONE for approved closure. FOLLOW-UP: separate P0-D
authority; production image rights, backend export and GPU readiness remain outside scope.
