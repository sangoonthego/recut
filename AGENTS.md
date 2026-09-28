# ReCut agent contract

Canonical global repository instructions. Read the [documentation registry](docs/index.md)
and the relevant topic SOT before changing code. Scoped AGENTS files refine, not replace, this contract.

## Product invariants

Beauty/Skincare short-form advertising only unless explicitly requested otherwise.
Primary Generation pipeline: Product Information → Product Profile → Creative Setup →
Creative Angle → Control Script/Storyboard → Controlled Video Variants → Review/Export/Test.
Retain the existing Optimizer flow; see [pipeline semantics](docs/product/pipeline-contract.md).

- One hypothesis, ONE intervention, ONE changed variable, explicit locked variables.
- Same intervention/control → new variant version, same experiment; different intervention → new experiment.
- Approved artifacts are immutable references; preserve lineage/provenance.
- Correlation and Performance Prior are not causal truth or guaranteed uplift.
- No winner/outcome before experiment completion. Label deterministic simulations honestly.

## Ownership and contracts

- FE `src/`: UI/workflow; only public backend APIs, never AI providers or secrets.
- BE `server/`: authoritative API business state, ownership, invariants, jobs and persistence.
- AI `ai/`: stateless structured capabilities; no business DB writes or lifecycle ownership.
- Existing frontend-local demo remains intentionally separate until an explicit integration.
- Contract-first: requirement → OpenAPI/schema → validate/generate → BE/AI/FE → tests/docs.
- Use generated DTOs; map domain/persistence/view differences explicitly.
- Long AI/media work is async and recoverable. Retry must not duplicate artifacts.

## Audit before change

Inspect package/tooling, affected routes, PipelineStepper, store, types, fixtures and
reusable components before pipeline edits. Trace actual reachability, prerequisites,
state, persistence and empty states; do not infer missing behavior from a folder name.
Read [architecture](docs/architecture/app-architecture.md), the accepted
[technology stack](docs/engineering/tech-stack.md) and the active
[roadmap](docs/implementation/implementation-roadmap.md).
Distinguish VERIFIED, INFERRED, PROPOSED and TODO VERIFY.

## Implementation and protected areas

Preserve unrelated changes, existing UI and deterministic demo facts.
Use existing React/Vite/TypeScript/Zustand/Tailwind/shadcn/Radix/Recharts/Lucide stack.
Do not add a framework, database, provider or distributed infrastructure without task authority.
Accepted target technologies in the tech-stack SOT are decisions, not permission to install
or migrate them outside the authorized implementation phase.
Do not move modules solely for aesthetics or broaden the research/training scope.

Treat contracts, architecture docs (including docs/03-system-design/ if later added),
database migrations, production configuration and secrets as protected: change only
when explicitly in scope. Never hand-edit generated contracts/build output.
Identify the correct SOT when code and contracts disagree; do not weaken contracts to compile.

## Completion

Follow [QA](docs/quality/qa-strategy.md) and
[development commands](docs/engineering/development-conventions.md).
Validate contract/type synchronization and boundary imports for cross-layer changes.
Inspect rendered UI for meaningful visual changes. Report audited paths, actual checks,
warnings, affected behavior and only genuine unresolved items.
