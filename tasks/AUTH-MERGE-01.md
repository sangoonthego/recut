---
task_id: AUTH-MERGE-01
task_type: INTEGRATION
owner: SHARED
feature: Merge Backend Auth v2 into the consolidated backend architecture and documentation
status: DONE
allowed_paths:
  - tasks/AUTH-MERGE-01.md
  - AGENTS.md
  - contracts/README.md
  - docs/engineering/tech-stack.md
  - docs/report/current-state.md
  - docs/product/pipeline-contract.md
  - docs/quality/qa-strategy.md
  - server/README.md
  - server/src/fastify-app.ts
  - server/src/main.ts
  - server/src/shared/persistence/postgresFoundationRepository.ts
  - server/src/modules/foundation/adapters/outbound/persistence/postgres-repository.ts
  - server/src/modules/foundation/application/ports/repository.ts
  - server/src/app/bootstrap/start-backend.ts
  - server/src/app/composition/backend.ts
  - server/src/app/server/http.ts
  - server/src/infrastructure/config/runtime.ts
  - tests/backend-architecture.test.ts
  - tests/database/foundation.test.ts
  - tests/auth-config.test.ts
  - tests/database/auth.test.ts
  - scripts/check-docs.mjs
  - tests/governance/docs-layout.test.mjs
  - tests/governance/task-scope.test.mjs
  - docs/implementation/backend-plan.md
  - docs/implementation/job-regression-be-plan.md
  - docs/implementation/job-regression-remediation-plan.md
  - docs/implementation/slices/README.md
  - docs/index.md
  - docs/implementation/auth-be-plan.md
  - docs/implementation/auth-plan.md
  - docs/implementation/auth-remediation-plan.md
  - docs/quality/auth-remediation-test-contract.md
  - tasks/AUTH-BE-01.md
  - tasks/AUTH-BE-02.md
  - tasks/AUTH-BE-PLAN-01.md
  - tasks/AUTH-CONTRACT-01.md
  - tasks/AUTH-CONTRACT-ACTIVATE-03.md
  - tasks/AUTH-CONTRACT-GUARD-02.md
  - tasks/AUTH-CONTRACT-REPAIR-04.md
  - tasks/AUTH-DOCS-01.md
  - tasks/AUTH-GIT-SPLIT-01.md
  - tasks/AUTH-PLAN-02.md
  - tasks/AUTH-REMEDIATION-PLAN-01.md
  - tasks/AUTH-REVIEW-01.md
  - tasks/BE-DOCS-CLEANUP-01.md
