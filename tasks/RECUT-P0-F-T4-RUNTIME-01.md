---
task_id: RECUT-P0-F-T4-RUNTIME-01
task_type: INTEGRATION
owner: SHARED
feature: Versioned quantized single-T4 Kaggle hero-shot runtime
status: PARTIAL
allowed_paths:
  - tasks/RECUT-P0-F-T4-RUNTIME-01.md
  - ai/kaggle-t4-runtime/**
  - scripts/kaggle-t4-pack.mjs
  - scripts/kaggle-t4-docs.mjs
  - scripts/kaggle-t4.test.mjs
  - ai/export/kaggle-bundles/**
  - .gitignore
  - docs/report/current-state.md
protected_paths:
  - ai/kaggle-runtime/**
  - ai/export/experiments/**
  - ai/src/**
  - ai/evaluation/**
  - contracts/**
  - src/**
  - server/**
  - database/**
  - public/**
  - .recut-data/**
  - .env*
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - package.json
  - package-lock.json
  - scripts/check-*.mjs
  - tests/**
  - scripts/kaggle-pack.mjs
  - scripts/kaggle-archive.mjs
  - scripts/kaggle-docs.mjs
  - scripts/kaggle-pack.test.mjs
  - scripts/kaggle-runtime.test.mjs
  - tasks/RECUT-P0-F-KAGGLE-BUNDLE-01.md
  - tasks/GOV-P0-F-CLOSE-01.md
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - ai/README.md
  - tasks/RECUT-P0-F-KAGGLE-BUNDLE-01.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/generation-context.ts
---

## Objective

Human attachment2612e329-dccf-4fae-a396-9801d709377c authorizes the smallest
quantized ComfyUI/GGUF Kaggle single-T4 hero runtime and an actual new versioned ZIP.
GateA local packaging, GateB real loading and GateC real generation stay separate.

## Context

Canonical HEAD043b74065ef4b5578d8f2e9ae539aa89ad5259e6,feat/data_process_v1.
Existing private Dataset recut-serum-p0f and T4x2/Python3.13/CPU-only torch are
human-reported environment facts, not agent GPU observations. Single T4 only;
never sum devices' VRAM or bypass CUDA/driver checks. No GPU execution authority
or access is inferred from preparing the notebook.

## Audit Before Change

Original raw inventory and old ZIP hash captured in OS TEMP
scope/RECUT-P0-F-T4-RUNTIME-01/original-20261104.json before code changes.
Old ZIP5035076bytes SHA153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734
must remain unchanged. All18 experiment files are immutable. Preserve every dirty
P0-E/P0-F/governance path; capture task-bound baseline before implementation.

## Scope

New Kaggle-only Python adapter/bootstrap/model resolver/API graph/notebook under
ai/kaggle-t4-runtime; new Node pack entrypoint reuses existing archive and S07 verifier.
No local ML installs, model weights, preprocessing rewrite or old runtime edits.
Only new versioned ZIP under ai/export; existing archive collision fails safely.
.gitignore only adds exact new runtime requirements exception if needed.

## Out of Scope

P0-D/P0-E semantics, Product Anchor/Control Script/contracts/Golden/BE/FE edits,
training/LoRA, six-scene/full-ad assembly, unsupported claims, production, uploads,
Git/worktree mutation, generic governance exceptions or automatic GPU success.

## Allowed Paths

Exact frontmatter. Source docs are JS strings for requested bundle instructions;
no redundant report Markdown. New task is required because prior frozen DONE task
does not authorize T4 changes. Historical experiments and previous ZIP remain protected
even inside the broader export output glob.

## Protected Paths

All frontmatter protections win. No .recut-data creation/access for evidence.
No source-tree/repository copy inside ReCut; runtime dependency checkouts are only
explicit notebook bootstrap actions under Kaggle working, outside this repository.

## Implementation Requirements

Pin exact Q4 checkpoint/VAE/UMT5 hashes, ComfyUI/GGUF source revisions and compatible
isolated Python/CUDA environment. Official 5B workflow-derived first-frame latent
conditioning, source-bound prompt/reference and evaluation-only mask. StageA proposed
448x768/49frames,seed42; StageB explicitly gated by verified actual StageA evidence.
Record technical parameter changes as resource experiments, not creative interventions.
Validate static source interfaces locally and installed /object_info before execution.
Real CUDA/model/node/output checks, honest failed diagnostics, no fake MP4 or slideshow.
No weights embedded. Correct GPU/resource/quality status and exact upload ZIP reported.

## Stop Conditions

Unexpected protected drift, old ZIP/experiment overwrite, unknown checkpoint/node/model
substitution, unsupported CUDA/driver treated as success, dependency installation locally,
secret/external paid effects or broader owner/governance changes. Repair up to3cycles
per issue without weakening tests; complete safe independent work.

## Validation Commands

node --import tsx --test scripts/kaggle-t4.test.mjs
node --import tsx scripts/kaggle-t4-pack.mjs --experiment research-578738d1d459c81771f08795
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run boundaries:check
npm.cmd run docs:check
git diff --check

Run affected P0-D/P0-E/Golden and frozen/governance regression. Python syntax and
negative fixtures use stdlib, external OS TEMP and no local ML dependency install.

## Acceptance Criteria

GateA requires actual new ZIP, unchanged original18 files/old ZIP, quantized inference
code and source-derived structurally validated API graph, identified revisions/hashes,
consistent environment/bootstrap/notebook, safe extraction and checksums/tests PASS.
GateB/C never PASS without real Kaggle T4 loading/measured VRAM and real video/quality
evidence. Report NOT_TESTED/BLOCKED where appropriate. No general DONE recognition implied.

## Final Report Format

Human thirteen report items and exact status block, plus standard tasks/README fields.
One orchestrator summary, exact new ZIP/notebook path, test counts/limitations and
current-state update. No redundant report artifact or unrun GPU/quality claim.

## Active teamwork summary

Local GateA verified2026-11-04. Actual new ZIP
ai/export/kaggle-bundles/recut-p0f-t4-v1-r2-research-578738d1d459c81771f08795.zip
contains33 files,5255809bytes,SHA-256e296f727adce558e5156f4fbe1bf44532fa0e4e5768c7d1f7418b2f2466445b3.
Repeat pack is byte-identical. Independent notebook-safe extraction, Python verifier,
12-node source-contract graph validation and18-file comparison against the old ZIP PASS.
Old ZIP retains5035076bytes/SHA153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734.

Exact Q4_K_M file Wan2.2-TI2V-5B-Q4_K_M.gguf at QuantStack revision
57437632ddd08bdcbd1508c866aa22e126ed51d2 is3433116000bytes and separately pinned
from UMT5 scaled-FP8/VAE at Comfy-Org/Wan-2.2 revision
ee6f4a40737a995bf5818954cfce6d59443b0f04. Total3model files11578423857bytes, not
included/downloaded. SHA pins come from authoritative metadata; future loading rehashes
every byte and validates headers. ComfyUI v0.3.59/72212fef660bcd7d9702fa52011d089c027a64d8
and GGUF be2a08330d7ec232d684e50ab938870d7529471e are pinned. Official template
8f712b99e950a22cd60a04a73683c4fd370a6996 supplies actual nodes/connections/sampling.

Isolated Kaggle CPython3.12.11 and CUDA12.6 PyTorch2.8.0 bootstrap is implemented;
uv0.8.22 wheel itself is SHA-pinned. Existing local uv0.11.1 resolved metadata only:
79 Linux CPython3.12 package versions/hashes locked, SHA
f48a7042d37176fa3cc4f1c5b6cbc2ffaa80e615c872663b13a95f42eddd1f51.
No dependency/model installation occurred locally. All31 selected package versions
exist; Python3.12 and30 inter-package metadata constraints PASS. Kaggle bootstrap uses
hash-required sync/no source build/no wheel cache plus dependency/version/GLIBC checks.

Final bundle revision t4-v1-r2 matches actual CUDA UUID to nvidia-smi GPU0 UUID,
using CUDA_DEVICE_ORDER=PCI_BUS_ID and CUDA_VISIBLE_DEVICES=0. UUID mismatch blocks
before model loading, so metrics cannot silently measure another card. This is grounded
in the PyTorch2.8 published UUID interface and includes a mismatched-device negative test.
Earlier task-created v1 ZIP is preserved unchanged; only r2 is the upload recommendation.
Only single T4 GPU0 is visible. Regular CLIPLoader CPU cast fallback handles scaled-FP8
UMT5; CPU VAE/tiled decode and GGUF FP16 dequantization/lowvram limit pressure. Guards:
14GiB GPU total/12GiB free,12GiB available hostRAM; disk checked before bootstrap/download.
These are not measured fit bounds. Actual driver, real CUDA matmul, model files and
installed /object_info nodes/sockets must pass before submit. Model/node/GPU compatibility
is source/metadata-validated locally; installed runtime/loading is not yet tested.

StageA448x768/49frames/24FPS/20steps/CFG5/UniPC/simple/shift8/seed42; StageB81frames
requires actual checksummed StageA bindings and explicit visual-review confirmation.
Original scene2.5s, P0-E121frame proposal, source positive prompt and evaluation-only mask
remain unchanged. Output MP4 comes only from Comfy generation, fully decodes and records
motion-signal limitations; essentially static output is flagged and never quality PASS.
Five success outputs include sampled whole-device0 metrics, not claimed torch allocator peak.
Failed execution has honest diagnostics. No LoRA, scene assembly or creative-intervention claim.

Focused28/28 and original P0-F40/40 plus P0-D/P0-E/Golden240/240 PASS, zero skips.
Initial focused6 failures were fixture string escaping, raw ZIP-name construction,
overbroad mask-text oracle and an arithmetic typo; corrected against source requirements.
A concurrent lock-file addition caused one stale32vs33 count, then final frozen candidate
28/28 PASS. No meaningful negative assertion weakened. Root typecheck PASS, lint0errors/
11existingwarnings, contracts validate/drift, AI simulation, boundaries/docs and original
scope PASS. Full frozen/governance313/313 PASS,exit0,zero skips;621distinct final cases with focused/regressions.
Sequential self-review covered filesystem/archive, GPU/source interfaces and reproducibility;
no independent-agent or actual GPU review is claimed for this task.

Original674-file inventory SHA2a742211edc187674b4ad3824355a44b502f31a141f239eadd22db0bd947e4c7
is immutable. Prior P0-F/task/GOV sources and pins, P0-D/P0-E/Golden/contracts/root
dependencies are preserved. Only authorized .gitignore/current-state support may differ
among pre-existing files. No Git/worktree mutation, upload, GPU run or model download.

TASK: RECUT-P0-F-T4-RUNTIME-01; TYPE: INTEGRATION; STATUS: PARTIAL.
SUMMARY: Verified local quantized T4 handoff delivered; hardware loading/generation untested.
FILES CHANGED: Twelve new ai/kaggle-t4-runtime files; new scripts/kaggle-t4-pack.mjs,
scripts/kaggle-t4-docs.mjs and scripts/kaggle-t4.test.mjs; this task, exact .gitignore
requirements exception and narrow current-state support; final ignored r2 ZIP plus the
preserved earlier task-created v1 archive. Upload only the exact final r2 archive.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES.
BLOCKERS: GateB/C need actual isolated Kaggle environment, pinned weights, T4 loading/
VRAM measurement, real generated video and visual quality review. No local GateA blocker.
FOLLOW-UP TASKS: Run notebook StageA on Kaggle, inspect measured output/rubric, then
explicitly opt into StageB. No automatic upload/execution or generic lifecycle change.
