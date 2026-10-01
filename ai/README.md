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
  No real angle LLM adapter, DB ownership or downstream Script generation is included.

- Product intelligence: normalize a supplied Beauty/Skincare brief without fetching source
  URLs or inventing claims, prices or reviews.
- Variant planning: propose one parameter change from an explicit control snapshot. The
  backend still enforces ownership, approvals, locks, lineage and experiment identity.
- Optional OpenAI Product Intelligence: Responses API structured output behind the same
  `ProductIntelligenceProvider`; backend Ajv/evidence validation remains authoritative.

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

`ai:check` imports and exercises all three deterministic capabilities. Tests cover invalid
structured results and downstream business validation. Python setup, pytest and model
evaluation commands are not available yet.

See [architecture](../docs/architecture/app-architecture.md),
[contracts](../contracts/README.md), [API conventions](../docs/engineering/api-contract.md)
and [AI agent rules](AGENTS.md).
