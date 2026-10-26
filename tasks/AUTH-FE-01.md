---
task_id: AUTH-FE-01
task_type: FE
owner: FE
feature: real-google-supabase-browser-auth
status: PARTIAL
allowed_paths:
  - tasks/AUTH-FE-01.md
  - src/features/auth/model/auth-port.ts
  - src/features/auth/model/return-path.ts
  - src/features/auth/index.ts
  - src/infrastructure/auth/supabase-auth.ts
  - src/infrastructure/http/transport.ts
  - src/api/client.ts
  - src/api/errors.ts
  - src/app/providers/AppProviders.tsx
  - src/app/router/AppRouter.tsx
  - src/pages/AuthPage.tsx
  - src/layout/Sidebar.tsx
  - vite.config.ts
  - tests/frontend/auth-adapter.test.ts
  - tests/frontend/auth-transport.test.ts
  - tests/frontend/auth-flow.test.tsx
  - tests/frontend/baseline-harness.tsx
  - docs/report/current-state.md
supporting_changes:
  - path: tests/frontend/app-routing.test.tsx
    necessity: Existing actual-router acceptance expected the simulated login page even with an authenticated explicit dev session.
    intent_preserved: Keep the route-surface assertion in unconfigured mode and separately assert redirect for an already authenticated dev session; preserve all Generation cases.
    validation: Run the complete app-routing file and full frontend suite after the auth integration.
  - path: tests/frontend/lifecycle.test.tsx
    necessity: Existing auth timer characterization asserts simulated navigation after Google click, which the approved real-session flow removes.
    intent_preserved: Assert Google initiation without an accepted session cannot navigate after page removal; leave other lifecycle cases intact.
    validation: Run the complete lifecycle file and full frontend suite after the auth integration.
  - path: tests/frontend/setup.ts
    necessity: Isolated pre-existing hook tests invoke the public client without the app harness and need an explicit local dev transport mode.
    intent_preserved: Set dev mode only in test setup before each case; dedicated real-auth tests override it and production remains fail-closed.
    validation: Run dedicated auth tests and the full frontend suite, including existing Product and Angle hook cases.
