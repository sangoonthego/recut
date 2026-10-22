# Pipeline Contract

**SOT:** ReCut product scope, Generation/Optimizer semantics, controlled-experiment invariants, canonical Lumina demo and phase acceptance. **Not SOT:** runtime status (see [current-state](../report/current-state.md)), API types ([contracts](../../contracts/README.md)), architecture ([app-architecture](../architecture/app-architecture.md)), AI/DB implementations.

## Generation — primary current pipeline

**Five UI steps:** Sản phẩm → Thiết lập creative → Creative Angle → Script & Storyboard → Biến thể. Product Information/Profile are within Sản phẩm; Profile must be confirmed. Setup confirmation and exactly ONE confirmed Angle precede Script. Navigation cannot imply backend approval; unavailable real features must not fall back silently to local demo.

**Seven internal stages:** Product Information → versioned Product Profile → versioned Creative Setup → selected Creative Angle → approved immutable Control Script/Storyboard → controlled variant generation → compare/export/test. Backend owns business state, AI only proposes validated output; durable jobs persist long-running work.

<a id="optimizer-value-chain"></a>
## Optimizer — retained eight-stage pipeline

| Stage | Outcome / unlock |
|---|---|
| Tải lên | Project + media/performance source → Phân rã |
| Phân rã | Scenes, ASR/OCR/product/functions → Dòng thời gian |
| Dòng thời gian | Functional segments + synchronized inspection → Căn chỉnh |
| Căn chỉnh | Align timeline with observed KPI or labeled prior; localize weak region → Giả thuyết |
| Giả thuyết | Observation + evidence + reference → one testable hypothesis/intervention → Tái tạo |
| Tái tạo | Localized remake under locked variables; comparable Control/variants → Thử nghiệm |
| Thử nghiệm | Disclosed simulated outcome or controlled real result, no premature winner → Học hỏi |
| Học hỏi | Save context + intervention + outcome + scoped confidence as Pattern Memory |

<a id="evidence-contract"></a>
<a id="one-intervention-contract"></a>
<a id="experiment-contract"></a>
<a id="learning-contract"></a>
<a id="progression-invariants"></a>
## Experimental and evidence contract

- **Evidence:** Observation + measured/fixture evidence + labeled reference/prior → **hypothesis**, never causal proof. Prior ≠ observed performance; reach/views/likes ≠ CTR/CVR/ROAS.
- **ONE intervention:** One selected hypothesis, target region, allowed changed variable/family, and explicit locks. A/B/C vary values of that variable only. New intervention/control/approved Script → new experiment; same intervention + new parameter variant → new version under same experiment.
- **Experiment:** Immutable Control; 100% total allocation; KPI/winner rule declared beforehand; no winner, purchases, final confidence or outcome before testing completes. All demo results visibly labeled simulated.
- **Learning:** Derived only after outcome with context, decision, measured/simulated outcome and confidence; preserve scope, do not generalize without evidence.
- **Progression:** Unlock only from valid prerequisite artifact; revisits allowed; route/animation not proof; direct URLs obey prerequisites; primary CTAs must work.

<a id="scope"></a>
## Scope

**Product:** ReCut serves Beauty/Skincare short-form video ads: skincare, serum, sunscreen, moisturizer, anti-aging, acne treatment, cosmetics/makeup. Current priority **Generation Mode**, with Optimizer retaining diagnosis → localized remake → controlled test → Pattern Memory. ReCut is **not** a generic video generator, viral-score predictor, social-media analytics dashboard or campaign manager.

**Prototype:** Desktop-first Vietnamese UI; local deterministic fixtures may simulate AI, CV, ASR/OCR, ad metrics, generation and experiments, while real MP4 playback may still be possible. Fictional demo brands/products only. Never present simulations as observed results. No new external platform or domain without approved scope.

**Scientific guardrails:** Correlation ≠ causation; performance prior ≠ ground truth; estimations are not guarantees. Recommend one justified change and preserve unaffected brand, claim, offer, CTA, audience, destination and creative parameters whenever feasible.

