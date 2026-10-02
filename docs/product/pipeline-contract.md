# Pipeline Contract

> **SOT:** Canonical pipeline, stage responsibilities, product invariants, and controlled experiment semantics.
> **Does not own:** Demo numbers, implementation state shape, or visual styling.
> **Depends on:** [`product-scope.md`](product-scope.md)

## Generation — primary current pipeline

### User-facing workflow

The primary UI has five steps: **Sản phẩm → Thiết lập creative → Creative Angle →
Script & Storyboard → Biến thể**. Product Information and Product Profile are input
and inline review states of **Sản phẩm**, not separate navigation steps. Confirming
the persisted Profile completes that step. Setup saves and confirms the current
brief before advancing; Angle selection remains tentative until explicit confirmation.

The mapping is presentation-only: internal stages, artifact versions, immutable
approval, API readiness and Review/Export/Test responsibilities remain unchanged.
Review is not a standalone primary UI step. Server-backed Script/Storyboard and
Variants navigation may show an explicit unavailable state until implemented; it
must not silently route real projects into local demo generation. Completion comes
from current backend artifacts, never from visiting a URL.

### Internal domain stages (unchanged)

| Stage | Responsibility |
|---:|---|
| 1. Product Information | Capture product source/brief without inventing claims |
| 2. Product Profile | Establish a structured versioned product understanding |
| 3. Creative Setup | Set channel, audience, format and constraints |
| 4. Creative Angle | Select a justified angle/hypothesis |
| 5. Control Script / Storyboard | Approve an immutable control script version |
| 6. Controlled Video Variant Generation | Change one variable under one intervention; preserve locks |
| 7. Review / Export / Test | Compare, package and evaluate; no premature winner |

One hypothesis → ONE intervention → ONE changed variable + locked variables →
controlled variants. Same intervention/control regenerates a new variant version in
the same experiment; a different intervention requires a new experiment. Important
artifacts retain provenance and immutable approved-version references.

Backend owns authoritative API workflow state and business validation. AI proposes
structured outputs, never business state. Long operations use durable jobs; retry
does not create another job/experiment/variant. Current UI simulation and actual
implementation limits are documented in [architecture](../architecture/app-architecture.md).

## Optimizer — retained eight-stage pipeline

| Stage | Input | Responsibility | Output | Unlocks |
|---:|---|---|---|---|
| 1. Tải lên | Creative, optional performance file, project metadata | Establish the project and disclose simulated analysis | Project ready for analysis | Phân rã |
| 2. Phân rã | Project creative | Identify scenes, transcript/OCR signals, product, and creative functions | Deterministic decomposition | Dòng thời gian |
| 3. Dòng thời gian | Decomposed scenes | Assemble functional segments and synchronized inspection | Functional timeline | Căn chỉnh |
| 4. Căn chỉnh | Timeline and performance/reference evidence | Align moments to KPIs and identify the weakest justified region | Weak region plus observed evidence | Giả thuyết |
| 5. Giả thuyết | Weak region and evidence | Separate observation from reasoning; choose one justified intervention | Selected hypothesis and intervention | Tái tạo |
| 6. Tái tạo | Selected intervention and locked variables | Remake only the target region and generate controlled variants | Control plus comparable variants | Thử nghiệm |
| 7. Thử nghiệm | Control, variants, KPI config | Run a clearly labeled deterministic simulated experiment | Results, winner, confidence | Học hỏi |
| 8. Học hỏi | Experiment outcome | Derive and save a contextual learning | Learning record in confidence memory | Next experiment |

## Optimizer Value Chain

```text
Creative
↓
Decomposition
↓
Functional Timeline
↓
Performance Alignment
↓
Weak Region
↓
Observed Evidence
↓
Hypothesis
↓
ONE Intervention
↓
Localized Remake
↓
Controlled Variants
↓
Experiment
↓
Outcome
↓
Learning
```

## Evidence Contract

```text
Observation + Evidence + Reference/Prior → Hypothesis
```

- Observation states what was detected.
- Evidence contains the measured or deterministic fixture facts.
- Reference/prior provides context and must be labeled as such.
- Hypothesis explains a possible reason; it is not causal ground truth.
- Evidence and AI reasoning must remain visually and semantically separate.

## ONE Intervention Contract

Every experiment has exactly:

- One selected hypothesis
- One intervention
- One target region
- One controlled change family

Variants may change parameter values inside that intervention. They must not
test unrelated variables. All unaffected creative regions, product claims,
offer, audience, destination, and experiment conditions remain locked.

## Experiment Contract

- A Control must exist and remain unchanged.
- All variants test the same hypothesis and intervention.
- Traffic allocation totals 100%.
- The primary KPI and winner rule are set before the experiment starts.
- A winner does not exist before experiment completion.
- Earlier stages must not display outcome, winner, purchases, final confidence,
  or current-experiment learning.
- Simulated progress and results are always disclosed as deterministic demo data.

Canonical mock values are owned only by the
[canonical demo](../demo/canonical-demo.md).

## Learning Contract

A saved learning derives from:

```text
context
+ selected hypothesis
+ selected intervention
+ actual experiment winner
+ actual outcome
+ confidence
```

It records scope and confidence, preserves the simulation disclosure, and does
not generalize beyond the tested context without further evidence.

## Progression Invariants

- A stage unlocks only after its prerequisite output exists.
- Completed stages remain distinguishable and revisitable.
- A current route does not itself prove business progression.
- Primary CTAs must perform their transition and navigation; they cannot be dead.
- Direct URL access must respect the same prerequisites as stepper navigation.
