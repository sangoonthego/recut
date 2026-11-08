---
task_id: FE-LANDING-LANGUAGE-01
task_type: FE
owner: FE
feature: Existing Magnific landing English-Vietnamese localization
status: DONE
allowed_paths:
  - "src/pages/magnific/MagnificLandingPage.tsx"
  - "src/components/magnific/**"
  - "src/features/landing-language/**"
  - "tests/frontend/landing-language.test.tsx"
  - "tasks/FE-LANDING-LANGUAGE-01.md"
  - "docs/report/current-state.md"
protected_paths:
  - "src/App.tsx"
  - "src/store/**"
  - "src/api/**"
  - "server/**"
  - "ai/**"
  - "database/**"
  - "contracts/**"
  - "package.json"
  - "package-lock.json"
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - src/AGENTS.md
  - src/README.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - docs/implementation/slices/README.md
  - docs/product/pipeline-contract.md
  - docs/engineering/design-system.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/reference-audit/00-page-map.md
  - docs/reference-audit/02-typography.md
  - docs/reference-audit/03-layout.md
  - docs/reference-audit/05-motion.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

Add English-Vietnamese selection to the existing /magnific landing, preserving its
approved composition, imagery, section order, branding and interaction state.

## Context

Authorized by the user's 2026-10-22 request to add English-Vietnamese with
ui-ux-pro-max, following the explicit rollback of the redesign and instruction to
follow existing project Markdown. This is localization only, not the cancelled
redesign. English remains the default to preserve current presentation; selection
is persistent and available in the header/mobile and footer.

## Audit Before Change

Initial working tree clean. App routes /magnific to MagnificLandingPage; root /
and /app remain separate. The mounted page composes Hero/Nav, OnePlaceShowcase and
its six scenes, Models, Workflow, ToolSelector, UseCases, Originals, Pricing and
Footer. Demo IDs, filter keys, tab IDs, URLs, prices and campaign facts are stable.
Capture immutable baseline before implementation. No backend or external service.

## Scope

Local React language context, curated English-to-Vietnamese display dictionary,
accessible neutral EN/VI selector, storage fallback, document language lifecycle,
all mounted landing copy including tab scenes, FAQ, labels, placeholders and alt.
Translate only presentation, retaining original identities and selection state.
Adjust widths/wrapping only as necessary for longer translated content.

## Out of Scope

No workspace/root-landing translation, redesign, logo removal, new providers,
dependencies, contracts, business behavior, backend or persistent business data.
Existing marketing claims and nonfunctional CTA behavior are not repaired here.

## Allowed Paths

Frontmatter paths. New feature owns translation model and React context/selector
with an intentional index.ts. Legacy components remain in place; no cosmetic moves.

## Protected Paths

Frontmatter protections win. Preserve global theme, demo/store, routing and APIs.

## Implementation Requirements

Use existing React/TypeScript, semantic neutral selected states, visible focus and
native language names. No DOM mutation translation, runtime translation API or
automatic content-generation calls. Cache only UI preference. Restore html lang
on unmount. Keep state keys in source language and translate at display edges.

## Stop Conditions

AUTO_RESOLVE local translation/layout/test issues. HARD_STOP only on new product,
security, contract, cross-owner or destructive authority decisions.

## Validation Commands

- npm.cmd run typecheck; npm.cmd run lint; npm.cmd run test:frontend; npm.cmd run build
- npm.cmd run boundaries:check; npm.cmd run docs:check; git diff --check
- node scripts/check-task-scope.mjs --task FE-LANDING-LANGUAGE-01 --validate
- Scope snapshot and content baseline comparison under .agent-runs/FE-LANDING-LANGUAGE-01.
- Browser at 375, 768, 1440 and 1920 widths, both languages; switch/reload, tab and FAQ
  continuity, accessibility names and no translation-induced clipping/overflow.

## Acceptance Criteria

Switch English/Vietnamese across the current landing without redesign or resetting
tabs/forms. Persist choice after reload; blocked storage does not break UI. Header
and footer selectors synchronize. Branding/model names/code examples stay original.
Applicable checks pass; record limitations honestly, update current-state and show preview.

## Final Report Format

Use tasks/README.md standard fields and exact paths. Baseline comparison is local
content evidence; it excludes ignored captures/build output and is not semantic proof.

## Run Evidence

Initial checkout was clean; the immutable scope snapshot contains only this newly
authorized task specification. The cancelled redesign is not restored.

