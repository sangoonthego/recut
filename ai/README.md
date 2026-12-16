# ReCut AI subsystem

The AI boundary exposes stateless, structured capabilities. It does not own projects,
business persistence, experiment identity or job transitions. Backend workflows validate AI
output and decide whether it may become a business artifact.

Authorized isolated integration work can use a pinned internal contract candidate. Follow the
[contract lifecycle](../contracts/README.md#lifecycle-and-mutation-policy) for verification and shared integration.

## Current implementation

The subsystem is TypeScript-only and runs in process through a backend integration adapter.
Implemented capabilities/adapters are:

- Creative Angle: evidence-dependent deterministic persuasion templates produce exactly
  three distinct directions from confirmed Profile/Setup. Backend enforces controlled-template
  safety, provenance and ownership before committing existing jobs/ai_runs/creative_angles.
  This existing offline generator and its BE acceptance policy remain unchanged.
  A separate real OpenAI adapter is now implemented/mock-validated, awaiting BE activation.

- Product intelligence: normalize a supplied Beauty/Skincare brief without fetching source
  URLs or inventing claims, prices or reviews.
- Variant planning: propose one parameter change from an explicit control snapshot. The
  backend still enforces ownership, approvals, locks, lineage and experiment identity.
- Optional OpenAI Product Intelligence: Responses API structured output behind the same
  `ProductIntelligenceProvider`; backend Ajv/evidence validation remains authoritative.
- Control Script / Storyboard (CS-AI-01): input-sensitive offline templates and an isolated
  OpenAI Responses adapter consume frozen `control-script-v1` snapshots. A Gemini SDK adapter
  supports schema/prompt modes; [Gemini evidence](#gemini-verification) records prior live success
  and the latest malformed-output rejection. Offline validation passes; live reliability remains unverified.
  Script routes, jobs, persistence, confirmation and frontend integration need separate tasks.

There is no Python product project, committed model credential, trained model, downloaded
weight, video generator or render pipeline. Provenance records provider, model/prompt/config
versions, input digest, timestamp and explicit simulation state.

## Node ↔ Python boundary

Node/TypeScript owns capability contracts, application orchestration, external API adapters,
durable jobs, validation and persistence handoff. Lightweight rules and provider calls stay
in Node.

Python is introduced only for local ML/CV workloads: PyTorch, Transformers, Diffusers,
PEFT/LoRA, Accelerate, OpenCV and FFmpeg-driven media processing. The selected runtime is
Python 3.12 managed by `uv` in a future `ai/python/` project with `pyproject.toml` and
`uv.lock`.

Current capability calls stay in process. A future Python capability service receives validated internal
JSON over private HTTP and object-store references. Node remains owner of the durable job and
persists only schema- and business-validated results. Python never writes business tables.

## Step 6 focus

The research target is the Controlled Video Variant Generator:

```text
control script/creative + one intervention + changed/locked variables
  -> variant plan
  -> pretrained video model + LoRA/adapter
  -> controlled variant
  -> validation
  -> render/package
```

Supporting retrieval, planning and validation may remain deterministic, pretrained or
provider-backed. They do not all need training. Parameter-level lock validation also does not
prove perceptual preservation, so evaluation must compare changed and locked attributes and
retain model/checkpoint/config lineage.

Exact Python/CUDA/model versions will be locked only with a hardware-tested implementation.
See the [technology stack](../docs/engineering/tech-stack.md) for the selected toolkit and
deferred evidence.

## Run and evaluate the current capabilities

No separate AI setup is required beyond the root JavaScript install:

```text
npm install
npm run ai:check
npm run test
npm run contracts:check
npm run typecheck
npm run boundaries:check
```

`ai:check` imports and exercises all four deterministic capabilities. Tests cover invalid
structured results and downstream business validation. Python setup, pytest and model
evaluation commands are not available yet.

## Creative Angle real-provider handoff

[CA-AI-REAL-01](../tasks/CA-AI-REAL-01.md) implements an AI-owned
[OpenAI adapter](providers/creative-angle-openai.ts),
[factory/deterministic wrapper](providers/creative-angle.ts),
[versioned prompt/context](prompts/creative-angle.ts) and
[candidate-quality boundary](capabilities/creative-angle-real.ts).
Public calls: `creativeAngleProvider(config?)`, `generateCreativeAnglesWithProvider(input,provider)`;
the structurally compatible provider port exposes only descriptor and async generate(input).
Input/result/candidates use canonical generated internal types, never a parallel DTO.

The default factory selects `fake` and calls the existing deterministic capability unchanged.
Real selection is explicit: `{provider:'openai',apiKey,model,timeoutMs?}`. Configuration names
follow the existing provider conventions; AI never reads environment variables or introduces
new env names. A later authorized backend composition may map RECUT_AI_PROVIDER,
OPENAI_API_KEY and RECUT_OPENAI_MODEL. No SDK error causes deterministic fallback.

The installed OpenAI SDK uses Responses, `store:false`, 30-second default timeout and zero
SDK retries. A private strict candidates-only schema is derived from canonical Result and
requires exactly three complete closed candidates; trusted taskId/provenance are assembled
by the adapter. Canonical Ajv rejects malformed/extra fields before quality checks.
See [official Structured Outputs documentation](https://developers.openai.com/api/docs/guides/structured-outputs).
Input is snapshotted before await; context is exactly supplied Profile/Setup with no fetching.
Provenance reflects configured model/prompt/config, simulated=false and actual execution
timestamp, with SHA256 of JSON.stringify(input) preserving key order. No DB/jobs/approvals.

The production prompt asks the model to choose three different fact-dependent strategies,
write in Setup language, respect format/objective/tone/duration/CTA/constraints/usable voice,
and connect whyFits to this product and setup. Sparse data never authorizes invented efficacy.
The adapter screens exact grounding values, name/setup anchors, ingredient/benefit strategy
evidence, concrete directions, product/platform/duration-specific rationale, distinct types,
duplicate/near-duplicate hooks, representative unsupported ingredient/SPF/numeric claims,
clinical/medical/endorsement/offer/performance framing and known silent/no-text conflicts.

These checks are conservative lexical/overlap heuristics, not a complete semantic proof.
They can reject safe paraphrases or miss novel hallucinations, disguised claims, strategy
equivalence or arbitrary natural-language constraint conflicts. vi/en cues do not certify
translation or other-language quality. Generated angles still require authoritative BE
claim-safety/context validation and evaluated live creative quality before activation.
No viral score or guarantee of production quality is inferred from mock responses.

Private `CreativeAngleError` classifies invalid input, configuration, malformed/schema/quality
output, provenance mismatch, timeout and provider failure. Only classified transport/408/409/
429/5xx failures are marked transient. SDK retries are disabled; BE owns business retry policy.

**Activation is blocked in the current backend.**
[Existing BE validator](../server/src/integrations/ai/creative-angle.ts) enforces deep equality
with deterministic policy templates; an AI-valid free-form mock result is reproducibly rejected
as AI_ANGLE_GROUNDING_INVALID. [Composition](../server/src/main.ts) fixes the fake provider, and
[workflow](../server/src/workflows/creative-angle/service.ts) does not yet consume private AI
error classifications. This task leaves these BE-owned files untouched. A separately scoped
BE/INTEGRATION task must approve real-output acceptance without weakening safety, map errors
and explicit selection, and prove persistence/recovery behavior. The adapter is implemented
and mock-validated; READY FOR PRODUCTION ACTIVATION is not established.

Explicit evaluation command (not discovered by the legacy root test glob):

```text
node --import tsx --test ai/evaluation/creative-angle-real.test.ts
```

[Fixtures](evaluation/creative-angle-real-fixtures.ts) are hand-authored mock model content,
not observed live output. Twenty tests cover serum, sunscreen without SPF, moisturizer,
cosmetics and sparse profiles in vi/en; 15s/TikTok and 30s/Meta Reels setups; schema,
grounding/diversity/whyFits/claim/constraint guards, config/provenance, exact SDK request,
malformed/refused/incomplete outputs and transport/auth/abort errors. All run offline.
`ai:check` additionally exercises the new factory's fake mode. Live provider/model access
and actual grounding/diversity/language/creative/safety quality remain **TODO VERIFY LIVE**.

## Control Script handoff

Public entry points: `generateControlScript(input, provider?)` and
`DeterministicControlScriptProvider` in [capability](capabilities/control-script-generation.ts);
`controlScriptProvider(config?)` in [factory](providers/control-script.ts). They use generated
internal IO directly; `ControlScriptProvider` exposes only descriptor and async `generate(input)`.
The factory defaults to fake. For real execution the calling backend must pass
`{provider:'openai',apiKey,model,timeoutMs?}` explicitly. AI never reads environment variables.
There is no provider fallback, HTTP mapping, DB access or application lifecycle wiring.

Flow: approved Profile + Setup + selected Angle snapshot → input Ajv → provider → result
Ajv → trusted descriptor/digest + timing/setup/CTA/evidence quality checks → frozen result.
BE must still independently validate ownership, current context, claim safety/grounding,
semantic acceptance and atomic persistence. These AI checks confer no approval/readiness.

Offline output retains the selected angle directions as production instructions, uses only
safe supplied identity/angle-grounded benefit copy, and never invents an application technique
or clinical proof. Timelines partition the requested duration at integer-millisecond precision.
CTA is exact; missing CTA produces no CTA scenes. `vi`/`en` locale variants are supported;
tone/format/constraints/usable voice configuration accompany every scene. Disabled narration,
no-text and no-benefit-copy constraints are handled explicitly. This is a conservative template,
not a general natural-language constraint solver: unsupported languages, free-form notes,
briefs over 360 characters, identity over 300 characters, oversized evidence, risky selected
directions/CTA or an impossible silent/textless CTA fail with `unsupported-configuration`.
Callers may explicitly choose a real provider; the capability never chooses it automatically.
The copy gate is a conservative lexical guard, not proof of semantic/clinical safety.

Content, scene IDs and digest are reproducible; createdAt records actual execution and varies
between runs. Evaluation injects a clock to assert full-result reproducibility. Provenance uses
SHA-256 of the exact UTF-8 `JSON.stringify(input)` order, not the sorted contract-freeze digest.
Descriptor provider/modelVersion/promptVersion/configurationVersion/simulated match the result.

The [versioned prompt/context](prompts/control-script.ts) sends only the full frozen input.
The [OpenAI adapter](providers/control-script-openai.ts) reuses the installed SDK, 30-second
default timeout, disabled SDK retries and `store:false`. Its strict vendor schema is derived
from frozen Content, requires cameraDirection as a narrower valid subset, and leaves canonical
Ajv authoritative. This follows [official Structured Outputs documentation](https://developers.openai.com/api/docs/guides/structured-outputs).
Malformed/incomplete/refused outputs are rejected; timeout, transient provider and configuration
errors are classified privately. Unknown failures are not automatically marked transient.
The backend owns any retry budget. Mock transport verifies request/parse/error behavior without
credentials/network; live availability, language/creative quality and safety remain TODO VERIFY.

Run the explicitly discovered AI evaluation (17 tests) alongside the existing checks:

```text
node --import tsx --test ai/evaluation/control-script.test.ts
npm run ai:check
npm run test
node --test tests/governance/control-script-contract.test.mjs
```

Explicit live verification is available through
[the isolated runner](evaluation/control-script-live.ts) and
[developer commands / CS-AI-LIVE-01 evidence](README.md#openai-verification).
It reuses the same factory/adapter, canonical IO and capability validation, with no business
storage, backend or DB access. `--live` is required; normal tests/imports never call a paid API.
Serum/Texture Demo/15s runs first, at most three selected-provider attempts with no retry, and any
failure stops optional cases. Sanitized stdout and safe request counts support local reports.
The first live smoke received HTTP 429 after one attempt; no successful content, usage or
live quality/strict-schema result is established. LIVE VERIFIED / READY FOR BE INTEGRATION
remains unachieved; see the report for the external follow-up and exact verification levels.

Offline runner regression command:

```text
node --import tsx --test ai/evaluation/control-script-live.test.ts
```

Fixtures cover serum/demo, sunscreen/problem-solution, moisturizer/routine, missing facts,
English/30s/tone/format/voice, 5–300s timelines, CTA/claim constraints, long directions,
schema/provenance failures and real-adapter mock behavior. This suite is not discovered by
the legacy root `npm run test` glob; run its explicit command. No paid/live API is a test dependency.
Scope authority: [CS-AI-01](README.md#control-script-handoff). Wire/semantic sources remain
[frozen manifest](../contracts/frozen/control-script-v1.json) and
[Control Script SOT](../docs/product/control-script-contract.md), read-only in this task.

### Gemini Control Script handoff

[Adapter](providers/control-script-gemini.ts): official @google/genai@2.28.0 generateContent.
The in-process factory supports fake/OpenAI/Gemini; explicit Gemini config is
{provider:'gemini',apiKey,model,timeoutMs?,outputMode?,fetch?}. SDK default30s, one attempt
(zero retries), max8192 output tokens; fetch is an offline-test seam. AI owns no DB/Job state.

| outputMode | SDK request / trusted versions |
|---|---|
| schema (adapter default when outputMode is omitted; backend opt-in) | JSON MIME + derived responseJsonSchema; base rules/seconds clarification; prompt +gemini-seconds-v1, config control-script-gemini-generate-content-v1. The full projection got HTTP400 on gemini-3.5-flash-lite (0/3); only a bounds-free variant was accepted ([bisect](../tasks/CS-AI-GEMINI-RELIABILITY-01.md)) |
| prompt (backend default) | JSON MIME without vendor schema; full base rules, exact textual fields and marked frozen example; prompt +gemini-prompt-json-v1, config control-script-gemini-prompt-json-v1. Free text that should be JSON: no syntax guarantee, so malformed output is rejected, never repaired |

Prompt prefixes are control-script-openai-v1; [prompt source](prompts/control-script-gemini.ts)
uses the example for structure only, with facts/IDs/evidence grounded in the current input.
The schema projection preserves closed/optional/enum/nested constraints; omitted vendor
keywords remain canonical Ajv duties. Both modes strictly JSON.parse then validate schema,
timing/seconds/CTA/evidence/provenance; no markdown extraction, renaming, stripping or repair.
Provider/model/prompt/config, accepted-input digest, timestamp and simulated flag are trusted
adapter provenance. Invalid/empty/blocked/truncated/non-text output is rejected; private
allowlisted diagnostics distinguish config/auth/permission/access/quota/rate/timeout/transport/
provider/schema errors without exposing keys or raw vendor details. Daily/zero quota is not
retryable automatically; unknown429 remains ambiguous. No fake fallback on real failure.

**Backend opt-in:** default fake; actual composition accepts RECUT_SCRIPT_PROVIDER=gemini,
GEMINI_API_KEY and explicit RECUT_GEMINI_MODEL. RECUT_GEMINI_OUTPUT_MODE defaults to prompt
([CS-BE-GEMINI-DEFAULT-MODE-01](../tasks/CS-BE-GEMINI-DEFAULT-MODE-01.md)); set schema to opt in to the
vendor-schema mode. The adapter's own default stays schema because the composition always passes the mode
explicitly. Missing key/model or unknown selection stops startup;
explicit injected provider wins. RECUT_AI_PROVIDER still configures Profile separately.
For a verified local DB and private key in ignored .env, use the
[local startup guide](../README.md#setup-and-run), then set:

~~~powershell
$env:RECUT_SCRIPT_PROVIDER = 'gemini'
$env:RECUT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
$env:RECUT_GEMINI_OUTPUT_MODE = 'prompt'   # optional: prompt is already the backend default
~~~

Restart after config/key changes. A shell GEMINI_API_KEY overrides --env-file; remove that
shell variable before startup when deliberately reloading the rotated .env key. Workers may
process queued jobs. JSON MIME did not ensure valid syntax in the historical VERIFY-01 response.

**Offline tests** (root npm test does not discover AI evaluation files):

~~~text
node --import tsx --test ai/evaluation/control-script-gemini.test.ts ai/evaluation/control-script.test.ts ai/evaluation/control-script-live.test.ts ai/evaluation/creative-angle-real.test.ts tests/backend-control-script-provider.test.ts
~~~

[AI26 cases](evaluation/control-script-gemini.test.ts) protect SDK/output/provenance;
[BE9 cases](../tests/backend-control-script-provider.test.ts) protect environment composition,
injection and error mapping. Keep both. [Current results](#gemini-verification) separate
regression from live reliability.

Isolated AI runner: --live --provider gemini, private key, explicit --model (or RECUT_GEMINI_MODEL).
This existing isolated runner does not expose prompt outputMode; prompt live records used the backend.
It starts with serum; --continue requires a successful same-provider/model capture on stdin,
keeps the cumulative max3 count and stops on any error. Official endpoint/POST guards apply;
SDK retry metadata never grants another call. Each actual run needs fresh human cost/budget
approval. Usage counters are retained only when supplied; thinking/cache may be absent, monetary
cost/billing/tier unknown unless independently evidenced. No live command was run by docs cleanup.

See [architecture](../docs/architecture/app-architecture.md),
[contracts](../contracts/README.md#api-conventions) and [AI rules](../.agents/skills/ai-pipeline/SKILL.md#rules).

<a id="openai-verification"></a>

## OpenAI verification

### Evidence and classification

| Item | Observed result |
|---|---|
| Requested model | gpt-4.1-mini-2025-04-14 |
| Returned model | Unavailable; no successful model response |
| Case | Synthetic Serum Mộc; Texture Demo; TikTok; vi; 15s; 9:16 |
| Request attempts / allowed limit | 1 / 3 |
| Successful generations | 0 |
| SDK/runner retries | 0 / 0 |
| HTTP outcome | 429 |
| Recognized vendor error code | None retained by the metadata allowlist |
| Failure classification | Rate limit or quota unresolved |
| Latency of rejected request | 8,290 ms |
| Input canonical validation | PASS |
| Output strict-schema compatibility | NOT VERIFIED LIVE |
| Output canonical/semantic validation | NOT RUN; no model content returned |
| Token usage / estimated cost | Unavailable; no invoice/zero-charge assertion |
| Sunscreen / moisturizer | NOT RUN because first smoke failed |

HTTP 429 can describe request rate limits or exhausted quota. The captured metadata does
not establish which applies here; do not infer authentication success, billing status,
model access or schema compatibility from this rejection. See the
[official error-code guide](https://developers.openai.com/api/docs/guides/error-codes).
The requested model's documented Responses/Structured Outputs support and pricing are
available in [OpenAI Docs](https://developers.openai.com/api/docs/models/gpt-4.1-mini),
but documentation does not prove this account's access.

The [sanitized JSON evidence](evaluation/control-script-live-report.json) preserves the original
capture and its SHA-256 plus a separate review. In that original capture the old generic
`validation=FAIL` meant the pipeline attempt failed, not that Ajv rejected generated
content. Review explicitly records output validation NOT_RUN. The runner now distinguishes
NOT_RUN transport rejection and unrecognized 429 uncertainty; this reporting correction
was tested offline and was not followed by another live request.

The original allowlist recognized legacy quota/rate codes but not all currently documented
credit/spend/usage codes. Current OpenAI Docs were checked after the failure and the runner
now classifies those codes in offline regressions as well. Because raw errors were deliberately
not retained, this improvement cannot recover the first attempt's discarded detail; its exact
429 cause remains unresolved. No further request was made to obtain that detail.

The report includes only the existing synthetic fixture context and allowlisted metadata.
An in-memory check against the loaded credential passed before saving. No credentials,
authorization headers, raw response/error payloads, environment dump or business data are saved.
The redundant ignored original was retired after byte-equivalent capture verification; the durable tracked record is ai/evaluation/control-script-live-report.json (capture field).

### Verification levels

| Level | Status |
|---|---|
| MOCK VERIFIED | PASS — Script 17/17 and runner 8/8 |
| LIVE API VERIFIED | NOT ACHIEVED — HTTP request observed; no successful result |
| CONTENT QUALITY REVIEWED | NOT RUN — no live generated content |
| BE E2E NOT VERIFIED | Explicitly NOT VERIFIED |
| READY FOR BE INTEGRATION | NOT ESTABLISHED by this live-verification task |

The runner measures exact setup/CTA/timing/evidence/provenance through the existing
capability; synthetic fixture signals additionally check product-name presence,
selected-angle evidence, Vietnamese copy, representative unsupported claims and narration
length. These are conservative heuristics, not clinical safety or general language proof.
Actual grounding, selected-angle adherence, CTA, unsupported claims, Vietnamese quality,
scene execution and output provenance all still require review after a successful live result.
No live output is relabelled as a fixture, and mock provenance does not prove network execution.


<a id="gemini-verification"></a>

## Gemini verification

### Provider and verification levels

Gemini's offline baseline passes82/82 (AI72+BE10). Revision4 prompt-mode measurements through the
real AI adapter/canonical wrapper:3/3 VALID; parse/Ajv/semantic/provenance checks all pass.
Historical backend prompt observations remain1/2 usable; descriptive mixed history is4/5 across
different paths/inputs, not a homogeneous reliability experiment. Stable generation, human-reviewed
content quality, browser/FE and production readiness remain unverified. Deterministic regression
and OpenAI's historical429 result are unchanged; a passing mock/build is separate from live evidence.

### Live evidence

| Recorded run | Outcome / source |
|---|---|
| 2026-10-09 AI schema smoke, gemini-3.8-flash |503/UNAVAILABLE,2680ms,1 call/0 retries; serum15s/vi; no content/requestId/usage/cost or canonical/quality proof. [Original capture](evaluation/control-script-gemini-report.json) |
| 2026-10-25 adapter retry, same model |503/UNAVAILABLE,11770ms; one call/0 retries; no output. [Authority/result](../tasks/CS-AI-GEMINI-01.md#authorized-live-smoke-retry--2026-10-25) |
| Project schema mode, gemini-3.5-flash-lite |400/INVALID_ARGUMENT;1 failed Run,0 Script/scenes; exact rejected parameter unknown. [Record](../tasks/CS-BE-GEMINI-SMOKE-01.md) |
| Prompt Phase C, same model |200/STOP -> approved15s/3-scene Script;1 call/0 retries; BE/schema/digest/read/replay/confirm PASS. [Record](../tasks/CS-BE-GEMINI-PROMPT-SMOKE-01.md) |
| Latest pre-commit real HTTP, same prompt mode |200/STOP but literal period before first-scene voiceOver; parse fails at262,line13,column1 -> FAILED_FINAL/AI_SCHEMA_INVALID,0 Script/scenes. No repair/retry. [Regression and raw evidence](../tasks/CS-BE-GEMINI-VERIFY-01.md#fresh-runtime-finding--2026-10-26) |
| Revision4 serum, prompt mode / runner fixture through AI adapter |200/STOP, VALID;5873ms total,3821 input+667 output=4488 tokens; parse/Ajv/semantic PASS |
| Revision4 sunscreen, same path/mode |200/STOP, VALID;9602ms total,3823+680=4503 tokens; parse/Ajv/semantic PASS |
| Revision4 moisturizer, same path/mode |200/STOP, VALID;8502ms total,3843+725=4568 tokens; parse/Ajv/semantic PASS |

Revision4 used a separate3/3 request budget, one per synthetic fixture in the specified order,
zero retries, same prompt/schema policy/model/config throughout. All three use the existing
prompt mode explicitly; this is AI adapter proof, without backend/DB/Testcontainers. Exact wire
bodies were captured offline first; verbatim model text, sanitized results and separate automatic
reviewSignals remain outside repo. [Measurement/evidence](../tasks/CS-AI-GEMINI-RELIABILITY-01.md#prompt-mode-measurement--revision-4).
No MALFORMED was observed in this cohort; no deletion analysis or repair occurred. Cost unknown.
Content quality is PENDING HUMAN REVIEW; reviewSignals do not decide validity or reliability.
Three successes do not prove stability: with0 failures/3 independent common-rate Bernoulli trials,
the one-sided95% upper failure-rate bound is1-0.05^(1/3), about63%; differing fixtures further limit
generalization. The earlier backend malformed response remains evidence, never overwritten.

The earlier503 proves no key/model entitlement, quota, billing or schema success. Consumer
subscription is not API billing evidence. Historical task approvals/reports remain recoverable
at Git017379772df4e9d6fe5af45580d88681b8ebc9c5; current task IDs and scopes remain in tasks/.
No table row authorizes another paid request.
[Offline reliability diagnosis](../tasks/CS-AI-GEMINI-RELIABILITY-01.md) verifies the original
malformed response hash and embeds its exact text in GEM-REL-001: the real SDK/adapter still
rejects it, with one mocked request and no repair/retry.
For HTTP400 BadRequest.fieldViolations, adapter/runner diagnostics now retain only deduplicated
exact identifiers for model, contents, systemInstruction, generationConfig.responseJsonSchema,
generationConfig.responseMimeType and generationConfig.maxOutputTokens; the proto snake_case spellings
(system_instruction, generation_config.*) normalize to the same names. Descriptions/messages,
unknown or nested paths and raw details are discarded; missing identifiers are omitted.

**Authorized live run, 2026-10-26** (human-approved: one schema-mode request, gemini-3.5-flash-lite, synthetic
serum fixture via this isolated runner, zero retries): HTTP400 INVALID_ARGUMENT in 2144ms, category
configuration, no allowlisted field identifier, no usage/response model. The historical schema400 therefore
reproduced with a different input through the same adapter/schema/model/mode, which points at static request
elements rather than the project context (one observation each, weak). The raw body is discarded by design, so
"no vendor field details" cannot be distinguished from "details outside the allowlist". Schema mode: 0/2
successful observations; prompt mode unchanged at 1/2. Sanitized report SHA256
F59AA27529F5D6EDCD12E9568F09948D5A360699E79C4721866837B34164B57A (OS temp).

**Revision 3 bisect, same day:** three authorized synthetic probes used the same SDK/client,
JSON MIME/max256 and minimal Vietnamese text, with no system instruction or retry:

| responseJsonSchema variant | HTTP / finish | Latency / reported tokens |
|---|---|---|
| V1 trivial103-byte schema |200 /STOP |3067ms /18 total |
| V2a full1936-byte projection |400 /INVALID_ARGUMENT |1802ms /usage absent |
| V3-reduced1805-byte projection |200 /STOP |1431ms /164 total |

The reduced temporary schema removes only minimum/maximum/minItems/maxItems (ten occurrences).
VERIFIED: the field accepts the trivial and reduced schemas in these requests; full schema is
rejected (now0/3 full-schema request observations across different contexts/token caps).
INFERRED: the bound/array-size constraint group or its interactions cause the rejection; an
individual keyword/compiler threshold is still TODO VERIFY. All three reports have no google.rpc
details/field violations. HTTP200/STOP is request acceptance, not canonical/semantic Script proof.
Total task budget4/4 used, remaining0; cost unknown. responseSchema and production-context branches
were not run live. Script, exact schemas, persistent counter, sanitized results and SHA256 inventory
are in OS TEMP recut-gemini-bisect-20261026; [task evidence/design](../tasks/CS-AI-GEMINI-RELIABILITY-01.md#bisect--revision-3).
This conditional diagnostic does not recover the historical400's discarded details or change
its classification, output policy, request configuration or provenance versions.
SDK2.28.0 already sends responseJsonSchema unchanged, separately from the OpenAPI-style
responseSchema. The actual1936-byte projection uses documented keywords. Schema complexity is
a hypothesis, not a proven cause; ranked hypotheses and choices A–F are in the task.
Google documents structured output support for the
[model](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) and potential
[schema complexity rejections](https://ai.google.dev/gemini-api/docs/structured-output#limitations).
The [model API changes](https://ai.google.dev/gemini-api/docs/whats-new-gemini-3.6#api-changes-and-parameter-updates)
say sampling overrides are ignored; lowering temperature is not a supported reliability remedy.
No generation change or improvement is established. The immediate next step is human review of
the3 synthetic prompt-mode outputs; a larger measurement requires a new explicit budget. The
schema vendor-projection fix design is optional if schema mode is revisited, with canonical
bounds unchanged and paired AI/BE approval for an honest pinned config-version bump. No
implementation or additional live call is authorized; reliability remains unproven.
## Design Generation S2.4 Colab handoff

The [FLUX.3 Image Klein INT8 ConvRot profile](design-worker/flux3-int8-convrot-profile.json)
pins the [S2.3 report](design-worker/evidence/flux3_worker_evidence_20261216_082312.json)
and [raw Hero export](design-worker/workflows/historical/01_hero.workflow.json) separately
from the executable one- and two-reference templates. Both templates passed offline schema
validation. GPU inference and the remote Worker round trip are **NOT RUN**.

### Worker bootstrap for an approved S3 run

Copy `ai/design-worker/` and the following four files into an operator checkout on Colab,
preserving their relative paths. The Worker entry point is `ai/design-worker/runtime.py`.

- `contracts/schemas/foundation.json`
- `contracts/schemas/design-generation-v1.json`
- `contracts/schemas/design-generation-ai-v1.json`
- `contracts/schemas/design-generation-worker-v1.json`

Use a clean ComfyUI checkout at `d01a94788a03b30ee1772a764e438686dcdc0408` with its own
pinned-runtime dependencies installed and Git and `nvidia-smi` available. Select the
S2.3 environment with Python 3.13.18 (reported in the task), Torch 2.14.1+cu130, CUDA
build 13.0, and the Tesla T4. Install the Worker dependencies into that same interpreter
with `python -m pip install -r ai/design-worker/requirements.in`. The launcher verifies
the three already staged models in their `diffusion_models/`, `text_encoders/`, and
`vae/` subdirectories using the manifest's byte counts and SHA-256 hashes. The model root
is used in place. Use a checkout without an adjacent `extra_model_paths.yaml` and a model
root without a competing checkpoint under `unet/`. Free port 8188 if an earlier ComfyUI
process owns it so that the Worker can start and validate its own process.

Set `RECUT_DESIGN_WORKER_TOKEN` from a secret store in the shell that launches the
Worker. Use a high-entropy secret of 24–512 characters drawn from letters, digits,
`.`, `_`, `~`, and `-`. Already staged models require no Hugging Face credential at
Worker start. Run from the operator checkout.

```bash
install -d -m 700 /content/recut_design_runtime/worker-state
python -B ai/design-worker/runtime.py live \
  --profile ai/design-worker/flux3-int8-convrot-profile.json \
  --comfy-root /content/recut_design_runtime/ComfyUI \
  --model-root /content/recut_design_runtime/models \
  --state /content/recut_design_runtime/worker-state/flux3-s24.sqlite \
  --port 8189 --comfy-port 8188 --gpu 0
```

The Worker listens on `127.0.0.1:8189`, with private ComfyUI at `127.0.0.1:8188`.
Authenticated `GET /worker/v1/health` and `GET /worker/v1/capabilities` report the
Worker epoch and selected profile. `client.py capabilities` queries both. An approved
transport may publish only the Worker port through TLS. This milestone configured no
remote transport.

Use a state directory outside the checkout on a private filesystem with SQLite locking.
Keep the SQLite state and its related files through a restart, including the `.owner`
lock database. Allow only one Worker to own the state. The example uses Colab's local
disk, which may be lost when the VM resets. Use storage that survives VM replacement
if that recovery is required. ComfyUI queue/history also has a separate lifetime.
After a graceful restart with the same state, use the original epoch and attempt ID
to inspect an ambiguous request. An unknown outcome is a reconciliation case. Keep
the original attempt ID and receipt and avoid resubmission with a regenerated deadline.

### Prepare and run one Hero from Windows

Run from the local ReCut checkout (or any working directory) with Node, the project's npm
dependencies, and `python -m pip install -r ai/design-worker/requirements.in` already
installed. `ai/design-worker/client.py` automatically loads only the three approved Design
Worker keys from the repository-root `.env` (`RECUT_DESIGN_WORKER_TOKEN`,
`RECUT_DESIGN_WORKER_URL`, and `RECUT_DESIGN_WORKER_HOST`) without importing unrelated
credentials or requiring manual PowerShell environment loading in each terminal.

Configuration precedence:

- Worker URL: explicit `--url` > `RECUT_DESIGN_WORKER_URL` (process env) > repository `.env` > `http://127.0.0.1:8189` (loopback default only when no remote `RECUT_DESIGN_WORKER_HOST` is configured).
- Worker token and expected host: process env > repository `.env`.
- Remote URLs still require `https://`, an exact `RECUT_DESIGN_WORKER_HOST` match, no proxy, and no credential-forwarding redirects. Invalid or empty explicit settings fail closed with actionable JSON diagnostics on `stderr`.
- This is a client-side update; no Colab Worker restart or redeployment is required.

#### Fresh-terminal capability check

```powershell
python -B ai/design-worker/client.py capabilities
```

#### Hero smoke-test launcher (Windows PowerShell 5.1 & PowerShell 7+)

Use [smoke-hero.ps1](design-worker/scripts/smoke-hero.ps1) to validate preparation, check
live capabilities, or run a single pinned Hero attempt without automatic retries:

```powershell
# Safe local preparation check only (no network, no GPU; writes UTF-8 without BOM):
powershell -NoProfile -ExecutionPolicy Bypass -File ai/design-worker/scripts/smoke-hero.ps1 -PrepareOnly

# Safe preparation + authenticated remote capability/digest check (no GPU job):
powershell -NoProfile -ExecutionPolicy Bypass -File ai/design-worker/scripts/smoke-hero.ps1 -CheckOnly

# Operator-authorized live S5 Hero smoke run (persists prepared.json, attempt.json, receipt.json, hero.png outside repo):
powershell -NoProfile -ExecutionPolicy Bypass -File ai/design-worker/scripts/smoke-hero.ps1
```

If an isolated virtual environment is used, pass `-Python "$env:LOCALAPPDATA\recut-design-worker-venv\Scripts\python.exe"`.

#### Optional isolated Python virtual environment (Windows)

To avoid unrelated global Python package warnings (such as invalid Torch residue or
unrelated CV/HTTP conflicts) without placing an untracked `.venv` inside the repository,
create an isolated client-only virtual environment outside the checkout and install only
the pinned Worker client dependencies (no Torch, CUDA, ComfyUI, or model weights):

```powershell
$venv = Join-Path $env:LOCALAPPDATA "recut-design-worker-venv"
python -m venv $venv
& (Join-Path $venv "Scripts\python.exe") -m pip install -r ai/design-worker/requirements.in
& (Join-Path $venv "Scripts\python.exe") -B ai/design-worker/client.py capabilities
```

#### Manual Hero preparation, submission, and reconciliation

If running the individual steps manually in Windows PowerShell 5.1 or PowerShell 7+, write
`prepared.json` as UTF-8 without a BOM using `[IO.File]::WriteAllText`:

```powershell
$run = Join-Path ([IO.Path]::GetTempPath()) ("recut-flux3-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $run | Out-Null
$preparedJson = (Get-Content -Raw ai/design-worker/flux3-int8-convrot-profile.json |
  node --import tsx ai/src/design-generation/prepare-baseline.ts --profile-stdin) -join "`n"
if ($LASTEXITCODE -ne 0) { throw "Hero preparation failed" }
[IO.File]::WriteAllText((Join-Path $run prepared.json), ($preparedJson + "`n"), [Text.UTF8Encoding]::new($false))
$caps = python -B ai/design-worker/client.py capabilities | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "Worker capability check failed" }
$attempt = "flux3-hero-" + [guid]::NewGuid().ToString("N")
$output = Join-Path $run hero.png
$result = python -B ai/design-worker/client.py run --prepared (Join-Path $run prepared.json) `
  --slot hero --attempt $attempt --output $output --timeout 600 | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "Inspect the attempt before retrying" }
if ($result.mode -ne "REMOTE" -or $result.output.width -ne 1024 -or $result.output.height -ne 1024) {
  throw "Unexpected Hero mode or dimensions"
}
if ((Get-FileHash -Algorithm SHA256 $output).Hash.ToLowerInvariant() -ne $result.output.sha256) {
  throw "Hero checksum mismatch"
}
$result
```

The client retrieves and verifies the PNG, then writes it to the new output file. Save
the receipt and checksum with the artifact. For an ambiguous response or interrupted
download, query the same attempt from any fresh terminal without submitting a second attempt:

```powershell
$status = python -B ai/design-worker/client.py status --attempt $attempt --epoch $caps.workerEpoch |
  ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw "Worker status check failed" }
```

If `$status.state -eq "SUCCEEDED"` and the output is still within its download window,
retrieve it from the same Worker by output ID using the Worker URL and token from your
secret store / `.env` and verify its SHA-256 against `$status.output.sha256`.

Black Forest Labs publishes the checkpoint under its FLUX Kommunity License v1.0.
Commercial generation is subject to the Qualifying User threshold (under US$5 million
in gross annualized revenue including affiliates) and its output review or filtering
and applicable disclosure conditions. Confirm the organization's entitlement, gated
access, and intended hosted use before release.
[Model card](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy)
[Pinned license](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/resolve/09192d1abae1e57e1a2fcbc5b701cd1d9e2abd51/LICENSE.md)
