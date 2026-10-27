---
task_id: RECUT-GOLDEN-V2-ENRICHMENT
task_type: AI
owner: AI
feature: Traceable Golden Serum research revision
status: DONE
allowed_paths:
  - tasks/RECUT-GOLDEN-V2-ENRICHMENT.md
  - ai/evaluation/build-enriched-serum-fixture.ts
  - ai/evaluation/enriched-serum-fixture.test.ts
  - ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/generation-context.json
  - ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/package-manifest.json
  - ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/evidence.json
  - ai/evaluation/fixtures/generation-context-v1/serum-enriched-v2/assets/product-hero.png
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
  - scripts/**
  - tests/**
  - package.json
  - package-lock.json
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

Create a separate serum-enriched-v2 research package using the six user-transcribed seller-listed ingredients, two marketing benefits and all-skin-types statement. Preserve partial-list/formula uncertainty, original V1, simulated approvals and Script creative intent.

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

Use existing ProductFacts fields and a research evidence sidecar. Original screenshot binary is unavailable locally; source is the user's transcription in the attached prompt, not ingested screenshot/OCR. Seller assertions are not independently verified or creatively approved. Formula-version match remains UNRESOLVED/TODO VERIFY. Rebuild actual capability/provenance digests and immutable source links. An explicit creative-safe fact projection may exclude unapproved benefits/ingredients/claims from Angle generation; record its actual input digest/policy and retain original six-scene15s Script content. Copy the original hero with identical SHA because canonical package containment prohibits sibling traversal. No S01-S03 code edits.

## Stop Conditions

Stop affected work for unexpected frozen/V1 drift, unsafe resolver/permissions, unknown
rights being promoted, unauthorized owner/dependency/contract edits, competing writers,
live cost/GPU/Git destructive effects or silently assumed formula equivalence. Continue
independent safe lane work. Repair/revalidate within three cycles per issue.

## Validation Commands

node --import tsx --test ai/evaluation/enriched-serum-fixture.test.ts
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run docs:check
node scripts/check-task-scope.mjs --task RECUT-GOLDEN-V2-ENRICHMENT --validate
node scripts/check-task-scope.mjs --task RECUT-GOLDEN-V2-ENRICHMENT --snapshot scope/RECUT-GOLDEN-V2-ENRICHMENT/baseline-20261027.json
node scripts/check-task-scope.mjs --task RECUT-GOLDEN-V2-ENRICHMENT --baseline scope/RECUT-GOLDEN-V2-ENRICHMENT/baseline-20261027.json
git diff --check

Run focused strict TypeScript over all new AI files and full governance/relevant regressions.
Use canonical long Windows TEMP for Git/Ajv fixtures; setup failure is not behavioral RED.

## Acceptance Criteria

Schema/semantic/research-source/evidence and negative tests PASS; partial ingredients and unapproved claims remain explicit; provenance hashes rebuild; timeline/content and original V1 hashes are preserved; cross-review by another lane passes.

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

Three agents actually developed concurrently after shared-interface agreement. Lane1 wrote only
its two builder/test files and four V2 package artifacts. Final24/24 cases PASS, strict TypeScript
and scoped lint exit0. Lane2 independently APPROVED package/manifest/asset correspondence.
Cross-review repaired a real manifest/context asset-count/id/role/MIME/reference mismatch gap
with RED-to-GREEN EV-N12. Original V1 bytes remain exact; no frozen source changed.

V2 context13143bytes SHA9568ed1c6ee6504863ae297b436626d7d198f71fc72549ae8f8fbffdbbf14acd,
evidence6121bytes SHA2e34f3bdb21002c0b9c4e867e96c1718fecf77528be4d6c624be8ca01a0904cb,
manifest SHA02df52ee7a2505b1a8c79d3bd2c12f37710d8150855c719dd7d8c29e6d04020f.
Hero is the identical original7c7f2caf...65abc. Six seller-listed ingredients are PARTIAL,
two marketing statements and all-skin-types statement are SOURCE_EXTRACTED and unapproved;
formula correspondence UNRESOLVED. Screenshot binary unavailable; no OCR/manufacturer proof.
The documented safe Angle projection and actual digests preserve exact V1 Script content.

Actual accepted A/B outputs were consumed by Lane3's read-only integrated probe and main's
real E2E8/8PASS. Combined V2/S01/S02/S03/E2E/V1 suites112/112PASS, relevant regressions179/179PASS.
Three cross-review dispositions APPROVED after fixes. Technical package acceptance is complete;
Human answer "Phê duyệt closure đúng ba task" authorizes the exact SHA-bound lifecycle
triple under GOV-P0-D-BOUNDARY-01; all three records now close together after acceptance.
No new compiler exception is needed: root typecheck PASS. Unchanged-timeout serial full
governance301/301PASS; combined112+regressions179+governance301 =592 distinct cases PASS.
New lifecycle LF/CRLF4/4PASS (observed0/4RED before policy), no generic DONE exemption.
Final post-pin full governance is rerun and reported in current-state/chat; no source changes
are authorized by this administrative closure. TASK: RECUT-GOLDEN-V2-ENRICHMENT; TYPE: AI;
STATUS: DONE. Scope/contract/protected violations: NONE. CURRENT-STATE UPDATED: YES.
FOLLOW-UP: P0-E requires separate authority and retains unapproved-claim/formula restrictions.

