---
task_id: CS-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Control Script / Storyboard V1
status: FROZEN
allowed_paths:
  - tasks/CS-CONTRACT-01.md
  - tasks/README.md
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
  - contracts/frozen/control-script-v1.json
  - contracts/fixtures/control-script-v1.json
  - contracts/README.md
  - contracts/openapi/README.md
  - contracts/schemas/README.md
  - docs/product/control-script-contract.md
  - docs/architecture/api-contract-foundation.md
  - docs/engineering/api-contract.md
  - docs/index.md
  - docs/report/current-state.md
  - docs/implementation/slices/README.md
  - scripts/contracts.mjs
  - scripts/check-task-scope.mjs
  - tests/governance/api-contracts.test.mjs
  - tests/governance/task-scope.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - .agent-runs/cs-contract-01/**
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - public/**
  - tests/frontend/**
  - tests/e2e/**
  - tests/database/**
  - tests/fixtures/**
  - tests/*.test.ts
  - contracts/runtime.ts
  - AGENTS.md
  - CLAUDE.md
  - .agents/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - compose.yaml
  - .gitignore
  - scripts/check-boundaries.mjs
  - docs/implementation/ownership.md
  - docs/architecture/app-architecture.md
  - tsconfig*.json
  - '*.tsbuildinfo'
contract_mutation: true
cross_layer_mutation: false
generated_paths:
  - contracts/generated/public.ts
  - contracts/generated/internal-ai.ts
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - .agents/skills/api-contract/SKILL.md
  - docs/product/pipeline-contract.md
  - docs/engineering/tech-stack.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
---

## Objective

Freeze the smallest Control Script / Storyboard V1 public and internal AI contract for independent
BE/FE/AI implementation, without implementing the feature.

## Context

Explicit human authorization: CS-CONTRACT-01 prompt attached on 2026-10-03, automatically derived
under the execution policy. The prompt authorizes additive Control Script contracts, validation,
generation, review, freeze and handoffs; not business/runtime changes. FOUNDATION-02 is the audited
baseline. Exact frozen semantic digests will be recorded in contracts/frozen/control-script-v1.json.
The original 52 dirty paths and staged compiler-cache deletions are unrelated baseline work;
.recut-data/governance/cs-contract-01/before-edit-manifest.json records their initial bytes and HEAD.

## Audit Before Change

Read required SOTs, scoped rules and module READMEs. Trace Profile/Setup/Angle confirmation,
jobs, provenance, errors, local Script UI, scripts/script_scenes storage and generated consumers.
Record audit and conceptual design before machine contracts.

## Scope

New public Control Script read/generate/edit/confirm/version contracts; provider-neutral AI
snapshots/output; generic Job artifact linkage; deterministic contract fixtures, compatibility
tests, generated DTOs, docs, local evidence and freeze review.

## Out of Scope

No BE routes/services/repositories/jobs, FE UI/client wiring, AI providers, database schema/migrations,
auth/security changes, production operations, variants/retrieval/intervention/media generation.
No Git commit/push or remote approval claims.

## Allowed Paths

Exact primary expected paths in metadata. Governance support is limited to recognizing FROZEN
only for CONTRACT tasks and regression tests. Contract tooling may distinguish exactly five frozen,
unimplemented operations from 21 implemented operations, with digest-bound explicit inventory;
no blanket route-parity bypass. These are directly required consequences of the requested freeze,
not new policy or relaxed ownership/protection.

## Protected Paths

Metadata protections are HARD_PROTECTED. Preserve original work, including overlapping contract,
documentation, checker and governance-test edits. No changes to existing product implementation.

## Implementation Requirements

Domain design before HTTP; one version resource, one ordered scene structure, draft edits and
copy-on-write approved edits. Reuse generic jobs and errors. Authoritative approved context,
immutable approved content/provenance, stale-context guards, exactly one current control baseline.
No speculative scoring/provider/storage fields. Generate types, never hand-edit.
Document shape validation versus future application-level invariants honestly.

## Stop Conditions

HARD_STOP for breaking existing public semantics, destructive DB, auth/security change, unresolved
new product intent, irreversible external actions or unrelated implementation. Classify/repair
routine contract/docs/tool issues within the execution policy budget.

## Validation Commands

npm run contracts:validate; npm run contracts:generate; npm run contracts:check;
npm run boundaries:check; npm run docs:check; npm run test:governance;
npm run lint; npm run typecheck; npm run test; npm run test:frontend;
npm run ai:check; npm run db:check; npm run build; git diff --check;
npm.cmd run task:check -- --task CS-CONTRACT-01 --validate;
npm.cmd run task:check -- --task CS-CONTRACT-01 --baseline .recut-data/governance/cs-contract-01/scope-baseline.json.
DB runtime, E2E and visual QA are not required for this non-runtime/non-visual CONTRACT task.

## Acceptance Criteria

Required audit/design/endpoint/review/report artifacts exist. New definitions/operations validate;
generated outputs synchronized; existing operation/schema semantic compatibility tested.
Final review APPROVED, frozen manifest and task FROZEN, applicable validations PASS.
Current-state describes contract-only readiness, not runtime completion. Final chat includes every
frozen endpoint, exact DTO/AI names, lifecycle/errors/compatibility, readiness and required footer.

## Final Report Format

Standard tasks/README fields plus prompt-required report and chat endpoint table.
State current-state update, task-local versus pre-existing changes, actual checks/limitations.

## Reading map

Documentation-only routing revision authorized by DOC-REDESIGN-IMPL-01. Required-reading file destinations migrated; original allowed/protected path lists and product scope retain historical authority, not permission to recreate retired docs or widen business work. Original specification/report is recoverable at 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CS-CONTRACT-01.md. Explicitly load applicable skill and relevant SOT sections; full frozen semantics before implementation.

## Active teamwork summary

Owner: original task owner; orchestrator alone updates this section. Status: FROZEN contract-only acceptance, no independent BE/FE/AI signatures and no runtime approval. Semantic/frozen digests unchanged; review evidence disposition below does not reapprove the contract.

Historical source: 017379772df4e9d6fe5af45580d88681b8ebc9c5:tasks/CS-CONTRACT-01.md. No acceptance result was rerun/promoted by documentation migration. Immutable scope baselines are preserved separately; relocated evidence is not new authority and old ownership/reading hashes must not be rewritten.

## Preserved frozen review evidence

DOC-REDESIGN-IMPL-01 authorizes this non-semantic evidence relocation. The unchanged frozen manifest review.record remains a historical provenance identifier, not a runtime file dependency: contract validators/tests never open that path. Its APPROVED date, identity, scope and all semantic digests remain untouched. Original review/validation content is preserved below: extract the text between the marked fences, retain its final newline and replace CRLF with LF to reconstruct the original UTF-8/LF bytes and reproduce the recorded SHA-256. A Windows checkout may use CRLF for this containing Markdown file; its raw fence-block hash is not the original artifact hash. This is not a new review, new approval or fabricated Git revision. Historical code-fence links/commands identify the original capture, not currently executable instructions.

Original review: .agent-runs/cs-contract-01/05-final-review.md

Review SHA-256: c97cc6e5d812cf1980eea4d3e067b2178e06f49b8dd13a78a6d6716cc11b3456

<!-- preserved-review:start -->
~~~markdown
# Control Script V1 Final Review

Verdict: **APPROVED** (local contract review under explicit CS-CONTRACT-01 human task authority).
This is not an invented independent BE/FE/AI signature or runtime feature approval.

## Review criteria

| Concern | Review |
|---|---|
| Over-modeling | PASS: one version resource, one ordered scene structure; scalar text, no decorative aggregate/version entities |
| Missing lifecycle state | PASS: draft/approved/superseded artifacts; absent state omitted; async/failure only in reused Job |
| Duplicate endpoint | PASS: five distinct state/generate/version/save/confirm operations; no speculative list/extra regeneration API |
| Duplicate Job API | PASS: reused getJob/retryJob/cancelJob, same states/stages/identity |
| Ownership | PASS: existing Bearer/project ownership and 404 masking; AI stateless, BE authoritative; auth schema digest unchanged |
| AI/public conflation | PASS: input approved snapshots; output content/provenance only; application creates version/lifecycle |
| Persistence leakage | PASS: no DB rows/owner/AI-run ID/SDK/prompt exposed; explicit seconds→ms and JSONB mappings |
| FE-specific domain fields | PASS: no icons/tabs/toasts/media-local view defaults/readiness supplied by client |
| Version identity | PASS: project-monotonic version + immutable id; draft revision; approved edits fork; explicit parent lineage |
| Provenance | PASS: original job/context/provider/model/prompt/config/input digest/simulated timestamp retained; userEdited marks later content |
| Stale context | PASS: Profile/Setup versions + Angle identity/batch/generation digest; no stale baseline/readiness/publication/retry |
| Future Variant leakage | PASS: only current approved control reference/readiness; no intervention plans/video/winner/CTR/uplift fields |
| Speculative retrieval | PASS: no Pattern Retrieval, memory IDs, embeddings or ranking fields |
| Breaking old API | PASS for existing payloads/meaning: original operation/definition/component/auth comparison; new result enum requires consumer upgrade before activation |

## Exact contract decisions

Editing option B follows Phase 3 roadmap; no collaboration. Approved content is immutable;
status/timestamps may reflect supersession while preserving prior approval/content. New draft leaves
current approved baseline available until newer confirmation; upstream changes disable its readiness.
No silent Setup/Angle override or change to existing CreativeAngleState.controlScriptReady.
No required role decorations. CTA absence explicit; exact Setup CTA grounding, no invented offers.
Millisecond semantic check avoids Ajv floating-point multipleOf defect without runtime changes.
JSON Schema validates shapes; application concurrency, temporal/claim safety and context are future
BE/AI obligations. Tests/reference oracle do not claim those runtime gates have been implemented.

## Validation and compatibility

Applicable gates PASS; [exact commands/evidence](07-validation.md). Governance 104/104, unit 38/38,
frontend 37/37, type/build/drift/boundaries/docs/database journal all PASS.
Old closed clients explicitly reject NEW CONTROL_SCRIPT refs; activation requires regenerated
consumers plus Job dispatcher/mapper/runtime tests. Old results remain valid and no new kind is
emitted by this task. No DB migration/security/runtime source changed, no protected path violation.
13 new definitions and five public/one AI operations are freeze-ready by semantic SHA-256, not a
fictional Git commit. Baseline 52 dirty entries preserved. Remaining future implementation/evaluation
work is out of scope, not a contract acceptance blocker.

## Freeze authorization

Validation PASS + this APPROVED review authorizes setting CS-CONTRACT-01 metadata/manifest FROZEN
and updating current-state with contract-only BE_READY/FE_READY/AI_READY. Do not mark feature DONE.
Stop after final report; create no feature runtime or parallel work without separate approved tasks.

~~~
<!-- preserved-review:end -->

Original validation: .agent-runs/cs-contract-01/07-validation.md

Validation SHA-256: b668b24d200bf5d778f4f91033a9fe6fc95f084f8d56d5793e096f6e4afb09ca

<!-- preserved-validation:start -->
~~~markdown
# CS-CONTRACT-01 Validation Evidence

All applicable commands completed with exit 0 on 2026-10-03. Invoked through npm.cmd on Windows.

| Actual command | Result | Evidence/limits |
|---|---|---|
| npm.cmd run contracts:validate | PASS | OpenAPI references/structure, eager shared/inline/component Ajv schemas; freeze/baseline semantic digests |
| npm.cmd run contracts:generate | PASS | Public/internal TypeScript regenerated, never hand-patched |
| npm.cmd run contracts:check | PASS | Generated byte drift (newline-normalized) and freeze checks |
| npm.cmd run boundaries:check | PASS | Existing FE/BE/AI ownership/import guards |
| npm.cmd run docs:check | PASS | Repository Markdown links |
| npm.cmd run test:governance | PASS | 104/104: 44 architecture, 36 scope, 11 API, 13 Control Script contract/reference tests |
| npm.cmd run lint | PASS | 0 errors, 10 pre-existing Fast Refresh warnings |
| npm.cmd run typecheck | PASS | App and foundation configs; existing generated consumers compile |
| npm.cmd run test | PASS | 38/38 existing backend/unit/contract/proxy/API tests |
| npm.cmd run test:frontend | PASS | 37/37 tests, five files |
| npm.cmd run ai:check | PASS | Existing deterministic structured-output smoke; no live/new provider |
| npm.cmd run db:check | PASS | Existing migration journal; no schema/migration changes |
| npm.cmd run build | PASS | 2643 modules; existing stale caniuse-lite and >500 kB chunk warnings |
| git diff --check | PASS | Exit 0; existing CRLF conversion warnings, no whitespace errors |
| npm.cmd run task:check -- --task CS-CONTRACT-01 --validate | PASS | Approved derived task metadata/reference checks |
| npm.cmd run task:check -- --task CS-CONTRACT-01 --baseline .agent-runs/cs-contract-01/scope-baseline.json | PASS | Original before-edit file hashes + unchanged HEAD/authority/ownership; path-only local evidence |

Direct parsed comparison against original csSourcesBefore also PASS: all 36 original definitions
unchanged except the explicitly reviewed ArtifactRef.kind addition; all 19 original public path
items (21 operations), three internal capabilities and existing component mappings unchanged.
No source/runtime/client/persistence implementation consumer was modified.

## Narrow audit repairs and findings

Quoted YAML wildcard to avoid alias parsing. Aligned new error codes with actual Fastify envelope:
IDEMPOTENCY_KEY_REQUIRED/INVALID_JSON/BODY_TOO_LARGE/JSON_REQUIRED; semantic 409 codes reused where
available. Governance tooling recognizes FROZEN only for CONTRACT, never relaxing hard boundaries.
Exact reviewed new-operation exemptions cannot hide missing old routes. Frozen/baseline schema,
component mapping, auth and operation drift negative probes pass.

Ajv floating-point probe: multipleOf:0.001 rejected 1.001 and 27.333. New numeric shapes omit that
unreliable keyword and specify millisecond precision/temporal validation at the application boundary.
Test-only reference oracle documents timing/evidence/CTA requirements, not implemented business code.

## Excluded checks and preservation limits

DB runtime and Playwright E2E not rerun: expressly unnecessary for this non-runtime CONTRACT task;
unit/frontend/generated-consumer checks passed without unexpected behavior changes.
Visual QA not applicable: no UI source or assets changed. Live provider not run/claimed.

Initial 52 dirty status entries (including staged compiler-cache deletions) remain separate.
Scope baseline binds ORIGINAL file bytes, not a later clean snapshot; ignored evidence/generated
build/compiler caches are outside inventory, disclosed rather than called whole-tree cleanliness.
No external/production operations, index cleanup, commits or pushes. Existing Profile failed-cancel
defect remains a separate BE follow-up; no routine blocker or unauthorized repair introduced.

~~~
<!-- preserved-validation:end -->
