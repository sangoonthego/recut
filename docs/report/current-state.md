# ReCut — Current state

## Current phase

Generation Phase 3: frozen Control Script semantics and offline AI handoff exist; BE/FE Script implementation and E2E remain pending. Job P0, Backend Auth v2 and their combined backend architecture merge have Node/PostgreSQL/governance proof. Documentation migration and BE-DEVELOPER-GUIDE-01 are DONE. Drizzle snapshot lineage is repaired and offline validation passes. GOV-LIFECYCLE-REVIEW-01 is DONE; its exact reviewed completion recognition closes BE-ARCH-SCAFFOLD-01 and DB-SNAPSHOT-REPAIR-01 administrative blockers. The accepted six legacy capability exceptions remain. No Script, live Google sign-in or production readiness promotion. Updated 2026-10-18.

## Verified implemented capabilities

- Product/Profile and Creative Setup have Fastify/PostgreSQL persistence, ownership, confirmation, version/history and recovery seams. Error hardening normalizes empty/malformed/network responses and safe backend envelopes.
- Backend has explicit bootstrap/composition/HTTP factories, one database context, isolated technical config/client/guarded dispatcher and a pure canonical-JSON kernel. Foundation domain/port/persistence placement is migrated and validated; six other capabilities retain documented legacy exceptions. Importing factories has no startup side effects. Owned-container tests verify actual loopback listener, durable fake-provider completion and draining/idempotent shutdown; focused injected-dependency tests verify startup failure cleanup. Shared Neon startup was not exercised.
- Auth v2 is FROZEN under AUTH-CONTRACT-REPAIR-04. Fresh merged-branch evidence covers strict explicit mode, JWT/JWKS constraints, HTTP error envelopes, atomic first-request provisioning, disabled-user checks, ownership and production-shared `composeApp` under isolated PostgreSQL. The merge retains the verifier and moves provisioning into the canonical Foundation adapter. Google/browser session, real issuer and two live-user proof remain FE/INTEGRATION gates.
- Backend developer/agent entry is server/README.md, explicitly routed before the backend skill. The concise guide separates implemented foundation, retained legacy and conditional target/FUTURE Script placement. Permanent Markdown budget is32; this exact reviewed guide task is retained, not a general DONE exemption or authority to close earlier tasks.
- Creative Angle backend state/generate/ONE-confirm and deterministic three-candidate provider exist. The currently routed ContentAnglesPage uses local demo candidates/selection even on project URLs; do not claim that routing is backend-integrated.
- Control Script V1 is FROZEN: 26 public operations, 21 implemented and five Script contract-only; 49 shared definitions. Four stateless capabilities exist. Fake/OpenAI/Gemini Script adapters have offline coverage; no public Script lifecycle/persistence/editor.
- Product Profile cancel/retry row locking, state-isolated mapper and JR/JRR acceptance were verified by BE-02. Prior BE-01 PARTIAL chronology is not rewritten.
- Existing Generation five-step UI and eight-stage Optimizer remain intentionally demo-local beyond integrated scope. Theme/visual rules live in design-system, not this snapshot.

## Partial and blocked capabilities

| Capability / task | Actual limit |
|---|---|
| CA-AI-REAL-01 — PARTIAL | Real adapter mock-validated; backend exact-template validator rejects valid free-form output. Fake-only composition and private-error/acceptance work remain separate BE/INTEGRATION scope. |
| CS-AI-LIVE-01 — PARTIAL | 2026-10-08 OpenAI smoke: one HTTP 429, zero retries/successes; exact quota/rate cause, usage/cost and output/schema quality unknown. |
| CS-AI-GEMINI-01 — PARTIAL | 2026-10-09 Gemini smoke: one HTTP 503/UNAVAILABLE, zero retries/successes; canonical/content validation NOT_RUN, usage/cost/access unknown. |
| TASK-ARCH01 — BLOCKED | Historical E2E 3 passed/1 failed: 375px overflow/demo Script transition; routed angle does not POST confirm. This migration does not fix UI or reclassify the task. |
| JOB-REGRESSION-BE-01 / PLAN-02 — PARTIAL | Retain original task evidence; later BE-02 closed Job P0. Missing original run directories were never fabricated. |
| Later Generation / production | Retrieval/intervention durable flows, video/validation/render/export, live Google/browser auth integration, distributed workers, storage, deployment and live quality remain unimplemented or unverified. |

## Infrastructure readiness

Historical Neon acceptance (2026-10-08): tiny-pond-22967474 / shared-dev (br-sweet-boat-b3p9u3p9), PostgreSQL 18.6, vector 0.8.6, six accepted migrations, 23 tables/275 columns. Read-only pooled/Drizzle/repository/Fastify smoke passed; no shared application worker/E2E or production proof. Ignored local PostgreSQL backup remains recoverable; never print secrets or run mutating tests against shared-dev.

All six Drizzle snapshots 0000–0005 are retained. DB-SNAPSHOT-REPAIR-01 changes only
0005.prevId to 0004.id; the complete linear chain and `db:check` now pass offline.
All six SQL migrations, the journal, snapshots 0000–0004, approved schema files and database
configuration remain byte-identical to the pre-repair inventory. No database connection or
migration execution was performed. Exact package versions come from package-lock, not historical prose.

## Current validation gates

