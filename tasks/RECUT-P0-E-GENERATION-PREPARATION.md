---
task_id: RECUT-P0-E-GENERATION-PREPARATION
task_type: INTEGRATION
owner: SHARED
feature: Offline TypeScript S04-S07 generation preparation and portable research CLI
status: ACTIVE
allowed_paths:
  - tasks/RECUT-P0-E-GENERATION-PREPARATION.md
  - ai/src/generation-preparation/types.ts
  - ai/src/generation-preparation/shot-planning.ts
  - ai/src/generation-preparation/prompt-compiler.ts
  - ai/src/generation-preparation/workflow-audit.ts
  - ai/src/generation-preparation/experiment-package.ts
  - ai/src/generation-preparation/pipeline.ts
  - ai/src/cli/prepare.ts
  - ai/evaluation/generation-preparation-fixtures.ts
  - ai/evaluation/shot-planning.test.ts
  - ai/evaluation/prompt-compiler.test.ts
  - ai/evaluation/workflow-audit.test.ts
  - ai/evaluation/experiment-package.test.ts
  - ai/evaluation/generation-preparation.test.ts
  - scripts/prepare-generation.mjs
  - scripts/prepare-generation.test.mjs
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - server/**
  - src/**
  - database/**
  - public/**
  - .recut-data/**
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .env*
  - ai/src/local-foundation/**
  - ai/capabilities/**
  - ai/providers/**
  - ai/prompts/**
  - ai/evaluation/fixtures/**
  - ai/evaluation/local-foundation-*.ts
  - ai/evaluation/build-*.ts
  - ai/evaluation/generation-context-*.ts
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - tasks/RECUT-P0-C-GOLDEN-FIXTURE.md
  - tasks/GOV-P0-C-VERIFY-CLOSE-01.md
  - tasks/RECUT-GOLDEN-V2-ENRICHMENT.md
  - tasks/RECUT-P0-D-LOCAL-FOUNDATION.md
  - tasks/GOV-P0-D-BOUNDARY-01.md
  - scripts/check-*.mjs
  - tests/**
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: true
generated_paths: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - .agents/skills/recut-domain/SKILL.md
  - ai/README.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/schemas/foundation.json
  - contracts/generation-context.ts
---

## Objective

Implement actual deterministic TypeScript S04 structured shots, S05 grounded prompts,
S06 evidence-backed offline workflow audit, S07 portable experiment package and one-command
CLI. No GPU execution. Explicit human prompt attachment132ae401-320f-43eb-a470-7ea00cd6357a,
2026-10-27 supplies objective, scope, non-goals and acceptance; derive ACTIVE without a
second task-file approval. INTEGRATION is limited to AI processing and TOOLING CLI wiring.

## Context

Branch feat/data_process_v1; HEAD84d18a9bc200027d10637252ca016f9638eef56f.
Frozen GenerationContextV1 semantic digest3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72.
P0-D and Golden V2 DONE, creative readiness NEEDS_REVIEW. No inherited filesystem,
compiler or lifecycle exception. Research artifact IDs are not business experiment IDs.

## Audit Before Change

Original644-file inventory and15 dirty paths captured before mutation in host OS TEMP
scope/RECUT-P0-E-GENERATION-PREPARATION/master-original-20261027.json,
SHA-256cc2029dcf1878b2ed7295dfe0de059e472b2b2735f9a551167f66d64a870e78a.
Fresh V1/V2/S01-S03 baseline112/112 PASS, exit0. Preserve all initial dirty bytes except
the narrow current-state update. Existing worktree untouched; no Git mutations.

## Scope

Exactly three specialized agents: S04 shot-planning/tests; S05 prompt-compiler/tests;
S06 workflow-audit/tests. Main owns shared types/test data, S07/pipeline/CLI, integration,
current-state and this sole task summary. Cross-reviews follow the human's matrix.
AI core has no filesystem imports. The explicit TOOLING script is a thin offline I/O
composition root reusing the existing P0-D runner, not a capability imported by AI code.
It stores only new packages under OS TEMP and never changes the existing boundary checker.

## Out of Scope

Contract/Golden/P0-D changes, BE/FE/DB behavior, general governance changes, new dependencies,
Python, external AI calls, model/weight downloads, Kaggle upload/inference, video generation,
LoRA training, business approval/persistence, Git staging/commit/push or worktree cleanup.

## Allowed Paths

Exact frontmatter paths. New model-specific artifacts are bytes in a portable OS TEMP package;
no fabricated graph/checkpoint/config evidence or empty future module. No shared-file parallel writes.

## Protected Paths

Frontmatter protections are HARD_PROTECTED. Existing completed records and checkers remain
byte-preserved. If lifecycle review later requires protected checker changes, obtain exact
human revision authority first; do not mark an unreviewed task DONE.

## Implementation Requirements

Preserve exact approved Script content/order/roles/timing and canonical fifteen seconds.
Research probe duration is separate, with parent/rationale/trim metadata. Derive identity
from actual S03 evidence. Block unsupported claims; retain formula/rights uncertainties.
Use exact-byte hashes, versioned internal manifests, stable IDs, deterministic issues,
source/config/tool lineage and no live timestamps in content-addressed output.
S06 distinguishes inspected metadata/static graph evidence, inference, proposals and
unmeasured runtime; missing local checkpoints/LoRA/nodes remain explicit blockers.
Package all required input bytes and relative refs, verify fresh-directory copies and
deterministic reruns. Technical package validity can coexist with conditional GPU handoff.

## Stop Conditions

Human prompt section18 applies: frozen or baseline mutation, unauthorized owner/protected
changes, dropped product locks, silent retiming, unsupported claims, assumed compatibility,
unsafe paths/rights, conflicting writers or external/GPU/Git effects. Continue independent
safe work. Repair/revalidate up to three cycles per issue without weakening assertions.

## Validation Commands

node --import tsx --test ai/evaluation/shot-planning.test.ts ai/evaluation/prompt-compiler.test.ts ai/evaluation/workflow-audit.test.ts ai/evaluation/experiment-package.test.ts ai/evaluation/generation-preparation.test.ts scripts/prepare-generation.test.mjs
node --import tsx scripts/prepare-generation.mjs --fixture serum-enriched-v2 --shot research-hero-01
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run docs:check
node scripts/check-task-scope.mjs --task RECUT-P0-E-GENERATION-PREPARATION --validate
git diff --check

Also run original P0-D/Golden112, relevant AI/backend179 and serial full governance suites;
use canonical long Windows TEMP. Record actual unique counts and exits, no double counting.

## Acceptance Criteria

Human prompt section19: validated S04-S07 manifests, exact Script timeline, grounded identity
and claim restrictions, evidence-honest S06, deterministic portable package and CLI with real
P0-D outputs, negative tests, independent cross-review and applicable root/scope gates PASS.
No GPU/runtime/production claim; retain all baseline bytes and unrelated dirty work.

## Final Report Format

Human's fourteen chat sections and exact decision matrix plus every tasks/README standard
field. Separate local preparation acceptance from GPU/rights/clinical approvals and lifecycle.

## Active teamwork summary

Audit/baseline complete; implementation in progress. No completion gates claimed yet.
