# ReCut agent contract

Canonical repository-wide rules of engagement for developers and coding agents. Scoped AGENTS
refine, never replace or expand, these rules. Topic SOTs are registered in [docs/index.md](docs/index.md).

## Active task and required reading

Before any implementation, resolve one active task ID to an approved specification under
[`tasks/`](tasks/README.md). A vague instruction such as "finish Control Script" is not a scope.
If the task is missing, ambiguous or still DRAFT, STOP and request the specification/approval.
Read-only investigation may continue; it grants no mutation authority.

Read in this order (read the applicable scoped AGENTS before auditing its source):

0. Identify active task ID and specification path.
1. This AGENTS.md.
2. [Module boundaries](docs/architecture/app-architecture.md#module-boundaries).
3. [Path ownership](docs/implementation/ownership.md).
4. [Contract registry/lifecycle](contracts/README.md).
5. Relevant [feature slice](docs/implementation/slices/README.md) and its canonical semantics.
6. `tasks/<task-id>.md`: exact scope, STOP conditions and required reading.
7. Referenced machine-readable contracts and additional topic SOTs.
8. [Current state](docs/report/current-state.md): implementation reality, not permission.
9. Relevant source/callers/tests audit → plan → implement only allowed paths.

## Authority and task types

Governance/approved architecture → frozen machine-readable contracts and approved DB design
→ feature slice semantics → active task specification → current-state → implementation reports.
Explicit human instructions can authorize a governance/CONTRACT revision, not silently erase
an existing frozen boundary. If sources conflict, STOP and report files/statements, affected task
and resolution owner; do not pick the interpretation that makes implementation easiest.

| Type | Permission (always limited by explicit paths) |
|---|---|
| CONTRACT | Shared contract/schema governance or evolution; review/freeze/version plan, no adjacent product implementation |
| BE | Backend/domain/repository/persistence and backend tests; not frontend integration or AI/model work |
| FE | UI/public-client/query integration and frontend/E2E tests; no invented API fields, backend/schema or AI changes |
| AI | Stateless capabilities/providers and AI/data tooling; no UI, public API redesign or application persistence |
| INTEGRATION | Explicit multi-owner wiring of already implemented layers; frozen contract sources remain read-only |

Shared contracts are not Backend property. A schema/semantic change requires a separate explicit
CONTRACT task. Normal BE/FE/AI tasks remain narrow; INTEGRATION is not unlimited full-stack authority.

## Mutation scope and STOP rules

Every task specifies `task_id`, `task_type`, `owner`, `feature`, `status`, `allowed_paths`,
`protected_paths`, `contract_mutation`, `cross_layer_mutation`, required reading and contracts.
Inspection outside allowed paths is permitted; modification is not. Protected paths win over
allowed paths. Another owner's implementation requires explicit allowed paths AND a task type
permitting cross-layer work; see [ownership](docs/implementation/ownership.md).

- No opportunistic refactors, formatting sweeps, renames, cleanup, upgrades or API/UI redesign.
- Passing tests does not authorize scope expansion.
- Do not implement adjacent layers merely to make a task "work end-to-end."
- STOP if a frozen contract cannot support the task, a protected/out-of-scope path must change,
  another owner's layer needs unauthorized work, shared semantics must break, sources conflict,
  or implementation would violate architecture or expand the task.
- Report blocker, why the task cannot legally fix it, smallest proposed follow-up and affected owners.
  Do not implement the blocked change or weaken contracts to pass tests.
- Capture/review the initial dirty-worktree baseline, preserve unrelated changes, run the
  [task-scope check](tasks/README.md#scope-check) and report its comparison mode/limits.
- Templates are not active tasks. Slice docs specify semantics, never an agent's file permissions.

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
Read [current project state](docs/report/current-state.md) to confirm current phase,
verified capabilities and active blockers before implementation.
Read [architecture](docs/architecture/app-architecture.md), the accepted
[technology stack](docs/engineering/tech-stack.md) and the active
[roadmap](docs/implementation/implementation-roadmap.md).
Distinguish VERIFIED, INFERRED, PROPOSED and TODO VERIFY.

## Current project state governance

`docs/report/current-state.md` is a living snapshot answering "Where is ReCut right now?"
It is NOT a changelog, diary, or architecture replacement.

### Precedence hierarchy

Use the single authority order in **Authority and task types** above; the documentation registry
links to it rather than defining a competing hierarchy.

`current-state.md` describes current implementation reality; it does NOT override
approved requirements, architecture decisions, API contracts, Database V1 or tech-stack
decisions. If repository reality conflicts with canonical SOTs, investigate and reconcile
`current-state.md`.

### Agent lifecycle obligations

1. **Before substantial implementation:**
   - Read [`docs/report/current-state.md`](docs/report/current-state.md).
   - Confirm the requested task is consistent with the current phase.
   - Do not reimplement work already marked VERIFIED or DONE.
   - If repository evidence contradicts `current-state.md`, investigate before coding.

2. **After every MATERIAL implementation:**
   - Run applicable validation commands (typecheck, tests, boundaries, docs, db checks).
   - Re-read `current-state.md` to avoid clobbering concurrent updates.
   - Update [`docs/report/current-state.md`](docs/report/current-state.md) as part of Definition of Done.
   - Replace stale state in-place; never append chronological changelog entries.
   - Record only empirical, verified results.
   - Update Current Phase, blockers, validation table and next concrete step when affected.
   - Never mark a phase DONE if required runtime validation was blocked, failed or not run.
     If implementation is complete but verification is blocked, explicitly record `IMPLEMENTED`
     with verification `BLOCKED` and the blocker reason.

3. **Material implementation definition:**
   Changes affecting one or more of: source code behavior, architecture boundaries,
   API contracts, database schema, migrations, persistence, infrastructure, AI capabilities,
   model/training pipelines, async jobs, auth, storage, production/runtime configuration,
   or tests that change implementation confidence.
   Non-material edits (typo fixes, comment updates, formatting-only doc changes, cosmetic
   refactors with no runtime/architecture impact) do not require updating `current-state.md`
   unless they alter true project state.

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
Inspect rendered UI for meaningful visual changes.
After material implementation, update [current state](docs/report/current-state.md) before
producing the final report. In the final report, state explicitly whether
`docs/report/current-state.md` was updated. Report audited paths, actual checks, warnings,
affected behavior and only genuine unresolved items.

Every task ends with the standard [task report](tasks/README.md#final-report): TASK, TYPE,
STATUS (DONE/PARTIAL/BLOCKED), SUMMARY, exact FILES CHANGED, ALLOWED PATH VIOLATIONS,
PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, actual VALIDATION,
BLOCKERS and smallest FOLLOW-UP TASKS. Distinguish task-local edits from pre-existing dirty work.
