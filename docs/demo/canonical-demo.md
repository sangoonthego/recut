# Canonical Demo

> **SOT:** All canonical ReCut mock campaign, creative, diagnosis, variant, experiment, winner, and learning facts.
> **Does not own:** Pipeline mechanics, presenter flow, visual styling, or implementation order.
> **Depends on:** [`../product/pipeline-contract.md`](../product/pipeline-contract.md)

The values below are the only valid facts for the Lumina demo. Existing source
fixtures remain non-compliant until roadmap Phase 1 aligns them.

## Scenario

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

## Diagnostic Campaign Dataset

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

## Functional Timeline

| Time | Function | Canonical content |
|---|---|---|
| 0–3s | Móc câu | “Da sáng khỏe sau 7 ngày” |
| 3–7s | Vấn đề | Da xỉn màu, nám, tàn nhang |
| 7–13s | Giới thiệu | Product reveal and core brightening benefit |
| 13–21s | Demo | Apply two drops of serum in the morning |
| 21–29s | Bằng chứng | Before/after proof after seven days |
| 29–33s | CTA | Buy now, 30% discount, code `LUMINA30` |

Scene and functional-segment boundaries must match this table exactly.

## Weak Region and Evidence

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

## Hypothesis

| Field | Canonical value |
|---|---|
| Hypothesis ID | `hyp-demo-proof-delay` |
| `weakRegionId` | `wr-demo-13-21` |
| Statement | Viewers may leave during the application sequence because proof of outcome appears only after the Demo region. |
| Prior | Earlier proof cues are expected to improve relevance; directional estimate only, not an outcome. |

## ONE Intervention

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

## Controlled Variants

All rows share the same hypothesis, intervention, target region, and locked
variables. Only `proofPreviewStartTime` differs.

| ID | Label | `proofPreviewStartTime` | Description |
|---|---|---:|---|
| `control` | Bản gốc | 21s | No preview before the canonical proof block |
| `variant-A` | Biến thể A | 18s | Proof preview late in Demo |
| `variant-B` | Biến thể B | 15s | Proof preview after two seconds of Demo |
| `variant-C` | Biến thể C | 13s | Proof preview at Demo entry |

No variant has a winner flag before experiment completion.

## Simulated Experiment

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

## Canonical Learning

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

## Forbidden Leakage

Before Stage 7 completes, UI, fixtures, media, and memory must not contain:

- Winner badges or winner flags
- Winning uplift or final experiment CTR
- Final purchase count or CPA
- Final experiment confidence
- The saved learning from this experiment

Stage 2–6 may show only creative content, observed diagnostic evidence, labeled
priors, the selected intervention, locked variables, and controlled parameters.
