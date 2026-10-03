# Repository path ownership

> SOT: path ownership and cross-owner mutation policy. Authority: [AGENTS](../../AGENTS.md).
> Dependencies: [module boundaries](../architecture/app-architecture.md#module-boundaries),
> [contract lifecycle](../../contracts/README.md), [tasks](../../tasks/README.md).

Developer 1 = BE/domain/persistence; Developer 2 = FE/UX/query/E2E; Developer 3 = AI/data/research.
SHARED means affected owners review together, not unilateral Backend ownership. GOV and DOCS
mean shared governance/documentation maintenance, not a fourth product developer. TOOLING
requires task-relevant recorded support or explicit primary scope. Reviewer roles below are not
GitHub account names. [Execution policy](../architecture/agent-execution-policy.md) separates
implementation autonomy from product/semantic authority.

## Ownership matrix

This table is also read by `scripts/check-task-scope.mjs`. First matching row wins; keep specific
rules above general ones. Patterns use exact paths, `*` within one path segment and `**` for
segments. Unmapped paths fail closed until ownership is reviewed. Rows cover existing paths;
`ai/**` also covers future AI/data work without creating those directories.

| Path | Primary Owner | Secondary Reviewer | Mutation Rule |
|---|---|---|---|
| `contracts/README.md` | GOV | BE + FE + AI | Contract governance only; no field authority |
| `contracts/AGENTS.md` | GOV | BE + FE + AI | Scoped guidance, not wire semantics |
| `contracts/openapi/**` | SHARED | Public: BE + FE; internal: BE + AI | CONTRACT task only |
| `contracts/schemas/**` | SHARED | Affected BE + FE + AI | CONTRACT task only |
| `contracts/generated/**` | GENERATED | Affected consumers | Authorized CONTRACT generation only; never hand-edit |
| `contracts/runtime.ts` | SHARED | BE + AI | Explicit CONTRACT or INTEGRATION validator/tooling work |
| `contracts/**` | SHARED | Affected consumers | Shared review and explicit task |
| `database/schema/**` | SHARED | BE + affected AI/FE | Approved persistence design; CONTRACT task only |
| `database/AGENTS.md` | GOV | BE + affected owners | Scoped governance, not DB design |
| `database/migrations/**` | BE | BE/domain + affected owners | Explicit forward migration; applied history immutable |
| `database/**` | BE | AI for vector/model implications | Approved DB design; no schema invention |
| `server/src/integrations/ai/**` | BE | AI | Application-side provider interface/adapter; no DB writes in providers |
| `server/src/shared/database/**` | BE | BE/domain | Physical mappings/config; approved logical design |
| `server/src/shared/persistence/**` | BE | BE/domain | Transactional repository implementations |
| `server/src/modules/**` | BE | Affected FE/AI boundary consumers | Domain, repository interfaces and explicit mapping |
| `server/src/workflows/**` | BE | AI/FE when affected | Application orchestration/jobs/lifecycle |
| `server/AGENTS.md` | GOV | BE | Scoped governance, not backend behavior |
| `server/src/AGENTS.md` | GOV | BE | Scoped source guidance, not backend behavior |
| `server/**` | BE | Affected boundary consumers | Backend/runtime only |
| `src/AGENTS.md` | GOV | FE | Scoped guidance, not UI behavior |
| `src/**` | FE | BE for public integration | UI, client/query/view state; no DB/provider access |
| `public/**` | FE | AI for actual generated-media provenance | Licensed demo/frontend assets only |
| `ai/**` | AI | BE for capability IO | Stateless capability/provider/data/model work; no app persistence |
| `tests/governance/**` | GOV | BE + FE + AI | Scope enforcement tests, not business fixtures |
| `tests/frontend/**` | FE | BE for transport semantics | Frontend tests |
| `tests/e2e/**` | FE | BE + AI for runtime integration | Browser tests; cross-layer fixes need INTEGRATION |
| `tests/database/**` | BE | BE/domain | Isolated persistence tests |
| `tests/fixtures/**` | SHARED | Affected test consumers | Explicit CONTRACT or INTEGRATION shared fixture change |
| `tests/*.test.ts` | BE | AI for capability policy tests | Existing backend/domain/contract regression tests |
| `tests/README.md` | DOCS | BE + FE + AI | Test documentation |
| `scripts/check-task-scope.mjs` | GOV | BE + FE + AI | Governance enforcement |
| `scripts/check-boundaries.mjs` | GOV | BE + FE + AI | Architecture guard; never weaken to pass product work |
| `scripts/check-docs.mjs` | GOV | Documentation maintainers | Documentation guard |
| `scripts/contracts.mjs` | SHARED | BE + FE + AI | Contract validation/generation; explicit task |
| `scripts/db/**` | BE | BE/domain | Explicit local/test database operations |
| `scripts/capture*.py` | FE | UX | Visual QA tooling |
| `scripts/download*` | FE | Licensing/provenance reviewer | Explicit asset maintenance |
| `scripts/**` | TOOLING | Affected developers | Explicit shared tooling scope; no incidental upgrades |
| `tasks/**` | GOV | Task owner + affected reviewers | Derive explicit approved intent; record necessary support, no new objective |
| `AGENTS.md` | GOV | BE + FE + AI | Canonical global governance |
| `CLAUDE.md` | GOV | BE + FE + AI | Thin tool adapter only |
| `.agents/**` | GOV | BE + FE + AI | Skills cannot expand task permission |
| `.bolt/**` | GOV | FE + governance | Legacy tool guidance, subordinate to AGENTS |
| `.github/**` | GOV | Affected developers | Explicit CI/governance configuration |
| `docs/**` | DOCS | Relevant SOT owner | Exact topic docs only; governance/architecture approval still required |
| `README.md` | DOCS | BE + FE + AI | Shared entrypoint; preserve unrelated edits |
| `package.json` | TOOLING | Affected developers | Shared scripts/dependencies; explicit authority |
| `package-lock.json` | TOOLING | Affected developers | Explicit dependency change only |
| `compose.yaml` | TOOLING | BE + DevOps | Explicit runtime/infrastructure task |
| `.env.example` | TOOLING | BE + security | Safe example only, never secrets |
| `.gitignore` | TOOLING | Affected developers | Shared tracked/ignored policy |
| `*.tsbuildinfo` | GENERATED | Build maintainers | Compiler output; never hand-edit |
| `dist/**` | GENERATED | Build maintainers | Build output; never hand-edit |
| `*.config.*` | TOOLING | Affected developers | Explicit shared build/test/tool config |
| `tsconfig*.json` | TOOLING | Affected developers | Explicit shared typecheck/build config |
| `index.html` | FE | BE for browser-safe runtime config | Frontend entrypoint |
| `components.json` | FE | UX | Existing UI tooling configuration |

## Mutation permission

Ownership is necessary, not sufficient. Mutations stay in primary expected paths (`allowed_paths`)
or documented necessary supporting paths; HARD_PROTECTED always wins. Normal BE/FE/AI tasks cannot
change another product owner's implementation even if listed. Relevant neutral docs/tests/local
tooling support follows the execution policy; no opportunistic architecture/governance-policy change.
GOVERNANCE_POLICY owns governance/docs/tooling, never business code; scoped AGENTS are GOV files.

CONTRACT tasks may modify explicitly approved shared sources/documentation/tooling, not product
implementation. INTEGRATION permits declared multi-owner code/tooling with
`cross_layer_mutation: true`; frozen contract source changes still require CONTRACT. Defaults for
normal implementation tasks are `contract_mutation: false`, `cross_layer_mutation: false`.
Generated output needs explicitly declared `generated_paths` and authorized generation in a
CONTRACT task; the path checker cannot prove how output was produced, so drift checks are mandatory.

AI tasks touching capabilities under `ai/` stay AI-only. Work that also changes the BE-owned
interface/adapter under `server/src/integrations/ai/` is a separately scoped INTEGRATION task, or
a preceding CONTRACT task if IO semantics change. Dataset/research contracts are distinct from
application schemas; do not create a new dataset/model folder just to satisfy the table.

## Review enforcement limits / CODEOWNERS

No CODEOWNERS or CI configuration exists at this audit. GitHub usernames/teams and branch rules
are **TODO CONFIGURE** by the repository maintainer. Do not create fictitious owners. A future
configured CODEOWNERS file should map BE/FE/AI paths to those actual teams and shared contracts
to affected reviewers. GitHub's listed owners alone do not guarantee approval by every affected
team; required shared sign-off must also be part of the review/branch-protection workflow.

For now, review the explicit task and run scope/contract/boundary gates locally. This is a
detective guard, not a security sandbox or automatic multi-party approval system.
