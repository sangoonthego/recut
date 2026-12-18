---
task_id: AIC-INTEGRATION-01
task_type: INTEGRATION
owner: SHARED
feature: Custom AI connections model discovery and project step execution
status: PARTIAL
allowed_paths:
  - tasks/AIC-INTEGRATION-01.md
  - server/src/modules/ai-connections/**
  - server/src/shared/database/schema.ts
  - server/src/shared/database/ai-connections-schema.ts
  - server/src/app/composition/backend.ts
  - server/src/fastify-app.ts
  - server/src/shared/kernel/provider-source.ts
  - server/src/shared/persistence/postgresProductProfileRepository.ts
  - server/src/shared/persistence/postgresCreativeAngleRepository.ts
  - server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts
  - server/src/workflows/generate-product-profile/service.ts
  - server/src/workflows/creative-angle/service.ts
  - server/src/modules/control-script/application/use-cases/control-script-service.ts
  - server/src/integrations/ai/openai-product-intelligence.ts
  - ai/providers/creative-angle-openai.ts
  - ai/providers/control-script-openai.ts
  - database/migrations/0009_ai_connections.sql
  - database/migrations/meta/0009_snapshot.json
  - database/migrations/meta/_journal.json
  - scripts/db/inspect.ts
  - tests/ai-connections.test.ts
  - tests/ai-connections-http.test.ts
  - tests/ai-connections-transport.test.ts
  - tests/database/ai-connections.test.ts
  - tests/migration-artifacts.test.ts
  - tests/database/foundation.test.ts
  - tests/database/ai-provider-keys.test.ts
  - src/features/admin/api/ai-connections-api.ts
  - src/features/admin/model/ai-connections.ts
  - src/features/admin/queries/use-ai-connections.ts
  - src/features/admin/ui/AiConnectionForm.tsx
  - src/features/admin/ui/AiModelCatalog.tsx
  - src/features/admin/pages/AdminAiConnectionsPage.tsx
  - src/features/admin/pages/AdminAiProjectsPage.tsx
  - src/features/admin/ui/AdminShellLayout.tsx
  - src/app/router/AppRouter.tsx
  - tests/frontend/admin-ai-connections.test.tsx
  - tests/frontend/admin-ai-providers.test.tsx
  - tests/e2e/admin-ai-connections.spec.ts
  - docs/report/current-state.md
protected_paths:
  - contracts/**
  - database/schema/**
  - database/migrations/0000_001_foundation.sql
  - database/migrations/0001_002_product.sql
  - database/migrations/0002_003_creative.sql
  - database/migrations/0003_004_pattern_reasoning.sql
  - database/migrations/0004_005_controlled_variant.sql
  - database/migrations/0005_006_export.sql
  - database/migrations/0006_007_admin_audit_log.sql
  - database/migrations/0007_product_media.sql
  - database/migrations/0008_ai_provider_keys.sql
  - .env
  - .env.*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: true
supporting_changes:
  - path: tests/e2e/admin-ai-connections-runtime.ts
    necessity: Playwright ESM loading lacks JSON import attributes for backend schemas; a single tsx-imported owned-runtime fixture preserves module identity and JSON loading.
    intent_preserved: Test-only owned PostgreSQL/HTTP fixture, no live or shared DB access and no runtime behavior change.
    validation: Run the same responsive Chrome journey using this fixture and verify owned cleanup.
  - path: tests/backend-architecture.test.ts
    necessity: Composition now supplies a guarded ProviderSource instead of a concrete provider; private field inspection assumed the old representation.
    intent_preserved: Retain no-startup-query and simulated default assertions against the actual ProviderSource; no behavior expectation removed.
    validation: Rerun backend architecture regression after adjusting only the private shape assertion.
  - path: tests/creative-angle.test.ts
    necessity: Existing repository mock omitted required AngleJob.snapshot, now read to acquire the pinned Job provider.
    intent_preserved: Supply the real port shape while preserving exact invalid-output and timeout classification assertions.
    validation: Rerun the unchanged behavioral error classification case and Creative Angle suite.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AIC-CONTRACT-01.md
  - tasks/AIC-CONTRACT-02.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - server/README.md
  - database/README.md
  - ai/README.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/ai-connections-v1.json
  - database/schema/ai-connections-v1.sql
  - database/schema/ai-connections-v1.dbml
  - contracts/schemas/foundation.json
  - contracts/openapi/internal-ai.json
---

# AIC-INTEGRATION-01 — Custom AI connections

## Objective

Implement the approved workflow: admin enters Base URL/key, explicitly discovers/tests/selects a model, assigns it to Product Profile/Creative Angle/Control Script, and new Jobs use the pinned selection. User2026-11-24 explicitly approved the nine-table design and implementation. No shared-dev migration, paid/live request or deployment is authorized.

## Context

Public ai-connections-v1-r1 bundle bf73f06d45a963ba0fa56dc3db5daeb3788b2f19ada756d483d5bfee8be55579 is frozen. DB SQL420FBF812CB8126AF37D342547C1EED69EB1EF5F27455428BD0682455004D7AC and DBML9A88E7C69AE14D54FC8FDEC644E3FEEBCE6E44565C40646DD3E61156F822048F are explicitly approved. No public contract changes in this task; later operation delivery marking is separate CONTRACT work after acceptance. Existing global-key route and legacy projects retain semantics.

## Audit Before Change

Capture original dirty hashes outside repo. Parent contract/schema changes are pre-existing. Three existing workflow services acquire providers at execution; enqueue repositories need atomic optional pin hook and acquire needs Job identity. Product Profile currently inserts outside transaction; add transaction/project lock only for required atomic pin. No default real provider or startup request.

## Scope

BE module ai-connections with domain/ports/application/HTTP/crypto/safe outbound/persistence; approved forward migration and snapshot; optional composition and enqueue/provider-source wiring; three existing stateless provider adapters gain optional trusted provider/configuration descriptor overrides. FE public-client connection/model management and project bindings using existing theme and auth. Keep setup/video unavailable. Only isolated owned PostgreSQL and fake upstream tests.

## Allowed Paths

Exact frontmatter. Existing inventory tests/inspect require additive36-table/latest0009 expectations without changing old migration hashes. No broad opportunistic fixes.

## Protected Paths

Contracts, approved logical design, accepted migrations, env and dependencies. Generated snapshot comes from installed Drizzle tooling; never hand-edit old snapshots.

## Out of Scope

Live provider requests, credentials supplied by user, shared DB writes, deployment, local/insecure endpoints, native Anthropic Messages, new video generation, global config history/revoke UI.

## Implementation Requirements

Implement exact frozen limits/auth/idempotency/no-secret/SSRF/error semantics. Use native HTTPS and pinned validated DNS with no redirects; no new package. Crypto AAD binds immutable version ID. Runtime references never use latest alias. Project locking serializes config apply/enqueue; secret version and exact endpoint/model/protocol/adapter pinned. No data lock across provider call. Key-bearing HTTP calls imperative, never Query mutation cache/localStorage. Preserve secret clearing/auth cancellation, guarded request replay and no automatic inference on load/save. Existing serializers/validators continue to reject invalid output and claims.

## Test Contract

AICI01 SSRF lexical/IP/DNS/redirect failures never dispatch or leak key; AICI02 AES-GCM/AAD and sanitized errors; AICI03 admin401/403/role-recheck, encrypted create/version/no automatic calls; AICI04 catalog outcome/capability compatibility/explicit one-request limits; AICI05 idempotency/replay/in-doubt/rate/concurrency; AICI06 stale config revision, model/capability mismatch, legacy null; AICI07 projectA/B separation and immutable enqueue/retry/restart snapshot; AICI08 owned PostgreSQL FK/append-only/crypto/history/migration checks; AICI09 UI secret clearing/discovery/model test/config/reload/conflict; AICI10 rendered375dark/1440light actual journey. Baselines/meaningful RED before behavior; setup failure not RED. Old provider and Job regressions remain required.

## Stop Conditions

No weakening frozen wire or old tests to make unsupported behavior pass; contract discrepancy needs exact review. No shared-dev as test substitute. Failed external layer remains scoped. Live tests need separate bounded permission.

## Validation Commands

Targeted Node/Vitest/owned Postgres/browser tests; direct TypeScript compilers; lint; contract drift; boundaries; task metadata/original baseline; migration artifacts; task-local diff. Report inherited9foundation diagnostics and docs issues separately if unchanged.

## Acceptance Criteria

Real API-backed configuration persists/reloads, exact model dispatch on new Jobs, old Jobs retain config, all applicable negative/auth/crypto/SSRF/replay tests pass; meaningful rendered UI verified. Do not claim live provider access or shared-dev ready without separate evidence.

## Final Report Format

Every standard report field plus Test Contract/baseline/case coverage and runtime/mock/live distinctions.

## Active teamwork summary

Implementation local acceptance2026-11-26: Base URL/key/protocol versions, encrypted persistence, explicit catalog, model selections, bounded tests, revisioned per-step project config and immutable Job pins are implemented. New UI routes /app/admin/ai/connections and /app/admin/ai/projects use public APIs; secrets stay in transient forms and are cleared on close/success/auth loss. Profile/Angle/Script sources dispatch by Job identity; legacy fallback is preserved only for legacy Jobs. Disabling managed mode blocks previously managed Jobs/bound steps instead of silently changing provider. Angle retains its existing canonical-template semantics: the selected model orders the valid template choices; this does not enable unrestricted candidate prose.

Verification evidence (actual runs, not accumulated into a misleading single suite count):
- New offline crypto/transport/adapter/idempotency/replay/HTTP validation12/12PASS exit0. RED preceded transport implementation (3assertions), immutable-trigger implementation (1failure/1control) and padded-reason correction (HTTP500vs422); broad service/runner tests were added after initial code, so no complete test-before-code/coverage claim.
- Owned PostgreSQL custom suite6/6PASS exit0: migration36tables, immutable history, SQL NULL rejection, encrypted key/version/replay/conflict, HTTP401/403, Product Job pin across config change/recomposition, separate Angle/Script gateway/model dispatch and prerequisite enforcement. Fake upstream only. Earlier Script failures were fixture defects (offline generator disallowed selected text, then missing Responses object=response); fixed fixture framing/evidence, canonical validators unchanged.
- Existing Foundation23/23PASS exit0; existing AIK physical9/9PASS in the prior37case run whose sole failure was the stale Foundation table-name oracle. That exact inventory fixture was corrected to the approved36tables and full Foundation rerun passed. Migration artifact11/11PASS in combined16case run. Legacy migration hashes and first9journal entries remain intact.
- Chrome375dark/1440light2/2PASS, real HTTP and owned PostgreSQL create→catalog→selected model→capability test→config apply→reload. Upstream is an explicit test stub, not live model-quality proof. Four PNGs inspected under C:/Users/Lenovo/AppData/Local/Temp/recut-aic-browser-evidence. JSON-loader and UUID fixture setup errors were repaired without altering journey assertions. Teardown closes API/pool/container and Playwright server. Later cleanup inventory could not query Docker because daemon was stopped; do not claim fresh zero-container proof. No4175listener was returned.
- Frontend managed/global-key9/9PASS exit0 with Vitest thread pool, including secret cache clearing and failed-save retry key. Initial missing-page tests timed out and are not claimed as clean behavioral RED. Architecture/Angle21/21PASS after documented mock/ProviderSource support repairs; unchanged Script application36cases passed in the prior67case run. Current simulation defaults/no-startup-query assertions retained.
- Public delivery metadata is handled separately by AIC-CONTRACT-03. Its final changed-file registration/contract rerun29/29PASS, broader120case run had119PASS/1old startup timeout before repair. Previous public freeze regression119/119PASS. Contract drift/check, boundary check, focused lint, frontend TypeScript and Vite production build pass; Vite retains existing >500kB chunk warning. Whole foundation TypeScript retains the same9baseline diagnostics (two test runner streams and one old E2E RequestRecord.url fixture). No full typecheck PASS is claimed.
- docs:check exit1 retains unrelated landing-language README/links, ADMIN-AI-PLAN lifecycle, GROQ owner and TOOL task dependencies/summary. Own metadata passes. Task-local diff-check passes with LF/CRLF notices; inherited Stepper blank EOF remains outside task.
- Scope proof uses original20261124manifest, unchanged HEAD/ownership/authority and unmodified inventory/deltaPaths/checkPaths. Exact integration and delivery deltas are attributed to their respective tasks; no unattributed path. Delivery fixture support metadata is separately documented. Original baselines are retained, not rewritten. Ordinary CLI baseline cannot attribute two overlapping active tasks by itself; no blanket CLI scope PASS is claimed.

Environment activation remains NOT PERFORMED. Read-only2026-11-25 preflight on Neon ep-noisy-snow-b36io6e9-pooler.c-4.ap-southeast-1.aws.neon.tech/neondb found9applied migration hashes matching local prefix, only0009_ai_connections pending, no custom tables, RECUT_MANAGED_AI_ENABLED false, credential master key present and no QUEUED/RUNNING Jobs. A driver SSL-alias warning appeared; no configuration was changed. Presence is not a decryption proof. No real API key was used, provider contacted, shared-dev migration run, .env edited, backend restarted, commit or push performed.

Concrete rollout requiring separate authorization: recheck the same target/hash prefix and active Jobs; apply only forward0009using normal migrator; preserve existing master key; set RECUT_MANAGED_AI_ENABLED=true in ignored server configuration; restart backend only after safe active-Job check; verify metadata routes and UI without sending inference. Users then enter their own Base URL/key and explicitly click probes/tests. Unknown gateway/model compatibility remains live-unverified.

TASK:AIC-INTEGRATION-01; TYPE:INTEGRATION; STATUS:PARTIAL (local implementation/isolated acceptance complete; shared-dev activation not authorized). SUMMARY:approved custom connection/model/step flow implemented and isolated-tested. FILES CHANGED (exact task-local list):
- database/migrations/meta/_journal.json
- docs/report/current-state.md
- scripts/db/inspect.ts
- server/src/app/composition/backend.ts
- server/src/fastify-app.ts
- server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts
- server/src/modules/control-script/application/use-cases/control-script-service.ts
- server/src/shared/database/schema.ts
- server/src/shared/kernel/provider-source.ts
- server/src/shared/persistence/postgresCreativeAngleRepository.ts
- server/src/shared/persistence/postgresProductProfileRepository.ts
- server/src/workflows/creative-angle/service.ts
- server/src/workflows/generate-product-profile/service.ts
- src/app/router/AppRouter.tsx
- src/features/admin/pages/AdminAiProjectsPage.tsx
- src/features/admin/ui/AdminShellLayout.tsx
- tasks/AIC-INTEGRATION-01.md
- tests/backend-architecture.test.ts
- tests/creative-angle.test.ts
- tests/database/ai-provider-keys.test.ts
- tests/database/foundation.test.ts
- tests/frontend/admin-ai-providers.test.tsx
- tests/migration-artifacts.test.ts
- database/migrations/0009_ai_connections.sql
- database/migrations/meta/0009_snapshot.json
- server/src/modules/ai-connections/adapters/inbound/http/routes.ts
- server/src/modules/ai-connections/adapters/outbound/ai/model-runner.ts
- server/src/modules/ai-connections/adapters/outbound/crypto/cipher.ts
- server/src/modules/ai-connections/adapters/outbound/http/safe-transport.ts
- server/src/modules/ai-connections/adapters/outbound/persistence/disabled-guard.ts
- server/src/modules/ai-connections/adapters/outbound/persistence/store.ts
- server/src/modules/ai-connections/application/ports/cipher.ts
- server/src/modules/ai-connections/application/ports/model-runner.ts
- server/src/modules/ai-connections/application/ports/store.ts
- server/src/modules/ai-connections/application/ports/transport.ts
- server/src/modules/ai-connections/application/service.ts
- server/src/modules/ai-connections/domain/model.ts
- server/src/modules/ai-connections/domain/records.ts
- server/src/modules/ai-connections/index.ts
- src/features/admin/api/ai-connections-api.ts
- src/features/admin/model/ai-connections.ts
- src/features/admin/pages/AdminAiConnectionsPage.tsx
- src/features/admin/queries/use-ai-connections.ts
- src/features/admin/ui/AiConnectionForm.tsx
- tests/ai-connections-http.test.ts
- tests/ai-connections-transport.test.ts
- tests/ai-connections.test.ts
- tests/database/ai-connections.test.ts
- tests/e2e/admin-ai-connections-runtime.ts
- tests/e2e/admin-ai-connections.spec.ts
- tests/frontend/admin-ai-connections.test.tsx

PRE-EXISTING work edited within approved scope: docs/report/current-state.md, src/app/router/AppRouter.tsx, src/features/admin/pages/AdminAiProjectsPage.tsx, src/features/admin/ui/AdminShellLayout.tsx, tests/frontend/admin-ai-providers.test.tsx. Original other dirty paths/content are retained by the baseline inventory; unrelated edits were not reverted. ALLOWED PATH VIOLATIONS:NONE by original-manifest attribution; PROTECTED PATH MODIFICATIONS:NONE; CONTRACT MODIFICATIONS:NONE in this task (separate AIC-CONTRACT-03 owns delivery metadata); OUT-OF-SCOPE CHANGES:NONE. TEST CONTRACT:AICI01–10 with above mock/owned/live distinctions; BASELINE:original manifest plus recorded meaningful RED, no blanket TDD claim; CASE COVERAGE:listed behavioral proof, no coverage percentage. VALIDATION:actual exits/warnings above. BLOCKERS:shared-dev mutation/activation explicitly excluded from approved implementation; inherited repo-wide typing/docs errors do not come from this feature. FOLLOW-UP TASKS:authorize exact rollout; then bounded provider checks initiated by user. CURRENT-STATE UPDATED:YES, qualification and next activation gate only. Self-review only; no independent reviewer claimed.
