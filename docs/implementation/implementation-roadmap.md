# Implementation Roadmap

> **SOT:** ReCut implementation phase order, dependencies, phase invariants, outputs, exit gates, and validation scope for the current **Generation Mode** implementation.
>
> **Does not own:** Product rules, canonical domain values, detailed architecture boundaries, visual design specifications, model-training protocols, or QA procedures.
>
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md), [`../architecture/app-architecture.md`](../architecture/app-architecture.md), [`../demo/canonical-demo.md`](../demo/canonical-demo.md), [`../quality/qa-strategy.md`](../quality/qa-strategy.md), and [`../report/current-state.md`](../report/current-state.md).

---

## 1. Current implementation direction

ReCut is currently implementing **Generation Mode for Beauty/Skincare short-form ads**.

Canonical internal implementation stages (not the primary UI step count):

```text
1. Product Information
2. Product Profile
3. Creative Setup
4. Creative Angle
5. Control Script / Storyboard
6. Controlled Video Variant Generation
7. Review / Export / Test
```

The primary UI presents **Sản phẩm → Thiết lập creative → Creative Angle →
Script & Storyboard → Biến thể**. Profile review is inline within Sản phẩm;
internal stage responsibilities and exit gates above remain unchanged.

Core product invariant:

```text
Evidence / Context
        ↓
Hypothesis
        ↓
ONE Intervention
        ↓
ONE Changed Variable
        ↓
Locked Variables
        ↓
Controlled Variants
```

ReCut must not drift into:

- generic AI video generation;
- viral-score prediction;
- views/likes prediction as primary ground truth;
- uncontrolled multi-variable variants;
- full autonomous campaign optimization;
- unrelated domains outside the approved Beauty/Skincare scope.

---

## 2. Completed engineering baseline — Product Profile Vertical Slice

The **Product Profile vertical slice is the verified implementation baseline** and is **not counted as one of the ten roadmap phases below**. The deterministic fake-provider path now passes contract, PostgreSQL, backend, frontend, refresh-recovery, and Playwright gates. The optional real OpenAI adapter is implemented but remains runtime-unverified without local credentials/model configuration.

Verified baseline:

```text
Product Input UI
        ↓
Generated OpenAPI Client
        ↓
Fastify Backend
        ↓
Product Workflow
        ↓
PostgreSQL Product
        ↓
Persistent Job
        ↓
Product Intelligence Capability
        ↓
AI Runtime Validation
        ↓
ai_runs Provenance
        ↓
Product Profile Version
        ↓
TanStack Query
        ↓
Product Profile UI
        ↓
Refresh Recovery
```

### Baseline output

```text
Confirmed Product Profile
```

### Baseline exit gate

The Product Profile slice satisfied these applicable gates on 2026-09-29:

- FE ↔ BE contract is working;
- Product/Profile state is backend-authoritative;
- PostgreSQL persistence works;
- `jobs` and `ai_runs` are integrated;
- AI output is runtime validated;
- Product Profile version persists;
- browser refresh restores state;
- backend/database integration tests pass;
- Product Profile Playwright E2E passes;
- relevant module README policies and `current-state.md` are updated.

Creative Setup (Phase 1) and Creative Angle (Phase 2) are DONE. The next authorized slice is
Control Script / Storyboard (Phase 3), with `CONTROL_SCRIPT_READY = YES`. See the living
current-state snapshot for empirical validation; this does not implement Phase 3.

---

# 3. Generation Mode — Ten-Phase Implementation Roadmap

```text
VERIFIED BASELINE
Product Profile complete
      ↓
PHASE 1
Creative Setup
      ↓
PHASE 2
Creative Angle
      ↓
PHASE 3
Control Script + Storyboard
      ↓
PHASE 4
Creative Context + Pattern Retrieval
      ↓
PHASE 5
ONE Intervention Selection
      ↓
PHASE 6
Experiment + A/B/C Variant Planning
      ↓
PHASE 7
Controlled Video Generation
      ↓
PHASE 8
Variant Validation
      ↓
PHASE 9
Render + Packaging
      ↓
PHASE 10
Compare + Export + Test Ready
      ↓
FINAL OUTPUT
Control + Variant A + Variant B + Variant C
ready for controlled testing
```

