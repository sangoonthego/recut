---
task_id: FE-WORKSPACE-SCROLLBAR-01
task_type: FE
owner: FE
feature: Main workspace scrollbar appearance
status: PARTIAL
allowed_paths:
  - "src/app/layouts/AppShell.tsx"
  - "src/index.css"
  - "tasks/FE-WORKSPACE-SCROLLBAR-01.md"
protected_paths:
  - "server/**"
  - "ai/**"
  - "database/**"
  - "contracts/**"
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/report/current-state.md
referenced_contracts: []
---

## Objective

The user's 2026-10-23 two-image comparison authorizes removing the top and
bottom arrow buttons from the main page scrollbar and making it slimmer like
the second reference image.

## Context

`AppShell` owns the independent main workspace scroll region. The shared
`.scrollbar-thin` utility also serves other interior panels, so this task uses
an exact workspace-only class.

## Audit Before Change

`src/index.css` was clean with SHA-256
DB63B516B50E1AD4121F53CFACB8C7E0AAF79DF4D152FDC1BA9C0C5834249177.
`src/app/layouts/AppShell.tsx` was already dirty from FE-HEADER-SCROLL-01, with
SHA-256 DC518899C822EB7AB723F684CC6E73817767BFF1D1793D22E82213B11C69B502.
Preserve that header-scroll work and all unrelated dirty paths.

## Scope

Style only the workspace main scrollbar: hide WebKit scrollbar buttons and use
a narrow rounded thumb on a transparent track. Keep vertical scrolling.

## Out of Scope

Other scrollbars, content layout, navigation, data, contracts and other owners.

## Allowed Paths

Only the three frontmatter primary paths.

## Protected Paths

Frontmatter paths remain read-only; no generated files or contracts change.

## Implementation Requirements

Use a dedicated main class with browser-compatible scrollbar CSS. Retain the
existing visible thumb and scrolling by pointer, wheel and keyboard.

## Stop Conditions

Follow tasks/README.md execution boundaries. Preserve original dirty work.

## Validation Commands

Run focused typecheck, lint, metadata and diff checks, then visually inspect
the main scrollbar and verify scroll interaction in the local browser.

## Acceptance Criteria

The main workspace scrollbar has no visible top/bottom arrows, looks slimmer
than before and retains scroll operation. Shared interior scrollbar styling
is unaffected.

## Final Report Format

Use all standard task fields with exact files, check exits, blockers and
current-state decision.

## Active teamwork summary

Added `workspace-scrollbar` only to AppShell's main scroll region, leaving the
shared `.scrollbar-thin` utility untouched. WebKit browsers use a 5px thumb
without scroll buttons; non-WebKit fallback retains a thin visible scrollbar.
Browser on `/app` computed 5px width and `display:none`/0px button height;
wheel scrolling moved main to 720px and returned to the top. Dark screenshot
visually matched the reference's narrow arrow-free bar; light theme retained
the 5px bar and no buttons, then the original dark theme was restored.
Focused TypeScript, ESLint, task metadata and task-local diff checks passed.
Global docs check remains red only on pre-existing landing-language and
tooling task issues outside this scope. Current-state was not changed for
this cosmetic adjustment.
