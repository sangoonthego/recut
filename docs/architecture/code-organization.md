# ReCut Code Organization

> SOT: source placement and target dependency direction. Runtime sequences remain in
> [application architecture](app-architecture.md); permission remains in [AGENTS](../../AGENTS.md),
> [ownership](../implementation/ownership.md) and the approved [task](../../tasks/README.md).
> Adopted by [TASK-ARCH01](../../tasks/TASK-ARCH01.md). No product semantics are changed.

## Architecture Principles

Business rules point inward. Technology plugs in from the outside. Features own their code.
Frontend is Feature-first / Feature-Sliced-lite; backend is a Modular Monolith with Clean
Architecture and Hexagonal / Ports & Adapters principles. They need not have identical trees.
Prefer business-capability names over vague Manager/Helper/Service files. Do not rename stable
code for aesthetics. A passing test does not authorize moving another owner's code.

## Repository Overview

VERIFIED current runtime roots: `src/` frontend, `server/src/` backend, `ai/` stateless capability
work, `contracts/` wire SOT, `database/` approved schema/migrations, `tests/` regression suites.
TARGET trees below are placement rules, not a claim that migration occurred. Create only folders
with real responsibilities/code; never scaffold empty future modules to imitate a diagram.

## Frontend Architecture

TARGET:

```text
src/app/{router,providers,layouts,bootstrap}
src/features/<feature>/{model,api,queries,ui,pages,index.ts,README.md}
src/shared/{ui,lib,config}
src/infrastructure/{http,auth,env,telemetry}
```

`app` composes routes/providers and features. Feature `model` contains pure types, transformations
and rules; `api` maps generated public DTOs and uses transport; `queries` owns TanStack Query
hooks/mutations/invalidation; `ui` owns feature components; `pages` route presentation.
Optional pure `domain`/`application` layers are justified only by complex feature rules.
Do not force them onto simple React/API features. Pure layers do not use React/Query.

Query owns authoritative server snapshots; React owns temporary forms/selection; Zustand owns
local/demo/UI state only. Storage may preserve non-authoritative drafts/preferences, not business
truth. Preserve the intentionally separate existing demo. Use generated public DTOs at API edges;
never invent duplicate transport types or access backend/internal AI implementations.

## Backend Architecture

TARGET:

```text
server/src/app/{bootstrap,composition,server}
server/src/modules/<module>/domain/
server/src/modules/<module>/application/{use-cases,ports}
server/src/modules/<module>/adapters/inbound/http/
server/src/modules/<module>/adapters/outbound/{persistence,ai,external}
server/src/modules/<module>/{index.ts,README.md}
server/src/infrastructure/{database,openai,queue,config,logging,observability}
server/src/shared/kernel/
```

Domain owns entities, value objects, errors and pure invariants. Application owns use cases,
orchestration and ports it needs; it depends on domain and application-local interfaces/types.
Inbound HTTP validates transport/auth, maps DTO → application input, invokes a use case and maps
result/error → DTO/status. Outbound adapters implement ports using PostgreSQL/AI/external tech.
Generic infrastructure provides clients/config/logging, not feature lifecycle decisions.
`app` is the composition root; it selects concrete adapters, not domain/application.

Domain must not import generated transport DTOs, HTTP concepts, frameworks or infrastructure.
Application must not import concrete Fastify/Drizzle/pg/OpenAI/Python-HTTP/S3 adapters. Separate
application types from transport types; map explicitly at adapters, including internal AI IO.

## Contracts

[Contract registry](../../contracts/README.md) owns lifecycle. Public SOT:
`contracts/openapi/public.json`; internal capability SOT: `contracts/openapi/internal-ai.json`
and `contracts/schemas/foundation.json`. Generated public/internal TypeScript is derived output.
Validate sources and runtime IO; regenerate only under authorized CONTRACT scope, then drift-check.
Never hand-edit output, duplicate DTOs or infer a new endpoint from a folder name.

## Database

[Database V1](../../database/README.md) owns DB semantics. Logical schema, physical mappings and
migration ledger remain separate from the public API. Database row ≠ domain entity ≠ public DTO
≠ AI contract. Accepted historical migrations are immutable; approved changes use forward
migrations and DB tests. No destructive migration/reset without explicit target authorization.

