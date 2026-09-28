---
name: api-contract
description: Design or evolve ReCut public API and internal AI contracts, generated types and DTO mappings.
---

# api-contract

## Purpose and use

Design or evolve ReCut public API and internal AI contracts, generated types and DTO mappings.

## Required context

Read [root AGENTS](../../../AGENTS.md), [engineering/api-contract.md](../../../docs/engineering/api-contract.md) and
[architecture](../../../docs/architecture/app-architecture.md). For stack implications, read
[technology stack](../../../docs/engineering/tech-stack.md). Consult the
[registry](../../../docs/index.md) for additional topic-specific sources.

## Audit and implementation workflow

Identify consumers and representation differences. Edit canonical schema/spec first; validate, regenerate, update BE/AI/FE in impact order, then test errors and compatibility. Never patch generated types manually.

## Protected areas

Keep unrelated changes, approved artifacts and demo facts intact. Contracts/architecture
changes require task scope; generated code is regenerated only. Never edit secrets,
production configuration or migrations merely to pass a test. This skill does not authorize
external mutations or expand the user's request.

## Validation

From repository root, use relevant actual commands:

```text
npm run contracts:validate
npm run contracts:generate
npm run contracts:check
npm run typecheck
npm run test
```

## Acceptance and report

Specs/types/runtime match; no private fields exposed or hidden endpoint drift.
Report audited paths, implemented behavior, actual validation results and remaining limits.
