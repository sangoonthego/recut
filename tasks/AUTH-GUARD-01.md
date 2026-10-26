---
task_id: AUTH-GUARD-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: narrow-browser-supabase-auth-import-boundary
status: DONE
allowed_paths:
  - scripts/check-boundaries.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - tasks/AUTH-GUARD-01.md
protected_paths:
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
  - scripts/check-docs.mjs
  - scripts/check-task-scope.mjs
  - scripts/contracts.mjs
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
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - contracts/README.md
  - contracts/frozen/auth-contract-v2.json
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
---

# AUTH-GUARD-01

## Objective

Implement the smallest Auth-only browser SDK import exception without implementing authentication.
Explicit human authority: attachment 216b035b-49a4-4dd9-bdc3-24298e7e42f4, 2026-10-22.
The three allowed paths and protected source/document/contract boundaries come from that request.

## Context

Baseline develop at c37d600dc5a13d58caf2848bb63be9f8952f9669 is clean, with no merge in progress.
Auth v2 is FROZEN under AUTH-CONTRACT-REPAIR-04 at this revision. Existing Supabase JS 2.58.0
exports AuthClient and Auth types from its root; no dependency installation is needed.
The current checker blocks all FE Supabase dependencies and already visits static imports,
re-exports, literal dynamic imports, require, import-equals and import-type expressions.

## Audit Before Change

Read the complete checker and architecture-boundary tests, ownership/execution rules, relevant
Auth engineering/frozen contract and current-state. Capture original tracked hashes, clean Git
state and pre-change boundary tests. Review installed SDK exports and actual import usage.
No source tree, client, provider request, environment change or Git mutation is authorized.

## Scope

One exact owner: src/infrastructure/auth/supabase-auth.ts. Only static named imports from
@supabase/supabase-js: AuthClient plus type-only AuthUser, AuthSession, AuthChangeEvent,
Subscription, Provider and AuthError. Aliasing is permitted; raw SDK re-exports are not.
Reject full data clients, database/storage/functions/realtime/admin exports, other packages,
subpaths, namespaces/default/side-effect imports, dynamic imports, require and import-equals.
Retain existing core/feature/secret rules; detect provider aliases resolved into Supabase packages.
Add direct Auth admin-access and known privileged-credential checks with negative fixtures.
Callers may import the exact provider-neutral adapter facade; pure models still cannot import it.

## Out of Scope

No real adapter/client or FE Auth workflow, provider configuration, backend/AI changes, contract
or DB changes, dependency edits, canonical documentation changes, E2E, commit or push.

## Allowed Paths

Only the three exact metadata paths. No supporting path expansion is requested.

## Protected Paths

All source, contracts, database, canonical docs, secrets and unrelated governance remain read-only.
In particular current-state cannot be updated under this explicit task scope.

## Implementation Requirements

Reuse the TypeScript AST/resolver. Exempt only the Supabase predicate, never other FE or pure-layer
guards. AuthClient has no public resource database/storage client surface; its admin API remains
forbidden. Keep Auth SDK types inside the adapter. Diagnostics must not print credential values.
Static imports/member checks do not prove runtime capability safety: computed access, dataflow,
inferred exports, actual public-key provenance and bundle contents still require AUTH-FE-01 review.

## Stop Conditions

Stop for any required edit outside the three allowed files, new auth/contract policy, dependency
installation, privileged credential exposure, destructive Git/data operations or runtime integration.
Do not weaken lifecycle/docs/scope checks to manufacture task closure.

## Validation Commands

node --test tests/governance/architecture-boundaries.test.mjs
node scripts/check-boundaries.mjs
node scripts/contracts.mjs validate
node scripts/contracts.mjs check
node scripts/check-task-scope.mjs --task AUTH-GUARD-01 --validate
node scripts/check-task-scope.mjs --task AUTH-GUARD-01 --base c37d600dc5a13d58caf2848bb63be9f8952f9669
node scripts/check-docs.mjs
git diff --check
git status --short

Full governance if safe; no DB/runtime/E2E execution. Compare protected tracked hashes and perform
a second-pass diff/security review. Original snapshot remains immutable outside the repository.

