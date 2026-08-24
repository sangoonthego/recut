# Design System

> **SOT:** ReCut visual semantics, typography, spacing, hierarchy, components, responsive behavior, and accessibility.
> **Does not own:** Product pipeline mechanics, demo metrics, or module architecture.
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md)

## Foundation

| Token | Value | Use |
|---|---|---|
| Canvas | `#FAF9F8` | Application background |
| Surface | `#FFFFFF` | Primary content surfaces |
| Surface Alt | `#F5F2F1` | Secondary grouping and muted controls |
| Dark Media | `#0D0B0B` | Player and media workspace |
| Ink | `#181414` | Primary text |

**Absolute rule: NO page background gradients.** Media artwork and small decorative assets may use
controlled gradients if they do not replace semantic state colors.

## Semantic Colors

| Color | Value | Meaning | Must not mean |
|---|---|---|---|
| Scarlet | `#F21B22` | Brand, primary CTA, current stage, selected action | Weak performance or generic error |
| Teal | `#087F72` | Completed, positive result, winner, validated learning | Hypothesis or untested estimate |
| Amber | `#D97706` | Weak region, diagnostic signal, warning | Primary brand action |
| Plum | `#6B315F` | AI reasoning, hypothesis, AI-generated insight | Observed ground truth |
| Technical red | Dark destructive token | Software/system failure | Creative weakness |

Color never carries meaning alone; pair it with text, icon, label, or state.

## Typography

- Use Inter or the existing sans-serif stack with system fallbacks.
- Page title: 24–32px, bold, one clear title per route.
- Section heading: 16–18px, semibold.
- Card title and body: 14px minimum.
- Metadata/table labels: 12px minimum; avoid long body copy at this size.
- Use tabular numerals for time and performance values.
- Preserve Vietnamese diacritics and natural Vietnamese labels.

Hierarchy:

```text
Page title → primary workspace → evidence/insight → primary action
```

## Spacing and Shape

- Base spacing unit: 4px.
- Preferred gaps: 8, 12, 16, 24, and 32px.
- Page padding: 24px desktop; preserve a stable top rhythm.
- Control radius: 8px; card/media radius: 12px.
- Use borders to define structure, not around every possible group.

## Card Hierarchy

1. Primary workspace: largest area, strongest content hierarchy.
2. Evidence/diagnostic card: semantic border/background, concise claim.
3. Supporting configuration: neutral surface, lower visual weight.
4. Empty/help state: muted or dashed, with one recovery action.

Do not give every card identical weight.

## Metrics

- Label first, value second, context or delta third.
- Positive observed outcomes use Teal.
- Weak observed performance uses Amber.
- Estimated/prior values use Plum or neutral styling and an explicit estimate label.
- Do not mix diagnostic campaign metrics and experiment results without scope labels.

## Tables

- Use readable 12px headers and 14px values.
- Right-align numeric columns and use tabular numerals.
- Highlight weak rows with Amber and winner rows with Teal.
- Wrap dense tables in horizontal overflow containment.
- Preserve row labels and Vietnamese text at 1366px desktop width.

## Charts

- Use semantic series colors and readable tooltips.
- Highlight weak time regions with low-opacity Amber.
- Do not place materially different scales on one unlabeled Y-axis.
- Use separate axes, normalization, or focused views when units differ.
- Labels and legends must not collide at target desktop widths.

## Pipeline Stepper

| State | Visual | Interaction |
|---|---|---|
| Completed | Teal, check icon | Clickable |
| Current | Scarlet, high contrast | Clickable |
| Future unlocked | Neutral, full opacity | Clickable |
| Future locked | Neutral, reduced opacity, lock/disabled cue | Disabled |

An earlier completed stage must never look like a future locked stage. Horizontal
scroll is acceptable only when all states and labels remain discoverable.

## Media Workspace

- Use Dark Media background and preserve 9:16 creative ratio.
- MockAdPlayer remains the deterministic fallback.
- Controls require text alternatives and visible keyboard focus.
- Scene, timeline, and player time must stay synchronized.
- Do not render future experiment results inside scene artwork.

## Glassmorphism Policy

- Do not use glass surfaces for page backgrounds, core workspaces, tables, or
  evidence cards.
- Glass may be used sparingly for transient media overlays when contrast remains
  accessible.
- Blur must not reduce text readability or hide state semantics.

## Responsive Desktop Targets

Validate at:

- 1366×768
- 1440×900
- 1920×1080

The sidebar may remain fixed. The main workspace must avoid page-level
horizontal overflow, clipped CTAs, chart collisions, and unreadable tables.

## Accessibility

- Maintain WCAG AA contrast for text and controls.
- Provide visible focus indicators and semantic button labels.
- Target at least 40×40px controls; use 44×44px for primary touch targets where
  layout permits.
- Do not communicate selected, weak, complete, or winner states by color alone.
- Support keyboard use for player, selection controls, dialogs, and primary flow.
