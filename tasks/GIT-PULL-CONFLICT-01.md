---
task_id: GIT-PULL-CONFLICT-01
task_type: INTEGRATION
owner: SHARED
feature: Reconcile pulled develop with preserved local work
status: PARTIAL
allowed_paths:
  - tasks/GIT-PULL-CONFLICT-01.md
  - docs/report/current-state.md
  - package-lock.json
  - package.json
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
  - src/pages/HomePage.tsx
  - server/src/app/composition/backend.ts
protected_paths:
  - contracts/**
  - database/**
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-mvp-v1.2.json
supporting_changes:
  - path: tests/backend-swagger.test.ts
    necessity: SWG-002 retains pre-project-list totals of 26 operations and five freeze-time contract-only labels; the approved successor adds one of each.
    intent_preserved: Assert exact listProjects operation and PROJECT-LIST-CONTRACT-01 delivery identity; frozen manifest compatibility explicitly defines the label as freeze-time status, not runtime evidence. Retain all schema, source-byte and per-label checks.
    validation: Rerun SWG-002 and offline Backend; failures were 27 versus 26 operations, then six versus five frozen labels. No frozen source edit.
  - path: tests/e2e/qwen-live-server.ts
    necessity: Pre-integration typecheck found parseEnv's object return type incompatible with existing indexed environment reads.
    intent_preserved: Type annotations only; no runtime, provider or environment behavior changes.
    validation: Rerun typecheck and offline Qwen harness tests; never execute live mode.
  - path: tests/frontend/app-routing.test.tsx
    necessity: Five pre-integration router tests retained the obsolete no-request assumption for the approved real project library.
    intent_preserved: Assert the exact public read-only project-list request and retain no-request assertions on other routes.
    validation: Rerun router and full frontend tests against the existing project-list implementation.
---

## Objective

The user's 2026-10-27 request explicitly authorizes reviewing and merging the three conflicted files after pulling origin/develop, using the supplied Script-branch description as context. Preserve both the already published Control Script/Auth implementation and the prior local Qwen/FE work. No push or release is requested.

## Context

### Explicit human revision — 2026-11-06

Necessary integration lint repair: src/pages/HomePage.tsx is an exact expected path solely to remove unused LinkIcon/Upload imports and unused inputValue/setInputValue state left by the original local revision. This does not change rendered behavior. Source paths cannot use the neutral-support checker exemption; the exact primary path is recorded instead. Verify lint, build and existing Home route tests.

The user has finished the demo and explicitly requests evaluation, safe pull/integration and push of the current local demo work. This supersedes the historical no-push restriction for this run only. Integrate origin/develop into canonical develop, preserve all 156 pre-existing modified/untracked paths and existing stashes, reconcile additive dependencies and contract tooling, validate, commit and push normally without force. The original task authority and historical evidence below remain preserved. No new product behavior, contract semantics, migrations, auth policy, live-provider request, shared-dev mutation, deployment, worktree or source copy is authorized. Pre-existing approved project-list generated/contract changes may be committed unchanged; this integration cannot edit their frozen content. Exact integration paths are this task, current-state, package.json, package-lock.json, scripts/contracts.mjs and tests/governance/control-script-contract.test.mjs; backend composition remains an existing allowed path but needs no new edit unless integration requires it. All other paths are pre-existing delivery content, not integration implementation. Acceptance: recoverable original local files/stashes, no unresolved index/markers, consistent manifest/lock, applicable static/offline/demo regression gates with limitations disclosed, upstream ancestry retained and normal push verified against GitHub.

This is a local reconciliation of previously approved work, not a new feature. Script wire v1.2 and the auth contract remain frozen. The supplied description of feat/control-script-be (a57faad) is context to verify against the actual Git stages.

## Audit Before Change

The canonical develop HEAD and origin/develop are 17802f8. Applying preserved stash 55b64b9 left exactly three unmerged paths: the current-state report, package-lock.json and backend composition. The stash is retained. Original conflict-file SHA-256 hashes and Git stage blobs were captured in chat before edits. All other staged and untracked paths are pre-existing local work from the stash and must remain untouched.

## Scope

Resolve only the three unmerged files. Merge report facts without claiming historical tests are fresh. Keep Script upstream gates, fake/Gemini selection and worker alongside the already approved opt-in Qwen Angle selection. Reconcile the lockfile against the already merged package.json without adding a new dependency or selecting a new major stack.

## Out of Scope

No frozen contract, DB schema/migration, auth policy, provider activation, unrelated source, external service, or push change.

## Allowed Paths

Only the four exact paths in frontmatter are task-local edits. Other staged and untracked paths came from the preserved pre-pull local work.

## Protected Paths

The frozen contracts, database and local environment files are hard protected. This task does not edit them.

## Implementation Requirements

Use the actual Git stage blobs as source. Preserve both Script and Qwen Angle composition. Keep the current upstream lock versions wherever they satisfy the merged manifest and add only the existing locator dependency closure. Remove committed and newly created conflict markers from current-state without erasing Auth or Script evidence.

## Stop Conditions

Stop for a genuine change to frozen wire/DB/security semantics or if dependency resolution requires an unapproved package decision.

## Validation Commands

Check task metadata, merge markers and Git unmerged index; package-lock consistency and npm lock validation without scripts; focused and full offline tests where available; typecheck, contract drift, boundaries, docs and diff check. Do not run shared-dev mutation tests or live provider calls.

## Acceptance Criteria

Git has no unmerged paths, the lockfile parses and matches direct dependencies, Script and Angle composition tests and relevant static checks pass, and prior unrelated local work/stash remains recoverable. Report unavailable gates honestly.

## Final Report Format

Report all standard fields from tasks/README.md, including pre-existing dirty paths and exact gate results.

## Active teamwork summary

Local reconciliation completed at origin/develop 17802f8. Exactly three conflict files were hand-resolved; the index has no unmerged entries and was returned to the pre-pull unstaged state. All 61 paths from preserved stash 55b64b9 remain present in the working tree; the stash was not dropped. Backend composition retains Script's three workers, upstream activity gates, fake/Gemini selection and timeout, while using the existing opt-in Qwen Angle factory. The report combines Script, Auth and local Qwen/FE facts without promoting historical tests to fresh proof. The lockfile retains upstream package versions, adds the existing locator and missing optional package entries, and matches package.json's direct specs; no package.json edit was made by this task.

Fresh local checks: focused offline Backend/Script/Angle 118/118, Qwen AI 3/3, Swagger/Qwen Product 9/9, frontend 298 PASS/8 TODO, typecheck, production build, AI smoke, contracts validate/check, boundaries, lint (0 errors/10 warnings), task metadata and task-local diff check PASS. The owned PostgreSQL Script suite was attempted but setup failed because no container runtime was available; its cancelled cases are not PASS. `npm ci --dry-run` no longer reports lock/manifest EUSAGE, but exits ENOTCACHED/ENOTFOUND because registry metadata is unavailable, so a clean install is unverified. `docs:check` fails on pre-existing landing-language README/task links and lifecycle metadata; whole-tree task scope fails on 58 preserved non-task dirty paths, with no scope PASS claimed. Global diff check reports three pre-existing whitespace lines outside task paths. No shared-dev DB mutation, live AI call, contract edit or push.


2026-11-06 integration verification (explicit human revision above): original HEAD17802f8; fetched/fast-forwarded canonical develop to26a640e and applied retained safety stash2b73eddb7a2ad58fb4115d7384692e6513e7bbb7. Only current-state conflicted in actual Git application; preserved both sides. All156 original paths remain; normalized comparison found no unexpected content change. Three original stashes remain. Dependency merge/install preserves every saved-demo package version, includes remote Sharp and local source locator, and root manifest/lock specs match. Exact integration edits: this task, docs/report/current-state.md, package.json, package-lock.json, scripts/contracts.mjs, tests/governance/control-script-contract.test.mjs. Exact support/cleanup: tests/e2e/qwen-live-server.ts, tests/frontend/app-routing.test.tsx, tests/backend-swagger.test.ts, src/pages/HomePage.tsx. The other delivery content is original local work, including unchanged approved project-list frozen/generated sources. No new migration, auth/security, contract semantics or environment file edit.

Fresh gates: Backend offline235/235, frontend331PASS/8existing TODO, AI offline296/296, typecheck, build, contracts validate/check, boundaries, AI simulation smoke, integration diff check, metadata and independent review PASS, exit0. Lint exit0 with11existing warnings; build retains its large-chunk warning. npm install --ignore-scripts and npm ci --dry-run --ignore-scripts exit0 with existing nested-Vite/@types/node peer warnings; offline npm attempts first failed ENOTCACHED. AI full suite initially failed five mock endpoint guards because of inherited OPENAI_BASE_URL and a sandbox junction permission; unrestricted offline rerun with only that process variable unset passed296/296, no live calls. Initial root suite had sandbox loopback/rename denials; unrestricted run identified stale Swagger counts, repaired against project-list-v1 compatibility; final Docker-independent suite235/235PASS. Full root/PostgreSQL and owned browser gates remain unavailable because Docker is off, not PASS. Governance/docs remain exit1 on pre-existing invalid GROQ task owner, landing-language/locator lifecycle, stale dependencies and links. An initial integration metadata support classification for Home was corrected to an exact expected path, without weakening the checker. Global diff check retains three pre-existing whitespace lines in src/components/magnific/MagnificHero.tsx, src/components/magnific/MagnificNav.tsx and src/layout/Sidebar.tsx; integration-only diff passes. No whole-tree single-task scope PASS is claimed for this mixed original delivery; preserved-stash inventory and exact integration path review passed.

STATUS: PARTIAL for remaining historical governance/environment gates; Git delivery is authorized and publication verification is reported in chat after commit. ALLOWED PATH VIOLATIONS: NONE in integration inventory. PROTECTED PATH MODIFICATIONS: NONE by integration; preserved pre-existing approved contract work is delivered unchanged. CONTRACT MODIFICATIONS: NONE beyond preserved approved project-list work and fetched upstream additions. OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES, phase/gates/next step replaced in place. FOLLOW-UP: separate governance/docs lifecycle review and isolated DB/browser verification when Docker is running.