## Future ML / Python Boundary

TARGET only: application → VideoGenerationPort → outbound Python adapter → private Python ML
service. Python owns training/inference/CV/heavy video compute; Node/TypeScript remains authority
for projects, jobs, experiments, variants, approval, provenance and validation status. Python
does not write business tables or own workflow transitions. No service/package is installed by
this document; future capabilities need approved tasks, IO contracts and recovery semantics.

## Dependency Direction

```text
FE app → feature pages/ui → queries → api → HTTP infrastructure → public API
                          ↘ pure model/domain
BE app composes inbound HTTP → application/use-cases → domain
                             application/ports ← outbound adapters → infrastructure
```

Arrows mean permitted dependency, not permission to modify a path. Core never chooses a concrete
outer adapter. Generic shared/infrastructure must not import feature business modules. Cross-
module consumers use intentional public surfaces; cyclic feature/module dependencies are forbidden.

## File Placement Matrix

All paths below are TARGET, relative to `src/` or `server/src/`; use only what a feature needs.

| Need | Frontend | Backend |
|---|---|---|
| Page / React component | `features/<f>/pages` / `ui` | — |
| Query hook/mutation | `features/<f>/queries` | — |
| Pure model / business rule | `features/<f>/model` or optional `domain` | `modules/<m>/domain` |
| Use case | Optional feature `application` | `modules/<m>/application/use-cases` |
| Repository/provider port | Optional pure feature interface | `modules/<m>/application/ports` |
| Public API adaptation / DTO mapper | `features/<f>/api` | `modules/<m>/adapters/inbound/http` |
| Fastify route/controller | — | `modules/<m>/adapters/inbound/http` |
| PostgreSQL repository | — | `modules/<m>/adapters/outbound/persistence` |
| AI / Python / external adapter | — | `modules/<m>/adapters/outbound/ai` or `external` |
| HTTP browser transport | `infrastructure/http` | — |
| DB pool / OpenAI client | — | `infrastructure/database` / `openai` |
| Environment/config | `infrastructure/env` | `infrastructure/config` |
| Reused neutral UI / utility | `shared/ui` / `lib` | Small pure `shared/kernel` |
| Composition | `app` | `app` |

## Import Rules

- All FE: no BE/database/internal-AI/provider SDK imports, PostgreSQL calls or secrets.
- Pure FE model/domain/application: no React/Query, outer feature/UI/API/infrastructure code;
  generated transport/contracts are adapter concerns. API must not depend on queries/UI/pages.
- BE domain: pure own domain and neutral kernel only; no generated types, framework, adapters,
  persistence, AI runtime or infrastructure. Application: own core/ports/kernel only.
- Adapters depend inward and on tech; inbound must not import concrete outbound implementations.
- Canonical modules/features must not deep-import another's implementation or legacy internals.
- Static/dynamic/type imports and re-exports obey the same rules; type-only imports are not exempt.

`npm run boundaries:check` uses TypeScript AST and configured alias/relative resolution. It
preserves current FE/BE/AI checks; canonical paths get the stricter rules above and cycle checks.
Canonical computed `import()`/`require()` dependencies fail closed. Legacy paths retain existing
rules, not a claim of pure-layer compliance. No blanket allowlist is installed.
The checker is not full dataflow/security analysis: runtime aliasing/eval/injected loaders,
semantic business decisions, package internals and whether a neutral filename hides business
rules still need review. Existing contract drift checks remain separate.

## Shared Folder Rules

Shared requires demonstrated reuse by multiple features, business neutrality and a clear generic
responsibility. Button/Spinner/cn/formatDate are candidates; CreativeAngleCard, ProductProfileMapper,
VariantValidator and CreativeSetupRules belong to their feature. Do not create universal
shared/types.ts or generic helpers.ts/services.ts dumping grounds. A business-specific filename is
a review signal, not a reliable machine classifier. Neutral shared cannot depend on feature code.

## Module Public API Rules

Significant features/modules expose intentional `index.ts` exports, not automatic export-all barrels.
Other consumers use that index. Within a module, direct imports are fine. Before adding an export,
audit callers/cycles and whether it leaks framework, persistence or transport into core.
Core should normally coordinate other modules through a local port rather than importing their
implementation/public surface. Existing repository cross-imports are legacy, not a precedent.

