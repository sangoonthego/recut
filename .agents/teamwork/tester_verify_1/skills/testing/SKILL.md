---
name: testing
description: Validate ReCut cross-layer contracts, job recovery, controlled variants or affected UI behavior.
---

# testing

## Purpose and use

Validate ReCut cross-layer contracts, job recovery, controlled variants or affected UI behavior.

## Required context

Read [root AGENTS](../../../../../AGENTS.md), [quality/qa-strategy.md](../../../../../docs/quality/qa-strategy.md) and
[architecture](../../../../../docs/architecture/app-architecture.md). For selected test/runtime
tools, read [technology stack](../../../../../docs/engineering/tech-stack.md). Consult the
[registry](../../../../../docs/index.md) for additional topic-specific sources.
For backend scenarios/baselines, read [Test Contract](../../../../../docs/quality/backend-test-contract.md).

## Audit and implementation workflow

Inspect package scripts and changed paths before choosing checks. For behavioral BE work, derive
Given/When/Then cases from approved sources before implementation and map them to Case-ID tests.
Run a pre-change baseline and distinguish behavioral RED from infrastructure failure; preserve
the source-grounded oracle through the final run. Test observable behavior and negative paths,
not just file wording. Use isolated temporary data; never use the shared Neon URL for mutations.
Add regression assertions for demonstrated failures and separate domain/HTTP tests from browser coverage.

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
npm run contracts:validate
npm run contracts:check
npm run ai:check
npm run boundaries:check
npm run docs:check
```

## Acceptance and report

Report exact commands/results and coverage limits; no invented PASS or skipped failures.
Report audited paths, implemented behavior, actual validation results and remaining limits.
For BE report case-level baseline/final coverage and any NOT_RUN/UNAVAILABLE acceptance gate.