AUTO_RESOLVE: initial context overload mismatch repaired without weakening types.
The showcase pill indicator now remeasures on language change; stable tab IDs and
state persist. Explicit localized tab accessible names avoid concatenated labels.
The full-page integration suite uses a local 20-second test budget and one worker
to avoid the sandbox's CPU contention; assertions remain intact. Final frontend
run passed 45/45 (8 new locale tests plus 37 existing tests).

AUTO_RESOLVE: the added selector overlapped the logo on 375px and long Vietnamese
nav labels overlapped search at 1024px. The selector now occupies the existing
announcement band, shared with the footer selector; the existing collapsed menu
extends through tablet widths below 1280px. Footer legal links wrap, and the hero
headline has explicit spacing when its responsive line break is hidden. These
are necessary localized layout adjustments, not a redesign.

Browser QA: en/vi at 375, 768, 1440, 1920 widths all had zero document overflow and
no offscreen heading/header controls. Checked mobile header geometry and menu
translation, desktop hero and Desktop showcase, synchronized selectors after reload,
and active showcase preservation across language switch. No warning/error browser
logs observed in the final capture. Screenshot evidence is ignored under
.agent-runs/FE-LANDING-LANGUAGE-01. The landing's dark hero/light section composition
is retained; global theme switching and backend/DB integration are outside this task.

Scope review: source state IDs, hrefs, numeric prices, provider names and code samples
remain unchanged. Localized display strings and accessibility labels are applied at
React render edges. Existing marketing claims and dead CTA anchors remain legacy
limitations; translation does not establish backend/product capability.

## Final Report

TASK: FE-LANDING-LANGUAGE-01

TYPE: FE

STATUS: DONE

SUMMARY: Localized the existing /magnific landing to English/Vietnamese, preserved
its layout/content/state and added synchronized persistent accessible selectors.

FILES CHANGED (task-local; initial checkout clean):

- src/pages/magnific/MagnificLandingPage.tsx
- src/components/magnific/MagnificNav.tsx
- src/components/magnific/MagnificHero.tsx
- src/components/magnific/MagnificModels.tsx
- src/components/magnific/MagnificWorkflow.tsx
- src/components/magnific/MagnificToolSelector.tsx
- src/components/magnific/MagnificUseCases.tsx
- src/components/magnific/MagnificOriginals.tsx
- src/components/magnific/MagnificPricing.tsx
- src/components/magnific/MagnificFooter.tsx
- src/components/magnific/showcase/OnePlaceShowcase.tsx
- src/components/magnific/showcase/CreativeSuiteScene.tsx
- src/components/magnific/showcase/DesktopScene.tsx
- src/components/magnific/showcase/McpApiScene.tsx
- src/components/magnific/showcase/AgentsScene.tsx
- src/components/magnific/showcase/PluginsScene.tsx
- src/components/magnific/showcase/StockScene.tsx
- src/features/landing-language/index.ts
- src/features/landing-language/README.md
- src/features/landing-language/model/language.ts
- src/features/landing-language/model/messages.ts
- src/features/landing-language/ui/language-context.ts
- src/features/landing-language/ui/LandingLanguageProvider.tsx
- src/features/landing-language/ui/LandingLanguageSwitcher.tsx
- tests/frontend/landing-language.test.tsx
- tasks/FE-LANDING-LANGUAGE-01.md
- docs/report/current-state.md

ALLOWED PATH VIOLATIONS: NONE

PROTECTED PATH MODIFICATIONS: NONE

CONTRACT MODIFICATIONS: NONE

OUT-OF-SCOPE CHANGES: NONE

VALIDATION: typecheck, lint (0 errors, 10 existing warnings), test:frontend
--maxWorkers=1 (45/45), final build (2649 modules; existing large chunk and outdated
Browserslist warnings), boundaries, docs, task metadata, immutable local content
baseline scope and git diff --check PASS. Browser matrix 8 viewport/language
combinations plus reload/menu/showcase continuity passed; no final console errors.
The checker excludes ignored captures/scripts/build output and does not attest to
semantic correctness or external actions. Backend/database/full E2E not run.

BLOCKERS: NONE for localization. Existing marketing/demo and CTA limitations remain.

FOLLOW-UP TASKS: None required for this scope. Workspace localization would be a
separate FE task if requested.

CURRENT-STATE UPDATED: YES — verified landing behavior and affected validation only.