---

## Phase 1 — Creative Setup Vertical Slice

**Implementation status: DONE.** Backend-authoritative confirmation and refresh recovery verified.

**Goal:** Turn the confirmed Product Profile into a persisted, versioned creative brief that constrains all later reasoning and generation.

**Depends on:** Product Profile baseline.

### Input

```text
Confirmed Product Profile
```

### Primary modules / data

- Creative Setup UI;
- generated OpenAPI client;
- Creative Setup backend module/workflow;
- `creative_setup_versions`;
- TanStack Query server state;
- rule-based validation;
- optional lightweight AI assistance only where justified.

### Implementation

Capture and persist fields such as:

```text
objective
platform
duration
aspect ratio
language
tone
CTA
creative constraints
claim/safety constraints
```

Flow:

```text
Product Profile
      ↓
Creative Setup UI
      ↓
OpenAPI Contract
      ↓
Backend Validation
      ↓
Creative Setup Version
      ↓
PostgreSQL
      ↓
FE Read / Refresh Recovery
```

### Required invariants

- Creative Setup is versioned.
- Backend is authoritative.
- Frontend does not persist business state only in Zustand.
- Later phases consume the confirmed setup version, not an uncommitted draft.
- No heavy video-generation AI is introduced here.

### Output

```text
Confirmed Creative Setup Version
```

### Exit criteria

- create/update/read/confirm flow works;
- data survives refresh;
- invalid setup values are rejected consistently;
- integration and E2E tests pass.

### Validation

- OpenAPI contract validation;
- persistence integration tests;
- form/error-state tests;
- refresh-recovery E2E.

---

## Phase 2 — Creative Angle Generation

**Implementation status: DONE (2026-10-01).** Exactly three grounded simulated candidates,
explicit ONE confirmation, PostgreSQL persistence/history and hard-reload recovery verified.
`CREATIVE_ANGLE_STATUS = DONE`; `CONTROL_SCRIPT_READY = YES`. Real Creative Angle LLM is not implemented.

**Goal:** Generate a small set of structured strategic creative-angle candidates and allow the user to select exactly one direction for the Control creative.

**Depends on:** Phase 1.

### Input

```text
Confirmed Product Profile
+
Confirmed Creative Setup
```

### Primary modules / data

- `CreativeReasoningProvider`;
- fake deterministic provider for tests;
- real LLM adapter behind the same interface;
- `creative_angles`;
- `ai_runs`;
- Creative Angle UI.

### Implementation

```text
Product Profile
+
Creative Setup
      ↓
CreativeReasoningInput
      ↓
CreativeReasoningProvider
      ↓
Runtime-validated candidates
      ↓
Persist Creative Angles
      ↓
User selects ONE angle
```

Candidate examples:

```text
Problem-first
Benefit-first
Demo-first
```

### Required invariants

- Candidate output is structured and runtime validated.
- One selected angle becomes the downstream source of truth.
- Provider-specific SDK types do not leak into domain/API layers.
- Selection is persisted and recoverable.

### Output

```text
Selected Creative Angle
```

### Exit criteria

- candidate generation succeeds;
- candidates persist;
- user can select exactly one;
- selected angle restores after refresh;
- AI provenance is recorded.

### Validation

- AI contract tests;
- provider fake/real adapter tests;
- persistence integration tests;
- angle selection E2E.

---

## Phase 3 — Control Script + Storyboard

**Goal:** Produce the canonical **Control Creative specification** that later variants must preserve except for the selected intervention.

**Depends on:** Phase 2.

### Input

```text
Product Profile
+
Creative Setup
+
Selected Creative Angle
```

### Primary modules / data

- Script Generation capability;
- `scripts`;
- `script_scenes`;
- Script/Storyboard editor;
- scene-role/timing validation.

