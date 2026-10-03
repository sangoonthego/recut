# Application architecture

> SOT: runtime ownership, boundaries and Generation sequences.
> Depends on [pipeline semantics](../product/pipeline-contract.md).
> Physical layout/vocabulary: [project structure](../engineering/project-structure.md).
> Wire shapes: [contracts](../engineering/api-contract.md).

Target file placement/dependency policy: [code organization](code-organization.md).
The current paths below are retained LEGACY_PLACEMENT, not a completed migration to that target.

## Current vs target

VERIFIED baseline: React 18 / TypeScript / Vite / React Router, Tailwind/shadcn/Radix,
Recharts and local media. Zustand remains for local/demo state; TanStack Query owns the
integrated Product/Profile, Creative Setup, Creative Angle and job snapshots.

VERIFIED Product Profile runtime: a Fastify 5 TypeScript modular monolith backed by PostgreSQL 18,
Drizzle and a bounded `node-postgres` pool. One in-process polling dispatcher invokes stateless fake
or optional OpenAI Product Intelligence adapters. The existing broader demo remains frontend-local.

```text
Existing demo UI → Zustand + deterministic fixtures (unchanged)
Product/Profile UI → TanStack Query/generated API → Fastify workflow → PostgreSQL
                                                     ↓
                                        internal contract → AI provider
```

Backend owns authoritative state for the integrated Product/Profile workflow. Frontend owns
presentation, navigation and local interaction state; AI proposes structured outputs only.
Creative Setup and Creative Angle project routes are also backend-authoritative. Control Script
and later Generation stages plus the Optimizer demo remain frontend-local; the whole app is not
server-backed.

## Module boundaries

This existing architecture SOT also owns the module-boundary rules; no parallel
`03-system-design/module-boundaries.md` is needed. Task mutation rights are defined by
[AGENTS](../../AGENTS.md), [ownership](../implementation/ownership.md) and the active task,
not by the ability to import another layer.

```text
src/ UI → src/api/ generated public DTO client → server/src/fastify-app.ts
→ server/src/workflows/ application service → modules/ domain/repository interface
→ shared/persistence/ implementation → shared/database/ → PostgreSQL

application workflow → integrations/ai/ provider interface + adapter
→ ai/capabilities/ or provider SDK → validated internal IO → backend domain/persistence
```

| Forbidden dependency / shortcut | Required boundary |
|---|---|
| Frontend → PostgreSQL/business DB or provider SDK/secrets | Public API through src/api only |
| Frontend → server internals/internal AI contracts | Generated public DTOs and explicit view mapping |
| AI provider → React/UI or business DB writes/jobs | Stateless input/output; backend owns lifecycle/persistence |
| Backend route → arbitrary frontend/Zustand state | Application service and authoritative owned records |
| Persistence row → public response without intended mapping | Separate DB, domain, public DTO and AI representations |
| Domain → vendor SDK-specific types | Provider interface and isolated integration adapter |

Existing provider interfaces/adapters reside in `server/src/integrations/ai/` (BE-owned,
AI review); stateless capabilities reside in `ai/` (AI-owned). Changing both requires an
explicit multi-owner task. Future Python/data/model paths are not installed capabilities.
Static `boundaries:check` catches obvious imports/fetch/secret misuse, not every dynamic
dependency or semantic violation; task scope checking and review are complementary gates.

### Module responsibilities

- App/layout/pages: routing, shell and composed workflows; no domain rules in visual components.
- FE store/data/types: existing simulated progression and fixtures; no duplicate global store.
- FE API: public generated DTOs and view mapping; never server internals/providers.
- Backend HTTP: authentication, body limits, schema validation and standard errors.
- Backend workflow: ownership, idempotency, lifecycle, AI call and artifact commit.
- Backend modules: private persistence records, mappers and controlled-change rules.
- AI: deterministic product intelligence, Creative Angle reasoning and variant planning; no business DB access.
- Contracts: one schema/spec source; generated types are derived.
- Add provider/render/storage adapters only when there is a real implementation.

## SEQ-GEN-01 — Product input → profile

The integrated Product stage reuses UploadPage for input and AnalyzePage for inline Profile
review under `/app/projects/:projectId/product`. Input persistence establishes a real project
UUID without adding a second visible step. Old upload/analyze links redirect safely; the
compatibility demo review remains separate. Confirmation advances directly to Creative Setup.

```text
Product input → PostgreSQL Product/source snapshot
→ persist QUEUED Job → 202 + Job ID
→ worker: RUNNING/ANALYZING → AI Run + structured provider output
→ JSON Schema + identity + evidence validation
→ atomically complete AI Run + append Profile version + succeed Job
→ query recovery snapshot → confirm Profile → refresh same PostgreSQL state
```

