---
task_id: GOV-P0-D-BOUNDARY-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: Exact P0-D filesystem and approved Sharp dependency support
status: DONE
allowed_paths:
  - tasks/GOV-P0-D-BOUNDARY-01.md
  - scripts/check-boundaries.mjs
  - tests/governance/architecture-boundaries.test.mjs
  - .gitignore
  - package.json
  - package-lock.json
  - docs/report/current-state.md
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - tasks/RECUT-GOLDEN-V2-ENRICHMENT.md
  - tasks/RECUT-P0-D-LOCAL-FOUNDATION.md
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

Explicit human narrow revision,2026-10-27: answer "Phê duyệt closure đúng ba task"
authorizes exactly scripts/check-docs.mjs, tests/governance/docs-layout.test.mjs and closure
metadata of RECUT-GOLDEN-V2-ENRICHMENT, RECUT-P0-D-LOCAL-FOUNDATION and this GOV task.
Only the two exact docs-checker/test protections above are lifted; all other protections
remain hard. Recognize DONE only for this complete SHA-bound triple, requiring all three
records present, DONE and unchanged after review. No other lifecycle rule, existing reviewed
record, contract, V1 asset, business code or dependency revision is authorized by this closure.
No extra task Markdown or compiler exception. Technical acceptance was592/592PASS before
requesting this decision. Original authority/baselines remain immutable; capture a separate
revised-authority closure checkpoint before policy/status edits and retain all original deltas.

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

Attached prompt sections6/9 explicitly require orchestrator-owned scoped boundary authorization. Extend exact node:fs allowance only for ai/src/local-foundation/package-asset-resolver.ts, ai/evaluation/build-enriched-serum-fixture.ts, ai/evaluation/enriched-serum-fixture.test.ts, ai/evaluation/local-foundation-assets.test.ts, ai/evaluation/local-foundation-runner.ts and ai/evaluation/local-foundation-e2e.test.ts. Preserve every pre-existing P0-C exception and anti-import rule. Reject fs aliases/subpaths elsewhere, business/DB dependencies even at allowed files, and production imports of evaluation harnesses. Canonical pure core uses injected resolver; only runner/tests compose the filesystem adapter. Add meaningful negative guard tests including URL/encoded imports. Unignore only the exact enriched package hero. Human answer 'Phê duyệt Sharp 0.35.5',2026-10-27, approves package/lock changes for exact Sharp and necessary transitives, no other dependency version upgrades/models/GPU. Review resulting lock delta. No root typecheck exception is approved or needed. DONE recognition is limited to the explicit three-task lifecycle revision above; all other records/rules stay unchanged.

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

External checkout checkpoint,2026-10-27: while execution was interrupted the canonical branch
advanced through d302f83/3b56380 to HEAD84d18a9bc200027d10637252ca016f9638eef56f.
These commits were observed, not created by this orchestrator's commands. Preserve them.
Original17802f8 baseline/inventory remains immutable historical authority evidence; subsequent
fixes are audited with a separate external-head checkpoint and original-content attribution,
never by relabelling a post-edit snapshot as the original. Task scope/owner metadata is unchanged.

Primary alone modified shared governance/package files. Human Sharp0.35.5 approval executed:
npm install --save-exact sharp@0.35.5 --ignore-scripts --no-audit --no-fund, exit0.
Lock audit: no existing package version changed or removed; only Sharp/necessary transitives
added. npm reported30added/1changed installed package, existing optional-peer and Node engine
warnings for testcontainers/undici retained. No models/GPU or new scripts. Root typecheck nowPASS.

Exact six new filesystem boundaries are guarded; pure AI modules retain filesystem/business
dependency bans and cannot import the offline resolver or evaluation tools through file URLs,
percent escapes, queries/fragments or aliases. Existing P0-C restrictions remain unchanged.
New P0-D guard tests initially2/4PASS+2behavioralRED, then4/4PASS; with P0-C guards12/12PASS.
Original completed P0-B/P0-C/GOV task records, frozen sources and V1 package stay byte-identical.
One exact enriched hero ignore exception is added; canonical package containment justifies
the byte-identical V2 hero copy. Source authors do not write governance or other lanes.

Initial full governance300/301: only pre-existing15s Fastify child probe ETIMEDOUT under
concurrent load, not a source/assertion failure. Serial unchanged-source rerun301/301PASS;
never relax its timeout. Earlier setup/junction restrictions are separate from behavioral RED.
Other checks: V2/local/V1 combined112/112, existing regressions179/179, root typecheck PASS;
lint final0errors/11existingwarnings, boundaries/contracts validate/check/ai smoke PASS.
Three cross-reviews APPROVED; primary inspected actual prepared image and aligned mask.

Original624-file master SHA5a503974693c6ba7380a15a66086f04191b44a2f6dcbd78e12d30d351c37f182
and original task authority bindings are retained across the observed external HEAD transition.
Bound original-inventory attribution PASS for25deltas, zero unauthorized paths;19of22 initial
dirty files remain byte-identical, only approved ignore/boundary checker/test changed so far.
A separate post-resume external-head checkpoint records later fixes; no fresh original CLI
HEAD-bound PASS is claimed. No Git mutation was issued by this orchestrator.
New DONE recognition is authorized only by the explicit three-task revision recorded above,
not by the earlier P0-C exception. New lifecycle LF/CRLF tests0/4behavioralRED->4/4GREEN:
exact complete triple accepted; unknown/lookalike/DRAFT, missing/edited/incomplete members
reject both counterpart closures. Complete normalized-text SHA pins bind all three DONE records;
historical lists and P0-C/FE behavior remain unchanged. Independent final GOV review and full
post-pin regression are performed after these final records. No new compiler exception.
TASK: GOV-P0-D-BOUNDARY-01; TYPE: GOVERNANCE_POLICY; STATUS: DONE. Exact lifecycle authority
lifts only the documented docs checker/test protections; no unauthorized protected/contract/
business mutation. Original raw baseline and revised-authority checkpoint remain separate.
CURRENT-STATE UPDATED: YES. FOLLOW-UP: P0-E under separate task; no production/GPU promotion.

