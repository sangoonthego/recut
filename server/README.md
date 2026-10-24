# Backend guide

## Architecture Overview

Modular Monolith + Clean Architecture + Hexagonal/Ports & Adapters. IMPLEMENTED: app/infrastructure/Foundation; others LEGACY_RETAINED.

## Where New Code Goes

TARGET: only real capability layers:

```text
server/src/
|-- main.ts
|-- app/
|   |-- bootstrap/
|   |-- composition/
|   `-- server/
|-- modules/
|   `-- <feature>/
|       |-- domain/
|       |-- application/
|       |   |-- use-cases/
|       |   `-- ports/
|       |-- adapters/
|       |   |-- inbound/http/
|       |   `-- outbound/
|       |       |-- persistence/
|       |       |-- ai/
|       |       `-- external/
|       `-- index.ts
|-- infrastructure/
|   |-- database/
|   |-- config/
|   `-- queue/
`-- shared/kernel/
```

| Layer | Responsibility |
|---|---|
| Domain | Pure entities/rules/invariants |
| Application/use-cases | Business orchestration |
| Application/ports | Repository/provider interfaces |
| Inbound HTTP | Fastify validation/DTO mapping |
| Outbound persistence | Drizzle/PostgreSQL repositories |
| Outbound AI | Adapters implementing provider ports |
| Infrastructure | Technical clients/config/scheduler |
| App/composition | Dependency injection/module assembly |
| Shared/kernel | Neutral reused primitives |

## How to Implement a New Feature

FUTURE Control Script: BE NOT YET IMPLEMENTED; five contract-only operations. Approved task example under `modules/control-script/`: `domain` invariants; `application/use-cases` operations; `application/ports` repository/AI ports; `adapters/outbound/{persistence,ai}` implementations; `adapters/inbound/http` routes. Wire `app/composition`; tests: `tests/*.test.ts`, `tests/database/`. Test Contract/baseline first; frozen contracts, no invented endpoints.

## Dependency Rules

```text
HTTP Adapter -> Application -> Domain
Outbound Adapter -> Application Ports
Composition -> Concrete Implementations
```

Domain: No Fastify/Drizzle/provider SDK/generated DTOs. Application: no concrete infrastructure. Routes: no SQL/business rules. No raw DB rows as DTOs, AI business-DB writes, deep cross-module/cyclic imports or export-all barrels. Factories: no startup side effects.

## Legacy Migration Policy

Legacy under `server/src/`: `workflows/`, `shared/persistence/`, `integrations/ai/`, `fastify-app.ts`. Profile/Setup/Angle/Job remain legacy. New code follows TARGET. Move only with approval/behavior tests; retain aliases until consumers migrate.

## Validation Checklist

Swagger: [usage](../tasks/BE-SWAGGER-UI-01.md#usage).

Repo root:

```text
npm run typecheck
npm run boundaries:check
npm run contracts:validate
npm run contracts:check
node --import tsx --test tests/backend-architecture.test.ts
npm run db:test
npm run test:governance
npm run docs:check
npm run task:check -- --task TASK-ID --validate
git diff --check
```

DB: owned Testcontainers when applicable; no shared Neon/reset/destructive operations. Scope: original baseline (`--validate` is metadata-only). PowerShell: `npm.cmd`.

## Authoritative References

[AGENTS](../AGENTS.md), [backend skill](../.agents/skills/backend/SKILL.md), [placement](../docs/architecture/app-architecture.md#placement-and-imports), [ownership](../docs/architecture/app-architecture.md#path-ownership).
