---
task_id: P0-ISOLATED-RUNTIME-01
task_type: INTEGRATION
owner: SHARED
feature: Read-only branch acceptance and bounded local runtime smoke
status: PARTIAL
allowed_paths:
  - tasks/P0-ISOLATED-RUNTIME-01.md
protected_paths:
  - .env
  - .env.*
  - src/**
  - server/**
  - ai/**
  - contracts/**
  - database/**
  - public/**
  - package.json
  - package-lock.json
  - AGENTS.md
  - .agents/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - tasks/README.md
  - .agents/skills/backend/SKILL.md
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - server/README.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
  - contracts/openapi/public.json
---

## Objective

Continue the user's P0 environment work on the newly created Neon child branch after checking the intentional `admin_audit_log` addition. Human authority: the original P0/P1 instruction, the user's selection of dev Auth and a separate branch, and the 2026-10-31 instruction to check impact and continue. This task is a bounded runtime smoke only; it neither edits the user's `.env` nor spends a Qwen request.

## Context

The ignored `.env` now contains a pooled Neon endpoint different from the former shared-dev endpoint; its SHA-256 before this task is `94B9DEC14FFC555E9FADC3D0EA54C69C95521767CD2210DF4C76CBFA6737E8BF`. The repo began with 96 dirty file entries, all to preserve. Read-only inspection found the six approved migration hashes as a prefix plus one user-created migration; the 23 ReCut tables retain 275 columns, 52 foreign keys, 9 unique, 46 check constraints and 50 indexes. The extra audit table has two outward RESTRICT foreign keys to `users`; no triggers or reverse foreign keys touch ReCut tables. `db:inspect` still fails its exact 23-table inventory. The branch has two succeeded Jobs, no queued/retryable Jobs, two Projects and one User.

## Audit Before Change

Verify the branch target remains distinct from shared-dev, current `.env` hash, Auth/provider selectors, pending Job count and relevant startup side effects. Check the fixed dev owner before starting. Use only process-local environment overrides; never print secrets.

## Scope

Run a short Backend and Vite smoke on the isolated branch with explicit dev Auth and Qwen selectors in process environment. Prove Backend health and a protected API request through Vite's dev proxy, then close both processes. Verify no Qwen request was made and compare safe row counts before/after. Preserve existing files and the copied business rows.

## Out of Scope

No migration, database repair, deletion, project creation, Script generation, live Qwen request, Auth policy change, source/package/contract edit, shared-dev worker, or deployment. Project-list API and full CeraVe journey remain separate tasks.

## Allowed Paths

Only this task specification may change. No source or environment file mutation is authorized.

## Protected Paths

All frontmatter protected paths are HARD_PROTECTED. Original dirty work remains untouched.

## Implementation Requirements

Use the explicit current branch endpoint only after verifying it is still different from shared-dev. Startup may provision the fixed dev owner if absent; check that beforehand and report any write. Bind loopback ports, disable Swagger for the smoke, retain Qwen as opt-in selectors without issuing generation commands, and stop/verify processes. Do not use a test command that migrates or resets the branch.

## Stop Conditions

Stop on a changed or ambiguous DB target, pending/retryable Job that could trigger Qwen, unapproved provider request, unexpected user-data mutation, or a required frozen contract/security change. Report the exact blocker.

## Validation Commands

Read-only PostgreSQL catalogs/counts; focused Auth/Qwen offline tests if needed; Backend health and protected API request over loopback; Vite proxy request; process cleanup; env hash/dirty-path comparison; task metadata and task-local diff check. `db:inspect` exact-inventory failure is recorded, not bypassed.

## Acceptance Criteria

The isolated branch serves Backend and Vite, explicit dev Auth passes a protected request, Qwen selectors are configured without an actual call, existing data and unrelated files are preserved, and all owned processes stop. Any failed gate remains PARTIAL.

## Final Report Format

Use every field in tasks/README.md#final-report, including actual exits/warnings, initial dirty preservation, DB before/after counts, current-state update YES/NO and smallest follow-up.

## Active teamwork summary

Owner: P0-ISOLATED-RUNTIME-01 orchestrator. Status: PARTIAL. The user confirmed `admin_audit_log` was deliberately added to shared-dev before branching. Read-only catalog comparison on the child endpoint showed the original six migration hashes match the repo prefix, with one extra migration and one extra public table. The 23 ReCut tables retain the historical 275 columns, 52 FKs, 9 unique constraints, 46 checks and 50 indexes. No user trigger or RLS policy was found on those core tables. The audit table's two RESTRICT FKs point outward to `users`; no core-table FK points to the audit table. Its direct impact on Product/Script writes appears absent, but `db:inspect` still exits 1 because it requires exactly 23 tables. No migration was run.

The ignored `.env` stayed byte-identical at SHA-256 `94B9DEC14FFC555E9FADC3D0EA54C69C95521767CD2210DF4C76CBFA6737E8BF`. Before and after the smoke, the child branch had 1 user, 2 projects, 2 succeeded Jobs and 2 AI Runs; no queued/retryable Job. The fixed dev owner already existed, so startup required no provisioning. Process-local overrides set FE/BE dev Auth and all three Qwen selectors without changing `.env`. Backend started on 127.0.0.1:3001; direct GETs returned health 200, protected resource 401 without token and 404 with dev token. Vite started on 127.0.0.1:5173; frontend GET 200, proxied health 200 and proxied protected GET 404. The initial sandboxed Vite smoke failed EACCES/ETIMEDOUT; an unrestricted rerun passed. Both owned processes were stopped by Ctrl-C (session exits 1 due interrupt) and ports 3001/5173 had zero listeners afterward. No generation command was sent and AI Run count did not change. No project was created or data content read.

Task metadata and task-local diff check passed. The original checkout had 96 dirty file entries; afterward 97 entries consist of the same original work plus this new task file. `docs:check` exits 1 on pre-existing landing-language/TOOL documentation and task metadata defects, with no new task-local diagnostic; no claim of full P0/P1 acceptance is made. Startup used temporary selectors: ordinary `npm run` still reads `.env`, which lacks both Auth modes and defaults to fake providers. The smallest follow-up is a separate authorized local configuration task for the child branch, then a bounded Qwen Script fix/verification budget and P1 project-list contract/implementation.
