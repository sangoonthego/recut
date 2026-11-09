---
task_id: RECUT-P0-F-KAGGLE-BUNDLE-01
task_type: INTEGRATION
owner: SHARED
feature: Persistent verified experiment and executable Kaggle handoff ZIP
status: DONE
allowed_paths:
  - tasks/RECUT-P0-F-KAGGLE-BUNDLE-01.md
  - scripts/kaggle-pack.mjs
  - scripts/kaggle-archive.mjs
  - scripts/kaggle-docs.mjs
  - scripts/kaggle-pack.test.mjs
  - scripts/kaggle-runtime.test.mjs
  - ai/kaggle-runtime/**
  - ai/export/**
  - .gitignore
  - docs/report/current-state.md
protected_paths:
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
  - ai/src/**
  - ai/evaluation/**
  - scripts/prepare-generation.mjs
  - scripts/prepare-generation.test.mjs
  - scripts/check-*.mjs
  - tests/**
  - package.json
  - package-lock.json
  - tasks/RECUT-P0-E-GENERATION-PREPARATION.md
  - tasks/GOV-P0-E-CLOSE-01.md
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
  - docs/report/current-state.md
  - ai/README.md
  - tasks/RECUT-P0-E-GENERATION-PREPARATION.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/generation-context.ts
---

## Objective

Explicit human attachment bb2173a8-0463-4dee-928f-6686799f8d7d,2026-11-04 authorizes
one persistent ZIP containing the unmodified verified P0-E experiment and functional Kaggle
Python GPU runtime/notebook. Gate A is actual local ZIP integrity, Gate B separate GPU evidence.

## Context

HEAD043b74065ef4b5578d8f2e9ae539aa89ad5259e6, feat/data_process_v1. P0-E source and
Golden/context contracts remain protected. Existing package research-578738d1d459c81771f08795
was verified read-only in the preceding audit. Research asset usage rights are explicitly
confirmed by the human for this scenario only; do not rewrite original rights flags or
invent a formal licence/general redistribution right. No automatic upload/inference authority.

## Audit Before Change

Original inventory in OS TEMP scope/RECUT-P0-F-KAGGLE-BUNDLE-01/original-20261104.json,
SHAa7b1989eb7c3967e9d6180fd46db6ad0e36089bddbcbdd9b9a184e4b9401b72b.
Existing dirty paths must retain bytes. ai/export absent. Python3.13 available for local
stdlib runtime syntax/negative tests only; no local ML/preprocessing installation.

## Scope

Exact listed paths; Node tooling composes existing verifier without changing S01-S07.
Python sources under ai/kaggle-runtime are Kaggle runtime payload, not local preprocessing.
Archive docs are generated payload strings, not redundant repository Markdown reports.
Three agents may implement disjoint files and independently cross-review code they did not
author: filesystem/ZIP, GPU runtime, architecture/reproducibility. Main owns interfaces,
task/current-state and final delivery. No simultaneous shared-file writes.

## Out of Scope

S01-S07 semantics/contract/fixture edits, BE/FE/DB, dependencies or models installed locally,
training, paid APIs, automatic Kaggle upload/GPU execution, destructive Git or worktree actions,
generic governance/lifecycle exceptions. Explicit runtime download opt-in only on Kaggle.

## Allowed Paths

Frontmatter. ai/export holds actual immutable experiment and final ZIP only; .gitignore
records generated output exclusion and exact runtime requirements.txt exception as needed.
No existing different experiment/ZIP may be overwritten. Atomic publication, safe paths,
symlink/junction rejection and collision/interruption tests required.

## Protected Paths

Listed hard protections remain; existing experiment bytes are additionally immutable once
published. Prior DONE metadata/hash pins must not change. No .recut-data operation.

## Implementation Requirements

Human sections1-13 apply. Verify actual source package first, preserve all original bytes;
one-command equivalent node --import tsx scripts/kaggle-pack.mjs --experiment <verified-id>.
Deterministic ZIP, byte hashes and isolated safe extraction. Functional resolver supports
attached pinned checkpoint or explicit authorized pinned download, no secret/hardcoded token.
Use real image-conditioned WAN loader, RGB source and prompt/probe manifests. Keep original
proposal unchanged; separate runtime config records precision/model-format decisions.
GPU/T4 status conditional until measured. Notebook discovers one ZIP or extracted bundle
without assuming dataset slug, checks inputs before model loading, logs actual failures.

## Stop Conditions

Unexpected original/protected drift, unsafe overwrite/path/link, fabricated GPU/video success,
unknown checkpoint being silently substituted, new dependency or external cost/rights effects,
missing authority or concurrent writers. Repair/revalidate up to three cycles per issue.

## Validation Commands

node --import tsx --test scripts/kaggle-pack.test.mjs scripts/kaggle-runtime.test.mjs
node --import tsx scripts/kaggle-pack.mjs --experiment research-578738d1d459c81771f08795
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run boundaries:check
npm.cmd run docs:check
git diff --check

Run affected P0-D/P0-E/Golden and frozen/governance regressions. Python compile uses built-in
compile() without pycache; tests use temporary external data. Do not claim unavailable GPU PASS.

## Acceptance Criteria

Gate A: real persistent ZIP exists, extracts and verifies all original bytes/runtime/notebook,
idempotent command and security/negative tests pass, no source/contract drift. Gate B independent:
concrete pinned model and implemented loader; report CONDITIONAL/NO without actual GPU proof.
Independent reviews approve; final report includes real ZIP bytes/SHA/path and exact launch steps.

## Final Report Format

Human A-G report and exact decision fields plus tasks/README standard fields. Actual tests,
warnings, blockers, current-state update, source hashes and scope attribution, no new report MD.

## Active teamwork summary

GateA local handoff verified2026-11-04. Actual persistent experiment contains all18 original
files byte-identical to the previously verified source. The deterministic27-file ZIP exists at
ai/export/kaggle-bundles/recut-p0f-research-578738d1d459c81771f08795.zip,5035076bytes,
SHA-256153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734.
Canonical command succeeds twice without changing bytes. Independent notebook-safe extraction,
Python verification and original/persistent/extracted18-file byte comparison PASS.

Final focused tests40/40: exporter/archive19 and actual persistent runtime/notebook21, zero
skips. P0-D/P0-E/Golden predecessors240/240 and pre-close frozen/governance309/309 PASS
(589 distinct pre-close cases). Root TypeScript PASS without exception; lint0errors/11existing
warnings; contracts validate/drift, AI simulation smoke, boundaries, docs and original task-bound
scope PASS. Three independent reviewers approve filesystem/security, GPU adapter source and
architecture/reproducibility. Genuine negatives exposed NaN guard, output containment,
loader-visible shadow weights, linked ancestors and outer provenance/readiness binding;
repairs preserve meaningful assertions. Host native TEMP resolves sandbox fixture permissions.

The GPU adapter pins Wan-AI/Wan2.2-TI2V-5B-Diffusers revision
b8fff7315c768468a5333511427288870b2e9635 and20 checkpoint files (34201418400bytes),
uses Diffusers0.35.2 explicit I2V/expand_timesteps, transformerFP16, CPU UMT5BF16 and VAEFP32.
Weights remain external; no model/dependency installed or downloaded locally. GPU guard23GiB
total/22GiB free is an unmeasured nominal24GB floor; T4BLOCKED. HostRAM/latency/fit/fidelity
remain unmeasured. GateB CONDITIONAL; GPU_RUNTIME_VALIDATED=NO and VIDEO_GENERATED=NO.
Only research-hero-01/scene_4 is selected; evaluation mask is never conditioning. Original
2.5-second scene,5-second research span and unapproved claims/formula limits remain.

Explicit human exact-pair closure approval2026-11-04 is recorded in GOV-P0-F-CLOSE-01;
whole-record pins require both exact DONE members. Original P0-E rights flags remain unchanged;
outer provenance records only the later user-confirmed IMAGE MD research scenario. This grants
no general redistribution, training, paid execution or automatic Kaggle upload authority.
No Git stage/commit/push/reset/clean, frozen-contract, P0-D/P0-E, Golden or dependency changes.
Original baseline and pre-existing dirty paths remain immutable except authorized .gitignore
and narrow current-state support; separate GOV changes are attributed to their own baseline.

TASK: RECUT-P0-F-KAGGLE-BUNDLE-01; TYPE: INTEGRATION; STATUS: DONE.
SUMMARY: Actual verified local experiment/runtime ZIP delivered; GPU validation remains separate.
FILES CHANGED: Exact new scripts/kaggle-{archive,docs,pack,pack.test,runtime.test}.mjs,
six ai/kaggle-runtime files, this record, .gitignore and narrow current-state support;
ignored persistent ai/export18-file experiment and one ZIP. Existing dirty P0-E work preserved.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE under this task.
CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES.
BLOCKERS: NONE for local GateA; external pinned weights/dependencies and suitable GPU required.
FOLLOW-UP TASKS: Authorized Kaggle GPU smoke and manual product/temporal/claim rubric review.
