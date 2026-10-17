---
task_id: AUTH-REMEDIATION-PLAN-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: independent A0 acceptance remediation planning
status: PARTIAL
allowed_paths:
  - tasks/AUTH-REMEDIATION-PLAN-01.md
  - docs/implementation/auth-remediation-plan.md
  - docs/quality/auth-remediation-test-contract.md
  - docs/implementation/auth-be-plan.md
  - docs/index.md
  - docs/report/current-state.md
protected_paths:
  - server/**
  - src/**
  - ai/**
  - tests/**
  - contracts/**
  - database/**
  - scripts/**
  - .agents/**
  - .env*
  - package.json
  - package-lock.json
  - tasks/AUTH-CONTRACT-01.md
  - tasks/AUTH-BE-01.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - server/README.md
  - tasks/AUTH-CONTRACT-01.md
  - tasks/AUTH-BE-01.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
---

## Objective

Turn the independent A0 audit into owner-scoped remediation packages with complete candidate
test cases, baseline and final evidence gates. Reconcile stale current-state claims.

## Context

The user's 2026-10-10 request explicitly asks for a concrete plan so agents repair the right
behavior with sufficient tests. The prior AUTH-CONTRACT-01 and AUTH-BE-01 reports are historical
and remain unchanged. Read-only independent audit evidence is under
`.agent-runs/auth-independent-audit-20261010/`.

## Audit Before Change

The checkout has extensive pre-existing dirty/untracked work. The independent audit reran
auth 10/10, Node 68/68, governance 105/105 and isolated PostgreSQL 36/36, while reproducing
missing-exp acceptance, successor validation escape and unknown-kid JWKS refetch. Current
docs:check and whole-worktree task:check remain red. Capture a new content baseline before edits.

## Scope

Write a detailed multi-owner remediation plan and candidate Test Contract; register them, link
the existing BE plan, and replace unsupported VERIFIED claims in current-state with empirical
partial acceptance. No original task report or executable source is rewritten.

## Out of Scope

Contract/BE/GOV implementation, auth policy changes, fixture edits, provider deployment,
shared database writes, secrets, commit and push.

## Allowed Paths

Only the six paths listed in frontmatter. Future proposed task paths do not grant mutation
authority. Historical task reports remain protected.

## Protected Paths

The listed paths are HARD_PROTECTED for this planning task. Agents may inspect them.

## Implementation Requirements

For each finding, name authority/owner, exact expected behavior, candidate files, pre-code
baseline, required negative/positive tests and a verifiable DONE gate. Distinguish passing
suite counts from semantic coverage. Do not retroactively invent missing baseline evidence.

## Test Contract

N/A for documentation-only work. The candidate matrix is not an automated oracle until
future approved tasks pin source revisions, write tests and record their own baseline.

## Stop Conditions

No new auth/security/contract meaning may be frozen through this plan. Unresolved numeric TTL
or environment decisions remain review inputs for a CONTRACT task.

## Validation Commands

    npm.cmd run docs:check
    npm.cmd run task:check -- --task AUTH-REMEDIATION-PLAN-01 --validate
    npm.cmd run task:check -- --task AUTH-REMEDIATION-PLAN-01 --baseline .agent-runs/auth-remediation-plan-01/scope-baseline.json
    git diff --check

## Acceptance Criteria

CONTRACT, BE and GOV follow-ups have independent scopes, meaningful case-to-test mapping,
clear sequencing and closure criteria. The living state says implementation exists but
independent acceptance is partial. Planning-only edits preserve the dirty baseline.

## Final Report Format

Use the standard task report fields with exact changed paths, actual validation outcomes,
scope comparison mode/limits and current-state update status.

## Execution Report — 2026-10-10

- TASK: AUTH-REMEDIATION-PLAN-01; TYPE: GOVERNANCE_POLICY; STATUS: PARTIAL because the existing
  repo-wide documentation gate is red. The requested plan and candidate testcase matrix are complete.
- SUMMARY: Added owner-separated CONTRACT guard, public contract activation, BE runtime, GOV links
  and independent closure sequence. Candidate cases AUTH-CG-001..010, AUTH-CA-001..004,
  AUTH-BE-02-TC-001..014 and AUTH-GV-001..004 specify fixtures, expected behavior, level and gate.
  Updated the living A0 snapshot from unsupported VERIFIED to IMPLEMENTED / independent acceptance
  PARTIAL while retaining original task report statuses as historical evidence.
- FILES CHANGED (task-local): tasks/AUTH-REMEDIATION-PLAN-01.md;
  docs/implementation/auth-remediation-plan.md; docs/quality/auth-remediation-test-contract.md;
  docs/implementation/auth-be-plan.md; docs/index.md; docs/report/current-state.md.
- ALLOWED PATH VIOLATIONS: NONE in reviewed local baseline mode. PROTECTED PATH MODIFICATIONS:
  NONE task-local. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE task-local.
- VALIDATION: task metadata PASS; reviewed baseline scope PASS; task-local tracked diff check PASS.
  `npm.cmd run docs:check` FAILS on exactly 24 pre-existing copied-skill link destinations under
  `.agents/teamwork/tester_auth_1/skills/` and `tester_verify_auth_1/skills/`; none point to this
  task's new files. Repo-wide `git diff --check` is red on pre-existing teamwork handoff whitespace.
  Planning-only candidate runtime/contract tests NOT_WRITTEN/NOT_RUN; prior independent audit logs
  are source-bound inputs, not rerun by this docs task.
- SCOPE MODE/LIMITS: `.agent-runs/auth-remediation-plan-01/scope-baseline.json` captured HEAD,
  task/ownership authority and all previous dirty content before this task's edits. The comparison
  proves exact local path/content deltas only, not semantics, ignored files, external effects or
  the chronology/scope of historical AUTH-CONTRACT-01/AUTH-BE-01.
- BLOCKERS: GOV-owned copied-skill link repair is required for full docs gate; no security/product
  decision blocks this planning content. FOLLOW-UP TASKS: scoped AUTH-GOV-LINK-02 for docs gate,
  AUTH-CONTRACT-GUARD-02 then AUTH-CONTRACT-ACTIVATE-03 for contract authority, AUTH-BE-02 for
  testcase-first behavior and AUTH-AUDIT-CLOSURE-02 for independent final acceptance.
- CURRENT-STATE UPDATED: YES, only the verified audit reality and next step; no auth/runtime
  DONE or whole-A0 integration claim added. No commit/push performed.


<a id="independent-audit-20261010"></a>
## Historical independent audit — 2026-10-10

This source-bound snapshot predates the completed C2/backend remediation. Its PARTIAL verdict and findings describe that earlier tree, not current Auth behavior. The original local report is embedded here so a fresh clone retains the cited evidence.

```text
AUTH A0 independent audit — 2026-10-10, branch feat/backend-foundation-p0
Read-only audit. Source, contracts, tests, task reports and current-state were not edited.

Claimed suites independently rerun:
- contracts:validate PASS; contracts:check PASS; boundaries:check PASS; typecheck PASS.
- lint exit 0 with 10 Fast Refresh warnings, not zero warnings.
- tests/auth.test.ts 10/10 PASS; npm test 68/68 PASS; test:governance 105/105 PASS.
- npm db:test 36/36 PASS on owned Testcontainers URIs; no shared Neon mutation.
- docs:check FAIL after removing the audit's copied contract fixture: broken links in
  untracked .agents/teamwork/tester_auth_1/skills and tester_verify_auth_1/skills files.
- git diff --check FAIL on pre-existing whitespace in .agents/teamwork/handoff.md.
- task:check --validate PASS for AUTH-CONTRACT-01 and AUTH-BE-01 (metadata only).
  Full default task:check FAIL for both against mixed dirty HEAD/worktree; no reviewed
  auth-contract/auth-be scope baselines were found under .agent-runs.

Isolated proof on COPIED contract files and a local-only loopback JWKS fixture:
{"directAcceptedWrongSha":true,"directRejectedWrongTask":true,"cliAcceptedWrongTask":true,"cliExit":0,"noExpiryAccepted":true,"noExpiryKind":"verified","unknownKidFetches":5,"fixtureOnly":true}
The copied contract fixture was removed after the probe. The original manifests and
runtime source were not changed.
The active public OpenAPI security description remains local-dev-only, whereas the
successor manifest describes dual-mode Supabase/dev; their semantic digests differ.

Findings:
1. scripts/contracts.mjs catches ordinary successor validation Errors without code and
   does not compare predecessor.sha256 or successor.securitySpecification to active public
   security. A forged successor can pass CLI validate/check.
2. SupabaseJwtVerifier permits a correctly signed JWT with no exp. This violates the
   selected bounded post-logout access window; auth tests only cover expired exp values.
3. main.ts defaults missing/unknown AUTH_MODE into dev via cast/else, contrary to the
   frozen required enum and the reported fail-closed mode semantics.
4. SupabaseJwtVerifier sets cooldownDuration=0. Five distinct unknown-kid tokens triggered
   five outbound JWKS HTTP fetches after warm-up; no anti-amplification gate/test exists.
5. Case labels 005/010 use repository calls, and 009 uses direct verifier calls, while the
   task report calls them HTTP evidence. The database provisioning method has no explicit
   transaction wrapper, although the insert statement itself is atomic.
6. Earlier red baseline primarily tested missing module/method existence; file timestamps
   alone do not prove each business assertion was sensitive before runtime changes.

Verdict: IMPLEMENTED / INDEPENDENT ACCEPTANCE PARTIAL. Passing suites do not cover the
above negative paths. Recommend scoped CONTRACT and BE remediation with pre-change tests,
then revalidate all required gates and repair GOV-owned copied documentation links.
```

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
