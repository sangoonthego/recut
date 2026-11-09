---
task_id: P0-CHILD-BRANCH-CONFIG-01
task_type: INTEGRATION
owner: SHARED
feature: Explicit dev Auth and Qwen selectors on isolated Neon branch
status: PARTIAL
allowed_paths:
  - tasks/P0-CHILD-BRANCH-CONFIG-01.md
  - .env
  - docs/report/current-state.md
protected_paths:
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
  - .agents/skills/ai-pipeline/SKILL.md
  - .agents/skills/testing/SKILL.md
  - server/README.md
  - database/README.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
  - contracts/openapi/public.json
---

## Objective

Persist the user's selected P0 local runtime configuration on the newly created Neon child branch: dev Auth on FE/BE and explicit Qwen Product/Angle/Script selectors. Human authority: the original P0/P1 request, the user's dev Auth and separate-branch selections, and the 2026-10-31 instruction to continue after checking the intentional audit-table addition. This task edits only ignored local `.env` settings and does not send a Qwen request.

## Context

The child endpoint is pooled and distinct from the former shared-dev endpoint. P0-ISOLATED-RUNTIME-01 verified the 23 ReCut tables' historical structural counts and a successful short Backend/Vite runtime smoke with process-only overrides; the extra `admin_audit_log` and seventh migration remain outside the repo's exact `db:inspect` inventory. The current `.env` has a 64-character dev token and Qwen key but lacks both Auth modes; Product selects fake and Angle/Script default to fake. Its pre-edit SHA-256 is `94B9DEC14FFC555E9FADC3D0EA54C69C95521767CD2210DF4C76CBFA6737E8BF`.

## Audit Before Change

Capture initial dirty paths and the exact `.env` hash. Make a private byte-identical OS-temporary backup and verify it before editing. Confirm the URL still identifies the separate pooled Neon endpoint, no pending/retryable Jobs exist, and the existing key/token are present. Do not display credentials.

## Scope

Set `AUTH_MODE=dev`, `VITE_AUTH_MODE=dev`, `RECUT_AI_PROVIDER=qwen`, `RECUT_ANGLE_PROVIDER=qwen`, and `RECUT_SCRIPT_PROVIDER=qwen` in `.env`. Preserve the database URL, credential and every other line byte-for-byte. Validate parser/factory selection offline and a brief ordinary-command health/proxy smoke without generate, then stop the servers.

## Out of Scope

No shared-dev write, migration, schema/contract/source/package change, project creation, provider request, Script repair, Google Auth, deployment or P1 library API implementation.

## Allowed Paths

Only the exact paths in frontmatter. The private backup is outside the repository.

## Protected Paths

All frontmatter protected paths are HARD_PROTECTED. Preserve unrelated dirty work.

## Implementation Requirements

Use exact selector names from the current factories. No `VITE_` secret is allowed; only `VITE_AUTH_MODE` is browser-visible. Keep the original connection URI and token/key values. A real Qwen selection fails closed if key is absent. No generation command is sent in this task.

## Stop Conditions

Stop on changed/ambiguous target, missing key/token, pending Job, backup mismatch, any unapproved line change, new provider request or unexpected DB write. Do not work around the exact-inventory `db:inspect` failure by changing schema/tooling.

## Validation Commands

Read-only config comparison and `runtimeConfig`, offline provider selector tests, short Backend/Vite health/Auth proxy smoke with ordinary commands, before/after DB counts, process cleanup, task metadata/docs/diff checks. Report the known `db:inspect` and unrelated docs failures honestly.

## Acceptance Criteria

Both Auth modes and all three Qwen selectors are explicit in the ignored `.env`; the URL/key/token and all other values are unchanged; ordinary local commands reach Backend/Vite on the child branch without Qwen calls; no shared-dev or unrelated path changed. Live Script and full journey remain separate gates.

## Final Report Format

Use every standard report field from tasks/README.md, including hashes, actual exits/warnings, preservation, current-state update and smallest follow-up.

## Active teamwork summary

Owner: P0-CHILD-BRANCH-CONFIG-01 orchestrator. Status: PARTIAL. Before editing, the `.env` SHA-256 was `94B9DEC14FFC555E9FADC3D0EA54C69C95521767CD2210DF4C76CBFA6737E8BF`; a byte-identical private backup was verified at `C:\Users\Lenovo\AppData\Local\Temp\recut-p0-child-config-fcb151aa-5fcb-43ac-a345-c9164c568ec1.bak`. Only `AUTH_MODE=dev`, `VITE_AUTH_MODE=dev`, `RECUT_AI_PROVIDER=qwen`, `RECUT_ANGLE_PROVIDER=qwen` and `RECUT_SCRIPT_PROVIDER=qwen` were set in ignored `.env`. A line-level comparison confirmed all other lines, including child-branch `DATABASE_URL`, `XKIRO_API_KEY` and `RECUT_DEV_TOKEN`, were identical. Final `.env` SHA-256 is `DA4E80D1717A93A894D3557C4C0669E6EF7BEA543DFF98D79E6FB2AC8ECBDEC7`. No secret value was printed or committed.

Offline runtime parsing reported dev Auth, dev frontend mode and `xkiro-qwen` for Product, Angle and Script. Focused Auth/Qwen tests passed 15/15, exit 0. Ordinary `npm run dev:server` and `npm run dev` started on 127.0.0.1:3001/5173 without overrides; frontend and proxied health GET returned 200, and a protected GET for a random nonexistent Project returned 404 through the proxy, confirming the server-side dev token. Both processes were stopped with Ctrl-C (session exits 1 from interruption) and both ports had zero listeners afterward. DB row counts stayed 1 user, 2 projects, 2 Jobs and 2 AI Runs. No generate request or migration was run. The driver emitted its existing `sslmode=require` forward-compatibility warning; the URL was deliberately preserved.

Task metadata passed. `db:inspect` remains RED on the user-intentional extra `admin_audit_log` and seventh migration while the 23 ReCut core tables match the approved structural counts; docs checking has pre-existing landing-language/TOOL errors. Full live Qwen Script success, project creation/persistence through the UI and P1 project listing are NOT VERIFIED. Current-state is updated only with these qualified runtime facts. Smallest follow-up: an AI-owner repair/authorized bounded Script verification, then an approved Project-list API contract and BE/FE integration.
