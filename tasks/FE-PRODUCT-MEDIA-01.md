---
task_id: FE-PRODUCT-MEDIA-01
task_type: FE
owner: FE
feature: Connect product image selection to existing authenticated media APIs
status: PARTIAL
allowed_paths:
  - tasks/FE-PRODUCT-MEDIA-01.md
  - docs/report/current-state.md
  - src/api/client.ts
  - src/infrastructure/http/transport.ts
  - src/features/product/api/product-media.ts
  - src/features/product/queries/product-media-hooks.ts
  - src/features/product/queries/product-profile-hooks.ts
  - src/features/product/queries/use-product-submission.ts
  - src/features/product/ui/ProductMediaPicker.tsx
  - src/features/product/pages/UploadPage.tsx
  - src/features/product/pages/AnalyzePage.tsx
  - tests/frontend/product-media.test.tsx
  - tests/frontend/auth-transport.test.ts
  - tests/e2e/product-media.spec.ts
  - tests/e2e/baseline.config.ts
protected_paths:
  - server/**
  - ai/**
  - database/**
  - contracts/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
contract_mutation: false
cross_layer_mutation: false
supporting_changes:
  - path: tests/frontend/generation-workflow.test.tsx
    necessity: Existing Analyze route fixture returns a Profile object for the newly consumed GET product-media operation instead of its ProductMediaList DTO.
    intent_preserved: Mock the exact read-only media operation with an empty list and retain the original no-image/no-fabricated-review/one-confirmation assertions; wait for the asynchronous list result.
    validation: Rerun generation-workflow plus media/auth/submission tests, lint and baseline-bound scope.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - docs/quality/qa-strategy.md
  - contracts/README.md
  - contracts/schemas/product-media-v1.json
  - contracts/openapi/public.json
  - docs/report/current-state.md
referenced_contracts:
  - contracts/schemas/product-media-v1.json
  - contracts/openapi/public.json
---

## Objective
Human request 2026-11-19: connect the existing product-image picker to the existing backend image storage APIs. Preserve the current product workflow and demo.

## Context
Product media upload/list/content operations are delivered in the current public contract at HEAD fafd4c9. Backend accepts PNG/JPEG/WebP up to 10485760 bytes, ten images per product. Uploading hero atomically demotes the old hero. Current UI only creates a local object URL. No existing approved parent task covers this new media integration: PRODUCT-SUBMISSION-RECOVERY-01 covers generation failure recovery only.

Human continuation 2026-11-19: after the user confirmed an existing Cloudinary account, the assistant requested direct local configuration and said it would check and finish the connection; the user replied "đã cấu hình". This authorizes the narrow runtime continuation: synchronize already declared/locked dependencies without lifecycle scripts or manifest/lock writes, validate the user-entered storage selection/credentials without printing or changing them, and perform one tiny Cloudinary adapter upload/read/hash-check/delete round trip with finally cleanup under a unique test-owned key. No image transformations, size-boundary test, new service/account, billing change, AI provider request, backend worker/listener, database mutation/migration, deployment, commit or push. This supersedes the installation/live-storage exclusion below only for those exact execution steps; all source/environment/manifest protections remain. Retain the original code baselines and capture a separate runtime-phase baseline before installation. Missing credentials may be reported, never copied into logs or task evidence.

## Audit Before Change
Capture original dirty paths and hashes outside the repo before source/tests. Initial native snapshot recorded eleven pre-existing dirty paths, including concurrent Settings language work; only current-state overlaps this task. Preserve every unrelated original. Audit shared auth/HTTP cancellation, product creation/retry, media schemas and protected binary-content authentication. Pre-code scope refinement adds AnalyzePage because existing products route to review after reload; display/upload of saved photos belongs on that actual route. Retain start-20261119.json and capture start-final-20261119.json under this exact authority before tests/source.

## Scope
Real product file selection, validation, deferred upload after product persistence and before profile Job, stable upload idempotency on retry, visible failure/pending state, authenticated saved-image listing/previews on reload. Extend the shared HTTP facade for existing multipart and binary operations without changing auth policy. Preserve explicit demo behavior and current theme.

## Out of Scope
Video upload, URL image ingestion, scraping, pricing, backend/DB/contracts, credentials/storage configuration, installation, live providers, shared database writes, deployment, commit/push. Browser tests mock public transport; no shared workers.

## Allowed Paths
Exact frontmatter paths. Existing baseline browser config changes only discover product-media.spec.ts.

## Protected Paths
Frontmatter protections remain hard; source APIs/generated types are consumed without editing.

## Implementation Requirements
Keep one HTTP/auth implementation; browser creates multipart boundaries, bearer identity/refresh/cancellation remain intact. Never report preview as saved. A failed image upload must prevent Job/confirmation/navigation; explicit retry retains file and upload key. Do not force users without images to upload one. Release local/authenticated object URLs on replacement/unmount. Real photos do not use demo fixtures.

## Test Contract
PMF-001 multipart uses raw file, bearer and idempotency without JSON Content-Type; PMF-002 protected binary read and cancellation; PMF-003 file validates type/size/empty; PMF-004 new project PUT precedes upload, upload precedes Job; PMF-005 upload failure blocks Job, explicit retry reuses key; PMF-006 reload lists and displays saved images via authenticated content; PMF-007 late upload/unmount cannot dispatch Job or navigate. Map to product-media.test.tsx and auth-transport.test.ts. PMF-008 mobile dark/desktop light rendered upload/error/reload proof in product-media.spec.ts. No behavioral Backend change; no DB RED required.

## Stop Conditions
Stop for missing public API, required backend/contract/schema/auth policy changes, dependency installation, shared DB mutation, paid/live provider request or loss of original evidence. Do not recreate .recut-data.

## Validation Commands
Focused frontend media/auth/submission/recovery tests; FE typecheck plus report foundation limits; focused ESLint, build, boundaries/contracts drift, docs, task metadata/original-baseline scope and git diff --check. Existing frontend-only Playwright harness at 375 dark and 1440 light with screenshot inspection; no external traffic.

## Acceptance Criteria
Selected real file reaches existing multipart API and saved images reload through authenticated reads; upload failure is actionable and blocks generation; retries/unmount/identity changes preserve existing safety; demo stays local. Report all unavailable gates honestly.

## Final Report Format
Standard fields in tasks/README.md, original versus task-local paths, actual exits/warnings, test evidence and current-state update.

## Active teamwork summary

Latest target correction 2026-11-19: user switched .env to shared-dev and requested read-only recheck. Endpoint ep-noisy-snow-b36io6e9/neondb has9ledger rows/27public tables; rows1–8match local SQL hashes through0007_product_media; row9timestamp1794828476704/hash matches supplied0008_ai_provider_keys screenshot. Three provider credential/event/health tables exist. Product price/idempotency columns, hero unique index and all expected price/idempotency constraints are present. Cloudinary selector/credential presence still valid. No0007migration is needed on this target. Prior pending-schema approval is obsolete for the former child endpoint; no schema approval is inferred for any other action. Local checkout still lacks0008source. Read-only check exit0; databaseWrites0. Current-state updated in place. No source/configuration/contract change.
Runtime continuation verified 2026-11-19: user entered Cloudinary configuration directly in ignored .env. Presence-only validation passed without disclosing credential values. npm install --ignore-scripts --no-save --no-audit --no-fund --prefer-offline exited0, added5packages, including the exact locked @fastify/multipart9.4.0 and cloudinary2.11.0; existing nested-Vite/@types/node peer warning remains. Before/after hashes confirm .env, package.json and package-lock.json unchanged by the agent. A single private4x3PNG was uploaded through the actual CloudinaryMediaBlobStore, downloaded with identical SHA-256, then deleted in finally and confirmed404/not found; exit0, no Neon writes. Test-owned key recut/connection-check/174b7cf2-11ae-46e9-8fa2-ada09ce0bd19/7d840fc7-603e-423e-b619-42042664258a was removed. Offline product-media domain/HTTP/Cloudinary46PASS/2opt-inSKIP, exit0; the separate real round trip above is fresh live proof. The ordinary backend process was not started.

After dependency synchronization, FE typecheck still exits0; foundation typecheck exits2 with8diagnostics in scripts/testing/{creative-setup,features}/run.mts (stdout/stderr .on('data') resolves only the 'limit' overload, with implicit-any chunk callbacks). The prior missing multipart/cloudinary diagnostics are resolved; the new tooling-type gate is reported without editing unrelated scripts or weakening tests. npm peer compatibility and node-postgres's existing SSL-mode deprecation warning are disclosed, not silently fixed. Runtime-phase task-local edits are only this task/current-state; all product code and concurrent layout/landing/settings work are preserved. No contract/protected/source/environment edits or scope violations authored.

Read-only Neon preflight found the configured database missing products.price_amount, products.price_currency, product_media.idempotency_key and product_media_one_hero_per_product_idx. The follow-up read-only ledger comparison passed the exact7migration approved prefix (allowing only existing LF/CRLF hash forms), with8repository entries and exactly0007_product_media pending;0product_media rows and0duplicate-hero products. Database writes0, migrations0, workers0. The first ledger query attempt was not executed because automatic approval review hit its usage limit (review unavailable, not an unsafe-action determination); after the user's "tiếp tục", the same read-only request was approved and exited0. Applying0007is now the exact pending human decision, required by AGENTS/database policy; the current continuation does not authorize schema mutation. TASK remainsPARTIAL. Current-state is updated to replace the resolved credential/dependency blocker with this verified migration gate. Earlier summary below is the immutable implementation-phase record; its missing-config/dependency statements describe that earlier checkpoint.

STATUS PARTIAL: frontend implementation and mocked acceptance complete; local dependencies/storage configuration and real-storage acceptance remain unavailable. Original native OS-temp snapshots start-20261119.json and start-final-20261119.json are retained. The latter was captured before tests/source under the final expected paths. Six initial media tests were RED on actual missing multipart/binary/upload/inline validation/reload behavior; no setup failure was counted as behavioral evidence. Final focused media/auth/submission/recovery/workflow 69/69 PASS, exit0; PMF-001..008 cover exact multipart file/bearer/idempotency, binary refresh/identity rejection, size/type rejection, PUT→upload→Job ordering, same-key retry, replacement-file retry, saved-image reload and cancellation/URL cleanup. Original Product/approval/Job recovery assertions remain intact.

Final FE typecheck, focused lint, Vite production build, contracts drift, boundaries and task metadata PASS, exit0. Build retains the existing >500kB chunk warning; focused lint has no warnings. Root typecheck/foundation is unavailable, exit1/2 respectively, solely on missing @fastify/multipart/cloudinary and their derived Backend typings; new test typings were repaired and leave no task-local diagnostic. Full frontend attempt:477PASS/3FAIL/9SKIP/8TODO plus one failed setup suite, exit1. Two failed tests and the setup suite require absent Python openpyxl; the third was the newly consumed media endpoint missing from generation-workflow's fixture. The recorded supporting edit supplies an empty media list, preserves the no-image assertion with asynchronous waiting and passes workflow5/5 in the final69/69 run. Do not claim a fresh full-suite PASS. Docs remains exit1 on inherited landing-language README/link issues, invalid GROQ owner and TOOL lifecycle/dependencies; this task's initial missing-summary warning is fixed.

Owned Chrome mocked browser PMF-008 passes2/2, exit0 at375dark/1440light, with actual JPEG multipart bytes, first503→explicit retry with same key, Job only after image storage, and protected image display after reload. Selected/error/persisted screenshots visually inspected at both widths, no overflow. Artifacts remain under native OS-temp recut-ui-evidence/9c0420191704ee29aa1bf8ed/product-media-PMF-008-*/. Initial sandbox browser harness was unreachable and stopped; the native isolated rerun uses no .env/proxy/external calls. No shared DB, provider or storage write was performed.

