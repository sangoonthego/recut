# Implementation Roadmap

> **SOT:** ReCut implementation status, phase order, dependencies, invariants, exit criteria, and validation scope.
> **Does not own:** Product rules, canonical values, architecture boundaries, visual details, or QA procedures.
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md), [`../architecture/app-architecture.md`](../architecture/app-architecture.md), [`../demo/canonical-demo.md`](../demo/canonical-demo.md), [`../quality/qa-strategy.md`](../quality/qa-strategy.md)

## Current engineering foundation — 2026-09-17

Generation is the primary current flow; the nine phases below remain the legacy
Optimizer roadmap, not evidence that Generation features are absent.
The frontend/demo are retained. OpenAPI/generated types, a local async product-profile
backend slice, stateless AI simulation capabilities, controlled-plan validation and
Node tests now exist. The FE is not switched to API-backed state.

Next phase: production-backed Generation product-profile vertical slice, with agreed
identity/transactional persistence and explicit opt-in FE job/refresh integration.
Exit requires contract compatibility, authorization, restart/retry tests and UI recovery QA.
Video model training/rendering and unrelated Optimizer changes are outside this phase.

## Legacy Optimizer baseline (historical, not a current validation result)

- Stage 3–8 pages and routes exist.
- The current React/Vite/Zustand/component architecture is reusable.
- Main technical blocker: pipeline state progression and unlock semantics.
- Main product blocker: inconsistent evidence-to-learning chain.
- Main demo blocker: future outcome leakage and multi-variable variants.
- Automated foundation tests now exist; full-pipeline UI/E2E coverage remains pending.

## Baseline Gate — Documentation Bootstrap

This documentation task is a prerequisite and is not one of the nine
implementation phases.

Exit criteria:

- Documentation registry and topic ownership exist.
- `AGENTS.md` references topic SOTs.
- `CLAUDE.md` references `AGENTS.md` without duplicating it.
- Canonical demo facts have one owner.
- No overlapping SOT declarations or broken internal links remain.

## Phase 1 — Canonical Demo Contract

**Goal:** Make every deterministic fixture tell one coherent experiment story.

**Depends on:** Baseline documentation gate.

**Primary files/modules:** `src/data/`, `SceneSVG`, media labels, initial memory
fixtures, related domain types.

**Required invariants:**

- Implement [`../demo/canonical-demo.md`](../demo/canonical-demo.md) exactly.
- One weak region connects to one hypothesis and one intervention.
- Variants differ only by `proofPreviewStartTime`.
- Current-experiment winner, outcome, and learning are absent before completion.

**Exit criteria:** Weak region → evidence → hypothesis → intervention → variants
→ experiment → learning is internally consistent.

**Validation:** Canonical-value review and Semantic Chain Integrity Test fixture
contract from the [QA strategy](../quality/qa-strategy.md).

## Phase 2 — Pipeline State Machine

**Goal:** Fix progression, highest-unlocked stage, CTA transitions, and route
guards.

**Depends on:** Phase 1.

**Primary files/modules:** Zustand store, `PipelineStepper`, route configuration,
Dashboard shortcuts, Stage 1–8 CTAs.

**Required invariants:**

- URL is navigation state; `pipelineStage` is business progression.
- Completed, current, future unlocked, and future locked are distinct.
- `highestUnlockedStage` is derived rather than persisted twice.
- Direct URL access and stepper access use the same prerequisites.
- Retire duplicate `currentStep` state if it has no independent purpose.

**Exit criteria:** Every CTA records its stage output before navigation and a
fresh user can reach Stage 8 without state gaps.

**Validation:** Store transition tests, route-guard matrix, back-navigation,
refresh, and full manual stepper traversal.

## Phase 3 — Timeline + Alignment

**Goal:** Complete Stage 3 and Stage 4 inspection and transitions.

**Depends on:** Phase 2.

**Primary files/modules:** Timeline page, Alignment page, MockAdPlayer,
performance chart/storyboard components, timeline/performance fixtures.

**Required invariants:**

- Scene, segment, filmstrip, and player time remain synchronized.
- Duration derives from creative/timeline data.
- Stage 3 produces `TIMELINE_READY`.
- Weak-region UI derives from canonical evidence.
- Storyboard and performance moments align on the same timeline.
- Stage 4 produces `ALIGNED`; charts do not mix unreadable scales.

**Exit criteria:** Users can inspect and select the canonical weak region with
clear evidence and proceed through both transitions.

**Validation:** Interaction checks, chart tooltip checks, timestamp integrity,
responsive visual QA, and transition tests.

## Phase 4 — Diagnosis Contract

**Goal:** Enforce Observed Evidence → Hypothesis → valid intervention candidates.

**Depends on:** Phase 3.

