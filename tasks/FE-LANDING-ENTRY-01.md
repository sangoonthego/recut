---
task_id: FE-LANDING-ENTRY-01
task_type: FE
owner: FE
feature: Magnific default public entry
status: PARTIAL
allowed_paths:
  - src/app/router/AppRouter.tsx
  - tests/frontend/app-routing.test.tsx
  - tasks/FE-LANDING-ENTRY-01.md
  - docs/report/current-state.md
protected_paths:
  - server/**
  - ai/**
  - database/**
  - contracts/**
  - src/infrastructure/auth/**
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - .agents/skills/frontend/SKILL.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/report/current-state.md
  - contracts/README.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective
Explicit human authorization, 2026-11-15: hide screenshot 1 on entry and immediately show screenshot 2, the existing Magnific page. Render that page at `/`, retaining `/magnific`.

## Context
This supersedes the earlier root-page presentation only. FE-LANDING-LANGUAGE-01 excludes routing and is not expanded. No API or frozen contract change.

## Audit Before Change
Initial dirty paths: docs/report/current-state.md, src/components/magnific/MagnificNav.tsx, src/features/landing-language/ui/LandingLanguageSwitcher.tsx, tasks/FE-LANDING-LANGUAGE-01.md. Reviewed prior compact-language changes; preserve all. Capture immutable OS-temp scope/content baseline before source edits. Router is FE app composition; existing Magnific page remains in its legacy placement.

## Scope
Replace the root page component and remove its unused import. Update affected actual-router tests to assert Magnific entry and its existing sign-in link.

## Out of Scope
No redesign, language default change, auth policy, API, store, dependency, Backend/AI/DB, deployment or deletion of legacy landing components.

## Allowed Paths
Exact frontmatter paths only.

## Protected Paths
Frontmatter protections apply; preserve all unrelated work.

## Implementation Requirements
Use the same MagnificLandingPage at both routes. Preserve URL `/`, locale persistence and sign-in behavior. No old landing flash.

## Stop Conditions
Follow task execution policy; stop on unauthorized security, cross-owner, contract or destructive changes.

## Validation Commands
Focused router/localization Vitest, focused ESLint, typecheck, build, boundaries, contracts drift, docs, task metadata/baseline scope and diff checks. Browser check desktop/mobile public entry and sign-in when available.

## Acceptance Criteria
Opening `/` immediately renders the existing Magnific hero, not the old ReCut hero. `/magnific` stays available. Existing sign-in entry works and affected checks pass; disclose inherited gates.

## Final Report Format
Use tasks/README.md standard fields. Current orchestrator owns the single summary below.

## Active teamwork summary

Owner: current orchestrator. TASK FE-LANDING-ENTRY-01; TYPE FE; STATUS PARTIAL because the inherited repository docs gate remains red. Requested runtime behavior is VERIFIED: root and `/magnific` mount the same existing page, no redirect and no old root component import. Initial focused test run reproduced the old root hero (1 failed/1 passed); final router/localization run exits0 with58 PASS/2 existing TODO. Both TypeScript checks, focused ESLint, Vite production build, boundaries, contract drift and metadata exit0. Build warns about >500kB chunks; existing tests emit Dialog description/chart-size warnings. Chrome375/1440 root screenshots inspected, no horizontal overflow, alias and `/auth` link PASS exit0. Headless bundled browser was absent; installed Chrome supplied browser evidence without installation. Sandbox TEMP/test setup failed; unrestricted local reruns supplied evidence.

FILES CHANGED: src/app/router/AppRouter.tsx, tests/frontend/app-routing.test.tsx, tasks/FE-LANDING-ENTRY-01.md (new), docs/report/current-state.md (already dirty; prior content preserved). Pre-existing unrelated dirty paths preserved: src/components/magnific/MagnificNav.tsx, src/features/landing-language/ui/LandingLanguageSwitcher.tsx, tasks/FE-LANDING-LANGUAGE-01.md. Baseline snapshot scope/FE-LANDING-ENTRY-01/baseline.json captured outside repo after test edits and before router edits; baseline-bound source scope passes, while complete test delta was reviewed against HEAD. This timing limitation is disclosed rather than claiming test changes were pre-existing. Source diff reviewed for entry routes, fallback routes, login links and unused import removal.

ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. Browser script/screenshots are external OS/session evidence. No Backend/DB/live-provider checks needed or run. BLOCKERS: inherited docs errors in landing-language README and GROQ/TOOL task governance; no authority to repair those here. FOLLOW-UP TASKS: separate inherited documentation/lifecycle cleanup only. CURRENT-STATE UPDATED: YES, qualified root-entry facts and gates. Final scope/diff results recorded in chat.
