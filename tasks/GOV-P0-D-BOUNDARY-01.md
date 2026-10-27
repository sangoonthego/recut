---
task_id: GOV-P0-D-BOUNDARY-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Exact P0-D filesystem and approved Sharp dependency support
status: ACTIVE
allowed_paths:
  - tasks/GOV-P0-D-BOUNDARY-01.md
  - scripts/check-boundaries.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - .gitignore
  - package.json
  - package-lock.json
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
  - ai/capabilities/**
  - ai/providers/**
  - ai/prompts/**
  - ai/evaluation/fixtures/generation-context-v1/serum-minimal/**
  - ai/evaluation/build-golden-serum-fixture.ts
  - ai/evaluation/generation-context-package.ts
  - ai/evaluation/generation-context-fixtures.test.ts
  - ai/evaluation/render-golden-serum.ps1
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - tasks/RECUT-P0-C-GOLDEN-FIXTURE.md
  - tasks/GOV-P0-C-VERIFY-CLOSE-01.md
  - ai/src/**
  - ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/**
  - scripts/check-task-scope.mjs
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
contract_mutation: false
cross_layer_mutation: false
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

Authorize only the required package-local research filesystem boundary and authoring/test harnesses, preserve production restrictions, and install the explicitly human-approved Sharp0.35.5 dependency.

## Context

Explicit human Parallel Golden Context Enrichment + P0-D Local Foundation prompt,
attachment86139054-043f-4a27-9f70-4cd318cd526b,2026-10-27. No approved open parent covers
these new changes; completed P0-B/P0-C/GOV records remain protected.
Branch feat/data_process_v1, HEAD17802f8085b6188c0a3572c31456235035393178.
Frozen semantic digest3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72.
Fresh V1 tests27/27 PASS. Hero SHA7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc.
This task does not inherit any P0-B/P0-C compiler/lifecycle exception.

## Audit Before Change

Original22 dirty paths/624-file raw inventory captured before any repository mutation in
host OS TEMP scope/RECUT-P0-D-LOCAL-FOUNDATION/master-original-20261027.json,
SHA5a503974693c6ba7380a15a66086f04191b44a2f6dcbd78e12d30d351c37f182.
Capture each task-bound baseline before source edits. Keep existing registered worktree
untouched and never create .recut-data. Canonical repo only. Node22.14/tsx/TypeScript installed;
Sharp/pngjs/Jimp/canvas unavailable initially. Sharp approval is recorded only in the GOV scope.
Original screenshot binary was not supplied with this prompt; transcribed assertions are explicit.

## Scope

Only exact frontmatter paths. Three disjoint implementation lanes share orchestrator-owned
types/context/pipeline, governance, tasks and current-state. Orchestrator is sole writer of
shared files and this summary. Current-state is narrow completion support.

## Out of Scope

Frozen contract/schema/semantics, original V1 fixture or completed task edits, BE/FE/DB,
new business lifecycle, Python, S04-S07, live providers, models, GPU, Git mutations or
unrelated cleanup. No duplicate schema authority, clinical/performance truth or automatic
creative approval from seller statements.

## Allowed Paths

Exact frontmatter paths, no cross-lane writes. New support must be recorded before use;
hard protections win. Derived images/reports go to owned OS temporary storage.

## Protected Paths

All frontmatter protections are hard. Preserve original dirty bytes except explicitly
authorized shared checker/package/current-state support owned by the separate GOV task.

## Implementation Requirements

Attached prompt sections6/9 explicitly require orchestrator-owned scoped boundary authorization. Extend exact node:fs allowance only for ai/src/local-foundation/package-asset-resolver.ts, ai/evaluation/build-enriched-serum-fixture.ts, ai/evaluation/enriched-serum-fixture.test.ts, ai/evaluation/local-foundation-assets.test.ts, ai/evaluation/local-foundation-runner.ts and ai/evaluation/local-foundation-e2e.test.ts. Preserve every pre-existing P0-C exception and anti-import rule. Reject fs aliases/subpaths elsewhere, business/DB dependencies even at allowed files, and production imports of evaluation harnesses. Canonical pure core uses injected resolver; only runner/tests compose the filesystem adapter. Add meaningful negative guard tests including URL/encoded imports. Unignore only the exact enriched package hero. Human answer 'Phê duyệt Sharp 0.35.5',2026-10-27, approves package/lock changes for exact Sharp and necessary transitives, no other dependency version upgrades/models/GPU. Review resulting lock delta. No new root typecheck exception or DONE lifecycle exemption has been approved; retain accurate ACTIVE/PARTIAL status if those gates require a later decision.

## Stop Conditions

Stop affected work for unexpected frozen/V1 drift, unsafe resolver/permissions, unknown
rights being promoted, unauthorized owner/dependency/contract edits, competing writers,
live cost/GPU/Git destructive effects or silently assumed formula equivalence. Continue
independent safe lane work. Repair/revalidate within three cycles per issue.

## Validation Commands

node --test tests/governance/architecture-boundaries.test.mjs
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run docs:check
node scripts/check-task-scope.mjs --task GOV-P0-D-BOUNDARY-01 --validate
node scripts/check-task-scope.mjs --task GOV-P0-D-BOUNDARY-01 --snapshot scope/GOV-P0-D-BOUNDARY-01/baseline-20261027.json
node scripts/check-task-scope.mjs --task GOV-P0-D-BOUNDARY-01 --baseline scope/GOV-P0-D-BOUNDARY-01/baseline-20261027.json
git diff --check

Run focused strict TypeScript over all new AI files and full governance/relevant regressions.
Use canonical long Windows TEMP for Git/Ajv fixtures; setup failure is not behavioral RED.

## Acceptance Criteria

Exact boundary positive/negative tests and full governance pass; approved dependency version installed/usable; existing versions preserved. Frozen/V1/hash-bound completed task records stay unchanged. Root and focused compile results reported separately, without inheriting prior exceptions.

## Final Report Format

Use the human's twelve chat sections/exact decision fields and standard task report fields.
Distinguish initial dirty work, each lane, orchestrator/GOV support, executed test counts,
conditional readiness and any missing administrative authority. No additional report Markdown.

## Active teamwork summary

Wave0 authority created from explicit prompt. Primary is sole writer of shared files.
Three implementation lanes and independent cross-review are required; results pending.

