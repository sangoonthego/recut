# ReCut AI subsystem

The AI boundary exposes stateless, structured capabilities. It does not own projects,
business persistence, experiment identity or job transitions. Backend workflows validate AI
output and decide whether it may become a business artifact.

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
  is also implemented/mock-validated (CS-AI-GEMINI-01); its first live request returned 503
  UNAVAILABLE, so successful live output remains TODO VERIFY. AI schema,
  provenance and candidate-quality checks pass offline; live model execution is TODO VERIFY.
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
[developer commands / CS-AI-LIVE-01 evidence](evaluation/control-script-live-report.md).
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
Scope authority: [CS-AI-01](../tasks/CS-AI-01.md). Wire/semantic sources remain
[frozen manifest](../contracts/frozen/control-script-v1.json) and
[Control Script SOT](../docs/product/control-script-contract.md), read-only in this task.

### Gemini Control Script handoff

[Gemini adapter](providers/control-script-gemini.ts) uses the pinned official `@google/genai@2.28.0`
SDK and generateContent with JSON MIME type/responseJsonSchema. The factory retains `fake` and
`openai`, adding explicit `{provider:'gemini',apiKey,model,timeoutMs?}` configuration. The default
remains offline. No BE runtime or provider environment selection is changed, and no error falls
back to another provider. AI owns no business storage or Job state.

The adapter reuses the existing prompt/full frozen context, adding only a versioned clarification
that scene timestamps are seconds. Descriptor provider is `gemini`, modelVersion is the configured
model, simulated=false; digest binds the accepted input snapshot before awaiting the SDK.
The vendor schema resolves canonical refs and retains optional cameraDirection, enums, nested
closed objects and supported ranges/array bounds. Unsupported length/pointer/exclusive bounds
remain enforced by canonical Ajv; capability timing/CTA/evidence/provenance checks still apply.
This projection follows the [official SDK schema subset](https://googleapis.github.io/js-genai/release_docs/interfaces/types.GenerateContentConfig.html),
and is not a second business contract. Mock coverage does not establish live schema acceptance.

SDK timeout defaults to 30 seconds, attempts=1 (zero retries). The live smoke used an explicit
60-second deadline. Private sanitized diagnostics distinguish auth, permission, model access,
quota, short-window rate, ambiguous 429, schema rejection, timeout, transport, blocked/empty/
incomplete/malformed/canonical output and server errors. Daily/zero quota is not automatically
retryable; unknown 429 is ambiguous. Retryable is metadata only; the runner never retries.

Run offline evaluation explicitly (legacy root npm test does not discover AI tests):

```text
node --import tsx --test ai/evaluation/control-script-gemini.test.ts ai/evaluation/control-script.test.ts ai/evaluation/control-script-live.test.ts ai/evaluation/creative-angle-real.test.ts
```

The same live runner supports `--provider gemini` and requires `--live`, a local
`GEMINI_API_KEY`, and explicit `--model` or optional `RECUT_GEMINI_MODEL`. No environment files
are edited or committed. Its first Gemini run accepts only serum; optional cases require one
successful same-provider/model capture on stdin with `--continue`. Count is preserved across
continuation, capped at three. Official endpoint/POST guards reject other calls before dispatch.
Gemini API token counters are retained as supplied, with separate thinking tokens and omitted
unknown cached usage. No cost is invented when usage/billing evidence is missing.

The 2026-10-09 run stopped at one real request: HTTP 503/UNAVAILABLE, canonical validation NOT_RUN,
no content/usage/cost, no second/third case or retry. [Sanitized evaluation and BE handoff](evaluation/control-script-gemini-report.md)
records MOCK VERIFIED, LIVE API NOT VERIFIED, CONTENT QUALITY NOT REVIEWED and BE E2E NOT VERIFIED.
The developer command in that report documents the completed run; another live run requires
fresh human authorization after provider recovery. Scope: [CS-AI-GEMINI-01](../tasks/CS-AI-GEMINI-01.md).

See [architecture](../docs/architecture/app-architecture.md),
[contracts](../contracts/README.md), [API conventions](../docs/engineering/api-contract.md)
and [AI agent rules](AGENTS.md).