<a id="canonical-demo"></a>
## Canonical demo
> **SOT:** All canonical ReCut mock campaign, creative, diagnosis, variant, experiment, winner, and learning facts.
> **Does not own:** Pipeline mechanics, presenter flow, visual styling, or implementation order.
> **Depends on:** the pipeline semantics in this document.

The values below are the only valid facts for the Lumina demo. Existing source
fixtures remain non-compliant until roadmap Phase 1 aligns them.

### Scenario

| Field | Canonical value |
|---|---|
| Project ID | `demo-lumina` |
| Brand | Lumina |
| Product | Vitamin C Brightening Serum |
| Category | Skincare |
| Platform | TikTok |
| Market | Việt Nam |
| Audience | Nữ 20–35, retargeting 30 ngày |
| Format | 9:16, Tiếng Việt |
| Duration | 33 giây |
| Campaign | Da sáng khỏe sau 7 ngày |
| Objective | Chuyển đổi / Mua hàng |

All analysis, generation, campaign values, and experiment results are
deterministic simulated demo data.

### Diagnostic Campaign Dataset

These values describe the campaign evidence used during alignment. They are not
the later experiment sample.

| Metric | Value |
|---|---:|
| Spend | 25.600.000 ₫ |
| Impressions | 1.256.340 |
| Aggregate CTR | 1,92% |
| CPA | 45.210 ₫ |
| Purchases | 567 |
| CTR benchmark | 2,50% |
| Engagement benchmark | 1,50% |
| Completion benchmark | 35,00% |
| CPA benchmark | 35.000 ₫ |

### Functional Timeline

| Time | Function | Canonical content |
|---|---|---|
| 0–3s | Móc câu | “Da sáng khỏe sau 7 ngày” |
| 3–7s | Vấn đề | Da xỉn màu, nám, tàn nhang |
| 7–13s | Giới thiệu | Product reveal and core brightening benefit |
| 13–21s | Demo | Apply two drops of serum in the morning |
| 21–29s | Bằng chứng | Before/after proof after seven days |
| 29–33s | CTA | Buy now, 30% discount, code `LUMINA30` |

Scene and functional-segment boundaries must match this table exactly.

### Weak Region and Evidence

| Contract field | Canonical value |
|---|---|
| Weak region ID | `wr-demo-13-21` |
| Segment | Demo |
| Time range | 13–21s |
| Entry retention | 55% at 13s |
| Exit retention | 29% at 21s |
| Retention change | −26 percentage points; −47,3% relative |
| Mean engagement | 0,70% |
| Engagement benchmark delta | −0,80 percentage points vs 1,50% |
| Segment CTR | 0,58% |
| CTR benchmark delta | −1,92 percentage points vs 2,50% |

Observed conclusion: the application sequence is the largest sustained loss of
attention. This is correlation evidence, not a causal diagnosis.

### Hypothesis

| Field | Canonical value |
|---|---|
| Hypothesis ID | `hyp-demo-proof-delay` |
| `weakRegionId` | `wr-demo-13-21` |
| Statement | Viewers may leave during the application sequence because proof of outcome appears only after the Demo region. |
| Prior | Earlier proof cues are expected to improve relevance; directional estimate only, not an outcome. |

### ONE Intervention

| Field | Canonical value |
|---|---|
| Intervention ID | `int-proof-preview-timing` |
| `hypothesisId` | `hyp-demo-proof-delay` |
| `targetRegionId` | `wr-demo-13-21` |
| Change family | Timing of an existing proof preview |
| Allowed change | `proofPreviewStartTime` only |
| Preview duration | 1,5 giây, fixed |
| Preview content | Existing “Kết quả sau 7 ngày” proof asset, fixed |

Locked variables:

- Hook, problem, product reveal, application footage, main proof block, and CTA
- Product claim, offer, discount code, audience, landing URL, and 33s duration
- Preview asset, copy, size, screen position, animation, and duration
- Experiment audience, traffic policy, KPI definitions, and duration

