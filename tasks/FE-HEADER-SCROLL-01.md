---
task_id: FE-HEADER-SCROLL-01
task_type: FE
owner: FE
feature: Workspace header scroll appearance
status: PARTIAL
allowed_paths:
  - "src/layout/RightPanelHeader.tsx"
  - "src/app/layouts/AppShell.tsx"
  - "tasks/FE-HEADER-SCROLL-01.md"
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

The user's 2026-10-23 selected `RightPanelHeader` request and two reference
images authorize removing the desktop header's bottom divider and showing only
its right actions after the workspace is scrolled. The user's later 2026-10-23
image comparison explicitly revises this same header task to match the panel
background and center the announcement like the reference at wide widths.
The user's further 2026-10-23 element-specific revision authorizes compact
text alignment, smaller corner radii and adjusted type sizes within that pill.
The user's latest 2026-10-23 screenshot reports that the centered pill covers
the pricing link; reserve responsive space for the right actions and truncate
only the secondary announcement text when needed.

## Context

`AppShell` owns the independently scrolling `main`; the desktop header is its
stationary sibling. The announcement is local dismissible header state.

## Audit Before Change

Both expected source files were clean before this task. SHA-256:
`RightPanelHeader.tsx` 4306EDDBEC979B864B50BB3E41099D578F8AD97576F809236126A8EE4E81B504;
`AppShell.tsx` 44555EDE2F4989F07BF5CC1EA61AE2B9F586983D577B9453268D14239BF9B438.
Other dirty paths belong to prior work and stay untouched.

## Scope

Use the existing workspace scroll container to drive the desktop header's
announcement visibility. Remove its bottom divider and match the reference's
soft announcement pill. Keep the right actions visible.
Use the panel's own background for the header, and center the pill when width
allows without crowding the right actions.
Keep the pill's content on one centered row, soften its outer and inner corner
radii, and tune badge, primary, secondary and CTA text sizes.

## Out of Scope

No route, banner copy, pricing/invite behavior, mobile header, product workflow,
API or other owner's code changes.

## Allowed Paths

Only the three primary paths in frontmatter.

## Protected Paths

Frontmatter hard protections and unrelated dirty work remain untouched.

## Implementation Requirements

The header must remain in normal layout flow so scrolling content is not
obscured. Preserve banner dismissal when returning to the top.

## Stop Conditions

Follow tasks/README.md execution and HARD_STOP boundaries. Do not alter
another owner or unrelated product behavior.

## Validation Commands

Run focused TypeScript, ESLint, task metadata and browser top/scrolled checks.
Report any unrelated global documentation or diff gate failures separately.

## Acceptance Criteria

No visible bottom divider on the desktop header. At the top, the announcement
and right actions display; after scrolling, the announcement disappears and
the right actions remain. Returning to the top restores the announcement unless
it was dismissed. Header and panel backgrounds match in light and dark themes;
the announcement is centered at wide desktop widths. Content remains accessible
below the header.
The pill's text stays vertically aligned, has less rounded corners and a clear
type hierarchy at desktop width without overlapping the right actions.
The pricing link remains visible and clickable at 1280px and 1536px or wider
while the announcement retains its centered placement where space permits.

## Final Report Format

Use every standard task field from tasks/README.md, with exact paths, actual
check results, pre-existing work and current-state decision.

## Active teamwork summary

The desktop header divider was removed; the announcement now uses a soft pill
and hides after the independently scrolling workspace passes 8px. The right
actions remain visible in the DOM and at their original header coordinates.
The header remains in layout flow. Browser verification on `/app` confirmed
top/scrolled/top behavior, 0px computed bottom border and persistent manual
dismissal; original top state was restored. Focused TypeScript, ESLint,
boundaries, task metadata and task-local diff whitespace checks passed with
exit 0. Global docs check remains red on pre-existing landing-language and
tooling task issues outside this scope. Current-state was not changed because
the global docs gate has not passed.

Human revision 2026-10-23: the user supplied current/reference navbar images
and requested one continuous panel color like the reference. The header now
inherits its panel background and its announcement is centered at desktop
widths where it fits; the long secondary line appears at 2xl to preserve
spacing. At 1280px, the pill center and panel center both measured 744.5px,
with 54.6px before the right actions. Dark and light browser views were
inspected; after scroll, the banner was absent while the right actions remained
visible. Focused TypeScript, ESLint and task metadata passed again. Other task
paths and prior work remained untouched.

Human revision 2026-10-23: the user selected the announcement pill itself and
requested text alignment, smaller outer/inner radii and adjusted font sizes.
The pill now has one 40px centered row and 12px outer radius; inner badge,
CTA and close controls use smaller radii. Browser-computed font sizes are
11px badge, 14px primary, 13px secondary and 12px CTA. At 1280px the pill
remained centered with 28.7px before the right actions; scroll still hides only
the announcement. Focused TypeScript, ESLint, metadata and task-local diff
whitespace checks passed. Global docs limitations from the earlier run remain
outside this task's scope; current-state was not changed.

Human correction 2026-10-23: the supplied wide screenshot proves the pill
covered the `Bảng giá` link despite the earlier 1280px check. The pill now has
responsive maximum width with reserved room for the right actions; its
secondary line can truncate with the full copy available as a tooltip. The
right action group is above the pill in stacking order. At 1280px, measured
pill/right-action gap was 28.7px and clicking `Bảng giá` opened the pricing
dialog. At the wider reported width, the responsive width cap is designed to
reserve the action area; that viewport was not directly available in the
in-app browser, so wide visual acceptance remains TODO VERIFY. Focused
TypeScript, ESLint, task metadata and diff whitespace checks passed. The
pre-existing global docs failure remains outside this scope.
