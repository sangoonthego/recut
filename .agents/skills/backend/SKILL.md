---
name: backend
description: Implement ReCut backend modules, jobs, ownership checks or persistence using canonical contracts.
---

# backend

## Purpose and use

Implement ReCut backend modules, jobs, ownership checks or persistence using canonical contracts.

## Required context

Read [root AGENTS](../../../AGENTS.md), [engineering/api-contract.md](../../../docs/engineering/api-contract.md) and
[architecture](../../../docs/architecture/app-architecture.md). For runtime and persistence
choices, read [technology stack](../../../docs/engineering/tech-stack.md). Consult the
[registry](../../../docs/index.md) for additional topic-specific sources.
For behavioral changes, read [backend Test Contract](../../../docs/quality/backend-test-contract.md).

## Audit and implementation workflow

Read server/AGENTS.md. Trace handler→workflow→domain→repository and current lock/transaction semantics.
Before behavioral code, prepare the active task's source-grounded Test Contract, author/reuse Case-ID
tests and record the pre-change baseline. Implement against those assertions; do not rewrite the
oracle to fit incorrect code. Apply ownership and business validation before persistence. Cover
retry replay, interruption and invalid outputs; retain local-only limitations unless migration is authorized.

## Protected areas

Keep unrelated changes, approved artifacts and demo facts intact. Contracts/architecture
changes require task scope; generated code is regenerated only. Never edit secrets,
production configuration or migrations merely to pass a test. This skill does not authorize
external mutations or expand the user's request.

## Validation

From repository root, use relevant actual commands:

```text
npm run contracts:check
npm run lint
npm run typecheck
npm run test
npm run boundaries:check
```

## Acceptance and report

No duplicate command artifacts, cross-owner leaks or bypassed controlled-change rules; startup/recovery checked.
Report audited paths, implemented behavior, actual validation results and remaining limits.
Report Test Contract revision, baseline and required-case coverage; unavailable execution is not PASS.