Source URLs are metadata, never fetched. No scraper or trained product model is implemented.
OpenAI execution is optional and implemented but not runtime-verified without local credentials.

## SEQ-GEN-02 — Creative angle → script

Integrated Creative Angle: latest approved Profile + latest approved Setup → immutable accepted
job context → PLANNING → stateless deterministic three-candidate capability → Ajv + controlled
grounding policy → atomic AI-run/candidate/Job commit → explicit ONE confirmation. Project locks
serialize generations and confirmation; stale batch/context is rejected. Existing batch/rank and
AI snapshots preserve identity, explained content and historical selected batches without schema
change. TanStack Query restores the same candidates and confirmation after refresh. No Script
request is made; readiness is derived from current context and confirmed active batch. The shared
five-step shell displays backend-confirmed completion. Angle confirmation advances to an explicit
unavailable Script/Storyboard view, not the local demo ScriptPage.

Separate demo: selected angles live in Zustand; ScriptPage remains frontend-local.
PROPOSED next phase: verify setup/angle ownership/version → async script capability →
immutable ScriptVersion → approval command. Script endpoints are not implemented.

## SEQ-GEN-03 — Controlled variant generation

VERIFIED demo: VariantsPage uses GenerationVariant fixtures, not rendered output.
Implemented domain seam: approved control + one selected intervention + changed variable +
complete locks → structured parameter plan → backend rejects lock/region/lineage violations.

Target, NOT implemented: context/features → reference retrieval → planning → controlled
video generator → perceptual/structural validation → composition/render/package.
Pretrained video + LoRA/adapter fine-tuning is Step 6 research only. Parameter validation
does not prove preservation in rendered video.

## SEQ-GEN-04 — Async lifecycle

QUEUED → RUNNING → SUCCEEDED / FAILED_RETRYABLE / FAILED_FINAL.
Retry requeues the same ID. Queued/retryable jobs can be cancelled; running cancellation
is rejected. On startup, interrupted RUNNING jobs become FAILED_RETRYABLE when attempts
remain, otherwise FAILED_FINAL. PostgreSQL row locks prevent two in-process claimers from
claiming the same job. Transient provider failures stop after three attempts.
No invalid output is persisted as an artifact. Stage is separate from cosmetic progress.
See [job contract](../engineering/api-contract.md#10-async-job-contract).

## SEQ-GEN-05 — Regeneration

Same intervention/control/specification → new source job → append VariantVersion with
parent ID, same Experiment. Replay same job → same accepted version.
Different intervention/control/approved script → conflict requiring a new Experiment.
These are tested pure backend rules, not durable public variant-generation endpoints.
Approved/generated artifacts must not be overwritten in later persistence integration.

## Route, persistence and authorization audit

URL is navigation, not business progression. Optimizer derives getHighestUnlockedStep.
The frontend-local Generation demo bypasses RouteGuard; its prerequisites are not enforced.
Integrated Creative Setup/Angle commands enforce approved prerequisites and ownership in the backend.
Arrays contain
dna, strategy, content and test-gen names that are not registered routes. Variants Continue
uses the shared test route. These pre-existing gaps are preserved, not concealed.

Store partialization omits productProfile, approvedScriptId/version and selectedTestVariantIds.
Script bodies are page-local; refresh does not restore the full Generation chain.
AuthPage is demo UI. API local token/owner checks are not shared production identity.

API adoption must handle missing prerequisites, empty state, refresh recovery, stale approved
versions, retry and cancellation. Never infer completion from navigation or an animation.

## Decisions and trade-offs

| Decision | Status | Reason | Trade-off |
|---|---|---|---|
| Keep demo/source layout | VERIFIED, retained | Working shell; no migration prerequisite | Demo remains local state |
| OpenAPI 3.1 JSON/shared schema | VERIFIED | Public and internal types regenerate with drift checks | Contract changes require coordinated regeneration |
| Fastify modular monolith | VERIFIED | Product/Profile routes delegate to application workflows | Later feature routes remain unimplemented |
| PostgreSQL repositories | VERIFIED for Product/Profile, Setup and Angle | Transactional version/generation/job/AI-run persistence and refresh recovery | Requires PostgreSQL; legacy file adapter is regression-only |
| In-process job dispatcher | VERIFIED, development-scoped | Persistent business jobs with a small local executor | No distributed lease/pg-boss worker yet |
| Replaceable AI providers | Fake VERIFIED; OpenAI adapter IMPLEMENTED/TODO VERIFY | Deterministic E2E is offline; provider boundary stays vendor-neutral | Real runtime needs credentials/model configuration |
| Production identity/deployment | TODO VERIFY | Local bearer identity and loopback runtime only | No production-readiness claim |

No monorepo/microservices or source-only feature moves. Extract modules when active work
benefits. Components use PascalCase, hooks use useCamelCase, docs use kebab-case;
business transitions name completed actions.
