---
name: recut-domain
description: Audit or change ReCut Generation domain semantics, experiment invariants or canonical vocabulary.
---

# recut-domain

## Purpose and use

Audit or change ReCut Generation domain semantics, experiment invariants or canonical vocabulary.

## Required context

Read [root AGENTS](../../../AGENTS.md), [product/pipeline-contract.md](../../../docs/product/pipeline-contract.md) and
[architecture](../../../docs/architecture/app-architecture.md). For stack implications, read
[technology stack](../../../docs/engineering/tech-stack.md). Consult the
[registry](../../../docs/index.md) for additional topic-specific sources.

## Audit and implementation workflow

Trace Generation vs Optimizer routes, selected hypothesis/intervention, locks and artifact versions. Compare terminology against engineering/project-structure.md before renaming. Implement the smallest authorized domain change; keep canonical demo numbers unchanged.

## Protected areas

Keep unrelated changes, approved artifacts and demo facts intact. Contracts/architecture
changes require task scope; generated code is regenerated only. Never edit secrets,
production configuration or migrations merely to pass a test. This skill does not authorize
external mutations or expand the user's request.

## Validation

From repository root, use relevant actual commands:

```text
npm run test
npm run typecheck
```

## Acceptance and report

One changed variable, no early winner, preserved lineage and explicit simulated evidence.
Report audited paths, implemented behavior, actual validation results and remaining limits.