### Implementation

Generate a functional scene structure such as:

```text
Hook
Problem
Solution / Product Reveal
Demo
Proof / Testimonial
Offer
CTA
```

Flow:

```text
Selected Angle
      ↓
ScriptGenerationProvider
      ↓
Structured Script
      ↓
Script Scenes
      ↓
Storyboard
      ↓
User Review / Edit
      ↓
Confirm Control Script
```

### Required invariants

- Script and scene timing are structured.
- Functional roles are explicit.
- User edits produce a deliberate version/state transition.
- Confirmed Control Script becomes the reference for later controlled experiments.

### Output

```text
Confirmed Control Script
+
Confirmed Storyboard
+
Structured Script Scenes
```

### Exit criteria

- script generation and editing work;
- scenes persist;
- timing is internally consistent;
- confirmed control version is immutable or version-safe for experiment creation.

### Validation

- structured-output tests;
- scene timing integrity tests;
- persistence tests;
- script-edit/confirm E2E.

---

## Phase 4 — Creative Context + Pattern Retrieval

**Goal:** Convert the Control specification into a structured Creative Context / Creative DNA and retrieve relevant Beauty/Skincare evidence and references.

**Depends on:** Phase 3.

### Input

```text
Product Profile
Creative Setup
Selected Angle
Control Script
Storyboard
Available Product Assets
```

### Primary modules / data

- feature extraction;
- Creative DNA;
- Pattern Memory;
- retrieval pipeline;
- embeddings/reranker where justified;
- `patterns`;
- `pattern_embeddings`;
- `pattern_retrievals`;
- `evidence_items`.

### Implementation

Extract structured features such as:

```text
category
objective
hook_type
product_reveal_time
demo_start
proof_type
CTA
face_present
motion_first3s
text_density
scene timing
```

Then retrieve references filtered by context:

```text
Beauty/Skincare category
product type
objective
platform
duration
creative structure
```

Evidence chain:

```text
Observation
+
Evidence
+
Reference
+
Hypothesis candidate
```

### Required invariants

- Performance Prior is not treated as causal ground truth.
- Reach/views/likes are not treated as creative-quality ground truth.
- Retrieved patterns are context-filtered.
- Evidence and AI reasoning remain distinguishable.
- Retrieval provenance is persisted.

### Output

```text
Evidence-backed Creative Context
+
Top-K Relevant Patterns / References
```

### Exit criteria

- Creative DNA is generated;
- relevant references are retrievable;
- evidence items are traceable to source/context;
- no unsupported causal claim is introduced.

### Validation

- feature-extraction checks;
- retrieval relevance evaluation;
- metadata-filter tests;
- evidence-chain review.

---

## Phase 5 — ONE Intervention Selection

**Goal:** Convert evidence into a small set of justified intervention candidates and commit exactly one intervention for the experiment.

**Depends on:** Phase 4.

### Input

```text
Creative Context
+
Retrieved Patterns
+
Evidence Items
```

### Primary modules / data

- Intervention Planning / Ranking capability;
- rules;
- `intervention_candidates`;
- intervention-selection UI.

### Implementation

Example candidates:

```text
Move product reveal earlier
Increase motion in the hook
Move demo before proof
```

Every candidate should contain:

```text
observation
evidence
reference
hypothesis
target region
changed variable
allowed change
locked variables
```

User then commits exactly one intervention.

### Required invariants

- ONE hypothesis family.
- ONE selected intervention.
- ONE target change family.
- Candidate explanation uses evidence without claiming observational causality.
- Changing hypothesis invalidates incompatible intervention selection.

### Output

```text
Selected ONE Intervention
```

Example:

```text
Move product reveal:
5.8s → earlier
```

### Exit criteria

- candidates are evidence-backed;
- user selects exactly one;
- target region and changed variable are explicit;
- locked variables are defined before experiment planning.

### Validation