### Controlled Variants

All rows share the same hypothesis, intervention, target region, and locked
variables. Only `proofPreviewStartTime` differs.

| ID | Label | `proofPreviewStartTime` | Description |
|---|---|---:|---|
| `control` | Bản gốc | 21s | No preview before the canonical proof block |
| `variant-A` | Biến thể A | 18s | Proof preview late in Demo |
| `variant-B` | Biến thể B | 15s | Proof preview after two seconds of Demo |
| `variant-C` | Biến thể C | 13s | Proof preview at Demo entry |

No variant has a winner flag before experiment completion.

### Simulated Experiment

| Field | Canonical value |
|---|---|
| Objective | Tối ưu CTR |
| Primary KPI | CTR |
| Secondary KPI | CPA |
| Traffic | 25% per row |
| Duration | 7 ngày mô phỏng |
| Winner rule | Beat Control on CTR, do not worsen CPA, confidence ≥90% |

Deterministic results revealed only after completion:

| Variant | CTR | CTR uplift | Hold rate | CPA | Purchases | Confidence |
|---|---:|---:|---:|---:|---:|---:|
| Control | 1,42% | — | 57,6% | 42.650 ₫ | 1.256 | — |
| A | 1,68% | +18,3% | 59,1% | 38.990 ₫ | 1.438 | 78% |
| B | 1,97% | +38,7% | 63,4% | 31.250 ₫ | 1.842 | 94% |
| C | 1,57% | +10,6% | 58,0% | 41.120 ₫ | 1.298 | 61% |

Winner: `variant-B`. It is derived after completion; it is not fixture metadata
for Stage 2–6.

### Canonical Learning

| Field | Canonical value |
|---|---|
| Pattern | Proof preview during application demo |
| Context | Lumina serum · TikTok · Nữ 20–35 · 33s |
| Intervention | Show the fixed proof preview at 15s |
| Outcome | Simulated CTR 1,42% → 1,97% (+38,7%); CPA −26,7% |
| Confidence | 94% simulated |
| Scope | Valid only for this deterministic experiment until repeated elsewhere |

The current experiment learning must not be preloaded into initial confidence
memory. Reference memories must use distinct experiment IDs and facts.

### Forbidden Leakage

Before Stage 7 completes, UI, fixtures, media, and memory must not contain:

- Winner badges or winner flags
- Winning uplift or final experiment CTR
- Final purchase count or CPA
- Final experiment confidence
- The saved learning from this experiment

Stage 2–6 may show only creative content, observed diagnostic evidence, labeled
priors, the selected intervention, locked variables, and controlled parameters.

<a id="presenter-guide"></a>
## Presenter guide

**Disclosure before demonstration:** All AI analyses, campaign facts, remakes and experiments shown in the Lumina prototype are deterministic simulations. Keep the demo disclosure visible.

**Click path:** Dashboard → Dùng dự án demo → Tải lên/Bắt đầu phân tích → Phân rã (scene selection) → Dòng thời gian (synced filmstrip) → Căn chỉnh (weak region/evidence) → Giả thuyết (select ONE) → Tái tạo (inspect locks and variants) → Thử nghiệm (KPI/allocation, start, **Tua nhanh demo**) → Học hỏi (save scoped learning) → Confidence Memory.

Show how evidence differs from interpretation and which variables remain locked. Do not reveal the winner before experiment completion, promise uplift, claim diagnostic causation, or bypass a broken CTA by typing a future URL.

<a id="phase-acceptance"></a>
<a id="generation-mode-ten-phase-implementation-roadmap"></a>
<a id="global-definition-of-done"></a>
<a id="engineering-milestones"></a>
## Phase acceptance — current Generation implementation roadmap

**Status provenance:** Phase statuses below are historical descriptions from this source, not a fresh runtime audit; consult [current-state](../report/current-state.md) for current verified readiness. A phase is DONE only with applicable contract + BE + persistence + AI validation + FE + tests + refresh/recovery evidence. UI/mock/HTTP 200 alone is insufficient.

