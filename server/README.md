# Backend guide

## Architecture Overview

Modular Monolith + Clean Architecture + Hexagonal/Ports & Adapters. IMPLEMENTED: app/infrastructure/Foundation/Control Script MVP; others LEGACY_RETAINED.

Local run: [PowerShell setup, auth and troubleshooting](../README.md#setup-and-run).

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

Control Script MVP IMPLEMENTED in `modules/control-script/`, wired in `app/composition`. Tests: `tests/*.test.ts`, `tests/database/`. The contract-only freeze tag is historical. Consent/replay/takeover stay FUTURE. Test Contract and baseline first. Pin authorized isolated work to a candidate under the [contract lifecycle](../contracts/README.md#lifecycle-and-mutation-policy).

## Dependency Rules

```text
HTTP Adapter -> Application -> Domain
Outbound Adapter -> Application Ports
Composition -> Concrete Implementations
```

Domain: No Fastify/Drizzle/provider SDK/generated DTOs. Application: no concrete infrastructure. Routes: no SQL/business rules. No raw DB rows as DTOs, AI business-DB writes, deep cross-module/cyclic imports or export-all barrels. Factories: no startup side effects.

## Legacy Migration Policy

Legacy under `server/src/`: `workflows/`, `shared/persistence/`, `integrations/ai/`, `fastify-app.ts`. Move only with approval/behavior tests; retain aliases until consumers migrate.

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
npm run task:check
git diff --check
```

DB: owned Testcontainers. No shared Neon mutation or destructive operations. Review the diff against `HEAD` or `--base`. Use `--task` for historical records. PowerShell: `npm.cmd`.

## Authoritative References

[AGENTS](../AGENTS.md), [backend skill](../.agents/skills/backend/SKILL.md), [placement](../docs/architecture/app-architecture.md#placement-and-imports), [ownership](../docs/architecture/app-architecture.md#path-ownership).