- semantic relationship tests;
- hypothesis/intervention compatibility tests;
- selection/reset tests;
- direct-route prerequisite tests.

---

## Phase 6 — Experiment + A/B/C Variant Planning

**Goal:** Turn the selected intervention into a controlled experiment with a Control and three planned variants.

**Depends on:** Phase 5.

### Input

```text
Confirmed Control Script
+
Selected ONE Intervention
+
Target Region
+
Changed Variable
+
Locked Variables
```

### Primary modules / data

- Experiment Planning;
- Variant Planning;
- `experiments`;
- `variants`;
- experiment/variant contract validation.

### Implementation

Example:

```text
Control
product_reveal_time = 5.8s

Variant A
product_reveal_time = 2.5s

Variant B
product_reveal_time = 1.8s

Variant C
product_reveal_time = 1.2s
```

Locked example:

```text
hook wording
CTA
offer
voice
brand identity
creative angle
duration
script meaning
visual style
```

### Required invariants

- Control + A/B/C test the **same hypothesis**.
- A/B/C differ only within the selected intervention's allowed change family.
- Locked variables are explicit.
- No variant changes an unrelated business/creative variable.
- Variant plans are validated before any expensive video generation starts.

### Output

```text
Experiment Plan
+
Control Specification
+
Variant A Plan
+
Variant B Plan
+
Variant C Plan
```

### Exit criteria

- structural diff proves only the allowed variable changes;
- all variant plans satisfy constraints;
- experiment lineage is persisted;
- generation requests can be created deterministically.

### Validation

- controlled-diff tests;
- locked-variable tests;
- experiment contract tests;
- lineage/persistence tests.

---

## Phase 7 — Controlled Video Generation

**Goal:** Generate the actual raw Control/Variant video artifacts while preserving locked variables and applying the planned intervention.

**Depends on:** Phase 6.

### Input

```text
Control Script
Storyboard
Product Assets
Experiment Plan
Variant A/B/C Plans
Locked Variables
Reference Style / Context
```

### Primary modules / data

Node side:

- generation jobs;
- orchestration;
- experiment/variant state;
- provider adapters;
- provenance.

Python / media side when required:

- Python 3.12;
- PyTorch;
- Transformers;
- Diffusers;
- PEFT / LoRA;
- Accelerate;
- OpenCV;
- FFmpeg;
- video-model/provider adapters.

### Architecture

```text
Node Backend
      ↓
Generation Job
      ↓
VariantGenerationRequest
      ↓
Python Worker / Video Provider
      ↓
Model / Adapter / Inference
      ↓
Raw Video Artifact
      ↓
Backend records lineage/status
```

### Model strategy

Implementation order:

```text
Pretrained model / API
      ↓
Controlled prompting / conditioning
      ↓
Baseline generation
      ↓
Evaluate controllability
      ↓
LoRA / Adapter fine-tuning only if justified
```

### Required invariants

- Node owns business state.
- Python/media workers do not mutate business state directly.
- Generation is tied to one experiment and one variant plan.
- Provider/model provenance is recorded.
- Fine-tuning is not introduced merely because it is available.

### Output

```text
Raw Control Video
+
Raw Variant A
+
Raw Variant B
+
Raw Variant C
```

### Exit criteria

- all required raw artifacts are generated or have explicit failure states;
- lineage to experiment/variant is complete;
- retry/failure behavior is controlled;
- outputs are ready for validation.

### Validation

- provider contract tests;
- job lifecycle tests;
- artifact existence/integrity checks;
- provenance checks;
- controlled-generation evaluation.

---

## Phase 8 — Variant Validation

**Goal:** Verify that every generated variant changed the intended intervention and preserved required locked variables before it can be rendered/exported.

**Depends on:** Phase 7.

### Input

```text
Control
+
Raw Variant A/B/C
+
Experiment Plan
+
Locked Variables
```

### Primary modules / data

- `variant_validations`;
- rule-based validation;
- CV;
- OCR;
- ASR;
- embeddings/CLIP-like similarity where justified;
- technical media checks.

