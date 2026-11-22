---
task_id: AI-ADAPTIVE-GENERATION-01
task_type: AI
owner: AI
feature: Adaptive approved-context prompt compilation and deterministic workflow binding
status: PARTIAL
allowed_paths:
  - tasks/AI-ADAPTIVE-GENERATION-01.md
  - ai/src/generation-preparation/adaptive-context.ts
  - ai/src/generation-preparation/generation-spec.ts
  - ai/src/generation-preparation/adaptive-compiler.ts
  - ai/src/generation-preparation/model-adapter.ts
  - ai/src/generation-preparation/comfyui-client.ts
  - ai/providers/generation-gemini.ts
  - ai/prompts/generation.ts
  - ai/evaluation/adaptive-generation.test.ts
  - ai/evaluation/generation-gemini.test.ts
  - ai/evaluation/model-adapter.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - server/**
  - src/**
  - database/**
  - public/**
  - .env*
  - .recut-data/**
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - scripts/**
  - package.json
  - package-lock.json
  - ai/data-pipeline/**
  - ai/kaggle-runtime/**
  - ai/kaggle-t4-runtime/**
  - ai/providers/control-script-gemini.ts
  - ai/evaluation/fixtures/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - ai/README.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
  - contracts/generation-context.ts
---

## Objective

Explicit human attachment d302d0e7-2d6f-4a01-97ef-be5e31d1825d, 2026-11-22,
authorizes reusable local AI compilation, Gemini SDK reuse, model binding and mock
ComfyUI transport. Derive ACTIVE under tasks/README. No existing parent covers this:
P0-E is DONE, research-only and explicitly excludes provider calls/adaptive scope.

## Context

develop at fafd4c99ab8c6e92878bdad64d457e9033396c16. Initial dirty work is
untracked ai/data-pipeline/ only; preserve all original content hashes. Canonical
GenerationContextV1 and its semantic inspector remain authoritative and unchanged.
Existing S04/S05 research preparation intentionally restricts product motion/camera;
the adaptive path belongs beside it, without replacing that verified research path.
Gemini uses installed @google/genai2.28.0 with injected configuration and one attempt.
GEMINI_API_KEY is present; RECUT_GEMINI_MODEL is unset. No secrets printed or edited.
Pinned WAN graph exists but real inference is unverified; no configured GPU endpoint.
Public artifacts/jobs do not provide a Control Video submission contract.

## Audit Before Change

Review and hash all initial dirty files using the immutable OS-temp scope snapshot
before source changes. Preserve the untracked dataset tree without mutation.

## Scope

Exact frontmatter paths. Stateless AI only. Reuse canonical input validation and
existing SDK/configuration conventions. Versioned GenerationSpec is a private AI
artifact, not a replacement shared/public wire contract. Preserve approved order,
timing, copy, scene intent and source identity. Internal source-bound annotations
may declare anatomy/references; never infer anatomy from product category.
No built-in runtime-verified model routes without actual evidence. Fixture binding
and injected mock transport must remain explicitly non-production.

## Allowed Paths

Exactly the frontmatter paths; no supporting changes currently required.

## Protected Paths

Frontmatter protections are hard; no downgrade permitted.

## Out of Scope

No Backend/FE/DB/contract changes, installations, existing provider behavior changes,
business approvals/jobs/persistence, live paid calls, GPU execution, uploads, training,
Git mutations, arbitrary workflow fabrication or changes to pre-existing dirty work.
Live Gemini requires a selected model and explicit bounded execution budget; live
GPU additionally needs authorized endpoint and verified installed graph/models/nodes.

## Implementation Requirements

Normalize/validate before provider calls; snapshot inputs before await. Validate
structured provider output and private spec at runtime. Record trusted provider,
model/prompt/config versions, input/config digests, timestamp and simulation state.
Claim/anatomy/style guards are conservative, not semantic/clinical proof; retain
mandatory review limitations. Deterministic adapter checks graph hash, node/class/
input/type, capabilities, dimensions/frames and assets, without changing intent.
Timeouts/poll budgets are bounded; errors contain no raw provider text or credentials.
Backend remains approval/freshness/lifecycle/storage authority. No variant execution.

## Stop Conditions

Stop only protected/cross-owner/frozen mutations and unauthorized external effects;
continue independent local AI work. Missing verified workflows are explicit blockers,
not permission to invent a production route. Three repair cycles per ordinary issue.

## Validation Commands

Run new AI tests and existing preparation/provider regressions; ai:check, contracts
validate/check, lint, typecheck, boundaries, root tests, docs, task metadata and
baseline-bound scope, git diff --check. Use OS-temp scope evidence, never .recut-data.
Accept local multi-product/style compilation, negative claim/timing/anatomy/reference
cases, exact provenance/copy preservation, SDK mocks, deterministic graph binding and
mock transport. Report live Gemini/GPU, Backend integration and FE E2E unavailable.
Independent review may use a review agent as explicitly requested in prompt Phase5.

## Acceptance Criteria

All sixteen user acceptance criteria apply; distinguish local acceptance from blocked
external/integration acceptance and never report overall DONE without all evidence.

## Final Report Format

User's eleven report sections plus every standard tasks/README field, exact paths,
executed commands/exits/counts/warnings, preserved baseline and smallest follow-ups.

## Active teamwork summary

Implementation and independent review completed locally2026-11-22. New files are
the ten exact AI source/test paths in frontmatter; modified supporting snapshot is
docs/report/current-state.md. This task is the sole new governance-required Markdown.
Existing Script/Angle providers, contracts, FE/BE/DB, manifests, pinned GPU artifacts
and original ai/data-pipeline work were not edited. No installations or Git mutations.

Pre-code metadata and113existing tests passed. Snapshot creation succeeded at
scope/AI-ADAPTIVE-GENERATION-01/original-20261122.json in OS temporary storage;
19original untracked dataset source/config/review/test files plus this task were
listed. Later sandbox TEMP resolution could not reopen the original manifest;
cross-sandbox discovery found no accessible copy. Do not recreate or claim original
hash verification. Baseline-bound scope remains unavailable; no checker bypass.

Exact pre-existing non-ignored dirty inventory (all under ai/data-pipeline/):

```text
ai/data-pipeline/.gitignore
ai/data-pipeline/.python-version
ai/data-pipeline/configs/serum-poc.json
ai/data-pipeline/configs/vimeo-beauty-seeds.json
ai/data-pipeline/pyproject.toml
ai/data-pipeline/recut_dataset/__init__.py
ai/data-pipeline/recut_dataset/__main__.py
ai/data-pipeline/recut_dataset/acquisition.py
ai/data-pipeline/recut_dataset/media.py
ai/data-pipeline/recut_dataset/records.py
ai/data-pipeline/recut_dataset/workflow.py
ai/data-pipeline/reviews/serum-calibration-v2/frame-timelines.json
ai/data-pipeline/reviews/serum-calibration-v2/review.json
ai/data-pipeline/reviews/serum-calibration-v2/reviewer-guide.html
ai/data-pipeline/tests/test_acquisition.py
ai/data-pipeline/tests/test_media.py
ai/data-pipeline/tests/test_records.py
ai/data-pipeline/tests/test_workflow.py
ai/data-pipeline/uv.lock
```

Final affected AI/preparation/provider suites178/178PASS (35new,143existing), no
skips, exit0. Isolated AI TypeScript compile with original foundation settings and
repository typeRoots PASS, exit0. Root lint PASS,0errors/11existingwarnings.
contracts:validate, contracts:check, boundaries:check, ai:check PASS, exit0.
Root typecheck exit1: missing installed @fastify/multipart/cloudinary and derivative
Backend type errors; no new AI error. Root npm test exit1 additionally has loopback
EACCES and sandbox live-budget directory failures:224reported tests,195pass/29fail,
zero skips; module setup failures are not behavioral test evidence. docs:check exit1 retains original
landing-language/GROQ-DEMO/TOOL-UI-INSPECT lifecycle/link failures. No unrelated repair.
Independent reviewer reproduced camera/visibility, ingredient-negation, dropped motion,
frame-alignment and stalled-body issues. All repaired with named regression tests;
final hidden-product check covers every positive executed prompt field. Claims and
natural-language intent remain conservative lexical review gates, not semantic proof.
Final independent review APPROVED within local/fixture/mock scope and reran35/35new
tests, exit0, zero skips. Final focused lint, task metadata and git diff --check exit0.
HEAD-based scope comparison exits1 only for the19listed pre-existing dataset paths;
all12task-local paths are expected. It cannot prove original-byte preservation in
place of the unavailable original snapshot. No protected dataset file was edited.

Exact final affected suite command (PowerShell, Node26.13.0):

```text
node --import tsx --test --test-reporter=spec ai/evaluation/adaptive-generation.test.ts ai/evaluation/generation-gemini.test.ts ai/evaluation/model-adapter.test.ts ai/evaluation/prompt-compiler.test.ts ai/evaluation/shot-planning.test.ts ai/evaluation/workflow-audit.test.ts ai/evaluation/control-script-gemini.test.ts ai/evaluation/generation-preparation.test.ts ai/evaluation/experiment-package.test.ts
```

Other executed commands: npm.cmd run lint; npm.cmd run typecheck; npm.cmd test;
npm.cmd run contracts:validate; npm.cmd run contracts:check; npm.cmd run boundaries:check;
npm.cmd run ai:check; npm.cmd run docs:check; git diff --check;
node scripts/check-task-scope.mjs --task AI-ADAPTIVE-GENERATION-01 --validate;
node scripts/check-task-scope.mjs --task AI-ADAPTIVE-GENERATION-01 --baseline scope/AI-ADAPTIVE-GENERATION-01/original-20261122.json;
node scripts/check-task-scope.mjs --task AI-ADAPTIVE-GENERATION-01 --base HEAD.
The isolated compile used node_modules/.bin/tsc.cmd -p with an OS-temp JSON extending
tsconfig.foundation.json, repository node typeRoots, and exactly the three new test
entry points (transitive AI sources included); no repository config was modified.

Exact call chain: canonical context validation/normalization → injected provider
(Gemini SDK JSON schema, one attempt) → draft/semantic validation → private spec
and source-binding revalidation → explicit fixture profile/template registry →
deterministic per-shot graphs/config hashes/tail-trim metadata → mock-only ComfyUI
protocol transport. Production adapter rejects; default registry has no routes.
No live provider/GPU request, real video/quality result, assembly, Backend Job or FE
integration. Live Gemini lacks selected model/bounded budget; WAN/LTX needs authorized
worker, exact installed node/checkpoint inventory and real execution/media evidence.

TASK: AI-ADAPTIVE-GENERATION-01; TYPE: AI; STATUS: PARTIAL.
SUMMARY: Local compiler/model-binding/mock-transport acceptance verified; external
and cross-owner acceptance blocked. FILES CHANGED: exact frontmatter paths.
ALLOWED PATH VIOLATIONS: none observed; baseline-bound proof unavailable.
PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES.
FOLLOW-UP: restore already-declared dependencies in authorized setup scope; review
new private artifact as shared CONTRACT before BE video Job/asset/storage integration;
select/budget Gemini live evaluation and verify one worker workflow before activation.
