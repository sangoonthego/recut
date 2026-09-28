# Application architecture

> SOT: runtime ownership, boundaries and Generation sequences.
> Depends on [pipeline semantics](../product/pipeline-contract.md).
> Physical layout/vocabulary: [project structure](../engineering/project-structure.md).
> Wire shapes: [contracts](../engineering/api-contract.md).

## Current vs target

VERIFIED baseline: React 18 / TypeScript / Vite / React Router, Tailwind/shadcn/Radix,
Recharts and local media. Zustand remains for local/demo state; TanStack Query owns the
integrated Product/Profile/job snapshots.

VERIFIED Product Profile runtime: a Fastify 5 TypeScript modular monolith backed by PostgreSQL 18,
Drizzle and a bounded `node-postgres` pool. One in-process polling dispatcher invokes stateless fake
or optional OpenAI Product Intelligence adapters. The existing broader demo remains frontend-local.

```text
Existing demo UI → Zustand + deterministic fixtures (unchanged)
Opt-in src/api → public OpenAPI → backend workflow → internal contract → AI
                                      ↓
                             domain rules + repository
```

Backend owns authoritative state for the integrated Product/Profile workflow. Frontend owns
presentation, navigation and local interaction state; AI proposes structured outputs only.
Later Generation stages and the Optimizer demo remain frontend-local, so the whole app is not yet
server-backed.

## Module responsibilities

- App/layout/pages: routing, shell and composed workflows; no domain rules in visual components.
- FE store/data/types: existing simulated progression and fixtures; no duplicate global store.
- FE API: public generated DTOs and view mapping; never server internals/providers.
- Backend HTTP: authentication, body limits, schema validation and standard errors.
- Backend workflow: ownership, idempotency, lifecycle, AI call and artifact commit.
- Backend modules: private persistence records, mappers and controlled-change rules.
- AI: deterministic product intelligence and variant planning; no business DB access.
- Contracts: one schema/spec source; generated types are derived.
- Add provider/render/storage adapters only when there is a real implementation.

## SEQ-GEN-01 — Product input → profile

The integrated UploadPage paths persist Product input and navigate with a real project UUID. The
Profile page restores by that project identity; the compatibility demo path remains available.

```text
Command + key → validate identity/input/ownership
→ persist QUEUED job + command atomically → 202 + job ID
→ worker: RUNNING/ANALYZING → structured AI input/output
→ validate product identity → append profile version + SUCCEEDED atomically
→ poll job → read result profile → map view
```

Source URLs are metadata, never fetched. No scraper or trained product model is implemented.
OpenAI execution is optional and implemented but not runtime-verified without local credentials.

## SEQ-GEN-02 — Creative angle → script

VERIFIED demo: selected angles live in the store; ScriptPage holds local alternatives
and stores an approved script ID/version. No server request occurs.
PROPOSED adoption: verify setup/angle ownership/version → async script capability →
immutable ScriptVersion → approval command. These endpoints/persistence are not implemented.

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
is rejected. Restart makes interrupted RUNNING jobs retryable. An exclusive file lock
prevents concurrent owners. Transient provider failures stop after three attempts.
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
Generation currently bypasses RouteGuard; prerequisites are not enforced. Arrays contain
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
| OpenAPI 3.1 JSON/shared schema | PROPOSED, implemented | No contract mechanism existed | Adds codegen/validation |
| Node modular monolith | PROPOSED, implemented | Empty backend; no framework migration | Explicit small routing layer |
| Atomic file repository | PROPOSED, implemented | Durable local replay without external DB | Single process, not production storage |
| In-process AI capabilities | PROPOSED, implemented | Testable boundary without paid inference | Deployment/providers deferred |
| Production identity/DB/model | TODO VERIFY | Requirements/choices absent | No production-readiness claim |

No monorepo/microservices or source-only feature moves. Extract modules when active work
benefits. Components use PascalCase, hooks use useCamelCase, docs use kebab-case;
business transitions name completed actions.
