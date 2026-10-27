---
task_id: RECUT-P0-C-GOLDEN-FIXTURE
task_type: AI
owner: AI
feature: Offline Golden Serum research package
status: DONE
allowed_paths:
  - tasks/RECUT-P0-C-GOLDEN-FIXTURE.md
  - ai/evaluation/fixtures/generation-context-v1/serum-minimal/generation-context.json
  - ai/evaluation/fixtures/generation-context-v1/serum-minimal/package-manifest.json
  - ai/evaluation/fixtures/generation-context-v1/serum-minimal/assets/product-hero.png
  - ai/evaluation/build-golden-serum-fixture.ts
  - ai/evaluation/render-golden-serum.ps1
  - ai/evaluation/generation-context-package.ts
  - ai/evaluation/generation-context-fixtures.test.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - server/**
  - src/**
  - database/**
  - public/**
  - .recut-data/**
  - ai/src/**
  - ai/python/**
  - ai/capabilities/**
  - ai/providers/**
  - ai/prompts/**
  - ai/evaluation/control-script*
  - ai/evaluation/creative-angle*
  - ai/evaluation/smoke.ts
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - scripts/**
  - tests/**
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .env*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes:
  - path: .gitignore
    necessity: Existing *.png policy hides the mandatory Golden Fixture hero from repository delivery.
    intent_preserved: Unignore only the exact approved research hero; preserve every other ignore rule and product boundary.
    validation: Verify git check-ignore exits 1 for the hero, normal untracked inventory includes it, and original-baseline scope plus fixture tests pass.
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - ai/README.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/product/control-script-contract.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - public/SOURCES.md
referenced_contracts:
  - contracts/schemas/generation-context-v1.json
  - contracts/schemas/foundation.json
  - contracts/generation-context.ts
  - contracts/runtime.ts
---

## Objective

Implement one reproducible serum-minimal Golden Context, actual PNG, package manifest,
test-only offline verifier and GC-FIX-P01..P12 / N01..N15 tests for future TypeScript S01-S03.

## Context

Explicit human P0-C END-TO-END prompt, 2026-10-26, authorizes this AI task and one mandatory
record. No approved P0-C parent exists. HEAD17802f8085b6188c0a3572c31456235035393178,
branch feat/data_process_v1. Eight dirty predecessor paths are pre-existing P0-B work; retain
their exact initial hashes, except the separately scoped current-state readiness update.
Predecessor is FROZEN in its task; existing contractDigest matches
3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72.

## Audit Before Change

Initial authoring audit (historical; superseded image choice is recorded below): read required routes and inspect canonical schemas/validators, deterministic capabilities,
package scripts and source credits. No suitable package-local original PNG is established by
the presentation stock credits; author new geometric artwork instead of repurposing photos.
No installed pngjs/sharp/canvas/Jimp decoder; Windows System.Drawing is available. Render a
pinned original PNG once with that platform API. Verification remains portable Node built-ins,
with a bounded RGBA8 noninterlaced PNG decode smoke, not general production media intake.
Capture scope evidence before source writes. Transport original OS-temp baseline bytes with
their hash if executor sandboxes differ; never fabricate/rebaseline an original after edits.

## Scope

Human revision, 2026-10-27: "t đã đổi sang ảnh product-hero mới là ảnh serum thật và giữ
nguyên nó nhé, t muốn dùng ảnh ni, continue đi" supersedes the prior restoration selection.
Keep the user-provided IMAGE MD photo byte-identical: SHA-256
7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc, 1555273 bytes,
2000x2000 RGBA8 PNG with alpha. Update only this task's existing scenario, provenance,
manifest and source-grounded tests to describe that image honestly; no image transformation.
The image is user-supplied for this offline research purpose; external source URL, ownership,
licence and training/export rights are not independently verified. Product naming/appearance
may follow visible packaging, never infer ingredients, benefits or clinical efficacy from it.
Original artwork notes below are historical authoring evidence, not this photo's provenance.
No new path or owner authority is granted. Approval and Script generation remain simulated.

Exactly the nine allowed paths plus the documented exact .gitignore support. Build snapshots using existing deterministic Product/Angle/
Script capabilities with fixed synthetic IDs/timestamps and actual input/context digests.
Retain the exact user-selected serum photo; store actual file hashes, sizes and provenance.
Manifest is research fixture integrity metadata, not another AI/public schema or S07 package.
Use explicit Node test command; no package-script/dependency changes are needed.

## Out of Scope

Frozen contract/runtime changes, FE/BE/DB/providers, other fixtures/reports, production S01-S03,
ai/src scaffolding, Python, GPU, external downloads, live API calls, Git/worktree operations,
general governance changes and reuse of P0-B's task-specific typecheck exception.

## Allowed Paths

Only frontmatter paths and the recorded exact .gitignore support. Current-state is mandatory narrow completion support; keep unrelated
facts and committed conflict markers. The render/build scripts are fixture authoring tools,
never run by normal verification or application startup.

## Protected Paths

Frontmatter protections are hard. Existing eight P0-B paths are baseline changes, not P0-C
authority. No new .recut-data, nested repository/source tree or unrelated task alteration.

## Implementation Requirements

One IMAGE MD serum research scenario per the human image revision above; exactly one selected demo Angle and one complete 15-second
Script. Research source/fixture-simulation is explicit. Preserve canonical seconds, scene IDs,
evidence and optional fields. No unsupported clinical claims. Manifest hashes exact disk bytes;
contract semantic digest and upstream digests remain distinct. No self-hash circularity.
Corruption tests use OS temp copies only; positive verification performs no writes/network/DB.
Retain executionReady=false and distinguish package integrity from production readiness.

## Stop Conditions

Stop affected work for predecessor/hash mismatch, frozen/protected mutation, unknown asset
rights, paid/external calls, new dependencies or another owner's behavior. Complete independent
safe work. Never weaken the frozen validator or claim unavailable verification PASS.

## Validation Commands

node --import tsx --test ai/evaluation/generation-context-fixtures.test.ts
node --test tests/governance/generation-context-contract.test.mjs tests/governance/api-contracts.test.mjs tests/governance/control-script-contract.test.mjs
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run docs:check
node scripts/check-task-scope.mjs --task RECUT-P0-C-GOLDEN-FIXTURE --validate
node scripts/check-task-scope.mjs --task RECUT-P0-C-GOLDEN-FIXTURE --snapshot scope/RECUT-P0-C-GOLDEN-FIXTURE/baseline.json
node scripts/check-task-scope.mjs --task RECUT-P0-C-GOLDEN-FIXTURE --baseline scope/RECUT-P0-C-GOLDEN-FIXTURE/baseline.json
git diff --check

## Acceptance Criteria

All twelve positive and fifteen negative Case IDs have executed source-backed assertions.
Actual PNG fully decodes under the declared fixture-format smoke; hashes/sizes/source metadata
agree. Repeated verification and deterministic context building agree without re-rendering.
Contract107 and relevant regressions pass; three independent read-only reviewers approve.
Root environment failures remain explicit and scoped compilation is run; no P0-B exception
is inherited. Apply normal P0-C governance/lifecycle completion rules, never force DONE.

## Final Report Format

Use the human's twelve chat sections/exact summary fields and standard task fields; distinguish
pre-existing changes, executed gates, limitations and detailed S01-S03 handoff. No extra report.

## Closure authority and verification

Explicit human answer "Cho phép GOV closure hẹp", 2026-10-27, authorizes
[GOV-P0-C-VERIFY-CLOSE-01](GOV-P0-C-VERIFY-CLOSE-01.md) to recognize only this task and its
own complete reviewed DONE records, and to replace the failed root typecheck with the strict
focused P0-C compile. This is independent of the earlier P0-B freeze exception.
Root typecheck exits2 solely for three TS2307 diagnostics for @fastify/swagger and
@fastify/swagger-ui in server/src/app/server/swagger.ts. No dependencies were changed.

Focused compile, exit0:
node node_modules/typescript/bin/tsc --noEmit --strict --skipLibCheck --resolveJsonModule --esModuleInterop --module ESNext --moduleResolution bundler --target ES2022 --lib ES2023,DOM --types node ai/evaluation/build-golden-serum-fixture.ts ai/evaluation/generation-context-package.ts ai/evaluation/generation-context-fixtures.test.ts

Fixture27/27 (P01-P12/N01-N15), canonical contracts107/107 and relevant AI/backend179/179 PASS.
Full governance297/297 PASS after exact guard/lifecycle tests and URL-import repairs, with no
skips. The107 contract cases are included in297:503 distinct tests across governance, fixture
and affected regressions. Contracts validate/check, ai:check, lint (11 existing warnings),
boundaries, docs, metadata and diff checks exit0. Native Windows decode also confirms2000x2000 PNG.
Governance Git fixtures require unrestricted OS TEMP; set TEMP/TMP to the canonical long
Windows user Temp path to avoid Ajv file-URL failure on the short TUANNG~1 alias. No source
or meaningful oracle was changed for this environment repair. Earlier6 asset failures were
the expected stale package after the user changed the image; the accepted photo revision
now passes all27 without changing the frozen validator.

## Active teamwork summary

Primary is sole writer; independent A contract, B asset/package and C architecture/scope reviews
APPROVED the final photo revision. B/C's direct-import URL bypass findings were repaired with
Node URL normalization and FS07-FS08 regressions; no remaining source finding.

Final package: context12195bytes SHA-256 c9cc75fe6676785b7d287321675b121190dedeaee74951879c6e1e57b26d8a67;
hero1555273bytes SHA-256 7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc;
manifest2353bytes SHA-256 a50c28f6daed448f889ba0165277f154fb1d87dd21ca7a047c783e11a2dcb245.
Image pixels/provenance describe the real user-supplied IMAGE MD photo; no transform or inferred
clinical/ingredient/benefit claim. Research approvals remain simulated and executionReady=false.

Original P0-C baseline scope PASS is historical tool evidence before GOV. Its compressed
payload was lost on executor reset; no fresh original replay is claimed. Initial GOV three-path
scope PASS is likewise historical. Immutable host-TEMP photo-revision snapshot SHA-256
32d662fee704a061c2a23793fb14a910652ef68b819bc0a7f7cdf73979c669fc binds the later authority,
HEAD and ownership. Its first AI-only six-path check PASS; later two-task attribution PASS:
seven AI deltas plus three GOV deltas, zero violations. Single-task CLI rejects the combined
GOV paths as designed; do not present that mixed comparison as single-task PASS. Whole dirty
audit accounts for15 authorized P0-C/GOV paths plus seven byte-preserved predecessor paths;
current-state is shared approved support. Final GOV closure uses its separate pre-close snapshot.

TASK: RECUT-P0-C-GOLDEN-FIXTURE; TYPE: AI; STATUS: DONE.
FILES CHANGED: nine declared P0-C paths and exact .gitignore support; GOV owns its five
additional checker/test/task paths. No task-local protected, contract or out-of-scope change.
All seven immutable P0-B raw hashes match; HEAD/index unchanged. CURRENT-STATE UPDATED: YES.
BLOCKERS: NONE for this approved research scope. FOLLOW-UP: separately approved P0-D S01-S03
TypeScript/Node CPU processing under ai/src/; no implementation in this task. Production export,
independent external image-rights verification, grounding and GPU execution remain deferred.