protected_paths:
  - contracts/frozen/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - contracts/runtime.ts
  - database/schema/**
  - database/migrations/**
  - src/**
  - ai/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - server/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/openapi/public.json
---

# AUTH-MERGE-01 — Backend Auth merge

## Objective

Complete the current merge into codex/backend-auth-hardening while retaining frozen Auth v2 behavior, the incoming backend factory/bootstrap design and a coherent documentation route.

## Context

The user's 2026-10-17 request explicitly authorizes resolving this pull conflict, minimizing changes and validating the combined functionality and documentation. Parent HEAD is 4f794767e9eb1eb2a3e2c02b8a5d94701fb2f17b; incoming MERGE_HEAD is 9bf16bcd981d979361b3998a55f1283eb7bce508. An immutable pre-edit record of the index, three merge stages, 12 unmerged paths, 519 present source hashes and ignored environment hash is stored under .agent-runs/AUTH-MERGE-01/.

## Audit Before Change

Read both sides of each affected source, the incoming mandatory context router/module catalog, existing Auth and backend architecture tests, frozen contracts and actual package scripts. Two read-only analysts returned useful partial findings, then hit account usage limits; the orchestrator completes the source audit as sole writer. Preserve automatic non-conflicting merge content from the incoming AI, FE, database metadata and architecture tasks.

## Scope

Resolve 12 unmerged paths; adapt existing Auth config/verifier/provisioner composition to the incoming canonical app/infrastructure and Foundation port boundaries. Align dev-only startup fixtures with the already approved explicit AUTH_MODE rule. Move the approved Auth/Job handoff, case oracles and contract lineage into incoming canonical documents while preserving official task records. Allow narrow governance checker/test alignment only for exact reviewed Auth task retention, real moved reading paths and portable Windows CRLF fixture parsing. The latter adds the exact task-scope governance test path after a pre-edit baseline; the original inventory and authority digest are retained in the reviewed rebound evidence.

## Out of Scope

New product/auth policy, FE/AI behavior, database schema or migration rewrite, generated contract edits, paid/live provider calls, shared Neon mutation, unrelated refactors, provider installation unrelated to pulled code, remote push and history rewrite.

## Allowed Paths

The primary expected paths are listed in metadata. Any unforeseen neutral support must be justified by the merge dependency and recorded with its original baseline; no broad permission or behavioral change is inferred.

## Protected Paths

Frozen Control Script/Auth manifests, public/internal JSON schemas, generated DTOs, database design/history, FE/AI business sources, secrets and production settings remain as received from the two parents. The incoming AI/FE/migration metadata changes are preserved, not reauthored by this task.

## Implementation Requirements

Preserve AUTH_MODE explicitness, required exp/iat and <=900s lifetime, rejection exactly at exp + tolerance (default/max 5s), HTTPS same-origin JWKS with 30s cooldown, 401 unknown kid versus 503 unavailable, safe error envelope, authoritative user status, atomic provisioning and zero Supabase-mode dev seed. Production startup and Auth DB tests must share the same application composition. Keep incoming import purity, no startup side effects, one DB context, worker recovery, dispatcher/shutdown order and Foundation constructor identity. Preserve Job P0 row locking and all unrelated incoming features.

## Stop Conditions

HARD_STOP only for a new required security/contract/data/architecture decision absent from the already approved parents. Do not take all of one conflict side when it would drop the other side's implemented behavior. Never weaken tests or bypass documentation scope checks to claim PASS. Diagnose routine dependency/tool failures and revalidate.

## Validation Commands

Focused Auth/config/architecture/DB tests; full Node/owned PostgreSQL/governance; contracts validate/check, typecheck, boundaries, docs and task metadata/scope; review staged paths, frozen hashes, diff whitespace and final merge commit/state. Report any skipped/unavailable gate precisely.

## Acceptance Criteria

No unmerged path or conflict marker remains. Both approved Auth and backend architecture cases pass without removed assertions; documentation links/required_reading resolve in the incoming layout. Existing FE/AI/infrastructure content is preserved. Current-state records only reverified combined reality. A single merge commit joins the two existing parents; no remote action.

## Final Report Format

TASK, TYPE, STATUS, SUMMARY, exact FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, actual VALIDATION, BLOCKERS, FOLLOW-UP TASKS, CURRENT-STATE UPDATED. Identify the original automatic merge content separately from task-local conflict resolutions.

## Active teamwork summary

The orchestrator owns every write. Independent analysts inspect runtime and documentation read-only; their findings are input for review, never authority to change a contract or omit a gate.

## Final report — 2026-10-17

- **TASK:** AUTH-MERGE-01.
- **TYPE:** INTEGRATION, owner SHARED.
- **STATUS:** DONE for the Backend Auth/incoming architecture merge; live Google/browser integration and the incoming Drizzle metadata defect remain separate.
- **SUMMARY:** Resolved all 12 original conflicts. Kept the incoming pure backend factory, canonical Foundation adapter and automatic FE/AI/DB branch content; integrated frozen Auth v2 mode, verifier, provisioning and production-shared `composeApp`. Routed Auth/Job rules and Case IDs into canonical documents, removed nine superseded Markdown guides, and preserved historical task status and frozen authority. No FE/AI business source or accepted migration was edited locally.
- **FILES CHANGED (task-local, exact; initial automatic incoming staging is separate):** `AGENTS.md`; `contracts/README.md`; `docs/engineering/tech-stack.md`; `docs/implementation/auth-be-plan.md`; `docs/implementation/auth-plan.md`; `docs/implementation/auth-remediation-plan.md`; `docs/implementation/backend-plan.md`; `docs/implementation/job-regression-be-plan.md`; `docs/implementation/job-regression-remediation-plan.md`; `docs/implementation/slices/README.md`; `docs/index.md`; `docs/product/pipeline-contract.md`; `docs/quality/auth-remediation-test-contract.md`; `docs/quality/qa-strategy.md`; `docs/report/current-state.md`; `scripts/check-docs.mjs`; `server/src/app/bootstrap/start-backend.ts`; `server/src/app/composition/backend.ts`; `server/src/app/server/http.ts`; `server/src/fastify-app.ts`; `server/src/infrastructure/config/runtime.ts`; `server/src/main.ts`; `server/src/modules/foundation/adapters/outbound/persistence/postgres-repository.ts`; `server/src/shared/persistence/postgresFoundationRepository.ts`; `tasks/AUTH-BE-01.md`; `tasks/AUTH-BE-02.md`; `tasks/AUTH-BE-PLAN-01.md`; `tasks/AUTH-CONTRACT-01.md`; `tasks/AUTH-CONTRACT-ACTIVATE-03.md`; `tasks/AUTH-CONTRACT-GUARD-02.md`; `tasks/AUTH-CONTRACT-REPAIR-04.md`; `tasks/AUTH-DOCS-01.md`; `tasks/AUTH-GIT-SPLIT-01.md`; `tasks/AUTH-MERGE-01.md`; `tasks/AUTH-PLAN-02.md`; `tasks/AUTH-REMEDIATION-PLAN-01.md`; `tasks/AUTH-REVIEW-01.md`; `tasks/BE-DOCS-CLEANUP-01.md`; `tests/backend-architecture.test.ts`; `tests/database/foundation.test.ts`; `tests/governance/docs-layout.test.mjs`; `tests/governance/task-scope.test.mjs`. The previous merge's automatic staged paths, including `src/**`, `ai/**`, `database/migrations/meta/**` and package files, were preserved byte-for-byte as incoming changes, not authored by this task.
- **ALLOWED PATH VIOLATIONS:** NONE. Reviewed original HEAD/files inventory was preserved in `.recut-data/governance/AUTH-MERGE-01/scope-baseline.json`; exact governance fixture support produced an explained, non-overwriting authority rebound at `scope-baseline-rebound.json`. Final baseline comparison reports 42 reviewed local paths and zero violations.
- **PROTECTED PATH MODIFICATIONS:** NONE task-local. Frozen Auth/Script JSON, machine OpenAPI/schemas/generated sources, FE/AI product files and accepted database schema/migrations were not modified by conflict resolution.
- **CONTRACT MODIFICATIONS:** NONE to machine-readable sources; `contracts/README.md` only reflects already frozen v1/v2 lineage and accepted runtime behavior.
- **OUT-OF-SCOPE CHANGES:** NONE task-local. The incoming branch's non-conflicting docs/AI/FE/DB changes were already staged at merge start and remain attributable to that parent.
- **VALIDATION:** Focused Auth/config/architecture 28/28 PASS; `npm.cmd test` 86/86 PASS; `npm.cmd run db:test` 39/39 PASS with zero skips on isolated Docker PostgreSQL; `npm.cmd run test:governance` 133/133 PASS; `npm.cmd run docs:check` PASS (47 effective Markdown, 15 temporary approved task-history excess over budget32); `npm.cmd run typecheck`, `contracts:validate`, `contracts:check`, `boundaries:check`, `build`, task metadata, rebound scope and `git diff --check` PASS. Lint exits 0 with 20 existing warnings, half from an ignored review copy. `npm.cmd run db:check` exits 1 on incoming 0000/0005 parent-snapshot collision; DB integration tests still pass. First sandbox JWT loopback and Docker-off runs were environment-limited; unrestricted reruns have the stated clean counts. No live provider/Neon/FE E2E run was claimed.
- **BLOCKERS:** None for this merge. `db:check` requires separate DB-owned snapshot-metadata review without rewriting accepted migrations.
- **FOLLOW-UP TASKS:** DB-owned migration metadata collision; separately owned FE/INTEGRATION Google session and two-live-user acceptance; existing BE-ARCH-SCAFFOLD-01 governance closure remains distinct.
- **CURRENT-STATE UPDATED:** YES, with merged-branch evidence and the DB metadata limitation.
