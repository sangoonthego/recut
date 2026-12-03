# Landing language

## Purpose

English-Vietnamese display localization for the existing `/magnific` landing.
Owns only a browser UI preference, curated translations and a language selector.

## Structure and public interface

`model/` contains pure language parsing and source-text translations. `ui/` owns
the React context/provider and accessible selector. `index.ts` exports the provider,
hook and selector consumed by the existing page/components, which remain in place.
Uses installed React only; no translation service, additional dependency or API.

## Boundaries

No workspace/root landing translation, business state, generated DTOs or routing
changes. Source strings stay stable for tab IDs, React keys, URLs and selection.
Translate at render edges only. Model/brand names, technical code and prices retain
their original meaning. Missing entries fall back to source copy, never blank UI.

Default is English, preserving the existing page. `recut-landing-language` stores
only `en` or `vi`; invalid values use English. Blocked storage allows memory-only
selection. The provider updates html lang and restores the previous value on exit.
Header/footer share one provider; switching must not remount scenes or reset forms.

## Sources and tests

Follow [frontend rules](../../../AGENTS.md), [code placement](../../../docs/architecture/app-architecture.md#placement-and-imports),
[design system](../../../docs/engineering/design-system.md) and the
[task](../../../tasks/FE-LANDING-LANGUAGE-01.md).
Preserve the [archived reference layout](https://github.com/sangoonthego/recut/blob/220b03bbd1814596ba7caf00188164b26472f3ec/docs/reference-audit/03-layout.md).
`tests/frontend/landing-language.test.tsx` runs with the existing Vitest setup.
Browser QA verifies translation, refresh, selection continuity, responsive layout
and accessible labels. No database or provider is required.