FILES CHANGED: exact allowed paths plus the single supporting generation-workflow test. Eleven original dirty paths preserved: docs/report/current-state.md (own snapshot addition overlaps); src/app/router/AppRouter.tsx; src/components/magnific/MagnificFooter.tsx; src/components/magnific/MagnificNav.tsx; src/features/landing-language/ui/LandingLanguageSwitcher.tsx; src/pages/SettingsPage.tsx; tasks/FE-LANDING-LANGUAGE-01.md; tests/frontend/app-routing.test.tsx; tests/frontend/landing-language.test.tsx; tasks/FE-LANDING-ENTRY-01.md; tests/frontend/settings-language.test.tsx. Concurrent non-task AnalyzePage eyebrow/signal-card removal and typography edits appeared after the snapshot and were retained; this task only integrates ProductMediaPicker in its assets section. No claim that every AnalyzePage diff hunk belongs to media wiring. ALLOWED PATH VIOLATIONS: NONE in task edits, baseline-bound path scope PASS. PROTECTED PATH MODIFICATIONS: NONE. CONTRACT MODIFICATIONS: NONE. OUT-OF-SCOPE CHANGES: NONE authored. CURRENT-STATE UPDATED: YES. BLOCKERS/FOLLOW-UP: local RECUT_MEDIA_STORAGE unset, Cloudinary credentials absent, two declared Backend dependencies not installed; await storage account/configuration decision and sync existing dependencies before separately authorized bounded real-storage proof. Python/docs cleanup are independent follow-ups. No installation, secret/configuration edit, commit or push.
