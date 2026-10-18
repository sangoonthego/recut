---
task_id: BE-ARCH-SCAFFOLD-01
task_type: BE
owner: BE
feature: backend-architecture-foundation
status: DONE
allowed_paths:
  - server/src/main.ts
  - server/src/fastify-app.ts
  - server/src/app/bootstrap/**
  - server/src/app/composition/**
  - server/src/app/server/**
  - server/src/infrastructure/config/**
  - server/src/infrastructure/database/client.ts
  - server/src/infrastructure/database/config.ts
  - server/src/infrastructure/queue/**
  - server/src/shared/kernel/**
  - server/src/shared/database/client.ts
  - server/src/shared/database/config.ts
  - server/src/shared/persistence/postgresFoundationRepository.ts
  - server/src/shared/persistence/postgresProductProfileRepository.ts
  - server/src/modules/foundation/**
  - server/src/modules/product-profile/repository.ts
  - server/src/workflows/generate-product-profile/service.ts
  - server/src/workflows/creative-setup/service.ts
  - tests/backend-architecture.test.ts
  - tests/creative-setup.test.ts
  - tests/job-regression.test.ts
  - tests/database/foundation.test.ts
  - tests/database/job-regression.test.ts
  - tasks/BE-ARCH-SCAFFOLD-01.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
  - database/README.md
protected_paths:
  - src/**
  - ai/**
  - contracts/**
  - database/schema/**
  - database/migrations/**
  - server/src/shared/database/schema.ts
  - server/src/shared/database/migrate.ts
  - scripts/**
  - tests/governance/**
  - tests/fixtures/**
  - .agents/**
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - tasks/_templates/**
  - .env
  - .env.*
  - .neon/**
  - package.json
  - package-lock.json
  - compose.yaml
  - tsconfig*.json
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - database/README.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/openapi/internal-ai.json
  - contracts/schemas/foundation.json
  - contracts/frozen/control-script-v1.json
---

# Backend architecture foundation

## Objective

Audit and implement the minimum real Modular Monolith + Clean/Hexagonal foundation for existing backend capabilities, preserving public operations and business behavior. No diagram-only placeholders.

## Context

Explicit human authorization: attachment 5dc35fcc-e331-4556-b382-7e46ddf4d9a1, 2026-10-13. Backend-only structural implementation and directly affected tests/imports; concise architecture/current-state facts are explicitly authorized, not ownership/policy revision. Initial branch chore/lean_docs, HEAD 017379772df4e9d6fe5af45580d88681b8ebc9c5. The 175 dirty paths from completed documentation migration and five untracked snapshots predate this task; preserve their content. No commits, shared Neon writes or paid providers.

## Audit Before Change

Read global router, backend/testing skills, architecture boundaries/placement/ownership/catalog, task execution, contract lifecycle/conventions, QA testcase workflow and database safety. Only global AGENTS currently exists. Audit main, all HTTP routes, workflows/ports, pool/config, adapters, canonical JSON consumers and tests. Capture immutable content inventory before source/test implementation; distinguish legacy placement from defects.

## Scope

Real app bootstrap/composition/HTTP setup; infrastructure pool/config and in-process dispatcher; pure shared canonical JSON with real consumers; Foundation domain records/errors, application repository port, intentional index and persistence adapter. Mechanically retarget affected BE imports. Existing routes remain in fastify-app because protected governance inventories that exact source. Other working capabilities remain evidence-backed legacy exceptions, not speculative modules.

## Out of Scope

Features, public/internal/frozen contract changes, schema/migrations, FE/AI behavior, auth/ownership, Job transition semantics, provider activation, dependencies/config/secrets, distributed queues, governance checker behavior, historical snapshot repair, live services and Git mutations.

## Allowed Paths

Frontmatter lists coherent source responsibilities and exact affected tests/docs. Architecture edits only verified placement/catalog facts; never edit its ownership table. database/README.md only retargets the moved Foundation port reference. No cosmetic mass move.

## Protected Paths

Frontmatter hard protections win. All other existing server business logic is behavior-protected; only declared structural extraction/import changes. Accepted SQL, physical schema, contracts and five pre-existing snapshots must remain byte-identical.

## Implementation Requirements

main is a thin explicit entrypoint; importing factories must not pool/connect/seed/recover/start workers/listen. Composition reuses one supplied DB context and unchanged fake/default provider selection. Bootstrap retains dev identity, sequential recovery, loopback bind, 250ms guarded parallel dispatch and drain-before-pool-close. Startup failure/shutdown release owned resources. Generic dispatcher/kernel must not import business modules. No new domain generated/framework dependencies. Keep existing error envelopes and 21 route registrations; five Script operations remain contract-only.

## Test Contract

Revision 1, READY before source implementation. Sources: human C1/D/E acceptance; original main/fastify/pool/repository code captured in immutable baseline; unchanged public/internal/foundation/frozen sources. Existing-preserving refactor uses GREEN characterization, not invented RED. New scaffold-only cases may be NOT_RUN before their target exists; setup absence is not behavioral RED. Required final run has no skips.

| Case ID | Given / When | Then / DB effects | Automated mapping | Baseline |
|---|---|---|---|---|
| BA-TC-001 | Factory imported/constructed with injected stubs | No database, provider, worker, seed or listener side effect; health/auth/route registration preserved | backend-architecture + existing governance inventory | NOT_RUN |
| BA-TC-002 | Invalid/malformed HTTP input or unexpected service failure | Existing status/code/safe details/request ID; no writes | existing error-handling/Setup/Angle/Job HTTP tests | NOT_RUN |
| BA-TC-003 | One supplied DB and fake provider; compose services | Same DB in concrete adapters, unchanged provider choices; no query or background work during composition | backend-architecture | NOT_RUN |
| BA-TC-004 | Invalid dev token/port/DB settings; read runtime config | Same validation/defaults, no resources acquired | backend-architecture + database-config | NOT_RUN |
| BA-TC-005 | Scheduled tick with blocked actors/rejected actor; repeat/stop | Parallel Profile/Angle, no overlap, per-type diagnostics; stop rejects future ticks and drains active work | backend-architecture | NOT_RUN |
| BA-TC-006 | Explicit bootstrap with injected dependencies and absent/present dev owner | Check, optional seed, compose, sequential recovery, dispatcher, loopback listen; idempotent close and pool drain | backend-architecture | NOT_RUN |
| BA-TC-007 | DB check/recovery/listen failure | Original failure preserved; timer/server/pool cleaned; no signal handler leak | backend-architecture | NOT_RUN |
| BA-TC-008 | Reordered/nested object keys and ordered arrays | Exact original canonical representation; replay equality unchanged | backend-architecture + existing isolated DB replay tests | NOT_RUN |
| BA-TC-009 | Owned/cross-owner/replay/version/concurrent cancel/retry/claim/restart fixtures | Existing DTO/status/locks/history/provenance/atomic DB effects remain unchanged | existing test suite + tests/database foundation/Job JR/JRR matrix | NOT_RUN |

No new public operations or business transitions; unrelated Script/variant feature cases N/A. Mutation tests use only explicitly owned Testcontainers URI, never loaded .env.

## Stop Conditions

AUTO_RESOLVE routine imports/harness/failures; finite three-cycle repair. HARD_STOP required frozen/schema/FE/AI/governance/auth/business semantic or destructive/shared/paid authority. If safely isolated DB unavailable after diagnostics, continue independent structural checks and report verification PARTIAL, not equivalence PASS.

## Validation Commands

npm.cmd run typecheck; boundaries:check; contracts:validate; contracts:check; test; test:governance; lint; docs:check; db:test (owned Testcontainers only); npx.cmd tsx --test tests/backend-architecture.test.ts; task metadata/original-content scope; git diff --check. Inspect side effects first. No db:check repair, dev server worker or paid API. Independent read-only review after implementation.

## Acceptance Criteria

Four architectural areas have meaningful code/consumers; composition and explicit lifecycle work; no placeholders/duplicate implementations; each current capability migrated with evidence or justified legacy retention. Contracts/schema/provider/business invariants preserved and affected tests/gates PASS. If DB equivalence unavailable after substantial movement, report PARTIAL. Re-read/update current-state only for verified results; preserve unrelated blocker facts.

## Final Report Format

Human A–H architecture audit/compliance/tree/exact changes/preservation/validation/reviewer/flags plus all standard task fields, Test Contract revision/baseline/Case-ID coverage and current-state update YES/NO. Exact retired wrappers/removal conditions, limits and smallest follow-up. Stop before CS-BE-01.

## Active teamwork summary

Owner BE orchestrator; implementation and runtime verification complete. At implementation handoff, administrative closure was PARTIAL because the protected docs checker accepted ACTIVE/PARTIAL but rejected this newly completed ID. Independent read-only source review PASS; no runtime defect found. GOV-LIFECYCLE-REVIEW-01 now provides separately authorized exact DONE recognition after reviewing the retained evidence and preserving this task's original scope. The original BE task did not modify its protected checker or weaken tests. Overall migration beyond Foundation retains the six explicitly accepted legacy exceptions below.

Test Contract revision 1 was READY before source changes (original matrix SHA-256 47a64320d31e96f98f7e5d32ff58ea9c76e1f60ca0dbc9d403b57b2961253775). Baseline: unit 58/58, governance 118/118, typecheck/boundaries/contracts validate/check exit 0. Initial Docker engine unavailable, so pre-change PostgreSQL baseline NOT_RUN. Tests were authored before source; first architecture run was 1 PASS / 9 FAIL from absent scaffold targets, not a behavioral RED. BA-TC-001 through BA-TC-009 now have executable coverage; focused architecture 12/12 and full unit 70/70, no skips. After the user started Docker Desktop, isolated PostgreSQL tests passed 34/34, including actual composition/bootstrap/listen/background completion/drain with a fake provider and owned container only.

Final typecheck, contracts validate/check, boundaries, governance 118/118, lint and diff check passed; lint retains ten pre-existing Fast Refresh warnings. Initial lint found three newly unused bindings/imports and was repaired narrowly. Docs validation passes at PARTIAL with 31 effective Markdown files and its authorized-open-task warning. No build/UI/E2E, shared-db validation, live AI calls or historical db:check snapshot repair was performed.

Foundation alone is MIGRATED_AND_VALIDATED; Product/Profile/Setup/Angle/Job/Experiment remain six evidence-backed legacy capabilities. Four old paths are identity-preserving re-exports with actual consumers/removal conditions; no duplicate implementation or source deletion. Initial broad patch was rejected after partial additions/extraction; inspection established what applied, then safe non-deleting compatibility surfaces completed the approved structure. Public routes, business transitions, provider choices, SQL class body and canonical representation are preserved; startup failure cleanup and idempotent resource shutdown are explicitly verified lifecycle hardening.

Scope uses the original immutable .recut-data/governance/BE-ARCH-SCAFFOLD-01/scope-baseline.json, never a replacement. The CLI passed the 22 source/test deltas before the authorized architecture prose edit. Final CLI baseline mode rejects the changed whole architecture-file hash even though all 57 ownership rules are identical. Final original-inventory delta is reviewed through the existing exported scope functions against unchanged task authority/ownership rows, with the explicit catalog authorization; this is a separately disclosed review, not a CLI baseline PASS. Preserve all 175 pre-existing dirty paths, five snapshots, HEAD and index. No contract/protected/out-of-scope mutations, paid calls, shared Neon mutations or Git writes. Current-state records verified runtime facts without promoting Script or production readiness.

## Governance closure — 2026-10-18

GOV-LIFECYCLE-REVIEW-01 closes only the former administrative blocker. The preceding implementation evidence remains historical and unchanged. Its committed task record is recoverable at HEAD 0ef298210eb3e51f11f6aa058716ac60d98d746c (task blob 37bc0f81b2ad6af79fe91819012223245a1178c6); the ignored original BE inventory is absent on this checkout and was not recreated or claimed as freshly reviewed. Closure relies on the versioned implementation report and merged acceptance record, with fresh GOV regression/preservation checks. No PostgreSQL rerun or broader capability migration is claimed by this closure. Original task authority metadata is unchanged apart from status; future feature and legacy migration work need their own tasks.
