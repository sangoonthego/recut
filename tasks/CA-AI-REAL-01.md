---
task_id: CA-AI-REAL-01
task_type: AI
owner: AI
feature: Creative Angle real provider
status: PARTIAL
allowed_paths:
  - ai/capabilities/creative-angle-real.ts
  - ai/providers/creative-angle.ts
  - ai/providers/creative-angle-openai.ts
  - ai/prompts/creative-angle.ts
  - ai/evaluation/creative-angle-real-fixtures.ts
  - ai/evaluation/creative-angle-real.test.ts
  - ai/evaluation/smoke.ts
  - ai/README.md
  - docs/report/current-state.md
  - tasks/CA-AI-REAL-01.md
protected_paths:
  - contracts/**
  - database/**
  - src/**
  - server/**
  - tests/**
  - ai/capabilities/creative-angle-generation.ts
  - ai/capabilities/control-script-generation.ts
  - ai/providers/control-script*.ts
  - ai/prompts/control-script.ts
  - ai/evaluation/control-script*.ts
  - tasks/CS-AI-01.md
  - package.json
  - package-lock.json
  - .github/**
  - .env*
  - ai/README.md
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - .agents/skills/api-contract/SKILL.md
  - docs/product/pipeline-contract.md
  - docs/report/current-state.md
  - .agents/skills/ai-pipeline/SKILL.md
  - ai/README.md
  - .agents/skills/backend/SKILL.md
referenced_contracts:
  - contracts/openapi/internal-ai.json
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
  - contracts/generated/internal-ai.ts
  - contracts/frozen/control-script-v1.json
---

## Objective

Implement a stateless real Creative Angle provider using the installed OpenAI SDK,
exactly three structured candidates, versioned prompt/context, input grounding,
diversity/whyFits quality checks, consistent provenance, explicit provider selection
and offline mock evaluation. Retain the existing deterministic generator unchanged.

## Context

Explicit human CA-AI-REAL-01 attachment on 2026-10-04 authorizes this AI-only work,
with AC-01–24 and no public contract, BE workflow/persistence, FE or other provider edits.
Current contract definitions/operation are pinned by their baseline semantic digests
in contracts/frozen/control-script-v1.json; no new contract revision or schema is invented.
Use current generated internal types and canonical Ajv. Existing OpenAI Responses
patterns from Product Intelligence and CS-AI-01 are read-only references.

## Audit Before Change

VERIFIED: current input is taskId/projectId/profile{id,version,facts}/full Setup;
output is taskId/three complete candidates/provenance. Existing BE port is descriptor
+ generate(input): Promise<unknown>. Deterministic descriptor/provenance agree.
AI Run and persistence are BE-owned. SDK isolation, 30-second timeout, zero SDK retries,
strict JSON and mock fetch injection are reusable patterns without changing Script.

Initial dirty work is CS-AI-01's ten files, preserved. Shared ai/README, smoke and
current-state receive only task-local additions/replacements. Capture immutable
content baseline after creating this authorized task and before implementation.

CONFLICT: server/src/integrations/ai/creative-angle.ts requires exact deep equality
with deterministic policy templates. Any genuinely free-form LLM output is rejected.
server/src/main.ts fixes the fake provider; workflow maps all non-AppError/non-contract
failures as retryable. These are activation dependencies, not contract gaps. AI-only
authority cannot revise these BE-owned semantics/composition; do not bypass the policy
with simulated descriptors or deterministic output disguised as real reasoning.

## Scope

AI-owned adapter/factory/port shaped structurally like the existing BE port, generated
IO aliases, quality checks, production prompt and explicitly invoked AI evaluation.
Factory takes explicit configuration; later BE may map existing RECUT_AI_PROVIDER /
OPENAI_API_KEY / RECUT_OPENAI_MODEL conventions. No new env names or AI environment reads.
Implement safe independent AI work, then report production activation PARTIAL if the
audited BE dependency remains. Do not claim end-to-end readiness from mock quality.

## Out of Scope

All BE/FE/DB/contract changes, lifecycle/error mapping, routes/persistence/activation,
Control Script/Product/Profile/Setup changes, live paid calls, new SDK, media/training,
and unrelated refactoring. No changes to existing deterministic generator or its tests.

## Allowed Paths

Exact frontmatter paths only; no server integration seam is necessary to implement the
adapter. Explicit Node/tsx evaluation plus smoke avoids shared test-config mutations.

## Protected Paths

Frontmatter protections are hard. Preserve all previous task work and semantic guards.

## Implementation Requirements

Use generated IO and canonical schema validation with no stripping/coercion. Generate
only candidate content through a private schema projection derived from canonical
Result; assemble identity/provenance from trusted input/configuration. Require exactly
three different strategies and meaningful hook/proof/product/setup-specific whyFits.
Validate source values, suppress unsupported clinical/causal/performance assertions,
check representative ingredient/SPF/numeric claims and duplicates conservatively.
AI checks are candidate-quality safeguards, not a complete semantic claim-safety proof
or replacement for authoritative BE validation. Inputs are data, never system authority.
No hidden facts/DB access or silent fallback. Classify private errors and transient
failures; BE owns retry policy. Preserve SHA256(JSON.stringify(input)) order and honest
execution timestamp, descriptor equality and simulated=false for real execution.

## Stop Conditions

HARD_STOP for contract changes, cross-owner policy/lifecycle/composition changes, new
SDK/architecture, secrets, production/paid activation or destructive action. The known
BE activation conflict stays untouched while independent adapter/evaluation work proceeds.
Routine tool/test/metadata failures are AUTO_RESOLVE within the three-cycle policy budget.

## Validation Commands

- npm.cmd run contracts:check
- npm.cmd run boundaries:check
- npm.cmd run docs:check
- npm.cmd run typecheck
- npm.cmd run ai:check
- npm.cmd run test
- npm.cmd run lint
- node --import tsx --test ai/evaluation/creative-angle-real.test.ts
- node --import tsx --test ai/evaluation/control-script.test.ts
- node scripts/check-task-scope.mjs --task CA-AI-REAL-01 --validate
- node scripts/check-task-scope.mjs --task CA-AI-REAL-01 --snapshot .recut-data/governance/CA-AI-REAL-01/scope-baseline.json
- node scripts/check-task-scope.mjs --task CA-AI-REAL-01 --baseline .recut-data/governance/CA-AI-REAL-01/scope-baseline.json
- git status --short; git diff --stat; git diff --name-only; git diff --check

Baseline comparison separates task-local content changes from the preserved dirty
CS-AI-01 files; a whole-tree HEAD scope check would also include that foreign task.

## Acceptance Criteria

Human AC-01–24: unchanged contract/deterministic path; isolated real provider;
structured three-candidate output; grounded distinct strategies and Setup-specific
whyFits; safe supported facts; usable downstream content; no fallback; classified
errors/consistent provenance; no DB/job ownership; offline representative serum,
sunscreen, moisturizer, cosmetics, sparse vi/en fixtures; regression/static checks;
no BE/FE/unrelated edits; explicit selection; truthful TODO VERIFY LIVE status.
Distinguish adapter/heuristic mock acceptance from production activation and live quality.

## Final Report Format

All tasks/README standard fields plus human audit, architecture/implementation,
quality dimensions, AC-01–24, exact delta, real-vs-mock coverage and minimal activation
follow-up. Report BE template/error/composition blocker explicitly; do not label this
AI-only task READY FOR PRODUCTION ACTIVATION while that blocker persists.


## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CA-AI-REAL-01.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: PARTIAL: adapter/offline 20-case evaluation implemented. BE deterministic equality rejects free-form output; fake-only composition/error mapping remain outside AI scope. No live activation/quality established.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CA-AI-REAL-01.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.

Documentation migration protection transfer: retired exact protected paths remain historical guards and their consolidated destinations are additionally HARD_PROTECTED (whole-file, conservatively). No allowed product path was widened; a shared destination conflict requires separately reviewed scope, not a bypass. Original authority hashes are retained and direct old-baseline comparison must reject these explicit reading/protection revisions.
