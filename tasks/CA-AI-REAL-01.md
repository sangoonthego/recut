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
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - docs/architecture/agent-execution-policy.md
  - docs/architecture/app-architecture.md
  - docs/architecture/code-organization.md
  - docs/implementation/ownership.md
  - contracts/README.md
  - contracts/AGENTS.md
  - docs/implementation/slices/README.md
  - docs/implementation/implementation-roadmap.md
  - docs/report/current-state.md
  - ai/AGENTS.md
  - ai/README.md
  - server/AGENTS.md
  - server/src/AGENTS.md
  - server/src/workflows/creative-angle/README.md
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
- node scripts/check-task-scope.mjs --task CA-AI-REAL-01 --snapshot .agent-runs/CA-AI-REAL-01/scope-baseline.json
- node scripts/check-task-scope.mjs --task CA-AI-REAL-01 --baseline .agent-runs/CA-AI-REAL-01/scope-baseline.json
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

## Completion report

TASK: CA-AI-REAL-01. TYPE: AI. STATUS: PARTIAL.
SUMMARY: Real adapter, explicit factory, versioned prompt/context, provenance and
candidate-quality guards implemented and validated offline. Production activation
target is not achieved because existing BE acceptance/composition/error handling is
outside AI scope. REAL PROVIDER: IMPLEMENTED + TODO VERIFY LIVE.
DETERMINISTIC PROVIDER: PASS, original capability and tests unchanged.

AUDIT VERIFIED: canonical generated IO, reusable installed SDK, exact BE descriptor/
generate port, authoritative persistence and deterministic acceptance. CONFLICT:
AI-valid free-form content is rejected by current BE exact-template policy. Confirmed
by a read-only Node/tsx probe using injected fetch and existing executeValidatedCreativeAngles;
fake still passes. No network/DB call or BE code mutation.

IMPLEMENTATION: OpenAI Responses strict canonical-derived candidate projection;
30-second default timeout, zero SDK retries/store:false; no Markdown parsing/fallback;
trusted identity/provenance before returning canonical Result. Exact-input context,
model-chosen distinct strategies, grounded whyFits and lexical/diversity guards;
private schema/quality/configuration/timeout/transport/provenance errors.
Factory default fake; explicit openai configuration available at AI boundary.
No environment variable invention or application activation.

ARCHITECTURE: Profile + Setup → current input → structurally compatible provider
(existing deterministic capability OR isolated real LLM) → schema/provenance/AI quality
checks → current result → existing BE boundary (real output currently rejected).

FILES CHANGED (ten task-local paths):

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

The three shared dirty AI/docs files receive only the current task's changes; all
CS-AI-01 sources/fixtures/specification are preserved. Initial baseline contained the
ten prior task paths and this new authorized task specification. Scope comparison
uses original content hashes/HEAD/authority, not whole-tree HEAD approval.

CONTRACT MODIFICATIONS: NONE. BE WORKFLOW CHANGES: NONE. FE CHANGES: NONE.
ALLOWED PATH VIOLATIONS: NONE. PROTECTED PATH MODIFICATIONS: NONE.
OUT-OF-SCOPE CHANGES: NONE. CURRENT-STATE UPDATED: YES, empirical AI facts and blocker;
no permanent DONE or production-ready activation claim for this task.

VALIDATION:

- Targeted real Angle AI suite: 20/20 PASS via node --import tsx --test
  ai/evaluation/creative-angle-real.test.ts.
- Existing Node suite: 38/38 PASS via npm.cmd run test; includes six Angle regressions.
- Unchanged Script AI suite: 17/17 PASS via node --import tsx --test
  ai/evaluation/control-script.test.ts.
- contracts:check, boundaries:check, docs:check, typecheck, ai:check, lint: PASS.
- Task metadata validation and reviewed original baseline delta: PASS, ten exact paths.
- git status/stat/name-only/diff check reviewed. CRLF conversion notices only;
  lint zero errors, ten pre-existing Fast Refresh warnings.
- One AUTO_RESOLVE repair: voice regex initially misclassified the word "narrative"
  as spoken narration. Narrowed to actual narration/action forms, retained negative
  silent-direction tests, reran 20/20 PASS. No assertion removed.
