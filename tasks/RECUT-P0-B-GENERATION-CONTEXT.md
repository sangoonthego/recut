---
task_id: RECUT-P0-B-GENERATION-CONTEXT
task_type: CONTRACT
owner: SHARED
feature: GenerationContextV1 internal Local Processing input
status: FROZEN
allowed_paths:
  - tasks/RECUT-P0-B-GENERATION-CONTEXT.md
  - contracts/schemas/generation-context-v1.json
  - contracts/runtime.ts
  - contracts/generation-context.ts
  - scripts/contracts.mjs
  - tests/governance/generation-context-contract.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - docs/report/current-state.md
protected_paths:
  - src/**
  - server/**
  - database/**
  - .recut-data/**
  - ai/**
  - contracts/openapi/**
  - contracts/generated/**
  - contracts/frozen/**
  - contracts/schemas/foundation.json
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .env*
  - package.json
  - package-lock.json
  - scripts/check-task-scope.mjs
  - scripts/check-boundaries.mjs
  - scripts/check-docs.mjs
  - docs/architecture/**
  - docs/engineering/tech-stack.md
contract_mutation: true
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - contracts/README.md
  - .agents/skills/api-contract/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/product/control-script-contract.md
  - docs/product/pipeline-contract.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

## Objective

Implement one provider-independent GenerationContextV1 JSON Schema, Ajv registration,
pure semantic/readiness validator and focused tests without changing existing business behavior.

## Context

Explicit human P0-B CLOSURE prompt on 2026-10-26 authorizes this exact CONTRACT scope and
exactly one mandatory task record. No existing approved task covers it. Baseline HEAD:
17802f8085b6188c0a3572c31456235035393178, branch feat/data_process_v1, initially clean.
Existing shared definitions and frozen Control Script revisions remain immutable.

Explicit architecture revision: future lightweight Local Processing uses TypeScript/Node.js
under ai/src/, superseding the prior proposed Python handoff for this pipeline. No ai/src/
scaffolding, Python installation/removal or broader architecture-policy edits are authorized.

## Audit Before Change

Reconfirmed schema/runtime/tooling, ownership, task lifecycle, Script timeline semantics and
Angle mapping: persisted selectedAt becomes canonical confirmedAt. Retain approved Script
content/revision, including user edits. Preserve initial clean tree and an OS-temp scope baseline.
Current-state contains pre-existing merge markers; do not reconcile unrelated passages.

## Scope

Add the versioned schema using canonical refs; register it in existing runtime and contract CLI;
validate approvals, supplied relationships, canonical timing and controlled asset declarations.
Clearly defer business authorization/freshness and actual asset bytes. Shared pure helper is
contracts/generation-context.ts, not a Local Processing module or competing wire interface.
The existing isolated CLI test must copy the new registered schema, without weakening assertions.

## Out of Scope

P0-C fixtures, P0-D processing, Python, image/media operations, backend export/resolver, DB,
FE, providers, retryability fixes, Angle activation, GPU, packaging, public/internal OpenAPI,
generated clients, dependency installation and unrelated task/worktree changes.

## Allowed Paths

Only the eight exact frontmatter paths. Current-state is required narrow completion support;
existing contract-test fixture maintenance is necessary to exercise the unchanged CLI guards.

## Protected Paths

Frontmatter protections are HARD_PROTECTED. All unrelated task records and worktrees remain
outside scope. No new .recut-data directory, source copy, Git operation or governance bypass.

## Implementation Requirements

Reuse ProductProfile/CreativeSetup/CreativeAngle/ControlScript via refs. Closed new envelope;
preserve canonical optional fields. Research approval is explicitly simulated, distinct from
backend confirmation; simulated generation alone is not simulated business approval. A pure
validator cannot prove authorization, freshness, legal rights or asset-byte integrity.
Preserve seconds/millisecond precision and existing context identity digest. Full-context byte
hashes belong in future package metadata, independently of source provenance and experiment ID.
No handwritten universal GenerationContext DTO or server import in the shared validator.

## Stop Conditions

Stop affected work for frozen/generated changes, another product owner, new dependencies,
security/lifecycle semantics, paid/live calls or destructive actions. Complete safe independent
work. Do not manufacture freshness, approval authenticity, media existence or freeze evidence.

## Validation Commands

node scripts/check-task-scope.mjs --task RECUT-P0-B-GENERATION-CONTEXT --validate
node scripts/check-task-scope.mjs --task RECUT-P0-B-GENERATION-CONTEXT --snapshot scope/RECUT-P0-B-GENERATION-CONTEXT/baseline.json
node --test tests/governance/generation-context-contract.test.mjs
node --test tests/governance/api-contracts.test.mjs tests/governance/control-script-contract.test.mjs
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run ai:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run boundaries:check
npm.cmd run docs:check
node scripts/check-task-scope.mjs --task RECUT-P0-B-GENERATION-CONTEXT
git diff --check

## Acceptance Criteria

Positive/negative structure, canonical optional fields, approvals/source separation,
relationships, timing, asset refs/SHA and nonmutation tests pass. Existing contract regressions
and CLI validation/drift pass; compare protected bytes to HEAD. Run two independent read-only
reviews and revalidate corrections. Report unrelated baseline failures separately.

Review/freeze procedure: implementation and delegated review establish a reviewable candidate,
not human approval of its exact new semantics. Record IMPLEMENTED_PENDING_FREEZE until the
human accepts the candidate and required freeze gates pass; never label it FROZEN automatically.
Record the candidate schema digest in this task after validation. No freeze manifest is created.

## Final Report Format

Use the human's eleven chat sections and exact summary fields plus tasks/README standard
fields. Report actual commands/exits/counts, initial versus task paths, review findings,
current-state update and remaining authorization/asset/backend dependencies.

## Active teamwork summary

Owner: primary orchestrator; reviewers are read-only. Implementation phase ended
IMPLEMENTED_PENDING_FREEZE; final outcome is FROZEN, P0-B DONE under the approval below.
Both delegated read-only reviews
PASS after corrections. GC-022 sparse-array preflight, GC-023 canonical unsafe-copy guard and
GC-024 unorderable timestamp each have observed failing regression then GREEN. Final reviewed
contract suite 107/107 (56 new + 51 existing), consumer/AI regressions 179/179, zero final test
failures/skips; contract validate/check, isolated contract TypeScript check, lint (11 existing
warnings), boundaries and AI smoke PASS. Root typecheck remains exit 2 solely for the baseline
missing @fastify/swagger and @fastify/swagger-ui declarations; no installation/source repair.
An earlier 51-test run overlapped implementation and finished 45/51; it is not a source-stable
baseline. The final 107-test run supersedes that intermediate result.

Candidate schema SHA-256 (exact bytes):
1aa2876acdb43ce607988e7a56652a4e43e001c380ac3c343dc04ed073d8635c.
Candidate schema semantic SHA-256 (existing sorted-key contractDigest):
3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72.
These identified the implementation review candidate. The final freeze record below now
approves and pins that exact unchanged candidate; production authorization/export,
current-DB checks, asset bytes/resolver and broad grounding remain separate gates.

The initial scope snapshot was captured before source edits in OS temporary storage, but is
not accessible across subsequent executor sandboxes (ENOENT); no replacement original was
fabricated. Scope proof uses the recorded initially clean tree and reviewed HEAD above plus
tracked/untracked deltas. Protected paths have zero Git delta. Preserve unrelated committed
current-state conflicts; update only this boundary's current readiness in place.

Final docs check PASS (72 effective Markdown, budget32, authorized temporary excess40),
after adding the checker-required single teamwork-summary heading. Metadata, reviewed-HEAD
scope (eight exact paths, zero violations), protected-source comparison and git diff --check
PASS. Current-state updated YES with only this candidate's readiness/TypeScript direction.

### Final freeze authority and verification

Explicit human P0-B FINAL FREEZE prompt on 2026-10-26 approves verification and freeze of
the exact reviewed candidate semantic SHA-256
3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72,
without schema, validator, tooling, test or dependency changes. This continuation permits
freeze-specific mutation of only this task record and docs/report/current-state.md; original
implementation scope/protections remain bound and unchanged.

Narrow human-approved gate revision, same date: after fresh root typecheck exit2 reproduced
only the three TS2307 diagnostics for missing declared @fastify/swagger and @fastify/swagger-ui,
the human answered "Phê duyệt ngoại lệ freeze" to the digest-specific question authorizing
the passing isolated contract TypeScript check to replace that root gate for this freeze,
conditional on every other applicable gate passing. Root typecheck is still FAIL, never
relabeled PASS. This is not a dependency installation, general governance amendment, production
approval or exception for another candidate/task. No underlying required command is erased.

Exact digest method: existing scripts/contracts.mjs contractDigest recursively sorts object
keys with JavaScript .sort(), preserves array order, JSON.stringify serializes the parsed
whole schema (including descriptions/comments), then SHA-256 hashes UTF-8 bytes to lowercase
hex. It ignores source whitespace/newline/key ordering, and does not cover referenced schemas
or validator code. Raw schema bytes and validator source are separately checked against the
implementation review: schema 1aa2876acdb43ce607988e7a56652a4e43e001c380ac3c343dc04ed073d8635c;
validator fe3b4d14105dca9922ded182dfc67fa9c3e649f1b44ee6a6542c0fd8940caad4.

Formal freeze: FROZEN, 2026-10-26; P0-B DONE. Contract identity is GenerationContextV1,
schemaVersion generation-context-v1, canonical source contracts/schemas/generation-context-v1.json,
semantic SHA-256 3ff7ee0d471e8229bae19964996dfbd3a4e9f388835750fe219d22a123c9cd72.
The raw schema and validator hashes above match. All six implementation/tooling/test files
also match their hashes captured at the start of this freeze continuation; no post-review
behavior change exists. Baseline HEAD remains 17802f8085b6188c0a3572c31456235035393178.

Fresh verification: contract suite107/107 and AI/backend regressions179/179 PASS, total286/286,
zero failures/skips. contracts:validate/check, ai:check, focused TypeScript compilation, lint
(zero errors/11 existing warnings), boundaries, docs, task metadata, reviewed-HEAD eight-path
scope, protected-source comparison and git diff --check PASS. Root typecheck remains FAIL,
exit2 with the three unchanged Swagger TS2307 diagnostics; the explicit human revision above
accepts focused contract compilation only for this freeze. No gate is silently waived.

Final independent dispositions: Reviewer A APPROVED; Reviewer B APPROVED after the fresh
verification results and human gate revision. No unresolved blocking finding remains. These
are delegated technical/governance reviews, not invented external BE/FE/AI signatures.

This existing task is the authoritative freeze record, with current-state recording readiness.
No separate registry/manifest is introduced. The exact schema description and CLI output still
contain implementation-time "review candidate; not frozen" annotations. They are retained as
historical text to preserve the explicitly approved schema/tooling bytes; they are not current
governance status. This record controls the final FROZEN status. Future semantic evolution
requires an approved successor/review, never rewriting the frozen candidate to fit an output.

P0-C Golden Fixture is ready to begin under its own task. P0-D TypeScript/Node.js offline
preparation under ai/src/ is contract-ready; fixtures/assets and processing remain future work.
executionReady remains false at this boundary. Actual media bytes/decoding/SHA, authorized
backend export, current-state ownership/freshness, rights and broad grounding remain delegated;
no production/GPU/E2E readiness is promoted. No P0-C/D modules, Python or dependency changes.
Freeze-specific writes are only this task and current-state. All prior implementation changes,
unrelated worktrees and committed snapshot conflicts are preserved. No staging/commit/push/release.
