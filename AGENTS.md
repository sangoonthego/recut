# ReCut Agent Contract

> **SOT:** Repository execution contract for coding agents.
> **Does not own:** Detailed product, pipeline, architecture, demo, design, roadmap, or QA rules.
> **Depends on:** [`docs/index.md`](docs/index.md)

## Identity

ReCut is a desktop-first Creative Performance Operating System for short-form
Beauty/Skincare ecommerce ads. It identifies a weak creative region, explains
the evidence, changes one controlled variable, evaluates the result, and saves
the learning.

## Non-negotiables

- Evidence is not causation; estimated uplift is not a guaranteed outcome.
- One experiment tests one hypothesis, one intervention, one target region, and
  one controlled change family.
- A winner and outcome do not exist before experiment completion.
- Mock analysis and experiments must be labeled as deterministic simulation.
- Keep the prototype in the Beauty/Skincare domain unless explicitly directed.

Read the detailed contracts in the [documentation registry](docs/index.md).

## Audit Before Change

Before editing pipeline behavior:

1. Inspect `package.json`, `src/App.tsx`, `src/layout/PipelineStepper.tsx`, and
   `src/store/useReCutStore.ts`.
2. Inspect the affected page, fixtures in `src/data/`, contracts in `src/types/`,
   and reusable components.
3. Trace route reachability, prerequisites, state transitions, persistence, and
   empty states before concluding that a stage is missing.
4. Read the topic-specific SOT and the current roadmap phase.

## Implementation Constraints

- Use TypeScript, the existing React/Vite/Zustand architecture, Tailwind,
  shadcn/Radix, Recharts, and Lucide.
- Do not add a second global state system, UI framework, backend, database, or
  external AI/API dependency without explicit approval.
- Preserve unrelated user changes and working Stage 1–2 behavior.
- Keep domain logic out of purely presentational components.
- Use deterministic local fixtures for the core demo and do not invent demo
  values outside the canonical demo SOT.
- Prefer small incremental changes; do not move source modules solely to match
  the target architecture.

## Sources of Truth

| Topic | Source |
|---|---|
| Product scope | [`docs/product/product-scope.md`](docs/product/product-scope.md) |
| Pipeline semantics | [`docs/product/pipeline-contract.md`](docs/product/pipeline-contract.md) |
| Application architecture | [`docs/architecture/app-architecture.md`](docs/architecture/app-architecture.md) |
| Canonical demo facts | [`docs/demo/canonical-demo.md`](docs/demo/canonical-demo.md) |
| Demo presentation | [`docs/demo/demo-walkthrough.md`](docs/demo/demo-walkthrough.md) |
| UI/UX system | [`docs/design/design-system.md`](docs/design/design-system.md) |
| Implementation order | [`docs/implementation/implementation-roadmap.md`](docs/implementation/implementation-roadmap.md) |
| Validation | [`docs/quality/qa-strategy.md`](docs/quality/qa-strategy.md) |

## Completion Contract

- Run the validation required by the QA SOT and the active roadmap phase.
- Inspect rendered UI for meaningful visual changes.
- Verify affected routes, interactions, state progression, mock disclosure, and
  semantic-chain integrity.
- Report audited files, implemented changes, validation results, and only
  genuine remaining TODOs.
