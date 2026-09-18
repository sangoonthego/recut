---
name: ai-pipeline
description: Implement or evaluate ReCut structured AI capabilities and controlled-variant planning boundaries.
---

# ai-pipeline

## Purpose and use

Implement or evaluate ReCut structured AI capabilities and controlled-variant planning boundaries.

## Required context

Read [root AGENTS](../../../AGENTS.md), [architecture/app-architecture.md](../../../docs/architecture/app-architecture.md) and
[architecture](../../../docs/architecture/app-architecture.md). Consult the
[registry](../../../docs/index.md) for additional topic-specific sources.

## Audit and implementation workflow

Read ai/AGENTS.md and internal contracts. Audit capability callers and provenance. Keep provider adapters stateless, validate structured IO, then let BE enforce business rules. Distinguish planner/validator from future trained video generator; no training or paid calls without authority.

## Protected areas

Keep unrelated changes, approved artifacts and demo facts intact. Contracts/architecture
changes require task scope; generated code is regenerated only. Never edit secrets,
production configuration or migrations merely to pass a test. This skill does not authorize
external mutations or expand the user's request.

## Validation

From repository root, use relevant actual commands:

```text
npm run ai:check
npm run contracts:check
npm run typecheck
npm run test
npm run boundaries:check
```

## Acceptance and report

Structured outputs and provenance verified; no business DB ownership; mock vs real model coverage explicit.
Report audited paths, implemented behavior, actual validation results and remaining limits.