| Evidence | Result / limit |
|---|---|
| Historical Job P0 | 2026-10-09: focused Node 13/13, PostgreSQL 17/17; source-bound full Node 58/58, PostgreSQL 33/33 and retry lifecycle 1/1. Not rerun by documentation work. |
| Historical UI/E2E | Prior TASK-UX01 DB 16/16 and Playwright 3/3 remain historical; later TASK-ARCH01 failed acceptance above takes precedence over a blanket current E2E PASS. |
| Historical AI | Script 17, runner 8, Angle 20, Gemini 13 offline tests; frozen Script 13 contract regressions. Live success remains NOT VERIFIED. |
| DOC-REDESIGN-IMPL-01 | Fresh docs, contracts validate/check, boundaries, governance 118/118, lint (10 existing warnings), typecheck, unit 58/58, all eight task metadata checks and diff check PASS. Original-inventory scope review: 170 approved deltas, zero violations; historical baseline still rejects changed ownership binding. Three read-only discovery routes estimated 6.6K/4.3K/6.0K tokens; independent review PASS with preservation/estimate limits. Effective Markdown 30; unchanged Git index 160 pending human staging. No DB/provider calls, workers or business changes. |
| BE-ARCH-SCAFFOLD-01 | Implementation evidence: architecture 12/12, unit 70/70, isolated PostgreSQL 34/34 and governance 118/118 PASS, no skips. Typecheck, boundaries, contracts validate/check, lint (10 existing warnings), task metadata, docs and diff check PASS. At original verification docs counted31 with authorized-open-task warning; GOV-LIFECYCLE-REVIEW-01 now resolves administrative DONE recognition. Original report records 26 approved deltas, zero violations and unchanged 57 ownership rows; baseline CLI refused the authorized architecture prose hash change. The ignored original BE inventory is absent on this checkout; this closure preserves the versioned report and does not fabricate a fresh scope replay. No protected/schema/contracts changes or shared Neon/live-provider calls. Independent source review PASS; historical DB execution by orchestrator, not rerun for GOV closure. |
| BE-DEVELOPER-GUIDE-01 | Guide799 estimated tokens (normalized UTF-8 bytes/4). Focused docs-layout15/15 and governance122/122 PASS; docs/boundaries/contracts drift/metadata/lint/diff PASS, exit0. Effective Markdown31→33, approved steady-state32 plus one existing open task. Original inventory preserved; immutable reviewed ownership binding scope PASS with eight deltas, zero violations, all57 prior rules/order intact plus exact README DOCS row. No source/schema/provider/business changes or DB/live calls. Prior scaffold task approval/status unchanged. |
| AUTH-MERGE-01 | Fresh merged branch: focused Auth/config/architecture 28/28, full Node 86/86, owned Testcontainers PostgreSQL 39/39 (zero skips), governance 133/133, docs and task scope PASS. Typecheck, contracts validate/check, boundaries, lint (20 warnings, including ignored review copy), production build and diff check PASS. Effective Markdown47, temporary excess15 above budget32; frozen manifests and FE/AI product files had no task-local edits. Initial sandbox loopback failure and Docker-off run were environment-limited; unrestricted reruns passed. At merge verification, `db:check` failed on the incoming 0000/0005 parent collision; DB-SNAPSHOT-REPAIR-01 subsequently repairs that metadata. No DB metadata was changed by this merge. No live Google/provider or shared Neon validation. |
| DB-SNAPSHOT-REPAIR-01 | 2026-10-18 repair checkpoint: pre-edit `db:check` exit1 reproduced the 0000/0005 collision; after the one-field repair it exits0. Read-only assertions verify six retained snapshots, unique IDs, a single ordered parent chain, six journal/SQL entries, only 0005.prevId semantically changed and SHA-256 preservation of 16 other database/schema/config inputs. Full Node 86/86, focused docs-layout 15/15, contracts validate/check, boundaries, task metadata/scope/diff and independent read-only review PASS. Initial sandbox runs had environment-limited Node and Git-fixture failures; unchanged unrestricted reruns passed with zero skips. Original docs checking passed at PARTIAL (48 Markdown, excess16/budget32) but rejected DONE; GOV-LIFECYCLE-REVIEW-01 subsequently resolves that closure restriction. SQL execution and live DB acceptance were not rerun by this metadata repair. |
| GOV-LIFECYCLE-REVIEW-01 | 2026-10-18: focused behavioral RED16/17 (exact DONE refusal) then GREEN17/17. Full governance135/135, Node86/86, contracts validate/check, boundaries, JS syntax, docs, metadata, original-baseline scope/diff and independent read-only review PASS. Exact DONE-only recognition for three reviewed IDs; unknown/lookalike/DRAFT and invalid-document guards retained. Pre-existing snapshot bytes, historical baselineTasks and original task authority/intent preserved. Seven task-local deltas, zero violations. Effective Markdown49, temporary excess17 above unchanged budget32. Suites used unrestricted local fixtures after previously established sandbox limits. No new DB/runtime/provider implementation or fresh PostgreSQL proof. |

## Next work

Separately authorize CS-BE-01/Test Contract against the five frozen routes and reused Jobs. Future new DONE tasks still need exact lifecycle review; GOV-LIFECYCLE-REVIEW-01 grants no general exemption. Routed Angle integration, real-Angle acceptance/activation and live Google/session/two-user auth proof are distinct owner tasks. CONTROL_SCRIPT_READY means prerequisites/contract readiness, not runtime DONE.

## Authoritative evidence references

[Architecture/ownership](../architecture/app-architecture.md), [pipeline/demo/phase acceptance](../product/pipeline-contract.md), [Script semantics](../product/control-script-contract.md), [contract registry](../../contracts/README.md), [database evidence/safety](../../database/README.md), [AI verification](../../ai/README.md), [QA Case IDs/evidence](../quality/qa-strategy.md), [open task authority](../../tasks/README.md).

Retired historical sources are recoverable at Git 017379772df4e9d6fe5af45580d88681b8ebc9c5 with their exact original paths. Historical gates are not fresh runtime validation. Current-state is empirical implementation reality, never permission or a replacement for requirements.
