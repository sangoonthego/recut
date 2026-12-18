---
task_id: AIC-DB-APPLY-01
task_type: INTEGRATION
owner: SHARED
feature: Activate approved custom AI connections on verified shared-dev target
status: PARTIAL
allowed_paths:
  - tasks/AIC-DB-APPLY-01.md
  - .env
  - docs/report/current-state.md
  - database/README.md
protected_paths:
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/schema/**
  - database/migrations/**
  - tests/**
  - scripts/**
  - package.json
  - package-lock.json
  - .env.*
contract_mutation: false
cross_layer_mutation: true
required_reading:
  - AGENTS.md
  - tasks/README.md
  - tasks/AIC-INTEGRATION-01.md
  - tasks/AIC-CONTRACT-02.md
  - tasks/AIC-CONTRACT-03.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - database/README.md
  - server/README.md
  - docs/report/current-state.md
referenced_contracts:
  - database/migrations/0009_ai_connections.sql
  - database/migrations/meta/0009_snapshot.json
  - database/migrations/meta/_journal.json
  - contracts/schemas/ai-connections-v1.json
---

# AIC-DB-APPLY-01 — Shared-dev activation

## Objective

User2026-11-26 approved the immediately preceding concrete activation request by saying “bây giờ làm cho tôi theo quy tắc và 1 cách an toàn để đưa ra kết quả mong muốn trước đó đã nêu”. Apply only approved forward0009 on the verified Neon shared-dev target, set RECUT_MANAGED_AI_ENABLED=true and start/restart local backend safely, then verify read-only API/UI readiness. This is the exact new authorization previously excluded from implementation; no repeat approval is required for these actions.

## Context

Approved target: ep-noisy-snow-b36io6e9-pooler.c-4.ap-southeast-1.aws.neon.tech / neondb, documented shared-dev branch br-sweet-boat-b3p9u3p9. Guard this exact host/database before every DB write. Migration file raw SHA256 F770118177E6C28D85D109A6FDB796A148A44E57F6A3CB254B4010C1A8233745; use normal migrateDatabase with its ledger reconciliation and transaction. Require exactly9matching applied rows with only0009pending; no rewrite of existing migration SQL or ledger entries. Nine-table design and public contract were previously explicitly approved and tested on owned PostgreSQL.

## Audit Before Change

Existing dirty implementation/user work is preserved; task owns no product source edits. Capture scope and .env SHA/whitelisted configuration metadata outside repo. No secret values in evidence/output. Check active Jobs and old data counts, existing master-key validity/presence, target identity and migration hashes; inspect exact DDL before apply. No backend/frontend listeners were found at initial local process inventory. Check scheduled sweeper candidates before starting normal runtime. No shared-dev test Jobs or sample secret records.

## Scope

Operational DB apply of exact0009, read-only verification against0009snapshot, append/update only RECUT_MANAGED_AI_ENABLED in ignored .env, normal local process start/restart, GET-only health/admin metadata/UI checks, authoritative state update. Existing master key, provider keys, auth mode and all other env bytes remain unchanged. If a local backend exists, only verified repo process may be stopped after no-active-Jobs gate. New background processes hidden, log paths OS-temp, no secrets printed.

## Allowed Paths

Exact frontmatter. .env mutation authorization is restricted to one flag, superseding predecessor protected_paths only for this explicitly approved rollout. DB operational target and approved DDL are specified above; no business-data mutation permission is inferred.

## Protected Paths

All runtime, frozen schema/contracts, accepted migrations, dependencies and other env files. No source-tree copies/worktrees/.recut-data.

## Out of Scope

Provider calls/model inference, storing dummy or actual provider keys, project/config/test Jobs, data cleanup, master-key regeneration, role changes, production deployment, Git commit/push, unrelated repair.

## Implementation Requirements

Guard exact target and exact migration bytes; apply via normal migration transaction only after ledger/pending/active-job gates. Compare previous ledger and old table counts afterward; verify36tables, added columns/constraints/indexes/triggers against snapshot. Failure rolls back naturally; never down-migrate or delete data. Only activate flag after schema verification. Preserve original .env bytes apart from flag line using surgical edit and compare other lines/hash. Start normal backend only after confirming no queued/running Jobs and no existing actionable sweeper candidates. If any new shared activity races the gate, stop before automatic work and request the precise needed decision. Inspect HTTP metadata; no provider probes. End with user-facing local URL and remaining user-entered-key/live-compatibility limit.

## Test Contract

Operational acceptance AICA01 exact target/9hash prefix/no activeJobs; AICA02 migration transaction10rows with unchanged prior9/36tables; AICA03 old-table counts unchanged and snapshot/trigger structure matches; AICA04 only managed flag changed, valid master key preserved; AICA05 health/401 boundary/admin metadata/UI ready, no provider call or new business records. Previous isolated integration tests supply behavior proof; do not rerun mutation tests on shared-dev.

## Stop Conditions

Unexpected host/hash/ledger/pending migration, active work, missing master key, unresolved process ownership or unintended source/secret mutation. No blind apply or automated rollback delete. Runtime live generation remains user initiated after handoff.

## Validation Commands

Guarded DB pre/postflight via pg and installed normal migrator; read-only snapshot comparison; local health/admin GET; browser rendering/GET-only verification where session exists; original scope/env preservation comparison. No database reset or db:test on target.

## Acceptance Criteria

Only0009applied; existing ledger/data/env retained; feature enabled locally with healthy server, UI accessible and no live AI request. Auth/session limitation reported if user sign-in is required; never bypass auth or expose secrets.

## Final Report Format

Standard fields including exact files/DB effect, actual exits/warnings, scope, current-state and smallest remaining user step.

## Active teamwork summary

Activation applied2026-11-26; final read-only/service verification2026-11-27. Original baseline scope/AIC-DB-APPLY-01/baseline-20261126.json retained. Operational evidence under C:/Users/Lenovo/AppData/Local/Temp/recut-aic-rollout-zz8ky2 contains preflight.json, post-migration.json, schema-verification.json, env-change.json and post-start.json; only metadata/counts/hashes, no credential values. Scripts ran with exact host/db/hash guards and no provider probes.

AICA01 PASS: correct shared-dev host/neondb,9matching migration hashes, only0009pending,0QUEUED/RUNNING Jobs,0actionable sweeper candidates. .env SHA before5719fc9afabd1dade2826b2adc8b8e24cf3590991903c3171cf1d52fa4cbb234; auth remains Supabase, existing32-byte master key present, Cloudinary mode unchanged. No pre-existing local3001/5173listeners at initial inventory.

AICA02/03 PASS: normal migrateDatabase applied only0009, exact SHA f770118177e6c28d85d109a6fdb796a148a44e57f6a3cb254b4010c1a8233745. Ledger10with prior9rows byte-equivalent metadata; all27old-table counts unchanged immediately after migration.36tables verified; each new table's columns/type/nullability/FK RESTRICT/check/index names matched0009snapshot;17triggers enabled;9new tables/76columns. No accepted migration or ledger row rewrite; no down migration or reset.

AICA04 PASS: appended only RECUT_MANAGED_AI_ENABLED=true to ignored.env. Original bytes are an exact preserved prefix; parsed other env keys unchanged. before/after hashes saved in env-change.json; later hash recheck matches. No master/provider key creation, printing, import, rotation or decryption of existing secrets.

AICA05 PARTIAL at auth boundary: backend/front end started hidden with normal entrypoints and OS-temp logs; first PIDs35820/37312, later found stopped and safely restarted on2026-11-27 as3596/12360 after repeat0activeJobs/0sweeper gate. First6-second readiness probe was too early and got ECONNREFUSED; subsequent GET health200 PostgreSQL, frontend200 and unauthenticated admin401 PASS. Fresh IAB tab redirects to Supabase sign-in with correct return URL; no authenticated browser session available, no auth bypass. User sign-in remains needed to observe the admin page in this fresh browser. Previous isolated browser/HTTP tests already prove its flow; no live model reliability claim.

Follow-up read-only2026-11-27: prior9ledger rows still identical and total10, managed flagtrue, connection/catalog/model-test/command/config counts all0, activeJobs0. Old counts had changed since preflight: users5→6,projects/products/product_sources7→8,profiles7→8,setups5→6,angles3→6,jobs15→18,ai_runs23→28. These occurred after the immediate migration comparison and correspond to intervening legacy activity (Profile/Angle succeeded, Script failed final). No origin is inferred; data was preserved and no unrelated failure repaired. Thus post-start oldTableCountsUnchanged=false is recorded honestly, not overwritten with a false PASS.

Warnings/limits: existing pg SSL-alias warning appeared; SSL/auth settings were not altered. Automatic approval service exhausted quota once before the post-start read; action was not executed, later normal approved retry succeeded. Sandbox loopback cannot reach host processes; host-side GETs verified health. The catalog SKILL path for computer-use was stale and resolved to installed26.1120.50957; browser used documented cua APIs. No independent review, live key/model probe, shared-dev mutation test, Git commit or push.

TASK:AIC-DB-APPLY-01; TYPE:INTEGRATION; STATUS:PARTIAL (DB/config/runtime activation verified; fresh authenticated UI check awaits user sign-in). SUMMARY:only approved0009applied and managed mode enabled; existing data/keys retained. FILES CHANGED:.env (one flag only, ignored);tasks/AIC-DB-APPLY-01.md;docs/report/current-state.md;database/README.md. Pre-existing product/contracts/tests/package changes preserved. DB EFFECT:9additive tables,76columns,17triggers plus one ledger row; no business rows inserted/deleted by rollout. ALLOWED PATH VIOLATIONS:NONE expected, final original baseline check pending; PROTECTED PATH MODIFICATIONS:NONE under this task's explicit one-flag authorization; CONTRACT MODIFICATIONS:NONE; OUT-OF-SCOPE CHANGES:NONE. VALIDATION:guarded preflight/apply/schema/env/GET verification exit0; interim readiness exit1 recovered; post-start counts comparison intentionally reports intervening legacy changes; see evidence. BLOCKERS:Supabase browser login is required for authenticated UI inspection only. FOLLOW-UP:user sign-in, then user-entered connection and explicit model probe/test; no further migration needed. CURRENT-STATE UPDATED:YES.

Final scope result2026-11-27 supersedes the pending scope clause above: metadata PASS and task-doc diff-check PASS, but original-baseline CLI scope **FAIL exit1** with33changed paths:3task-owned tracked/doc paths and30intervening runtime/UI/test/tool paths outside this rollout. This agent did not edit those30paths during activation; they appeared across the user's continuing shared-workspace activity and were preserved. No authority is inferred for them and no baseline is replaced. Exact concurrent paths: server/src/fastify-app.ts;server/src/infrastructure/queue/dispatcher.ts;server/src/modules/control-script/adapters/outbound/persistence/postgres-repository.ts;server/src/shared/persistence/postgresCreativeAngleRepository.ts;server/src/shared/persistence/postgresCreativeSetupRepository.ts;server/src/shared/persistence/postgresProductProfileRepository.ts;server/src/workflows/creative-setup/service.ts;src/app/layouts/AccountMenu.tsx;src/app/layouts/AppShell.tsx;src/app/layouts/GenerationWorkflowShell.tsx;src/app/providers/AppProviders.tsx;src/app/router/AppRouter.tsx;src/app/router/workflow-preload.ts;src/components/magnific/MagnificHero.tsx;src/components/projects/GenerationStepper.tsx;src/data/demoGeneration.ts;src/features/creative-setup/pages/CreativeSettingsPage.tsx;src/features/creative-setup/queries/use-setup-editor.ts;src/features/creative-setup/ui/CreativeSetupBentoCards.tsx;src/layout/RightPanelHeader.tsx;src/layout/Sidebar.tsx;tests/backend-architecture.test.ts;tests/creative-angle.test.ts;tests/creative-setup.test.ts;tests/frontend/app-routing.test.tsx;tests/frontend/creative-setup-bento.test.tsx;tests/frontend/creative-setup-validation.test.tsx;tests/frontend/generation-workflow.test.tsx;tests/frontend/header-account.test.tsx;vite.config.ts. Task-local authored edits remain the four named paths, with.env separately hash-verified because ignored. No whole-workspace scope PASS or rerun of tests against concurrent changes is claimed. Runtime GET health still200 after restart; no unrelated fixes or rollback performed.