### Validation dimensions

#### Intervention validation

Example:

```text
Target:
product reveal <= 2.5s

Detected:
2.2s

PASS
```

#### Locked-variable validation

Check relevant invariants such as:

```text
hook preserved
CTA preserved
offer preserved
product identity preserved
brand preserved
voice preserved
duration within tolerance
```

#### Technical validation

```text
duration
resolution
FPS
aspect ratio
audio
frame integrity
codec/container readability
```

#### Visual / semantic validation

Use only models/checks justified by the specific variable being validated.

### Required invariants

- Generation success does not imply validation success.
- FAIL variants cannot silently proceed to final export.
- Validation result is persisted with evidence.
- Regeneration preserves experiment lineage.

### Output

For each variant:

```text
PASS
WARNING
or
FAIL
```

### Exit criteria

- Control and all test-ready variants satisfy required validation;
- failed variants are regenerated/repaired or explicitly excluded;
- validation evidence is persisted.

### Validation

This phase is itself the validation gate and must also have automated tests for its rules and failure paths.

---

## Phase 9 — Render + Packaging

**Goal:** Convert validated raw artifacts into deterministic platform-ready final video files.

**Depends on:** Phase 8.

### Input

```text
Validated Control
+
Validated Variant A/B/C
+
Audio/TTS
+
Captions
+
Brand Assets
+
Render Configuration
```

### Primary modules / data

- FFmpeg/media compositor;
- optional TTS adapter;
- caption/text overlays;
- asset composition;
- `renders`.

### Implementation

```text
Validated Raw Video
      ↓
FFmpeg / Composition
      ↓
Audio / TTS
      ↓
Caption / Text Overlay
      ↓
Brand Assets
      ↓
Final MP4
```

Default short-form target where applicable:

```text
9:16
1080×1920
MP4
H.264
AAC
~30 FPS
```

Exact export settings remain owned by the media/export specification.

### Required invariants

- Same deterministic render policy applies across Control/A/B/C.
- Render must not introduce a new experimental variable.
- Output metadata is recorded.
- Failed renders have explicit status and retry path.

### Output

```text
Control.mp4
Variant-A.mp4
Variant-B.mp4
Variant-C.mp4
```

### Exit criteria

- all required final videos exist;
- media files pass technical checks;
- rendering does not violate locked-variable constraints;
- render records persist.

### Validation

- FFmpeg/media smoke tests;
- codec/container checks;
- aspect-ratio/resolution checks;
- final locked-variable spot checks.

---

## Phase 10 — Compare + Export + Test Ready

**Goal:** Present Control and A/B/C as one controlled experiment package and export everything needed for external testing.

**Depends on:** Phase 9.

### Input

```text
Control.mp4
Variant-A.mp4
Variant-B.mp4
Variant-C.mp4
Experiment Plan
Validation Results
Render Metadata
```

### Primary modules / data

- Compare UI;
- Export workflow;
- `exports`;
- experiment manifest;
- validation manifest.

### Compare UI must expose

```text
Control
Variant A
Variant B
Variant C

Selected intervention
Changed value per variant
Locked variables
Validation status
Experiment lineage
```

### Export package

Expected conceptual package:

```text
control.mp4
variant-a.mp4
variant-b.mp4
variant-c.mp4
experiment.json
validation.json
manifest/readme
```

Example experiment semantics:

```json
{
  "hypothesis": "Earlier product reveal may improve early creative clarity",
  "intervention": "move_product_reveal",
  "control": {
    "product_reveal_time": 5.8
  },
  "variants": {
    "A": 2.5,
    "B": 1.8,
    "C": 1.2
  },
  "locked_variables": [
    "hook",
    "CTA",
    "offer",
    "voice",
    "brand_identity"
  ]
}
```

### Required invariants

- Exported variants belong to one experiment.
- No preassigned winner is included.
- No causal uplift claim is included before controlled test results exist.
- Every exported variant has acceptable validation status.
- Experiment manifest identifies exactly what changed and what stayed locked.