## Testing Placement

Prefer colocated pure domain/use-case tests when supported by the actual runner/config; adding a
test file does not guarantee discovery. Current Node suite discovers root `tests/*.test.ts`;
frontend Vitest uses `tests/frontend/`; DB integration uses `tests/database/`; Playwright uses
`tests/e2e/`; governance Node tests use `tests/governance/*.test.mjs`. Preserve these locations.
Do not invent `tests/integration/` or mass-move tests. Future colocation needs an explicitly scoped
discovery change. Test invariants/negative paths/ownership/idempotency, not folder aesthetics.

## README Requirements

Significant feature/module READMEs state purpose, responsibilities/non-responsibilities, actual
public interfaces/dependencies/SOT/invariants/tests, current placement and target placement.
Use [module template](../templates/module-readme.md); no README for every tiny folder. A README
does not grant task permissions or claim unimplemented directories already exist.

## Migration / Adoption Strategy

New code follows target now. Existing code migrates only when materially touched within an
approved task; preserve behavior/contracts/recovery and add needed tests. No big-bang refactor.
TASK-ARCH01 moved zero product files. Existing placements are deliberately retained:

| VERIFIED current / LEGACY_PLACEMENT | TARGET / TODO MIGRATE |
|---|---|
| `src/App.tsx`, `main.tsx`, `layout/` | App router/providers/layout/bootstrap |
| `src/pages/`, feature components/hooks/API mapping/demo models | Owning feature pages/ui/queries/api/model after ownership audit |
| `src/components/ui/`, generic `src/lib/` | Neutral `shared/ui` / `lib` after reuse audit |
| `src/api/client.ts` and transport errors | Generic `infrastructure/http`; feature APIs/queries separate |
| BE `workflows/` services | Owning module application/use-cases; remove concrete adapter dependencies via ports |
| BE `modules/*/repository.ts` | Application ports plus distinct core models; generated DTO coupling must be mapped out |
| BE `modules/product/mappers.ts`, workflow mappers | Inbound HTTP DTO adapters |
| BE `shared/persistence/`, `modules/job` file storage | Owning module outbound/persistence, regression adapter stays explicit |
| BE `shared/database/`, entry/composition files | Infrastructure/database and app composition |
| BE `integrations/ai/` | Feature outbound/ai, generic SDK client infrastructure/openai |
| Mixed BE `shared/` error/auth/http helpers | Kernel vs infrastructure/inbound classified per responsibility |

This table is not authority for a migration. Legacy contract-aware repository snapshots remain
working adapter seams, not framework-independent target domain entities.

## Forbidden Patterns

Business rules/SQL in HTTP controllers; frontend OpenAI/DB calls; framework/provider types in core;
raw DB rows as DTOs; handwritten transport duplicates; authoritative Zustand/storage caches;
feature rules in shared; circular/deep cross-feature dependencies; infrastructure owning lifecycle;
vague unrelated helper/service/type dumping grounds; empty future modules; cosmetic mass moves.

## Examples

New ConfirmCreativeAngle rule → module domain; confirmation orchestration → application/use-cases;
CreativeAngleRepository/Provider → application/ports; PostgresCreativeAngleRepository → outbound/
persistence; provider implementation → outbound/ai; Fastify DTO/status mapper → inbound/http.
Frontend CreativeAngleCard → feature/ui; useCreativeAngleState → queries; public DTO mapping → api.
These are placement examples, not new implementations or authorized product tasks.

## Agent Checklist

Before creating/moving a source file: resolve approved task, read this SOT, nearest scoped AGENTS
and module README; identify feature owner/responsibility; classify business vs tech, inbound vs
outbound, genuine shared reuse; identify allowed dependencies/public API and proving tests.
If ownership is unclear, audit the registry/actual responsibility first; use the
[execution policy](agent-execution-policy.md) to classify necessary support vs a new cross-owner
product decision. Run scope/boundaries/affected validation; inspect meaningful UI changes.
Update affected current-state facts only after applicable validation PASS and verified final state.