## Acceptance Criteria

Exact adapter Auth imports pass; unauthorized locations, exports, syntax, subpaths, privileged
clients and credentials fail. Existing legitimate imports/core boundaries retain their tests.
All required checks pass, only allowed paths change, protected hashes remain unchanged, no
frontend runtime is added, and static-analysis limitations are reported honestly.

## Final Report Format

Standard task fields plus AUTH_GUARD_STATUS, SUPABASE_AUTH_ADAPTER_ALLOWED,
UNAUTHORIZED_IMPORTS_BLOCKED, DATABASE_STORAGE_RESTRICTIONS_PRESERVED, CONTRACT_CHANGED,
BACKEND_CHANGED, FRONTEND_RUNTIME_CHANGED, UNRELATED_WORK_PRESERVED and NEXT_TASK=AUTH-FE-01.
Do not start that follow-up. Report any separate documentation lifecycle gate without bypassing it.

## Active teamwork summary

One agent owns this task. Checker implementation and scoped security review are complete; 106/106
boundary cases pass. The separate GOV-AUTH-GUARD-CLOSE-01 reviewed closure resolves the stale
LF/CRLF lifecycle cases and exact DONE recognition. Full governance 213/213 and contract gates
pass. No AUTH-FE-01 work has started.

## Execution evidence — 2026-10-22

- Baseline: clean develop at c37d600dc5a13d58caf2848bb63be9f8952f9669; 564 tracked file hashes
  captured before edits. Pre-existing boundary suite 44/44 PASS. New initial matrix RED84/100
  before checker implementation, then GREEN100/100. Second-pass re-export/admin probes RED4,
  then GREEN105/105. Final facade-consumer probe RED before the exact local-facade classification
  correction; final boundary suite 106/106 PASS, zero skips/TODOs, exit0.
- Exact SDK owner/entry point/named exports are enforced. Features, pages, hooks, unrelated
  infrastructure, full data clients, privileged exports, subpaths, require/dynamic imports and
  raw binding re-exports have negative fixtures. Public configuration and local session-storage
  interfaces remain possible. This does not authorize a persistence policy or implement one.
- Second-pass security review found and repaired direct re-export casts/variable/type aliases,
  quoted admin destructuring and the original substring rule blocking neutral facade callers.
  Existing layer/cycle/provider/secret rules remain; no blanket SDK or directory exemption.
- Required checks: boundary CLI, scoped boundary tests, contracts validate/check, diff check and
  metadata/Git-base scope PASS, exit0. JS syntax and focused ESLint PASS, exit0.
- Full governance sandbox run failed because OS-temp Git fixtures could not write .git/config.
  Unrestricted parallel and serial reruns both reached 212 cases, 210 PASS/2 FAIL, zero skips.
  The two failures are LF/CRLF variants of "only exact reviewed FE/GOV DONE records retain closure"
  in tests/governance/docs-layout.test.mjs: their negative fixture still expects rejection of
  BE-ARCH-SCAFFOLD-01, already admitted by scripts/check-docs.mjs reviewedDoneTasks at HEAD.
  Both files are unchanged from the original baseline. No expectation was weakened or skipped.
  These full runs preceded the final facade-only regression addition; final affected tests are
  the 106-case boundary run. No fresh full-suite PASS is claimed.
- docs:check PASS for open/blocked task metadata, exit0, with 55 Markdown/23 temporary excess
  over the unchanged budget32. This does not grant DONE lifecycle recognition: that checker
  requires an exact separately reviewed completion record for new task IDs.
- Scope snapshot creation reported success at logical OS-temp name
  scope/AUTH-GUARD-01/20261022-before-implementation.json; subsequent baseline lookup failed
  with ENOENT because tool sandboxes use different TEMP roots. No replacement was fabricated.
  Validation uses the original reviewed clean Git base and pre-edit tracked hashes instead.
- Files changed: scripts/check-boundaries.mjs, tests/governance/architecture-boundaries.test.mjs,
  tasks/AUTH-GUARD-01.md only. No supporting edits. Protected path, contract, backend, database,
  frontend runtime, dependency and unrelated-work modifications: NONE.