### Final output

```text
Control
+
Variant A
+
Variant B
+
Variant C
+
Experiment Manifest
+
Validation Results
+
Final Render Metadata
=
READY FOR CONTROLLED TESTING
```

### Exit criteria

The Generation Mode roadmap reaches its first major implementation completion when:

- Control + A/B/C are all available;
- all required variants pass validation;
- locked variables are preserved within defined tolerances;
- MP4 files are platform-ready;
- experiment/validation manifests are complete;
- user can compare and export the full creative pack;
- no winner/outcome is invented before real testing.

### Validation

- compare/export E2E;
- export package integrity test;
- manifest/variant lineage checks;
- no-outcome-leakage check;
- final media QA.

---

# 4. Engineering Milestones

The ten phases are grouped into four delivery milestones.

## Milestone A — Creative Specification

**Phases:** 1–3

```text
Product Profile
      ↓
Creative Setup
      ↓
Creative Angle
      ↓
Control Script + Storyboard
```

### Outcome

ReCut knows:

- what product is being advertised;
- the creative objective and constraints;
- which strategic angle is selected;
- what the canonical Control creative should say and show.

---

## Milestone B — Experiment Design

**Phases:** 4–6

```text
Creative Context
      ↓
Pattern Retrieval
      ↓
Evidence
      ↓
ONE Intervention
      ↓
Control + A/B/C Variant Plan
```

### Outcome

ReCut knows:

```text
WHAT should change
WHERE it should change
WHY it is justified
WHAT must stay locked
HOW A/B/C vary within the same hypothesis
```

---

## Milestone C — Generation Engine

**Phases:** 7–8

```text
Controlled Video Generation
      ↓
Variant Validation
```

### Outcome

ReCut has real generated Control/A/B/C artifacts and evidence that the intended intervention was applied while required locked variables were preserved.

---

## Milestone D — Test Readiness

**Phases:** 9–10

```text
Render + Packaging
      ↓
Compare
      ↓
Export
```

### Outcome

```text
Control
+
Variant A
+
Variant B
+
Variant C
```

are technically valid, packaged, traceable, and ready for controlled external testing.

---

# 5. Global Definition of Done

A phase is not `DONE` merely because its UI exists or an endpoint returns HTTP 200.

Each implementation phase must satisfy all applicable layers:

```text
Contract
+
Backend Workflow
+
Persistence
+
AI Capability if required
+
Frontend Integration
+
Runtime Validation
+
Tests
+
Refresh/Recovery where relevant
+
README governance
+
current-state.md update
```

Every material phase must distinguish:

- **VERIFIED** — runtime/code evidence exists;
- **INFERRED** — likely from code structure but not runtime-proven;
- **ASSUMED** — required assumption due to missing evidence;
- **TODO VERIFY** — requires validation before being marked done.

---

# 6. Cross-Phase Dependency Rules

Do not implement the roadmap as:

```text
all FE
→ all BE
→ all AI
→ integrate at the end
```

Implement one vertical slice at a time:

```text
Contract
→ Backend
→ Persistence
→ AI boundary
→ Frontend
→ Tests
→ Recovery
→ Phase exit gate
→ Next phase
```

No phase may silently depend on future state.

Examples:

- Creative Angle must not assume a Script already exists.
- Pattern Retrieval must not use future experiment outcomes.
- Intervention Selection must not preassign a winning variant.
- Video Generation must not mutate the experiment definition.
- Validation must not rewrite failed results into success.
- Export must not invent performance uplift.

---

# 7. Async / Job Policy

Long-running work should use explicit job state.

Canonical business lifecycle:

```text
QUEUED
RUNNING
SUCCEEDED
FAILED_RETRYABLE
FAILED_FINAL
CANCELLED
```

User-facing stages may include:

```text
ANALYZING
PLANNING
GENERATING
VALIDATING
RENDERING
```

Job execution architecture may evolve, but business state must remain durable and backend-authoritative.