- No codegen, new dependency, migrations/DB, frontend/E2E/build, live API or deployment.

QUALITY CHECK (mock/guard behavior only): exactly three PASS; strategic diversity
PASS; exact product grounding PASS; representative Setup adherence PASS; product/setup
whyFits anchors PASS; representative claim-safety guards PASS; provenance PASS.
These are not observed LLM-quality scores or proof of general semantic safety.

| Acceptance | Result/evidence |
|---|---|
| AC-01 | PASS: current machine/generated sources unchanged, drift check |
| AC-02 | PASS: original generator/tests unchanged, regression/factory smoke |
| AC-03 | PASS: real adapter implemented |
| AC-04 | PASS: existing installed OpenAI SDK and Responses pattern |
| AC-05 | PASS: canonical structured Result validated before return |
| AC-06 | PASS (mock/schema): exactly three; rejects two/four |
| AC-07 | PASS (guards/mock): distinct types/hooks and near-duplicate rejection; live TODO VERIFY |
| AC-08 | PASS (guards/mock): exact source values and compatible evidence; semantic/live TODO VERIFY |
| AC-09 | PASS (prompt/guards/mock): vi/en, Setup anchors, silent/no-text constraints; general/live TODO VERIFY |
| AC-10 | PASS (guards/mock): invented ingredient/SPF/numeric/clinical/offer/performance cases rejected; general/live TODO VERIFY |
| AC-11 | PASS (guards/mock): product/platform/duration/whyFits rationale; actual creative quality TODO VERIFY |
| AC-12 | PASS (AI handoff): complete current candidates, concrete downstream directions; BE acceptance remains blocked |
| AC-13 | PASS: no silent fallback |
| AC-14 | PASS (AI): private classified errors/transience; BE mapping separately required |
| AC-15 | PASS: exact descriptor/input digest/clock provenance |
| AC-16 | PASS: no business DB/job ownership |
| AC-17 | PASS: offline mock SDK transport only |
| AC-18 | PASS: representative hand-authored mock evaluation 20/20 |
| AC-19 | PASS: existing six Angle regressions in 38/38 suite |
| AC-20 | PASS: contracts/boundaries/types/AI gates |
| AC-21 | PASS: no BE persistence/workflow or FE changes |
| AC-22 | PASS: exact task delta, no unrelated refactor |
| AC-23 | PARTIAL: explicit AI factory selection exists; current BE config/composition cannot activate real output |
| AC-24 | PASS: IMPLEMENTED + TODO VERIFY LIVE, no false production quality claim |

KNOWN LIMITATIONS: hand-authored mock samples, no live model output; lexical claim/
language and overlap checks may reject safe paraphrases or miss new semantic issues.
Model version records the configured identifier; use a pinned model when reproducibility
is required. Current server still runs fake, enforces exact deterministic templates and
does not map private error classifications. No production/E2E activation or live-quality proof.

BLOCKER TYPE: HARD_STOP for production activation / BE-owned acceptance-policy work.
WHY: ownership SOT requires separately scoped multi-owner authority for AI + BE adapter
changes; human prompt forbids BE workflows and lifecycle work. The existing guard must
not be weakened incidentally to accept a real model.
EXACT DECISION REQUIRED: approve a separate BE/INTEGRATION task for reviewed free-form
claim-safety acceptance, provider configuration/composition and private error mapping,
with negative-output/persistence/recovery validation before activation.
OPTION A: leave server on verified fake until that task is authorized (current result).
OPTION B: authorize the narrow activation task; preserve contract/DB/FE and deterministic tests.
IMPACT: A keeps runtime behavior; B permits real output only after reviewed validation.
SAFE WORK COMPLETED: all authorized AI adapter/factory/prompt/evaluation/docs work.
FILES UNCHANGED DUE TO BLOCKER: server/src/integrations/ai/creative-angle.ts,
server/src/main.ts, server/src/workflows/creative-angle/service.ts.
FOLLOW-UP: minimal BE/INTEGRATION activation task above. No Script/video/FE cleanup.