Product Profile is the **completed baseline** (deterministic provider, persisted job/AI run, versioned Profile, FE recovery and historically passing DB/browser gates); optional live Product Intelligence is not thereby verified. Creative Setup and deterministic Creative Angle are recorded as completed slices. Real Angle adapter activation/live quality and Control Script BE/FE E2E remain separate gates.

| Phase | Depends on | Deliverable and non-negotiable gate |
|---|---|---|
| **1 Setup** | Confirmed Profile | Versioned brief (objective/platform/duration/aspect/language/tone/CTA/claims). BE save/confirm, approved version immutable, refresh/test. Historical DONE. |
| **2 Angle** | Approved Setup | Three validated candidates, explicit ONE confirmation, persisted history/provenance/recovery; no auto-selection. Historical deterministic DONE; live adapter activation not implied. |
| **3 Script** | Confirmed Angle | Structured role/timing scenes, editable draft, immutable approved Control version; Job/DB/editor/confirm tests. Not assumed E2E-ready. |
| **4 Creative context** | Approved Control | Creative DNA (hook/reveal/demo/proof/motion/face/text/CTA), Beauty-specific Top-K references, traceable evidence; prior labeled, no causal claims. |
| **5 Intervention** | Evidence/context | Observation+source+hypothesis+target/allowed change+locks; user selects one; reset invalidated dependent state. |
| **6 Variant plan** | Control + intervention | Durable Control+A/B/C parameter specifications; structural diff changes only allowed variable; same hypothesis, locks and lineage. |
| **7 Video generation** | Valid plan/assets | Node jobs/provenance + replaceable Python/video provider; raw artifacts with explicit failures/retries. Pretrained/API first; LoRA only after baseline justification. |
| **8 Validation** | Raw artifacts | Verify changed parameter, preserved hook/CTA/offer/product/voice and media properties using relevant CV/OCR/ASR/technical checks; FAIL cannot silently export. |
| **9 Render** | Accepted variants | Apply same deterministic FFmpeg/TTS/caption/brand policy; record 9:16 MP4 H.264/AAC target and technical QA; render must not add experimental factors. |
| **10 Compare/export** | Final validated MP4s | Pin Control+A/B/C versions, locks, validated status and manifest; export files/metadata with no preassigned winner/uplift. Ready for **external** controlled testing, not performance-proven. |

**Milestones:** A Specification (1–3); B Evidence/experiment design (4–6); C Generation+validation (7–8); D Packaging/test readiness (9–10). Implement by contract → BE/DB/AI → FE → validation → recovery, vertically, not all FE before all BE.

**Async/ML separation:** Node owns projects, experiment/job/artifact state, approval and provenance. Python/media owns heavy inference/training/CV only, never direct business-DB transitions. Job business lifecycle is backend-authoritative; do not invent new public statuses from UI labels. Retry must not create duplicate artifacts.

**Test readiness:** Only Control+A/B/C with validated locks, traceable manifests and exported media qualifies. Later external campaign results (retention/CTR/CVR/CPA/ROAS) may support winner and Pattern Memory; not at export time. Historical Optimizer implementation order does not override Generation.

<a id="approved-future-requirements"></a>
<a id="work-packages-for-cs-be-01"></a>
## Approved future requirements — condensed BE delivery map

**Authority:** Execution requires an approved task; this is planning context, not permission to implement or change contracts. BE owns authoritative validation/persistence/jobs; AI owns stateless capability/media output; FE owns public client/UI; shared CONTRACT freezes IO; INTEGRATION proves E2E. Review actual source and current-state before asserting readiness.

