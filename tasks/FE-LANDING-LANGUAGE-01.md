---
task_id: FE-LANDING-LANGUAGE-01
task_type: FE
owner: FE
feature: Existing Magnific landing English-Vietnamese localization
status: PARTIAL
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
  - .agents/skills/frontend/SKILL.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/product/pipeline-contract.md
  - docs/engineering/design-system.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - tasks/README.md
referenced_contracts:
  - contracts/openapi/public.json
---

## Objective

### Explicit human revision — 2026-11-19

Restyle the landing language selector from a segmented `EN | VI` toggle to a
pill dropdown button with a globe icon, native active language label
(`English` / `Tiếng Việt`), rotating chevron and floating dark dropdown menu
with highlighted active selection, matching user reference image #1. Reuse this
parent task for `LandingLanguageSwitcher.tsx`, necessary responsive/placement
updates in `MagnificNav.tsx` and `MagnificFooter.tsx`, localization tests and
reporting support. Preserve EN/VI scope (no fake unimplemented locales),
keyboard/outside-click accessibility, footer sync, storage persistence, auth
links and prior unrelated dirty deltas.

### Explicit human revision — 2026-11-15

Move the header EN/VI selector into the same navbar row and remove its separate
utility strip. User screenshot/request explicitly supersedes the prior separate
strip placement. Reuse this parent task; change only MagnificNav.tsx and necessary
responsive presentation, plus this task/current-state evidence. Preserve the
switcher's accessible behavior, footer sync, storage, root entry and auth links.
Acceptance: one navbar row at mobile/tablet/desktop in EN/VI, visible usable
selector, no collisions or horizontal overflow. No redesign or business change.
Initial dirty paths include both prior landing tasks, router/tests, current-state,
MagnificNav and LandingLanguageSwitcher; capture a new immutable baseline and
preserve every prior delta. Reuse existing validation routes and hard protections.

### Explicit human revision — 2026-11-06

The user requests removal of the screenshot's Freepik announcement link and a
clearer, smaller, easier-to-use language selector. Reopen this existing parent
task only for `src/components/magnific/MagnificNav.tsx` and
`src/features/landing-language/ui/LandingLanguageSwitcher.tsx`, with this task and
current-state as reporting support. Preserve localization, storage, synchronized
footer selection, all other content, routing and business behavior. Acceptance:
the announcement link is absent; the utility strip and selector are compact;
selected language, hover and keyboard focus are clear; both languages work on
mobile and desktop without overflow. Existing protections remain unchanged.
Initial checkout is clean. Capture scope/content hashes before source edits.
Prior completion evidence below describes the original localization run.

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

## Active teamwork summary

Documentation maintenance refreshed the reading list after source consolidation.
The original reading list is retained at `f49dcada6560ee318210cecd15c8bc0747d59df6`.
The recorded completion and verification are preserved in Run Evidence and Final Report below.

## Run Evidence

2026-11-19 revision, owner current orchestrator: TASK FE-LANDING-LANGUAGE-01;
TYPE FE; STATUS PARTIAL for inherited docs failures. Replaced the segmented
EN/VI toggle in `LandingLanguageSwitcher.tsx` with a pill dropdown trigger
(globe icon, native `English` / `Tiếng Việt` label, rotating chevron, crisp
white outline) and dark floating listbox menu (`#090D16` surface, `#15203B`
active option highlight) matching user reference image #1. Added `placement="top"`
on `MagnificFooter.tsx` so the footer dropdown opens upward, and adjusted
`MagnificNav.tsx` mobile logo collapse threshold (`<=430px`) and spacing to
prevent navbar collisions. Updated `tests/frontend/landing-language.test.tsx`
(TDD RED→GREEN) covering dropdown open/close, active highlight, header/footer
sync, Arrow/Escape/outside-click handling and all prior invariants.
FILES CHANGED this revision:
`src/features/landing-language/ui/LandingLanguageSwitcher.tsx`,
`src/components/magnific/MagnificNav.tsx`,
`src/components/magnific/MagnificFooter.tsx`,
`tests/frontend/landing-language.test.tsx`,
`tasks/FE-LANDING-LANGUAGE-01.md`,
`docs/report/current-state.md`.
Preserved unrelated dirty deltas in `src/app/router/AppRouter.tsx`,
`tests/frontend/app-routing.test.tsx` and `tasks/FE-LANDING-ENTRY-01.md`.
Immutable pre-source OS-temp snapshot:
`scope/FE-LANDING-LANGUAGE-01/dropdown-baseline.json`.
VALIDATION: localization 9/9 exit 0, app-routing 50 PASS / 2 pre-existing TODO
exit 0, `tsconfig.app.json` typecheck exit 0 (`tsconfig.foundation.json` retains
pre-existing missing backend package declarations `@fastify/multipart` and
`cloudinary`), focused ESLint exit 0, boundaries/contracts drift exit 0, Vite
production build exit 0 (existing >500kB chunk warning). Chrome responsive QA
across 18 viewport/language states (320/375/430/640/768/1024/1280/1440/1920 in
EN/VI) passed with 0 horizontal overflow, 0 control overlaps, 65px single-row
navbar, reload persistence, upward footer menu placement and 0 console/page
errors; 375px, 1440px and footer open-state screenshots inspected.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.
BLOCKERS: inherited landing README/GROQ/TOOL `docs:check` failures.
FOLLOW-UP TASKS: separate documentation/lifecycle cleanup.
CURRENT-STATE UPDATED: YES. Prior dated evidence below is retained.

