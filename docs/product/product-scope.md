# Product Scope

> **SOT:** ReCut identity, domain, scope, anti-drift rules, research guardrails, and non-goals.
> **Does not own:** Pipeline mechanics, demo facts, architecture, or visual rules.
> **Depends on:** None.

## Product

ReCut is a desktop-first Creative Performance Operating System for short-form
Beauty/Skincare ecommerce video ads.

Primary current mode is **Generation**: product information → product profile →
creative setup → creative angle → control script/storyboard → controlled video
variants → review/export/test. This is controlled creative experimentation,
not a generic video generator or viral-score predictor. Performance Prior is
supporting evidence, never causal ground truth.

The existing **Optimizer** mode helps marketers:

```text
identify where an existing ad is weak
→ understand why
→ choose one justified creative change
→ remake only the relevant region
→ evaluate the result
→ remember validated patterns
```

The Generation seven internal stages (presented as five primary UI steps) and
Optimizer eight-stage workflows are owned by the
[pipeline contract](pipeline-contract.md).

## Domain

- Skincare
- Serum
- Sunscreen
- Moisturizer
- Anti-aging
- Acne treatment
- Cosmetics and makeup

Use fictional brands and products for deterministic demos. Do not broaden the
domain without explicit approval.

## Prototype Scope

- Frontend-first desktop prototype.
- User-visible UI is Vietnamese; standard terms such as CTR, CPA, CTA, CVR,
  ASR, OCR, CSV, and MP4 may remain untranslated.
- AI, CV, ASR, OCR, generation, ad-platform integrations, and experiments may
  be simulated with deterministic local fixtures.
- Real uploaded MP4 playback may be supported while analysis remains simulated.

## Research Guardrails

- Correlation is not causation.
- A performance prior is not observed ground truth.
- Reach is not creative quality.
- Views and likes are not primary performance ground truth.
- Simulated results must be labeled as simulated/demo data.
- Do not make a causal claim without a controlled test.
- Estimated uplift must be labeled as estimated or prior-based.

## Non-goals

ReCut is not a:

- Generic AI video generator
- Viral-score predictor
- Social-media analytics dashboard
- Campaign management platform
- Generic ecommerce analytics tool

## Anti-drift Rules

- Optimize the evidence-to-learning loop, not feature breadth.
- Recommend one justified intervention rather than a list of unrelated edits.
- Keep unaffected creative and business variables locked where possible.
- Do not add backend infrastructure or external AI/API dependencies unless the
  task explicitly requires them.
- Do not present deterministic fixtures as live campaign evidence.