| Track | Gate / dependency | BE deliverable |
|---|---|---|
| P0 Job fixes | BE-02 historically DONE | Locked cancel/retry, negative/history tests; unresolved cases remain separate |
| P1 Script (`CS-BE-01`) | Frozen CS contract, AI offline handoff | Five public operations + reused Jobs, versioned Script/scene/AI run + tests |
| CA real AI | Reviewed grounding/claim safety, AI adapter | Compose provider intentionally; no hidden fake fallback or leakage |
| P2 Context/intervention | Approved Script; new CONTRACT first | Contextual evidence, provenance, exactly ONE intervention selection |
| P3 Experiment/variants | P2; frozen new variant contracts | Durable Control+A/B/C, validated structural diff, immutable locks |
| P4 Media execution | P3; private BE–AI IO CONTRACT | Media availability/expiry, jobs/retry/cancellation, dedup/fencing, bounded compute |
| P5 Validation/render | P4; media validator contract | Record output evidence; FAIL/WARNING policy; reproducible render |
| P6 Compare/export | P5; export contract | Pinned versioned package and external-test readiness E2E |
| Auth (separate) | Auth v2 frozen; BE Auth verified; live multiuser gate open | FE Google session, issuer and two-user integration proof; dev token ≠ production auth |

### CS-BE-01 handoff requirements

Implement only the five frozen routes (`GET /projects/{projectId}/control-script`, `POST /projects/{projectId}/control-scripts/generate`, `GET/PUT /control-scripts/{scriptId}`, `POST /control-scripts/{scriptId}/confirm`) and reuse existing Job endpoints under `/api/v1`. Exact wire rules come from [frozen semantics](control-script-contract.md), [public OpenAPI](../../contracts/openapi/public.json), [internal AI IO](../../contracts/openapi/internal-ai.json) and [contracts guide](../../contracts/README.md), not from this summary.

- **Grounding:** Snapshot approved Profile/Setup/Angle, contextDigest; server validates source pointers, claims/CTA, functional roles, millisecond timing and provenance; invalid output never becomes a script. Respect frozen size/scene rules.
- **Persistence:** Use existing `scripts`, `script_scenes`, `ai_runs` and typed JSONB; project-level locking/atomic Job accept and successful commit; job replay/idempotency; stale context recheck at submit, completion, save, confirm, retry.
- **Versioning:** Draft edit retains ID/version and bumps revision on content change; optimistic revision; edit approved → new draft ID/version with parent; earlier approved version remains until the next approval; immutable history and refresh recovery.
- **Execution:** Max three provider attempts per frozen Job rules; retry same Job/input; no duplicate artifacts or leaked provider errors; compatibility of reused Jobs and ArtifactRef consumers verified before public activation.
- **Acceptance:** Test positive/negative contract, auth cross-owner 404, concurrent generate/edit, stale input, rollback, idempotency, context locking, provider error, job restart and persistence. BE DONE ≠ full FE/AI live E2E DONE.

### Later media and identity constraints

- BE/AI may run as separate private services only after transport/authentication/timeout/attempt contracts; business state stays in Node. Use streamed/scoped media references, not browser blob URLs or base64 in business snapshots.
- Browser close → best-effort cancellation of session-bound active render **plus lease/expiry fallback**, not unconditional cancel on tab switch; RUNNING Job cancellation requires a separately approved compatible lifecycle policy. Late results after cancel/retry require fencing/conditional commit and recoverability after BE/AI restart.
- Files may expire after execution; persist durable metadata, not guarantee old binary downloads. No cleanup while in use; retries for missing media must fail explicitly/request fresh input. Bound RAM, storage, concurrency and retries.
- Supabase JWT/JWKS verification, bounded lifetime, provisioning and ownership are implemented in
  Backend Auth under [frozen Auth v2](../../contracts/frozen/auth-contract-v2.json). Google
  sign-in, browser session/refresh/logout behavior, a live issuer and two real-user isolation
  still require FE/INTEGRATION evidence before multiuser release. Do not make that gate a
  prerequisite for offline Script backend implementation.
- Validation must independently prove intervention and locks on raw **and rendered** media; pin export versions/manifest/checksums, reject outcome leakage. Do not invent uplift, winner or retention values. Execute safe tests; never mutate shared-dev merely to validate documentation.