**Primary files/modules:** Hypothesis types/fixtures, Hypothesis page, store
selection actions, diagnostic selectors.

**Required invariants:**

- Add stable `weakRegionId`, `hypothesisId`, and `targetRegionId` relationships.
- Observed evidence stays separate from AI reasoning.
- Intervention choices belong to the selected hypothesis and region.
- Changing hypothesis invalidates incompatible intervention selection.
- Estimated uplift is explicitly labeled estimated/prior-based.

**Exit criteria:** Exactly one valid hypothesis/intervention pair is committed by
the Stage 5 primary CTA.

**Validation:** Relationship tests, selection/reset interactions, copy/semantic
review, and direct-route prerequisite checks.

## Phase 5 — ONE Intervention Enforcement

**Goal:** Make localized remake and controlled variants scientifically coherent.

**Depends on:** Phase 4.

**Primary files/modules:** Remake page, remake types, variant generation fixture,
timeline locks, Control/Variant preview.

**Required invariants:**

- One hypothesis, intervention, target region, and change family.
- Every changed property is a subset of `allowedChanges`.
- Only `proofPreviewStartTime` differs in the canonical variants.
- Locked regions and business variables remain unchanged.
- Generation requires a committed intervention.

**Exit criteria:** A Control-to-variant diff proves that no unrelated property
changed.

**Validation:** Semantic Chain Integrity Test, structural variant diff, preview
inspection, and locked-region interaction checks.

## Phase 6 — Experiment Leakage Removal

**Goal:** Prevent future outcomes from appearing before experiment completion.

**Depends on:** Phase 5.

**Primary files/modules:** Variant fixtures/types, SceneSVG/media artwork,
Dashboard copy, initial confidence memory, remake previews.

**Required invariants:**

- No preassigned winner.
- No future CTR uplift, purchases, CPA, or final confidence in Stage 1–6.
- Initial memory excludes the current experiment learning.
- Winner is derived only from completed experiment results.

**Exit criteria:** Repository search and UI traversal find no current-experiment
outcome before Stage 7 completion.

**Validation:** Forbidden-leakage search, fixture assertions, and pre-experiment
visual walkthrough.

## Phase 7 — Test + Learn

**Goal:** Complete stable Stage 7 simulation and Stage 8 derived learning.

**Depends on:** Phase 6.

**Primary files/modules:** Experiment page, Learn page, Zustand experiment
lifecycle, experiment fixtures/types, confidence memory.

**Required invariants:**

- Config derives from actual Control and variants; traffic totals 100%.
- Simulation status survives or safely recovers from navigation/refresh.
- Winner follows the configured rule and completed results.
- Learning derives from context, selected hypothesis/intervention, winner,
  outcome, and confidence.
- Save-to-memory is idempotent for one experiment.

**Exit criteria:** Stage 7 completes deterministically, Stage 8 displays derived
facts, and the saved record appears in Confidence Memory.

**Validation:** Lifecycle tests, start/fast-forward/reload flows, result lookup by
ID, memory persistence, and simulation disclosure review.

## Phase 8 — Real MP4 Demo Wiring

**Goal:** Make upload and playback real enough for a prototype demonstration
while analysis remains simulated.

**Depends on:** Phase 2; integrate after stable Stage 7–8 behavior.

**Primary files/modules:** Upload page, store upload state, MockAdPlayer,
object-URL lifecycle, Stage 2/3 media wiring.

**Required invariants:**

- Selected MP4 reaches the player.
- `URL.createObjectURL` is created once and revoked on replacement/unmount.
- Real-video time, seek, duration, and scene synchronization work.
- Simulated analysis remains clearly disclosed.
- MockAdPlayer remains the offline fallback.

**Exit criteria:** A local MP4 can be selected, previewed, analyzed with disclosed
mock behavior, and inspected in later stages without URL leaks.

**Validation:** Upload/replace/cleanup checks, real-video controls, fallback flow,
and browser memory/console smoke review.

## Phase 9 — QA Automation

**Goal:** Protect the complete ReCut product loop.

**Depends on:** Phases 1–8.

**Primary files/modules:** Test configuration, store/domain tests, one E2E spec,
visual baselines or review procedure, validation scripts.

**Required invariants:**

- State transitions and semantic-chain relationships are automated.
- One E2E happy path covers Stage 1 → 8 → Confidence Memory.
- No dead primary CTA, leakage, or undisclosed simulation.
- Visual and accessibility checks cover target desktop viewports.

**Exit criteria:** Required static, domain, E2E, visual, and accessibility checks
pass and can be run from documented commands.

**Validation:** Execute the complete [QA strategy](../quality/qa-strategy.md) and
record commands, exit codes, browser coverage, and unresolved risks.
