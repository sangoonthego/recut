---
task_id: FE-SIDEBAR-FOOTER-DIVIDER-01
task_type: FE
owner: FE
feature: Sidebar footer divider removal
status: PARTIAL
allowed_paths:
  - "src/layout/Sidebar.tsx"
  - "tasks/FE-SIDEBAR-FOOTER-DIVIDER-01.md"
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

The user's 2026-10-23 screenshot explicitly asks to remove the horizontal
line above the sidebar's bottom icon toolbar. The user's later 2026-10-23
selection of that same toolbar explicitly adds slightly larger icons and a
small upward shift.

## Context

The toolbar wrapper in `Sidebar.tsx` owns that `border-t`; the navigation list
has a separate divider above its extra tools.

## Audit Before Change

`src/layout/Sidebar.tsx` was already dirty from earlier search and NavItem UI
work. Its original SHA-256 for this task is
D843448E60A2FD02BBBEA7B889EEF4AE7BC552E6B183AD83E22E4374300B6D64.
Preserve those edits and all other dirty paths.

## Scope

Remove only the bottom toolbar's top border classes, enlarge its four expanded
icons slightly, and lift the toolbar by adjusting its bottom padding.

## Out of Scope

No navigation, separate nav divider, route, API or other-owner change. Keep
the toolbar controls' hit areas and expanded/collapsed behavior.

## Allowed Paths

Only the two frontmatter primary paths.

## Protected Paths

Frontmatter protected paths remain read-only.

## Implementation Requirements

Keep expanded and collapsed toolbar controls working; preserve the previously
approved divider removal and unrelated dirty search/NavItem edits.

## Stop Conditions

Follow tasks/README.md execution and HARD_STOP boundaries.

## Validation Commands

Run focused TypeScript, ESLint, metadata, diff and browser checks.

## Acceptance Criteria

The bottom toolbar has no horizontal line above it in dark and light themes;
the four expanded icons look slightly larger and sit a few pixels higher;
the four controls still appear and work.

## Final Report Format

Use every standard task report field from tasks/README.md.

## Active teamwork summary

Removed only `border-t border-border/50` from the bottom toolbar wrapper.
Browser on `/app` measured `border-top-width: 0px` in dark and light themes;
all four toolbar buttons remained. Focused TypeScript, ESLint and task
metadata passed. The original dirty search/NavItem changes in Sidebar remain
untouched. Whole-file `git diff --check` reports only the pre-existing blank
line at Sidebar.tsx:224; the divider removal itself has no whitespace error.
Global docs gate has pre-existing landing-language/tooling issues
outside this task, and current-state was not changed for this cosmetic edit.

Human revision 2026-10-23: the user selected this toolbar and asked for
slightly larger icons positioned higher. Only the toolbar bottom padding rose
from 12px to 16px; the three direct SVG icons use explicit 18px dimensions,
and the ThemeToggle icon is scaled to the same rendered size. Browser on
`/app` measured all four visible SVGs at 18×18px with aligned top edges and
16px bottom padding. Focused TypeScript, ESLint and metadata passed. The
whole-file diff check still reports only the original whitespace at line 224;
no task-local whitespace error. Current-state remains unchanged.