2026-11-15 revision, owner current orchestrator: TASK FE-LANDING-LANGUAGE-01;
TYPE FE; STATUS PARTIAL for inherited docs failures. Moved EN/VI into the main
navbar action row and removed its standalone utility strip. Responsive search
visibility/spacing and symbol-only branding below375px prevent collision; logo
has an explicit accessible name. Selector/footer/storage/auth/routes unchanged.
FILES CHANGED this revision: src/components/magnific/MagnificNav.tsx,
tasks/FE-LANDING-LANGUAGE-01.md, docs/report/current-state.md, all initially dirty.
Preserved unrelated original deltas in src/app/router/AppRouter.tsx,
tests/frontend/app-routing.test.tsx, tasks/FE-LANDING-ENTRY-01.md and
src/features/landing-language/ui/LandingLanguageSwitcher.tsx. Immutable pre-source
OS-temp snapshot: scope/FE-LANDING-LANGUAGE-01/navbar-baseline.json.
VALIDATION: localization8/8 exit0, app typecheck exit0, focused ESLint exit0,
boundaries/contracts drift exit0, final Vite build exit0 with existing >500kB
warning. Chrome touch-context16/16 width/language combinations at320–1920px
exit0: one65px row, no overlap/offscreen controls/document overflow; reload,
mobile menu and auth navigation PASS. Settled selector-state screenshots inspected.
Browser harness corrected its border-height assumption; a real320px VI collision
was resolved by compact branding without weakening geometry checks. No dependency
installation or external service calls. Source review covered breakpoints, visible
controls, logo naming and preservation of language context/auth destinations.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE.
BLOCKERS: inherited landing README/GROQ/TOOL docs gate; FOLLOW-UP TASKS: separate
documentation/lifecycle cleanup. CURRENT-STATE UPDATED: YES. Final scope/metadata,
diff and docs exits are reported in chat. Prior dated evidence below is retained.

2026-11-06 revision (owner: orchestrator): removed the Freepik announcement link;
utility strip now follows selector height. Pointer selector buttons are 36x32px;
coarse-pointer buttons remain 40x40px. Neutral white selected background and dark
text contrast with muted inactive text; existing accessible names, pressed state,
keyboard operation, shared context and storage are preserved. Initial Git tree
was clean. Original source SHA-256 values were captured in chat. The scope
snapshot failed before source edits because sandbox OS-temp resolution returned
ENOENT; no baseline-bound scope PASS is claimed. Reviewed HEAD-to-worktree path
scope passes. Migrated obsolete required-reading links to the existing canonical
routes so task metadata validates; no product authority expansion.

Verification: existing locale suite8/8, both typechecks, production build, focused
ESLint, boundaries, contract drift, task metadata, HEAD path scope and diff check
exit0. Build retains its >500kB chunk warning. Isolated Chrome at375/768/1440/1920
passes both languages, header/footer sync, reload, keyboard, removed link and
document overflow checks; mobile/desktop screenshots inspected. The landing has
its existing dark composition in both host color schemes. Browser script and
screenshots are outside the repository in the session visualization directory.
Sandbox test launch and browser temp/server isolation failed; authorized external
runs supplied the passing results. Docs check exits1 on inherited landing README
links/placement and GROQ/TOOL task issues; this parent task remains PARTIAL for
that repository gate. No contract/protected/out-of-scope changes. No live API,
Backend, DB or provider tests needed for this display-only revision. Current-state
updated with qualified UI verification. Follow-up: existing documentation cleanup.

### Original localization evidence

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
