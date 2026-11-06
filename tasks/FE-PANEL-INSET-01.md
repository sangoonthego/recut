---
task_id: FE-PANEL-INSET-01
task_type: FE
owner: FE
feature: Workspace panel inset alignment
status: PARTIAL
allowed_paths:
  - "src/app/layouts/AppShell.tsx"
  - "tasks/FE-PANEL-INSET-01.md"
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

The user's 2026-10-23 selected AppShell panel request authorizes moving the
desktop right panel top down 1–2px, its right edge inward 4px and its bottom
edge upward 3px, while keeping its left edge in place.

## Context

AppShell's outer container has 5px desktop padding and a separate left
sidebar. Apply the adjustment to the right panel only.

## Audit Before Change

`src/app/layouts/AppShell.tsx` was already dirty with header-scroll and
workspace-scrollbar changes. Original SHA-256 for this task:
D7F0DF58DDA764E192AE425CC152C60B9779F7FBF4BC6168F2D883BEFDC59E28.
Preserve those exact unrelated edits and all other dirty paths.

## Scope

Adjust the desktop right panel's own top/right/bottom margins and allow flex
stretch to resolve its height. Keep its left edge and mobile layout unchanged.

## Out of Scope

No change to sidebar geometry, content, routes, scroll/header behavior,
contracts, backend, AI or database.

## Allowed Paths

Only frontmatter primary paths.

## Protected Paths

Frontmatter protected paths remain read-only.

## Implementation Requirements

Keep the panel within the outer viewport and avoid vertical overflow. Do not
change the root container padding or sidebar position.

## Stop Conditions

Follow tasks/README.md execution and HARD_STOP boundaries.

## Validation Commands

Run focused TypeScript, ESLint, task metadata, diff and browser geometry checks.

## Acceptance Criteria

At desktop width, the panel left edge is unchanged, top edge is about 2px
lower, right edge about 4px inward and bottom edge about 3px higher. Panel
content remains scrollable and mobile geometry is unchanged.

## Final Report Format

Use every standard task field from tasks/README.md.

## Active teamwork summary

Changed only the right panel class: removed its fixed `h-full` so flex stretch
accounts for desktop margins of 2px top, 4px right and 3px bottom. Browser
measurement at 1280×720: panel left 214px (unchanged), top 7px, right 1271px
and bottom 712px; sidebar remains top 5px/bottom 715px. The main region
remains scrollable. Focused TypeScript, ESLint, task metadata and task-local
diff checks passed. Other original AppShell edits are preserved. Global docs
gate remains red on existing unrelated landing/tooling task issues; current-
state was not changed for this cosmetic geometry adjustment.
