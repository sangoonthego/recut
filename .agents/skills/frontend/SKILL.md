---
name: frontend
description: Implement ReCut frontend workflow or API integration changes while preserving the current theme and demo.
---

# frontend

## Purpose and use

Implement ReCut frontend workflow or API integration changes while preserving the current theme and demo.

## Required context

Read [root AGENTS](../../../AGENTS.md), [engineering/design-system.md](../../../docs/engineering/design-system.md) and
[architecture](../../../docs/architecture/app-architecture.md). For dependencies and server
state choices, read [technology stack](../../../docs/engineering/tech-stack.md). Consult the
[registry](../../../docs/index.md) for additional topic-specific sources.

## Audit and implementation workflow

Read src/AGENTS.md. Audit routes, local store partialization and fixtures; identify local UI vs server state. Use existing components and generated public client. Preserve demo mode; add explicit job recovery/error UX only within task scope.

## Protected areas

Keep unrelated changes, approved artifacts and demo facts intact. Contracts/architecture
changes require task scope; generated code is regenerated only. Never edit secrets,
production configuration or migrations merely to pass a test. This skill does not authorize
external mutations or expand the user's request.

## Validation

From repository root, use relevant actual commands:

```text
npm run lint
npm run typecheck
npm run test
npm run build
npm run boundaries:check
```

## Acceptance and report

Affected interactions work; meaningful visual changes have responsive light/dark inspection, no clipping or fabricated completion.
Report audited paths, implemented behavior, actual validation results and remaining limits.
