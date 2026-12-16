---
task_id: AIC-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: Custom AI connections, model discovery and per-project capability bindings
status: FROZEN
allowed_paths:
  - tasks/AIC-CONTRACT-01.md
  - contracts/schemas/ai-connections-v1.json
  - contracts/openapi/public.json
  - contracts/delivery-registry.json
  - contracts/runtime.ts
  - contracts/generated/public.ts
  - contracts/README.md
  - scripts/contracts.mjs
  - tests/governance/ai-connections-contract.test.mjs
  - tests/governance/api-contracts.test.mjs
  - tests/governance/control-script-contract.test.mjs
  - tests/governance/generation-context-export-contract.test.mjs
  - tests/governance/ai-provider-keys-contract.test.mjs
  - docs/report/current-state.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - database/**
  - contracts/frozen/**
  - contracts/openapi/internal-ai.json
  - contracts/generated/internal-ai.ts
  - contracts/schemas/foundation.json
  - contracts/schemas/admin.json
  - contracts/schemas/ai-provider-keys-v1.json
  - .env
  - .env.*
  - package.json
  - package-lock.json
contract_mutation: true
cross_layer_mutation: false
generated_paths:
  - contracts/generated/public.ts
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/ADMIN-AI-PLAN-02.md
  - tasks/AIK-CONTRACT-01.md
  - .agents/skills/api-contract/SKILL.md
  - contracts/README.md
  - docs/architecture/app-architecture.md
  - docs/product/pipeline-contract.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/schemas/ai-provider-keys-v1.json
  - contracts/delivery-registry.json
  - contracts/frozen/admin-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/frozen/control-script-mvp-v1.2.json
---

# AIC-CONTRACT-01 — Custom connections public contract

## Objective

Prepare and validate an additive REVIEW candidate for admin-entered Base URL/API key, model discovery, saved model selections and assignment to a project's three implemented AI capabilities. User explicitly requested this workflow on2026-11-23 and instructed “tiếp tục” after the source audit and concrete successor proposal. This authorizes preparing this contract phase; it does not claim approval of an unseen exact freeze revision or runtime delivery.

## Context

Human approval2026-11-23: user replied “Oke hãy làm cho tôi” to the request to approve exact `ai-connections-v1-r1` review bundle. The approved digest is `bf73f06d45a963ba0fa56dc3db5daeb3788b2f19ada756d483d5bfee8be55579`; schema/operations/types remain byte-identical to the reviewed candidate. `scripts/contracts.mjs` now pins this complete bundle and rejects schema as well as operation drift. This closes the public-contract review gate only. Historical REVIEW evidence below is retained; delivery remains planned until runtime acceptance.

Parent ADMIN-AI-PLAN-02 is planning-only and protects all runtime/contracts; it cannot authorize implementation edits. This narrowly derived CONTRACT task is required by AGENTS and tasks/README. User's new intent supersedes AI-KEYS-PLAN-01 D5/D8 only for the new managed connection path. Preserve the old four-provider API, auth-v2, admin-contract-v1-r1 digest1b4e6023292a4d04218cd9a9f37263e83f17e3b9c0e2bc69c4e13671cbb6469d and Control Script MVP v1.2. No old operation/component/schema is changed. New operations remain planned/contract-only until separate implementation acceptance.

## Audit Before Change

Read parent human revision, actual fixed HttpKeyProbe targets, global key schema, placeholder AdminAiProjectsPage and public client. Existing104dirty files include frontend/admin, media, auth, landing, package manifests and current-state. Preserve them; capture full inventory before new tests/contracts. Only append/replace the narrow current-state paragraph for this phase after verification. Parent planning file already contains this chat's earlier intent revision and is pre-existing for this phase.

## Scope

Eleven operations, all active-admin only, no-store metadata, closed DTOs:

| Method | Path under /api/v1/admin | Operation |
|---|---|---|
| GET, POST | /ai-connections | List / create connection with first immutable credential version |
| GET, POST | /ai-connections/{connectionId}/versions | List / append version with mandatory newly entered key |
| POST | /ai-connection-versions/{versionId}/catalog | Explicit bounded catalog fetch, persisted observation |
| GET, POST | /ai-model-selections | List / save model from a successful catalog |
| POST | /ai-model-selections/{selectionId}/tests | Explicit one-request smoke or capability test |
| GET | /ai-projects | Search minimal project metadata |
| GET, PUT | /ai-projects/{projectId}/config | Read / apply complete three-capability binding map |

## Allowed Paths

Exact frontmatter list. Contract runtime registration and three/four existing test schema registrations are necessary compatibility wiring, not a new validator policy or backend implementation. Generated public types only through existing generator.

## Protected Paths

Exact frontmatter list; frozen predecessor files and accepted migrations stay immutable. Existing frontend work remains outside this task.

## Out of Scope

Runtime routes, DB logical design/migrations, UI, real keys, vendor calls, dependency installation, shared-dev writes, deployment, Anthropic Messages, local HTTP/Ollama, arbitrary headers, video/Variants, global defaults/restore/revoke UI. No claims that arbitrary model IDs can satisfy existing capability contracts.

## Implementation Requirements

- Versioned new schema ai-connections-v1, separate namespace and additive planned registry entry. No change to legacy four-provider enum, key precedence or output DTO. Freeze requires reviewed exact semantic digest and human decision; status remains REVIEW candidate until then. DB design and runtime follow separately.
- Admin role/status guard retained, rechecked before committing mutations. Search only projectId/name/ownerId. Never expose secret, raw upstream body, prompts, private project content or headers. Key only in create/version write inputs, server encrypted. Changing endpoint/protocol requires key re-entry and new immutable version; selections never dereference latest version.
- HTTPS public Base URLs only, no userinfo/query/fragment or ambiguous encoded traversal/separators. Schema enforces lexical boundary only; future transport must canonicalize, resolve/check all IPv4/IPv6 addresses per request, reject private/local/reserved/metadata destinations, pin safe DNS results to socket/TLS hostname, disable redirects and enforce limits. Never call a URL from catalog payload. Fixed suffixes appended to normalized base prefix, no extra /v1. No runtime SSRF proof is claimed by schema tests.
- Two explicit protocols: openai_chat_completions/openai_responses. Adapter compatibility checked independently per product_profile/creative_angle/control_script. No model-name heuristics, automatic protocol retries, external requests on reads/save/mount or silent fallback.
- POST/PUT require Idempotency-Key (8..128 printable ASCII), scoped by active actor + operation + resource for24h; same request replays original response, changed payload409. Persist reservation before external call; if outcome is uncertain, never resend on replay, return409 AI_REQUEST_IN_DOUBT. Concurrent in-progress replay409 AI_REQUEST_IN_PROGRESS. Secret-bearing request matching uses keyed digest and redacted storage, never raw request persistence. Failed permission check cannot reserve or execute requests.
- Catalog: one GET /models,10s,1MiB, maximum500models, no automatic pagination/retry. Nonterminal upstream pagination/invalid/truncated bodies yield upstream_invalid and no selectable models. Store catalog observation bound to immutable version, max age24h at selection creation. Successful listing indicates discoverability only, not inference entitlement.
- Model test: explicit consentToProviderRequest=true, smoke with null capability or capability mode with one exact capability; one request,60s,1MiB and maxOutputTokens128..4096(default1024). Synthetic fixture only. Output contains safe outcome, timestamp, selection/capability, adapter version; no generated content. Both catalog/test rate limit5/60s per admin and per version (shared across endpoints), one in-flight outbound request per version. Quota/auth/timeout/output-invalid are outcomes, not proof of incompatibility forever. Persist every outcome; no charge guarantee or automatic retry.
- Selections immutable connectionVersionId/modelId/protocol derived by server from catalog/version. Include latest smoke and latest capability results for UI readback. Results scoped to exact selection+adapter version+capability, no client-supplied compatibility state. Binding requires latest successful capability test at most24h old, supported adapter and available secret; smoke does not qualify. Later failed capability test replaces earlier success for admission; failed smoke does not erase a capability observation.
- Config returns revision0/null timestamp/all-null bindings before first apply. Complete map of three keys, each selectionId or null; null explicitly opts that capability into unchanged legacy routing for future jobs. PUT expectedRevision matches under same transaction as audit; stale409. Existing project requirement404. Managed enqueue pins base URL/protocol/adapter/model/credential version/config revision atomically. Retry/restart/idempotency retains snapshot; no legacy fallback for a managed job. No private execution snapshot or secret reference in ordinary user DTOs.
- Lists use keyset cursor, limit1..100 default25, bounded opaque cursor, stable createdAt/id order. Invalid or wrong-filter/resource cursor422. API output models contain only exact IDs. No invented price, quota, context-length or provider compatibility facts.

## Test Contract

Cases AICC01–AICC12: exact11planned operations/auth/errors; secret-free response graph; create/version bounds and secret writeOnly; catalog outcome consistency/limits; smoke versus capability consent; three-key complete config/revision; immutable safe selection metadata; registry digest mutation rejection; runtime validator registration; old operations/components byte-semantic preservation; schema compilation; generated-types drift. Tests before schema, distinguish assertion RED from setup errors. Runtime SSRF/auth/DB/concurrency/browser/live tests deferred to implementation owners.

## Stop Conditions

Do not freeze without exact review approval; do not cross into runtime/DB using a REVIEW candidate. Missing infrastructure is not approval to mutate shared-dev. Secret use and paid calls excluded. No .recut-data or worktrees.

## Validation Commands

node --test tests/governance/ai-connections-contract.test.mjs; npm.cmd run contracts:validate; npm.cmd run contracts:generate; npm.cmd run contracts:check; node --test tests/governance/*contract*.test.mjs tests/governance/delivery-registry.test.mjs; npm.cmd run typecheck; npm.cmd run boundaries:check; focused lint; task metadata/baseline scope; git diff --check. No runtime/browser success inferred.

## Acceptance Criteria

Candidate11operations/schemas fully validate, generated public types current, old contract tests unchanged except new schema registration, negative tests reject unsafe/unknown fields and invalid unions. Exact review digest, actual exits, preserved dirty inventory and runtime limitations reported. Endpoint security remains normative until future implementation tests pass.

## Final Report Format

TASK/TYPE/STATUS; SUMMARY; FILES CHANGED/pre-existing; ALLOWED PATH VIOLATIONS; PROTECTED PATH MODIFICATIONS; CONTRACT MODIFICATIONS; OUT-OF-SCOPE CHANGES; VALIDATION/exits; BLOCKERS; FOLLOW-UP TASKS; CURRENT-STATE UPDATED.

## Active teamwork summary

REVIEW candidate `ai-connections-v1-r1` prepared2026-11-23:11planned operations,28closed/typed definitions and generated public types. Semantic schema digest `c56cdfb4d70bd3e3bbcc00c32d85c8b0e352c891d7438e706224ef5bcf43cae0`; review bundle digest `bf73f06d45a963ba0fa56dc3db5daeb3788b2f19ada756d483d5bfee8be55579`. Bundle is contractDigest of `{revision,schema,operations,components,registry}`; operations are registry order `{method,path,operation}` using exact public operation objects, components are the registry's public component names mapped to public schema projections. This is a reproducible REVIEW identifier, **not a frozen approval pin**. Self-review completed; no independent reviewer/owner approval is claimed.

Baseline: original AIK16/16PASS exit0. New AICC01–12 before schema:11assertion failures/1preservation control PASS exit1; after implementation12/12PASS exit0. Final affected six-file contract/regression run118/118PASS exit0, including exact frozen-source/old-operation preservation and generator mutation controls. Initial sandbox run failed because TEMP aliases exceeded Windows path length; same tests passed outside sandbox without test changes. `contracts validate/generate/check` exit0, boundaries exit0, focused ESLint exit0, metadata exit0. Public OpenAPI preserves original formatting and old entries (additive2254lines). Generated internal types are unchanged.

Frontend TypeScript passed (first compiler in direct sequential invocation); foundation compiler exit1 with9diagnostics in `scripts/testing/creative-setup/run.mts`, `scripts/testing/features/run.mts`, `tests/e2e/frontend-baseline.spec.ts`. A virtual TypeScript compiler host substituting HEAD versions of `contracts/runtime.ts` and `contracts/generated/public.ts` reproduced the same9diagnostics, exit1: pre-existing, not repaired in this task. Original npm wrapper produced no output and was cancelled, exit1; direct compiler commands provide the evidence. No whole-project typecheck PASS is claimed.

`docs:check` exit1 retains landing-language README/link errors, ADMIN-AI-PLAN-02 lifecycle, GROQ-DEMO-01 owner and TOOL-UI-INSPECT-01 dependencies/summary. Whole-tree diff-check reports pre-existing `src/components/projects/GenerationStepper.tsx:134` blank EOF; task-local diff-check exit0, with Git LF/CRLF notices only. No baseline or assertion was rewritten to conceal these failures.

Original scope capture failed twice inside sandbox TEMP path handling. Normal Windows invocation captured `scope/AIC-CONTRACT-01/baseline-20261123.json` before contract/test edits. Original manifest/HEAD/authority retained; normal Windows comparison PASS for exact task-local deltas. Parent planning revision and104original dirty paths are pre-existing for this phase; no source/provider/DB/env/dependency mutations. No .recut-data, nested repo or worktree created. OS-temp additions JSON contains contract metadata only, no secrets.

TASK:AIC-CONTRACT-01; TYPE:CONTRACT; STATUS:PARTIAL (review-ready, not frozen/delivered). SUMMARY:additive custom connection/model/config wire prepared and tested. FILES CHANGED: `tasks/AIC-CONTRACT-01.md`; `contracts/schemas/ai-connections-v1.json`; `contracts/openapi/public.json`; `contracts/delivery-registry.json`; `contracts/runtime.ts`; `contracts/generated/public.ts`; `contracts/README.md`; `scripts/contracts.mjs`; `tests/governance/ai-connections-contract.test.mjs`; `tests/governance/ai-provider-keys-contract.test.mjs`; `tests/governance/api-contracts.test.mjs`; `tests/governance/control-script-contract.test.mjs`; `tests/governance/generation-context-export-contract.test.mjs`; `docs/report/current-state.md` (preserves pre-existing content; task-local phase paragraph only). ALLOWED PATH VIOLATIONS:NONE; PROTECTED PATH MODIFICATIONS:NONE; CONTRACT MODIFICATIONS:new review schema/operations/registry/projections only; OUT-OF-SCOPE CHANGES:NONE. VALIDATION:actual exits above; no DB/browser/live tests. BLOCKERS:exact successor review/freeze decision and separately approved logical DB design precede runtime; inherited global type/docs checks remain red. FOLLOW-UP TASKS:review/freeze this exact public candidate, then DB successor and bounded BE/AI/FE integration. CURRENT-STATE UPDATED:YES, only candidate readiness and explicit limitations.

BLOCKER TYPE:contract review gate. WHY IT IS HARD STOP:`contracts/README.md` lifecycle requires CONTRACT review/freeze before runtime consumes shared contracts; parent plan Stop Conditions preserves this gate. EXACT DECISION REQUIRED:approve the concrete `ai-connections-v1-r1` review bundle above (or name corrections). OPTION A:approve this public contract for freeze, then prepare/review logical DB successor before implementation. OPTION B:revise specified wire/UX decisions and rerun affected checks. IMPACT:both preserve legacy APIs; neither authorizes live provider calls, shared-dev migration or deployment. SAFE WORK COMPLETED BEFORE STOP:schemas/OpenAPI/types/regression/scope and original-diagnostics comparison. FILES UNCHANGED DUE TO BLOCKER:all server/src, ai, src and database runtime/design/migrations; no feature delivery claimed.