- Current-state updated: NO; docs are explicitly protected. No DB/E2E/provider/production/Git
  mutation commands were run. Static access/dataflow, inferred SDK exposure, privileged key
  provenance and bundle contents remain runtime/security review obligations for AUTH-FE-01.

## Historical blocked decision — resolved by reviewed GOV closure

- BLOCKER TYPE: Out-of-scope governance regression and administrative lifecycle closure.
- WHY IT IS HARD STOP: The human permits only three files. Repairing the unchanged failing
  documentation tests and exact DONE recognition requires other governance paths.
- EXACT DECISION REQUIRED: Authorize a separate GOV-AUTH-GUARD-CLOSE-01 with exact scope for
  tests/governance/docs-layout.test.mjs, scripts/check-docs.mjs and the reviewed task records.
  Preserve unknown/lookalike task rejection; no blanket lifecycle exemption.
- OPTION A: Review and repair the stale negative fixtures and record exact AUTH-GUARD-01 closure.
- OPTION B: Retain BLOCKED status and these fully reviewable guard changes without starting FE.
- IMPACT OF EACH: A enables honest broader governance/DONE acceptance; B preserves the current
  restricted scope and does not claim the red gates passed.
- SAFE WORK COMPLETED BEFORE STOP: Scoped checker, 62 additional boundary cases, second-pass
  review, required contract/boundary/scope checks and protected-hash comparison.
- FILES UNCHANGED DUE TO BLOCKER: scripts/check-docs.mjs and tests/governance/docs-layout.test.mjs.
- NEXT_TASK: AUTH-FE-01 after the separate governance closure gate; no task activated here.

## Final closure evidence — 2026-10-22

Human FINAL CLOSURE approval for GOV-AUTH-GUARD-CLOSE-01 explicitly authorizes recognition of
this exact DONE ID in scripts/check-docs.mjs. The original Auth checker and its 106 tests are
byte-identical to the completed guard work; the separate GOV task owns the docs checker edit.
The two LF/CRLF stale fixtures were repaired under that GOV task, retaining unknown/lookalike
rejection. The new LF/CRLF lifecycle probe reports 32/32 PASS, covering both exact IDs plus
DRAFT, malformed metadata, missing dependency, duplicate summary, broken link and lookalikes.
Full governance after the checker change: 213/213 PASS, zero failures/skips, exit0. Focused
Auth boundary tests: 106/106 PASS, exit0. Boundary CLI, contracts validate/check, docs,
metadata, reviewed-original-inventory scope and diff checks all PASS, exit0. The final
governance rerun after task-record updates is reported at final delivery.

TASK = AUTH-GUARD-01; TYPE = GOVERNANCE_POLICY; STATUS = DONE.
SUMMARY = Exact Supabase Auth adapter import guard verified and administratively closed.
FILES CHANGED BY AUTH-GUARD-01 = scripts/check-boundaries.mjs,
tests/governance/architecture-boundaries.test.mjs and this task record; the final closure
revision changes only this task record under GOV-AUTH-GUARD-CLOSE-01 authority.
ALLOWED PATH VIOLATIONS = NONE; PROTECTED PATH MODIFICATIONS = NONE.
CONTRACT MODIFICATIONS = NONE; OUT-OF-SCOPE CHANGES = NONE.
BLOCKERS = NONE for this guard; live browser Auth remains separate AUTH-FE-01 scope.
FOLLOW-UP TASKS = AUTH-FE-01, not started.
CURRENT-STATE UPDATED = NO, canonical docs are outside the explicit GOV closure paths.
SUPABASE_AUTH_ADAPTER_ALLOWED = YES; UNAUTHORIZED_IMPORTS_BLOCKED = YES;
DATABASE_STORAGE_RESTRICTIONS_PRESERVED = YES; CONTRACT_CHANGED = NO;
BACKEND_CHANGED = NO; FRONTEND_RUNTIME_CHANGED = NO; UNRELATED_WORK_PRESERVED = YES;
NEXT_TASK = AUTH-FE-01. Static-analysis limits and original run chronology above remain valid.
