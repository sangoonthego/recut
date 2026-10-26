---
task_id: GOV-AUTH-VITE-PROXY-01
task_type: GOVERNANCE_POLICY
owner: GOV
feature: explicit-dev-token-proxy-mode
status: PARTIAL
allowed_paths:
  - tasks/GOV-AUTH-VITE-PROXY-01.md
  - vite.config.ts
protected_paths:
  - src/**
  - server/**
  - database/**
  - contracts/**
  - ai/**
  - scripts/**
  - tests/**
  - docs/**
  - .recut-data/**
  - .env
  - .env.*
  - package.json
  - package-lock.json
  - AGENTS.md
  - CLAUDE.md
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - tasks/AUTH-FE-01.md
  - docs/architecture/app-architecture.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
---

# GOV-AUTH-VITE-PROXY-01

## Objective

Gate Vite's existing server-side development-token injection on explicit `VITE_AUTH_MODE=dev`, so Supabase browser mode cannot silently acquire a shared development identity. Human authority: 2026-10-22 user approval in response to the exact AUTH-FE-01 TOOLING ownership blocker. This is a separate narrow governance/tooling task; no checker semantics change.

## Context

Baseline HEAD `c37d600dc5a13d58caf2848bb63be9f8952f9669` on `develop`. `vite.config.ts` injects `RECUT_DEV_TOKEN` into proxied requests lacking Authorization. AUTH-FE-01 uses explicit `VITE_AUTH_MODE=supabase` and provider JWTs. Its FE task scope checker correctly rejected a Vite config edit because that path is TOOLING-owned; the attempted edit was fully reverted and AUTH-FE-01 baseline scope returned PASS before this task's approval. All original dirty work and in-progress AUTH-FE paths are preserved as this task's reviewed baseline.

## Audit Before Change

Read task/ownership and Auth v2 rules, current Vite config and tests, confirm prior byte state and Git status. Capture an OS-temp immutable scope snapshot before editing. Verify explicit dev and Supabase proxy behavior using deterministic tests without provider/DB calls.

## Scope

Only add explicit mode gating to `createApiProxyOptions` and both Vite proxy consumers in `vite.config.ts`; preserve target, error mapping, headers and dev-mode behavior. This exact TOOLING path and task evidence file are the complete mutation scope.

## Out of Scope

Frontend runtime features, Backend Auth, contracts, DB, migrations, secrets/env files, checker rules, package changes, external OAuth configuration and unrelated work.

## Allowed Paths

Exactly `vite.config.ts` and this task record.

## Protected Paths

All frontmatter protected paths, all unrelated and originally dirty paths. No task/test/checker changes under this authority.

## Implementation Requirements

Use `VITE_AUTH_MODE=dev` as the sole condition for injecting the already configured `RECUT_DEV_TOKEN`; a missing or Supabase mode never injects. Existing explicit dev behavior remains. Do not log the token or alter error responses. AUTH-FE-01 retains ownership of its FE source/tests; evaluate each task against its own immutable baseline and disclose the cross-task delta rather than hiding it.

## Stop Conditions

Stop if proxy gating requires changing Backend Auth, checker semantics, protected tests/contracts, secret values or unrelated dirty work.

## Validation Commands

`node scripts/check-task-scope.mjs --task GOV-AUTH-VITE-PROXY-01 --validate`; original-baseline scope comparison; `npm.cmd run typecheck`; `npm.cmd run test:frontend`; `npm.cmd run test:governance`; `node scripts/check-boundaries.mjs`; `node scripts/contracts.mjs validate`; `node scripts/contracts.mjs check`; `node scripts/check-docs.mjs`; `git diff --check`; inspect resulting proxy behavior and dirty hashes.

## Acceptance Criteria

Real/Supabase mode never adds a shared dev Bearer; explicit dev mode injects only when Authorization is absent; other proxy behavior and all protected paths unchanged; applicable validation passes; original work retained.

## Final Report Format

Report approval source, exact diff and path scope, initial/final dirty inventory, mode matrix and tests, actual commands/exits, remaining limitations, current-state update YES/NO, and honest task status. New DONE recognition is a separate lifecycle review and is not silently granted.

## Active teamwork summary

Lead orchestrator only. A pre-edit immutable OS-temp baseline was captured at `scope/GOV-AUTH-VITE-PROXY-01/20261022-before-change.json`. The only tooling diff adds an `authMode` argument and passes `VITE_AUTH_MODE` from both Vite server/preview consumers; proxy injection now requires exact `dev` and a missing Authorization header. Immediately after this edit the governance task baseline passed with one changed path, `vite.config.ts`; the dedicated mode test changed from RED to PASS 7/7. Full frontend 284 PASS/8 prior TODO, governance 213/213, typecheck/build/boundaries/contracts validate/check/docs/task metadata/diff PASS. Lint exit 0 with 11 warnings. Later AUTH-FE-01 test/documentation work adds cross-task paths to the combined checkout, so a final GOV-only baseline comparison fails on those other paths; neither task's authority was expanded. No Backend, contract, database, secret, checker or unrelated dirty file was changed by this task. A new exact DONE lifecycle review is not authorized, so this record remains PARTIAL.
