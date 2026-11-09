---
task_id: FE-SIDEBAR-NAV-SIZE-01
task_type: FE
owner: FE
feature: Sidebar navigation sizing
status: PARTIAL
allowed_paths:
  - "src/layout/Sidebar.tsx"
  - "tasks/FE-SIDEBAR-NAV-SIZE-01.md"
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

The user's 2026-10-23 UI inspector request selects `NavItem` in
`src/layout/Sidebar.tsx` and asks for slightly larger navigation items with
less rounded corners. Adjust the shared sidebar navigation rows consistently.

## Context

This is a focused FE presentation change authorized by the user's inspected
element and requested appearance. The shared NavItem renders the selected
Project link and other sidebar links.

## Audit Before Change

Original `src/layout/Sidebar.tsx` was dirty before this task: the search shortcut
`kbd` had already been removed. Original SHA-256:
`0857BFB3391F15792ED89209177B2478A2481263819F8D8571785E696A261341`.
Preserve this change. No source contract or generated file is involved.

## Scope

Change only presentation classes for sidebar navigation rows, including search
for visual consistency.

## Out of Scope

Keep routes, labels, active state, keyboard focus, collapse behavior and
unrelated pre-existing edits intact. No API, contract, backend, AI, or product
workflow changes.

## Allowed Paths

Only frontmatter primary paths. No support paths are expected.

## Protected Paths

Frontmatter hard protections remain read-only; preserve all other dirty work.

## Implementation Requirements

Use existing Tailwind sizing and radius utilities; do not add dependencies.

## Stop Conditions

Follow tasks/README.md execution HARD_STOP boundaries. Do not alter other owners
or pre-existing work to satisfy this visual request.

## Validation Commands

Run frontend typecheck, lint, task metadata check, diff review and a rendered
sidebar check where the local browser is available.

## Acceptance Criteria

Navigation rows are visibly taller, icons and text modestly larger, and corners
less rounded in expanded and collapsed sidebar states. Existing navigation and
focus semantics remain. Applicable typecheck, lint, scope and visual checks pass
or limitations are reported.

## Final Report Format

Use the standard task fields from tasks/README.md and distinguish pre-existing
dirty changes from task-local edits.

## Active teamwork summary

The user selected the Project NavItem and requested modest size and radius
adjustments. Source edits are limited to sidebar navigation presentation classes;
the original dirty search-shortcut removal is retained. Targeted TypeScript,
ESLint and task metadata checks passed. Browser review on `/app/projects`
passed in expanded and collapsed dark sidebar states; the initial state was
restored. Global docs check remains red on pre-existing landing-language and
tooling task issues outside this scope. Global diff check reports pre-existing
whitespace in the dirty Sidebar and Magnific files; task-local class edits add
no whitespace error. Current-state was not changed for this cosmetic adjustment.