protected_paths:
  - server/**
  - database/**
  - contracts/**
  - .recut-data/**
  - scripts/check-boundaries.mjs
  - scripts/check-docs.mjs
  - tests/governance/**
  - src/AGENTS.md
  - tasks/_templates/**
  - tasks/evidence/**
  - .env
  - .env.*
contract_mutation: false
cross_layer_mutation: false
required_reading:
  - AGENTS.md
  - CLAUDE.md
  - tasks/README.md
  - docs/report/current-state.md
  - docs/architecture/app-architecture.md
  - docs/engineering/design-system.md
  - contracts/README.md
  - contracts/frozen/auth-contract-v2.json
  - .agents/skills/frontend/SKILL.md
  - .agents/skills/testing/SKILL.md
  - tasks/AUTH-GUARD-01.md
  - tasks/GOV-AUTH-GUARD-CLOSE-01.md
referenced_contracts:
  - contracts/frozen/auth-contract-v2.json
---

# AUTH-FE-01

## Objective

Replace simulated frontend login/logout with Google OAuth through the approved Supabase browser Auth adapter, send its access JWT to the existing backend, protect real app routes, and isolate identity-bound query state. Authorized by the user's explicit AUTH-FE-01 master implementation prompt on 2026-10-22. This task does not execute live shared-provider/DB E2E.

## Context

At baseline: branch `develop`, HEAD `c37d600dc5a13d58caf2848bb63be9f8952f9669`; Backend Auth v2 is frozen at `contracts/frozen/auth-contract-v2.json` and implemented in the existing Fastify server. Current FE login buttons/email and sidebar logout are simulated, `src/api/client.ts` reads a browser dev token, and Vite may inject a shared dev token. The existing `AuthClient` export is available from installed `@supabase/supabase-js` 2.58.0; the installed auth-js is 2.72.0. Current `scripts/check-boundaries.mjs` permits the named `AuthClient` value import and listed Auth type-only imports at exactly `src/infrastructure/auth/supabase-auth.ts`. No provider SDK import is approved elsewhere.

Initial dirty work to preserve byte-for-byte: `package.json`, `package-lock.json`, `scripts/check-boundaries.mjs`, `scripts/check-docs.mjs`, `tests/governance/architecture-boundaries.test.mjs`, `tests/governance/docs-layout.test.mjs`, the three deleted cleanup task records, and untracked `tasks/AUTH-GUARD-01.md`, `tasks/GOV-AUTH-GUARD-CLOSE-01.md`, `tasks/GOV-TASK-CLEANUP-01.md`. Original content hashes and deletion markers were captured before this task's edits. No dirty FE source path exists at baseline.

## Audit Before Change

Verify the current branch/status/HEAD, ownership and frozen Auth v2 contract, backend verifier/HTTP/error behavior, SDK constructor/API and browser storage, FE route/UI/client/proxy/query/store behavior, all relevant tests, and the dirty-file hash inventory. Record a task-local OS-temp scope baseline before implementation. Do not infer live issuer compatibility from mock tests.

## Scope

Auth-specific source and test paths in `allowed_paths`; current-state is a factual snapshot after validation. `vite.config.ts` is necessary neutral support to make dev-token proxy injection conditional on explicit development mode. This is not authority for new product semantics or other tooling changes. Current demo-local data remains a separate explicit demo; real project routes use Backend owned resources.

## Out of Scope

Backend/runtime verifier changes, new ReCut Auth endpoints, contract/generated changes, database/migrations, other providers, production credential changes, shared DB/provider E2E, unrelated FE redesign, AI/Generation behavior changes, destructive Git operations, and checker rewrites.

## Allowed Paths

Only the exact frontmatter paths. Supporting root Vite config and current-state update are recorded in Scope; no secrets or environment files are edited. Agent A owns `src/infrastructure/auth/supabase-auth.ts`, `src/features/auth/model/return-path.ts`; Agent B owns `src/infrastructure/http/transport.ts`, `src/api/client.ts`; Agent C owns only new auth tests. The Lead owns all remaining paths, integration, scope and final report. Agents must not edit each other's paths.

## Protected Paths

All frontmatter protected paths and all original dirty paths. The frozen contract and accepted migration history remain read-only. Unrelated frontend features and historical tasks are outside scope.

## Implementation Requirements

Freeze the internal Auth Port below before parallel implementation. Use Supabase Auth PKCE/session persistence with browser-safe publishable/anon key only; no privileged client, direct DB/storage access, raw token logging, open redirect or fake success. Provider session is not Backend authorization proof. Use a safe existing non-mutating backend resource only when one exists; never create business data to probe identity. A 401 may trigger at most one safe GET retry after provider refresh; mutations are never blindly replayed. Preserve 404 ownership opacity, 409 collision and 503 temporary unavailability. Real-auth proxy mode must never inherit a shared dev identity. Identity switch/logout cancels and detaches old QueryClient and resets identity-bound presentation; late old work must not reach the new UI. Preserve demo and Generation readiness semantics.

### Frozen internal Auth Port (lead decision, 2026-10-22)

`src/features/auth/model/auth-port.ts` is the provider-neutral API. The adapter is the only owner of Supabase client/session, token refresh, callback handling and provider sign-out. Snapshot exposes a stable subject and expiry, never the JWT; token is retrieved on demand. Subscription events describe provider state only. App provider owns `INITIALIZING | AUTHENTICATED | ANONYMOUS | UNAVAILABLE`, a separate Backend acceptance state, and the identity epoch/QueryClient lifetime. HTTP client owns Bearer attachment and reports backend rejection/outage; it does not become a competing session store.

```ts
export type AuthEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED';
export interface AuthSessionSnapshot { subject: string; expiresAt: number | null }
export interface AuthPort {
  signInWithGoogle(returnPath?: string): Promise<void>;
  getSession(): Promise<AuthSessionSnapshot | null>;
  getAccessToken(): Promise<string | null>;
  refreshSession(): Promise<AuthSessionSnapshot | null>;
  subscribe(listener: (event: AuthEvent, snapshot: AuthSessionSnapshot | null) => void): () => void;
  signOut(): Promise<void>;
}
```

`getBrowserAuthPort()` provides one lazily constructed browser adapter. Missing/invalid browser-safe configuration is an explicit unavailable state; it never silently enters real auth with a dev identity. Return paths are same-origin `/app` paths only. No agent may create a parallel auth store or bypass this port.

## Stop Conditions

HARD_STOP if Backend Auth v2 must change, installed SDK cannot satisfy the approved import/constructor path, a protected file is necessary, a live token violates the 900-second frozen lifetime, secrets/shared data would be exposed or mutated, or unrelated dirty work cannot be preserved. Complete independent safe work, then report exact blocker.

## Validation Commands

Discover package scripts and run applicable `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run test:frontend`, `npm.cmd run test:governance`, `node scripts/check-boundaries.mjs`, `node scripts/contracts.mjs validate`, `node scripts/contracts.mjs check`, `node scripts/check-docs.mjs`, task metadata/baseline scope checks, `git diff --check`, and targeted auth/Generation tests. No real provider/shared DB E2E without isolated authorization.

## Acceptance Criteria

The user's AC-01 through AC-16 apply verbatim: real Google/Supabase auth, adapter-only SDK imports, Supabase access JWT transport, no real-mode dev fallback, honest bootstrap/backend acceptance, private-route protection, provider recovery/logout, cross-user cache isolation, safe 401/404/409/503 behavior, no BE/DB/contract mutation, Generation regression, passing applicable checks, explicit live-stack verification limit, dirty-work integrity, and independent security review with no unresolved critical/high findings.

## Final Report Format

Report the requested executive summary, baseline/contract evidence, Agent A/B/C/Lead matrix, implemented flow and Auth Port, every task-local changed path, security and regression review, commands/exits/warnings, VERIFIED/INFERRED/TODO VERIFY distinctions, blockers/follow-ups, and all final AUTH_FE_01_STATUS through NEXT_TASK fields from the human prompt. State whether current-state was updated. Do not start AUTH-INTEGRATION-01.

## Human revision — 2026-10-23 local entry

The user requires each developer who opens localhost to authenticate with their own Google account before entering the workspace, while retaining Neon for application data. In explicit local Supabase mode, `/` should enter the protected `/app/projects` route: an anonymous browser reaches Google sign-in, while a restored personal session reaches the workspace. Preserve the public landing route outside this local Supabase case and retain fail-closed behavior when the provider is unconfigured. This authorizes only the existing FE router/test paths; live Supabase project setup and two-user shared-dev proof remain separate, unverified integration work. Pre-edit SHA-256: `src/app/router/AppRouter.tsx` C287EBDF1D354F818376D1BAA568D32FB9B345E475E56F666AFB73866B3CEAB1; `tests/frontend/app-routing.test.tsx` 3F0813BAFBC373848C2A10A30BB0AB2DB94EC17EDDF0A469E3C6AE22410D8A3E.

The focused local-entry test failed before the route edit and passed afterward. Final offline evidence: app-routing/auth-focused 79 PASS/2 existing TODO, full frontend 285 PASS/8 existing TODO, backend auth/config 16/16 PASS with local loopback JWKS enabled, governance 213/213 PASS with OS-temporary Git fixtures enabled, typecheck/build/boundaries/contracts validate/check/docs/task metadata/diff PASS. Lint exited 0 with 11 existing warnings. Earlier sandboxed JWT/JWKS and Git-fixture failures were environmental; no assertions or guards were changed to obtain PASS. No live Google callback, shared Neon identity proof or provider configuration was performed. Status remains PARTIAL.

## Human revision — 2026-10-23 local demo sign-in

The user now requires the existing landing page first, then the sign-in page, where any login button opens the workspace in local development. This supersedes the earlier local Supabase-root redirect only. Limit simulated navigation to `import.meta.env.DEV` with explicit `VITE_AUTH_MODE=dev`, clearly label the shared dev identity in the UI, and preserve real Supabase Google OAuth and disabled unsupported providers in Supabase mode. Change only the already allowed Auth page/router, affected FE tests and current-state; this FE task cannot edit `.env`. Pre-edit SHA-256: `src/pages/AuthPage.tsx` 5E451220548677B78B3ECE13A62C3B7CF05AED0E7E57F557A509336A8EC81512; `src/app/router/AppRouter.tsx` 5EA01000EEE486ADD28F16E557B66B67AB720051D1DBE89354A804839466F78C; `tests/frontend/app-routing.test.tsx` E83A72D0884C1F1BBB610C2160EEE537E889C60286FF17F62DB941E3D7DFFBC3.

## Active teamwork summary

Lead orchestrator owns this record. The frozen Auth Port was implemented without changing Backend, database or public contracts. Agent A delivered the browser Supabase AuthClient adapter, Google PKCE/session recovery and safe return path; Agent B delivered access-JWT transport, one GET-only 401 refresh/retry and identity-change cancellation; Agent C delivered 33 deterministic auth tests and an independent review with no unresolved critical/high finding. Lead integrated route/login/logout, separate provider/Backend state and identity-scoped Query cache. Relevant legacy router/lifecycle expectations were revised to test the approved real-session behavior, and isolated hook tests now select explicit dev transport in test setup.

Offline evidence on 2026-10-23: frontend 284 PASS/8 prior TODO across 20 files; focused auth 33/33, router 45 PASS/2 TODO and lifecycle 10 PASS/5 TODO; governance 213/213; typecheck, production build, boundary checker, contracts validate/check, docs, task metadata and diff check PASS. Lint exits 0 with 11 warnings, including one new Fast Refresh export warning. Local Chrome inspection at 375px light and 1440px dark found no horizontal overflow; the unconfigured real route showed an unavailable alert and demo remained accessible. Existing dirty paths/deletions retain their original SHA-256 or deletion state.

Latest local demo sign-in revision: `/` again renders the landing page. In explicit local Vite dev mode, `/auth` stays visible and Google, Apple, SSO and email buttons each navigate to a safe workspace return path with the existing fixed dev identity. Supabase mode retains real Google OAuth and disabled unsupported providers. Focused routing RED before implementation and GREEN 5/5 afterward; final app-routing 49 PASS/2 prior TODO, full frontend 288 PASS/8 prior TODO, governance 213/213, typecheck/build/boundaries/contracts validate/check/docs/task metadata PASS. Lint exits 0 with 11 warnings. Local Chrome followed landing → sign-in → workspace at 375px and 1440px without horizontal overflow; the shared-identity notice rendered at both sizes. No Backend or Neon operation was run. Live Google/Backend integration and exact DONE recognition remain unverified, so status stays PARTIAL.

The original AUTH-FE-01 immutable baseline passed for its FE delta before the separately approved Vite edit. GOV-AUTH-VITE-PROXY-01 then passed its own immutable baseline with exactly `vite.config.ts` changed. A final combined checkout necessarily fails each single-task scope comparison on the other task's paths; this is disclosed rather than widening either checker or hiding the delta. Browser/provider tests are mocked. Live Google callback, issuer/JWKS compatibility, the frozen 900-second token lifetime and two-user Backend ownership proof remain TODO VERIFY in isolated AUTH-INTEGRATION-01. The provider-authenticated/Backend-UNVERIFIED UI state is provisional until a suitable authenticated resource request completes; no global safe `/me` operation exists. Exact DONE lifecycle recognition for the new task ID is not authorized, so this record remains PARTIAL.