Before Phase 7, durable async execution becomes a hard requirement because video-generation workloads may be long-running and process-crash-sensitive.

---

# 8. AI / ML Boundary

Node / TypeScript owns:

```text
business workflow
AI orchestration
provider adapters
contracts
prompt/config version
jobs
lineage
provenance
persistence decisions
```

Python / ML owns:

```text
training
fine-tuning
video inference
CV
media preprocessing
model-specific compute
```

Python must not become the source of truth for:

```text
experiments
variants
selected intervention
locked variables
job status
business lineage
```

---

# 9. Controlled-Variant Scientific Guardrail

The central requirement for Phase 5 onward is:

```text
ONE Hypothesis
      ↓
ONE Intervention
      ↓
ONE Changed Variable / Change Family
      ↓
Control + A/B/C
      ↓
Locked Variables Preserved
```

Valid example:

```text
Control: product reveal = 5.8s
A:       product reveal = 2.5s
B:       product reveal = 1.8s
C:       product reveal = 1.2s
```

Invalid example:

```text
A: earlier product reveal
B: different CTA
C: different hook
```

The invalid example changes multiple experimental factors and cannot be presented as a controlled test of one intervention.

---

# 10. Evidence and Causality Guardrail

ReCut may use:

- observed first-party performance when available;
- AdsTrace-derived temporal performance research;
- TikTok Top Ads references;
- Creative Patterns;
- historical/reference priors.

But:

```text
Correlation ≠ Causation
Performance Prior ≠ Observed Ground Truth
Reach ≠ Creative Quality
Views/Likes ≠ CTR/CVR/ROAS
```

Without a controlled experiment, ReCut must phrase intervention logic as a **hypothesis**, not a proven causal conclusion.

---

# 11. README Governance Requirement

Important architectural modules should contain concise `README.md` files documenting:

1. purpose;
2. responsibilities;
3. non-responsibilities;
4. public interfaces;
5. dependencies;
6. source of truth;
7. allowed dependency direction;
8. invariants;
9. testing expectations;
10. forbidden anti-patterns.

Do not create README files for every small folder.

Prioritize modules such as:

```text
contracts/
database/
server/
server/src/modules/
server/src/workflows/
server/src/integrations/ai/
ai/
src/api/
core Generation feature folders
tests/
```

Each phase should update the README of any module whose responsibility materially changes.

---

# 12. Roadmap Completion State

When Phase 10 is complete, the first full Generation Mode implementation target is:

```text
                         EXPERIMENT
                              │
                       ONE INTERVENTION
                              │
                ┌─────────────┼─────────────┐
                │             │             │
             CONTROL          A             B             C
                │             │             │             │
                └─────────────┴─────────────┴─────────────┘
                              │
                         VALIDATION
                              │
                         PASS / READY
                              │
                            RENDER
                              │
                         FINAL MP4s
                              │
                            EXPORT
                              │
                    READY FOR CONTROLLED TEST
```

The roadmap does **not** claim campaign uplift at this point.

The next product loop begins only after external test results exist:

```text
Exported Control + A/B/C
        ↓
Platform / Campaign Test
        ↓
Observed Retention / CTR / CVR / CPA / ROAS
        ↓
Compare Outcome
        ↓
Save:
Context
Intervention
Outcome
Confidence
        ↓
Pattern Memory
```

That feedback loop is a subsequent implementation track and is not required to declare the ten-phase generation roadmap test-ready.

---

# 13. Historical Optimizer Baseline

The previous nine-phase Optimizer roadmap is retained only as historical context and must not be interpreted as the current Generation implementation order.

Historical work around:

- timeline/alignment;
- weak-region diagnosis;
- ONE Intervention;
- test/learn simulation;
- real MP4 demo wiring;
- QA automation;

may still provide reusable components, fixtures, or validation ideas.

However, current implementation priority is the Generation Mode roadmap defined above.

No historical Optimizer phase may override the current Generation phase order or introduce future-result leakage into Generation.
