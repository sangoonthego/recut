# Application Architecture

> **SOT:** ReCut application architecture, module ownership, routing, Zustand progression, and technical naming.
> **Does not own:** Product semantics, demo values, visual rules, or implementation order.
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md)

## Current Architecture

The repository currently uses:

| System | Responsibility |
|---|---|
| React + TypeScript + Vite | Frontend runtime and build |
| React Router | URL navigation and route rendering |
| Zustand + persist | Cross-stage business state and selected artifacts |
| Tailwind + shadcn/Radix | UI primitives and styling |
| Recharts | Performance visualization |
| MockAdPlayer + SceneSVG | Deterministic media fallback |

Current source ownership:

| Path | Current responsibility |
|---|---|
| `src/App.tsx` | Route registration |
| `src/layout/` | Shell, sidebar, topbar, pipeline stepper |
| `src/pages/` | Route-level stage UI and some stage behavior |
| `src/components/ui/` | shadcn/Radix primitives |
| `src/components/shared/` | Reusable ReCut presentation |
| `src/components/media/` | Player and deterministic scene art |
| `src/store/` | Zustand progression and cross-stage selections |
| `src/data/` | Deterministic fixtures |
| `src/types/` | Domain contracts |

## Runtime Ownership

### App Layer

Owns route registration, shell composition, route guards, and fallback routes.
It does not own stage business completion.

### Feature Modules

Each pipeline feature owns its stage-specific UI, local interaction state, and
calls to business transitions. A feature must not mutate another stage's local
state directly.

### Shared Layer

Contains components, media, charts, and utilities used by multiple features.
Do not move a component into shared until reuse is real.

### Store

Owns cross-stage business progression, selected domain artifacts, experiment
lifecycle, and persisted learning. Do not duplicate business progression in
page-local state or a second global store.

### Data

Owns deterministic fixtures. All values must implement the contract in
[`../demo/canonical-demo.md`](../demo/canonical-demo.md); fixture files may split
by domain but may not invent a second scenario.

### Types

Own domain contracts and relational IDs. UI-only props may remain beside their
components.

## Routing and Progression

```text
URL           = navigation state
pipelineStage = business progression
```

They are related but not interchangeable.

- Route paths are registered centrally.
- Route guards derive access from business prerequisites.
- `highestUnlockedStage` is derived from `pipelineStage`; do not persist a
  contradictory duplicate.
- Completed stages are revisitable; future locked stages are not directly
  accessible.
- CTA transitions update the store before navigating.

Intended progression:

```text
PROJECT_READY
→ DECOMPOSED
→ TIMELINE_READY
→ ALIGNED
→ HYPOTHESES_READY
→ INTERVENTION_SELECTED
→ VARIANTS_READY
→ EXPERIMENT_READY
→ EXPERIMENT_RUNNING
→ EXPERIMENT_COMPLETED
→ LEARNING_SAVED
```

## Target Module Boundaries

This is an incremental ownership target, not a completed refactor:

```text
src/
├── app/
│   ├── routing/
│   └── shell/
├── features/
│   ├── upload/
│   ├── decomposition/
│   ├── timeline/
│   ├── alignment/
│   ├── hypothesis/
│   ├── remake/
│   ├── experiment/
│   └── learning/
├── shared/
│   ├── ui/
│   ├── media/
│   ├── charts/
│   └── utilities/
├── store/
├── data/
└── types/
```

Do not move source files merely to match this tree. Migrate only when an active
implementation phase benefits from clearer ownership.

## Technical Naming

- React components and page files: `PascalCase.tsx`.
- Hooks: `useCamelCase.ts`.
- Domain data modules: descriptive camelCase, with deterministic demo fixtures
  prefixed `demo`.
- Types/interfaces: PascalCase; IDs use stable kebab-case string values.
- Business transitions use verbs that describe completed work, not route names.
- New Markdown files use lowercase kebab-case.

## Change Boundaries

- Prefer existing components and store shape before adding abstractions.
- Keep route components composed; extract domain logic when it becomes shared or
  difficult to test.
- Do not replace the shell, router, store, or component system without evidence
  that the current architecture blocks the prototype.
- No backend or external AI dependency is required for the canonical demo.
