# QA Strategy

> **SOT:** ReCut validation layers, test contracts, E2E flow, visual QA, accessibility, and reporting.
> **Does not own:** Product semantics, demo values, architecture, or implementation order.
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md), [`../demo/canonical-demo.md`](../demo/canonical-demo.md), [`../design/design-system.md`](../design/design-system.md)

The repository has lint/typecheck/build, Node tests via tsx, Vitest/React Testing Library,
PostgreSQL Testcontainers integration coverage, and Playwright. The Product Information →
Product Profile path has automated browser coverage; later Generation stages still require
the broader E2E coverage described below.

## 0. Backend testcase-first gate

Before behavioral BE implementation, define and use the task's
[Test Contract](backend-test-contract.md): source-grounded Given/When/Then matrix, DB effects,
Case-ID automated tests and a pre-change baseline. Final validation traces each required case
to actual assertions/results; setup failure is not meaningful RED and unavailable execution is
not PASS. The SOT includes safe fixture rules, preserved-behavior exceptions and oracle-change policy.

## 1. Static Validation

Run the repository's actual commands:

| Check | Command | Pass condition |
|---|---|---|
| Lint | `npm run lint` | Exit 0; report warnings |
| Typecheck | `npm run typecheck` | Exit 0 |
| Production build | `npm run build` | Exit 0; report bundle warnings |

Also run `npm run test`, `npm run contracts:validate`, `npm run contracts:check`,
`npm run boundaries:check`, `npm run docs:check`, `npm run ai:check`,
`npm run test:frontend`, `npm run db:test`, and `npm run test:e2e` when their runtime
dependencies are available.
Foundation tests cover owned HTTP operations, errors, durable idempotency/recovery,
profile versions, rejected AI output and controlled-plan locks/lineage.
New Generation integrations must add approval, stale version, job refresh/retry/cancel
and prerequisite tests. Static boundary checks do not replace dependency review.

## 2. Domain Integrity

### Semantic Chain Integrity Test

Future automated tests must assert:

```text
weakRegion.id
== selectedHypothesis.weakRegionId

selectedIntervention.hypothesisId
== selectedHypothesis.id

selectedIntervention.targetRegionId
== weakRegion.id

every generated variant.hypothesisId
== selectedHypothesis.id

every generated variant.interventionId
== selectedIntervention.id

all changed properties
⊆ selectedIntervention.allowedChanges

winner
== result derived from experimentResults and the configured winner rule

learning
== context + selected intervention + experiment winner + actual outcome
```

Canonical fixture assertions:

- Scene, segment, weak-region, and variant timestamps match the
  [canonical demo](../demo/canonical-demo.md).
- Control is unchanged.
- Traffic allocation totals 100%.
- No variant has a winner before experiment completion.
- Current-experiment outcomes are absent from Stage 1–6 fixtures and initial
  memory.
- Save-to-memory creates at most one record per experiment ID.

State-machine tests cover every transition and reject skipping prerequisites.

## 3. E2E

### Product Profile vertical slice — automated

`tests/e2e/product-profile.spec.ts` exercises Product input submission through the public API,
job polling, generated Profile display, refresh recovery, Profile confirmation, and a second
refresh of the approved state. It runs against the production frontend bundle, Fastify, and
PostgreSQL with the deterministic fake provider. It captures 375×812, 768×1024, 1440×900,
and 1920×1080 screenshots for visual inspection.

### Full Generation journey — required, not yet automated

Automated happy path:

```text
Dashboard
→ Tải lên
→ Phân rã
→ Dòng thời gian
→ Căn chỉnh
→ Giả thuyết
→ Tái tạo
→ Thử nghiệm
→ Học hỏi
→ Confidence Memory
```

Required assertions:

- Demo disclosure is visible on pipeline routes.
- Completed/current/unlocked/locked stepper states are correct.
- Player controls, scene selection, timeline selection, and chart tooltip work.
- Evidence and AI reasoning are separately labeled.
- Exactly one intervention is committed.
- Locked regions do not change across variants.
- Experiment cannot start without valid Control, variants, KPI, and 100% traffic.
- Winner appears only after completion.
- Saved learning appears in Confidence Memory after refresh.

Also test direct future URLs, back-navigation, persisted refresh, empty states,
and interrupted experiment recovery.

## 4. Visual QA

Target viewports:

- 375×812
- 768×1024
- 1366×768
- 1440×900
- 1920×1080

Inspect:

- Sidebar and topbar stability
- Pipeline stepper labels, states, and horizontal behavior
- Vietnamese text clipping and wrapping
- Page-level and table overflow
- Chart labels, legends, tooltip readability, and scale clarity
- 9:16 media ratio and controls
- Card hierarchy and spacing
- Primary CTA placement and disabled/selected states
- Evidence/AI/diagnostic/winner color semantics
- Current semantic theme consistency, including existing restrained canvas ambience

Follow the exact visual contract in the
[design system](../design/design-system.md).

### Accessibility Smoke Checks

- Keyboard traversal reaches all meaningful controls in logical order.
- Focus is visible on player, stepper, selections, dialogs, and CTAs.
- Buttons and icon controls have accessible names.
- Selected, weak, completed, locked, and winner states are not color-only.
- Text and control contrast meet WCAG AA.
- Reduced viewport height does not hide the only primary action.

## Cross-cutting Acceptance

- No dead primary CTA.
- No future-stage outcome leakage.
- No simulated result displayed as observed ground truth.
- No estimated uplift presented as guaranteed causal uplift.
- No route reachable before its business prerequisites.
- No hidden change outside the selected intervention's allowed properties.
- No application task is complete based only on a successful build.

## Validation by Change Type

| Change | Minimum validation |
|---|---|
| Documentation only | Naming, links, scope, `git diff --check` |
| Store/domain logic | Lint, typecheck, domain tests, transition tests |
| Product/Profile API slice | Contracts, backend tests, DB integration, frontend tests, Playwright refresh recovery |
| Single-stage UI | Static checks, affected interactions, affected route visual QA |
| Pipeline-wide | All static/domain checks, full E2E, three viewports |
| Media | Static checks, mock + real player flow, cleanup, console review |
| Experiment/learning | Semantic chain, leakage, lifecycle, persistence, E2E |

## Completion Report

Report:

- Files and behavior audited
- Changes implemented
- Commands with exit codes and relevant warnings
- Browser routes and viewports inspected
- Genuine unresolved issues only
