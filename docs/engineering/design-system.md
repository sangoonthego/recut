# ReCut design system

> SOT: current UI implementation rules, audited against code on 2026-09-17.
> Token owners: `src/index.css`, `src/lib/theme.ts`, `tailwind.config.js`.
> This documents the current Burgundy/Garnet + Warm Cream theme; it does not redesign it.

## Appearance and tokens

Light, Dark and System are appearance preferences in `ReCutThemeProvider`.
There is no current seven-palette selector. The old color-theme storage key is legacy.

| Semantic role | Light | Dark |
|---|---|---|
| Canvas / background | #F8F1E3 | #210100 |
| Foreground | #3A000C | #F2E5C5 |
| Card | #FFFDF8 | #450713 |
| Surface | #FFFDF8 | #3A000C |
| Elevated surface | #FFFFFF | #550B18 |
| Primary | #75162E | #8C0902 |
| Primary foreground | #F2E5C5 | #F2E5C5 |
| Primary hover | #8C0902 | #B14A36 |
| Accent | #E6A341 | #E6A341 |
| Border | #E4D6C6 | #501B22 |
| Success | #059669 | #10B981 |
| Warning | #D97706 | #F59E0B |
| Info | #2563EB | #3B82F6 |
| Destructive | #8C0902 | #8C0902 |

Use `bg-background`, `bg-card text-card-foreground`, `bg-primary text-primary-foreground`,
`border-border`, `text-muted-foreground` and semantic success/warning/info states.
Token values are **space-separated RGB channels**, not HSL:
`rgb(var(--primary) / 0.12)` is valid; `hsl(var(--primary))` is not.
Brand primitives include Bistro, Burgundy, Garnet, Indian Red, Gold, Butter and Cream;
do not introduce a parallel palette for a feature.

## Typography, layout and components

Plus Jakarta Sans is the UI font. Playfair Display is intentional display/serif emphasis.
Use tabular numbers for comparable metrics, meaningful heading levels, compact metadata
and responsive Vietnamese labels without clipping.

Existing shadcn/Radix primitives, Lucide, Recharts and shared media components are the
component system. Prefer them over bespoke replacements. Base radius is 0.75rem;
larger workspace cards and pill actions remain supported.

The current sidebar uses a 72px collapsed / 228px expanded rail with 46px items.
Landing container maximum is 80rem with responsive gutters. Do not impose this maximum
on every workflow workspace. Preserve current pipeline cards/content spacing.

Current canvas includes subtle warm radial ambience; the previous blanket no-gradient
rule and Scarlet/Inter theme are obsolete. Restrained glass utilities are implemented
for overlays. Keep media aspect ratio, readable contrast and hierarchy ahead of effects.

## Interaction and accessibility

Use explicit hover/focus/disabled/selected states, not color alone.
Use accessible names for icons, keyboard reachability and reduced-motion behavior.
A job state is distinct from a decorative loading percentage. Show deterministic
simulation honestly; diagnostics are not causal proof and no winner exists early.
Target WCAG AA text contrast; token existence alone does not establish compliance.

## Audited compatibility debt

- `scarlet-*` remains a compatibility Tailwind alias to the new brand, not a new red palette.
- Legacy `plum-*` usages exist without a matching Tailwind palette.
- Some Recharts consumers wrap RGB tokens in `hsl(...)`.
- SceneSVG/favicon retain literal Scarlet artwork.
- Sonner overrides and some status colors remain hard-coded; semantic success/warning
  foreground combinations need component-level contrast review.
- Broad CSS brand-button foreground overrides and dark `bg-white` compatibility rules
  remain in use; migrate per component with visual tests, not wholesale deletion.

No tokens or palette behavior were changed by the engineering-foundation task.
Audit current use with `rg "plum-|scarlet-|hsl\(var|#F21B22" src public tailwind.config.js`.
For visual changes, inspect 375×812, 768×1024, 1440×900 and 1920×1080 in both appearances,
including buttons, card/canvas separation, Vietnamese text, media and keyboard focus.
