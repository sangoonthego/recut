---
task_id: AUTH-DEV-LOCAL-01
task_type: INTEGRATION
owner: SHARED
feature: local-auth-development-configuration
status: PARTIAL
allowed_paths:
  - tasks/AUTH-DEV-LOCAL-01.md
  - .env
protected_paths:
  - src/**
  - server/**
  - database/**
  - contracts/**
  - scripts/**
  - .recut-data/**
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/report/current-state.md
  - server/README.md
  - docs/engineering/tech-stack.md
  - .agents/skills/backend/SKILL.md
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
---

# AUTH-DEV-LOCAL-01

## Objective

Configure this checkout for the user's latest local demo sign-in request while preserving the Neon shared-dev connection and Auth v2 fail-closed parser. The earlier local-PostgreSQL, direct-dev-entry and personal-Google decisions remain recorded below as history.

## Context

The ignored `.env` has an empty `AUTH_MODE`, a sufficiently long `RECUT_DEV_TOKEN`, and a pooled shared-dev Neon `DATABASE_URL`. Backend startup in dev mode can provision an owner and start job workers. The current tracked worktree is dirty with unrelated Auth/governance changes and must be preserved. The user revised the target on 2026-10-23 from local PostgreSQL to Neon shared-dev and requested direct workspace entry without Google login. This authorizes the configuration for the user's local runtime; the agent must not launch mutation-capable workers or tests against shared-dev.

## Audit Before Change

Record Git status and the existing `.env` hash. Verify its URL targets Neon shared-dev and startup's possible writes. Preserve the existing private backup of the current `.env` in OS-managed temporary storage before editing.

## Scope

The user's latest local demo request reauthorizes explicit dev mode only for this checkout's ignored `.env`; earlier revisions below remain historical.

Edit only the ignored local `.env` to set `AUTH_MODE=dev` and `VITE_AUTH_MODE=dev`. Preserve the existing Neon `DATABASE_URL` and every other byte/value. This is a local configuration repair, not a change to backend auth policy, source, migrations, or provider setup.

## Out of Scope

Agent-run shared Neon startup/writes or mutation-capable tests, database migrations, source/runtime changes, secrets in logs or Git, and any unrelated dirty path.

## Allowed Paths

Only the exact primary paths above. The pre-edit private copy is OS-managed temporary evidence outside the repository.

## Protected Paths

All paths in `protected_paths`, plus unrelated existing dirty work. The private pre-edit backup is read-only.

## Implementation Requirements

Use exact environment variable names and values. Retain the existing dev token, Neon connection and all other configuration. Never print, commit, or transmit credentials. Do not start the backend against Neon as an agent validation step. Preserve the Auth v2 requirement for explicit mode selection. Explain to the user that dev mode uses a shared development identity rather than their Google account and backend startup can write to shared-dev.

## Stop Conditions

Stop if the private pre-edit backup is absent or mismatched, the Neon target is ambiguous, another `.env` value would change, or a validation would start workers against Neon.

## Validation Commands

Check the final env with a read-only Node env parse and backend `runtimeConfig`; classify the selected database target without printing its URL. Run applicable task metadata/docs/diff checks and focused offline auth checks. Do not start the backend against shared-dev; report runtime validation as unverified.

## Acceptance Criteria

`AUTH_MODE` and `VITE_AUTH_MODE` equal `dev`; the pre-edit Neon `DATABASE_URL` and all other `.env` values are byte-identical; no tracked source/security guard or unrelated work changed; the agent performs no shared-dev writes. Actual browser/backend runtime remains unverified until safely exercised.

## Final Report Format

Use the standard `tasks/README.md#final-report` fields, distinguishing read-only configuration validation from unverified shared-dev runtime.

## Human revision — 2026-10-23

The user superseded the earlier local-PostgreSQL target: bypass Google login for now, enter the workspace directly, and keep the Neon shared-dev link. The original local-target execution evidence below remains historical and is not rewritten. The reconstructed Neon `.env` with SHA-256 `240B40B2B22A402FCC2E4793224EF8B186F52853D7DF95BF97F7F098528D6FEF` is the reviewed pre-edit baseline for this revision. Runtime/backend data effects remain unverified because the agent will not start shared-dev workers or run mutation-capable tests.

Read-only revision checks: the empty `AUTH_MODE` was set to `dev` and `VITE_AUTH_MODE=dev` was added to the ignored `.env`; the Neon URL line and all other content compared byte-identically with the reviewed pre-edit baseline. Final `.env` SHA-256: `68DCFEBD551E888E914397C2DD367BAE7F89E483FBAEB92528E25BDD193C5E3E`. Runtime config parsing, task metadata, docs and `git diff --check` passed. Focused frontend auth tests passed 33/33 and the backend dev-identity case passed 1/1. A separate broader offline backend auth invocation passed 5/16 and failed 11 JWT/JWKS cases with `unavailable`/503 results; it was run before this `.env` edit and is not claimed as a regression fix. No backend process or shared-dev DB operation was started. Keep status PARTIAL pending real runtime verification and the original remote-byte discrepancy.

The user then required personal Google authentication for every developer. The two local dev-mode changes were reversed byte-for-byte; `.env` again matches the private reconstructed Neon baseline SHA-256 `240B40B2B22A402FCC2E4793224EF8B186F52853D7DF95BF97F7F098528D6FEF`. The Neon URL remains present. That personal-Google requirement was subsequently superseded for this local demo request; the earlier dev-mode validation above is historical, not current runtime evidence.

## Human revision — 2026-10-23 local demo sign-in

The user now wants landing → sign-in → any login button → workspace on localhost. This explicitly reauthorizes `AUTH_MODE=dev` and `VITE_AUTH_MODE=dev` in the ignored local `.env`, with the existing Neon shared-dev `DATABASE_URL` and all other values unchanged. It does not claim Google/Apple/SSO/email authentication: all buttons share the fixed development identity. The agent must not launch mutation-capable backend workers or tests against shared-dev. Pre-edit `.env` SHA-256 `240B40B2B22A402FCC2E4793224EF8B186F52853D7DF95BF97F7F098528D6FEF`.

Latest local demo configuration evidence: `.env` has `AUTH_MODE=dev` and `VITE_AUTH_MODE=dev`; final SHA-256 `68DCFEBD551E888E914397C2DD367BAE7F89E483FBAEB92528E25BDD193C5E3E`. Read-only comparison against the reviewed private Neon backup confirms the `DATABASE_URL` value and every other line except those two explicit mode variables are identical; the URL still targets Neon. `runtimeConfig` parses dev mode and the fixed dev owner. Browser-only Vite/Chrome QA exercised landing → sign-in → workspace without starting Backend. Full frontend 288 PASS/8 prior TODO and governance 213/213; docs and task metadata PASS. This is a shared development identity, not personal Google sign-in. Backend startup and shared-dev data effects remain unverified, and the earlier original-byte discrepancy remains open; status stays PARTIAL.

## Active teamwork summary

Lead only. Initial ignored `.env` SHA-256 `BCF4BA592898F8676FDBB7E38C94252A9500A689603819F21859B90ED88EAF0D`; final SHA-256 `40EDB396FBA11B46E5A8EA68F5CA9A1DC96ABC2BCE7E121C4D3B50B364C77F18`. The narrow edit changed only `DATABASE_URL` (from Neon shared-dev to the existing backup's loopback URL), `AUTH_MODE` (empty to `dev`), and added `VITE_AUTH_MODE=dev`; no other lines were intentionally modified. Read-only Node/runtime parsing confirms both explicit modes and loopback target. Task metadata, docs, and `git diff --check` pass; docs reports 57 effective Markdown files and temporary authorized excess 25. A direct `npm run dev:server` now passes the auth parse and fails on `connect EACCES 127.0.0.1:5432`; the local PostgreSQL port is closed and Docker access is denied in this environment. No DB writes/workers ran.

The pre-edit `.env` copy was hash-verified immediately after writing to an OS-managed temporary path, but the tool's sandbox temporary directory changed on the next command and the copy was unavailable. The first Neon CLI lookup under escalation was rejected by auto-review as outside the then-current authorization; no workaround was attempted. After the user explicitly approved that exact read-only recovery, the linked CLI returned a usable pooled shared-dev URL. A reconstructed remote `.env` was saved privately at `C:\Users\TUAN NGOC\AppData\Local\Temp\recut-auth-dev-local-01\env.reconstructed-neon-shared-dev.backup` and independently verified across commands with SHA-256 `240B40B2B22A402FCC2E4793224EF8B186F52853D7DF95BF97F7F098528D6FEF`. Its hash does **not** match the captured original hash, including after safe URL-format checks, so byte-exact preservation of the original remote config is unproven. Leave this task PARTIAL until that discrepancy and local startup verification are resolved; do not claim the full preservation acceptance criterion passed.
