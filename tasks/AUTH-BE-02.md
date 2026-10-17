---
task_id: AUTH-BE-02
task_type: BE
owner: BE
feature: Backend Auth V1 Remediation and Negative-Path Hardening
status: DONE
allowed_paths:
  - tasks/AUTH-BE-02.md
  - server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts
  - server/src/main.ts
  - server/src/fastify-app.ts
  - server/src/shared/persistence/postgresFoundationRepository.ts
  - tests/auth.test.ts
  - tests/auth-config.test.ts
  - tests/database/auth.test.ts
protected_paths:
  - contracts/frozen/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - src/**
  - ai/**
  - database/schema/**
  - database/migrations/**
  - .agents/teamwork/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes:
  - path: docs/report/current-state.md
    necessity: Update living snapshot with empirical verification results after material backend auth remediation.
    intent_preserved: Living report update only; no contract or product intent change.
    validation: Rerun affected test suites and task scope check before updating current-state.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - server/README.md
  - docs/quality/qa-strategy.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/frozen/auth-contract-v1.json
  - contracts/frozen/control-script-v1.json
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

# AUTH-BE-02: Backend Auth V1 Remediation and Negative-Path Hardening

## Objective

Remediate and harden Backend Authentication (A0) runtime against the 14 test contract scenarios (`AUTH-BE-02-TC-001..014`):
1. Enforce required `exp` claim and reject tokens missing `exp` (TC-001).
2. Enforce strict configuration parsing where `AUTH_MODE` only accepts explicit `'dev'` or `'supabase'` (no silent fallback to dev), `SUPABASE_JWT_ISSUER` and `SUPABASE_JWT_AUDIENCE` are required in supabase mode, and `AUTH_CLOCK_TOLERANCE_SECONDS` must be a finite integer >= 0, failing before DB connection or HTTP listen (TC-004, TC-005).
3. Enforce bounded JWKS cooldown so repeated unknown `kid` tokens do not trigger unbounded remote JWKS fetches (TC-007).
4. Isolate dev seed execution to development mode only; never seed dev identity in supabase mode (TC-013).
5. Combine HTTP and PostgreSQL assertions for unique email collision (409 IDENTITY_COLLISION), committed disabled account rejection (401 UNAUTHORIZED), and concurrent first requests for the same subject without duplicate rows (TC-009, TC-010, TC-011).
6. Implement and verify the 5 hardened test contract scenarios per frozen C2 agreement:
   - TC-002: 1-second precision boundary assertions around exp with clock tolerance (5s), Policy A logout window, and invalid replacement isolation.
   - TC-003: Frozen Auth v2 contract: required claims `['exp', 'iat']`, future iat rejection, maximum token lifetime `900s`, exp > iat, and non-numeric timestamp rejection.
   - TC-006: Header injection defense (`jku`, `x5u` pointing to mock attacker server, verified 0 outbound requests) in addition to user_metadata privilege escalation prevention.
   - TC-008: Strict classification between healthy JWKS unknown kid (401 UNAUTHORIZED, retryable: false) vs cold JWKS outage (503 SERVICE_UNAVAILABLE, retryable: true), key rotation via Fastify HTTP injection (201 CREATED), and cooldown fetch bounding.
   - TC-012: Uniform envelope `{ code, message, details: {}, requestId, retryable }` across 401, 409, 503, 500, matching X-Request-Id, zero leakage of secrets, victim email, SQL, or stack traces in response body and captured logs.
   - Zero PostgreSQL writes verified for all rejected calls (TC-002, TC-003, TC-006, TC-008).
   - TC-014: Cross-owner tenant isolation returning 404 NOT_FOUND.

## Context

Authoritative user request for `AUTH-BE-02` authorizes backend remediation based on:
- Predecessor and successor contracts: `contracts/frozen/control-script-v1.json` and `contracts/frozen/auth-contract-v1.json`.
- Remediation Test Contract: `docs/quality/auth-remediation-test-contract.md` lines 77-106.
- Remediation Plan: `docs/implementation/auth-remediation-plan.md`.
- Backend Auth Plan: `docs/implementation/auth-be-plan.md`.
- Historical implementation `AUTH-BE-01` verified 13 baseline cases, but independent audit identified missing negative guards: missing `exp` was accepted, unknown `kid` caused repetitive JWKS fetches due to `cooldownDuration: 0`, missing/invalid `AUTH_MODE` defaulted to dev, and DB cases only asserted repository level rather than HTTP + DB combined.
- Contract C2 Freeze: AUTH-CONTRACT-REPAIR-04 activated Auth v2 with maximum token lifetime `900s`, required claims `['exp', 'iat']`, exact `5s` expiry tolerance, HTTPS same-origin JWKS and `503 SERVICE_UNAVAILABLE`.

## Audit Before Change

1. `server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts`:
   - Calls `jose.jwtVerify` with algorithms and claims, but lacks `requiredClaims: ['exp']`. Tokens without `exp` pass verification.
   - Configures `createRemoteJWKSet` with `cooldownDuration: 0`, causing repeated network fetches on unknown `kid`.
2. `server/src/main.ts`:
   - `const authMode = (process.env.AUTH_MODE ?? 'dev') as 'dev' | 'supabase';` defaults invalid or absent `AUTH_MODE` to `'dev'`.
   - `audience` defaults to `'authenticated'` instead of requiring explicit configuration per `auth-contract-v1.json`.
   - `clockTolerance` does not validate finite integer >= 0.
   - Seeding `localOwnerId` in `users` table runs unconditionally regardless of `authMode`.
3. `server/src/fastify-app.ts`:
   - Handles Bearer extraction, verifier dispatch, user repository lookup/provisioning, and error formatting.
4. `server/src/shared/persistence/postgresFoundationRepository.ts`:
   - `findOrProvisionUser` implements `ON CONFLICT (id) DO NOTHING` and checks `users_email_unique` to throw `409 IDENTITY_COLLISION`.
5. Tests:
   - `tests/auth.test.ts` covers unit/HTTP cases.
   - `tests/database/auth.test.ts` covers Testcontainers PostgreSQL cases.
   - `tests/auth-config.test.ts` covers strict configuration and startup isolation.

## Scope

- Hardening `server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts`:
  - Require `exp` and `iat` claims explicitly (`requiredClaims: ['exp', 'iat']`).
  - Reject future `iat` (`iat > now + tolerance`).
  - Enforce a maximum `900s` token lifetime (`exp - iat <= 900`) and `exp > iat`.
  - Set appropriate `cooldownDuration` (30,000 ms) in `createRemoteJWKSet` to bound key fetches on unknown `kid`.
  - Exclude `JWKSNoMatchingKey` from unavailable errors (returning invalid/401 for unknown kid).
- Hardening `server/src/main.ts`:
  - Extract/implement explicit configuration validation function.
  - Fail fast with actionable error before database connection/listen if `AUTH_MODE` is unset, empty, or not `'dev'` or `'supabase'`.
  - In `supabase` mode, require `SUPABASE_JWT_ISSUER` and `SUPABASE_JWT_AUDIENCE` non-empty strings.
  - Validate `AUTH_CLOCK_TOLERANCE_SECONDS` is a finite non-negative integer.
  - Only execute dev user seed (`createUser(localOwnerId)`) when `authMode === 'dev'`.
- Authoring `tests/auth-config.test.ts`:
  - Unit/startup tests for invalid/missing `AUTH_MODE`, missing issuer/audience, invalid tolerance, and mode isolation (TC-004, TC-005).
- Expanding `tests/auth.test.ts`:
  - Require `exp` claim enforcement (TC-001).
  - Controlled boundary timestamps, Policy A logout window (TC-002).
  - Required `iat`, future `iat`, token lifetime <= 900s, `exp > iat`, string timestamp rejection (TC-003).
  - Header injection (`jku`, `x5u`) defense with 0 attacker requests (TC-006).
  - Unknown `kid` fetch rate bounding under cooldown (TC-007).
  - Healthy JWKS unknown kid (401) vs outage (503), key rotation via HTTP injection (201) (TC-008).
  - Verify error envelope and log redaction across 401, 409, 503, 500 (TC-012).
  - Tenant isolation 404 (TC-014).
- Updating `tests/database/auth.test.ts`:
  - Fastify HTTP response and PostgreSQL state together for collision (TC-009), disabled user (TC-010), and concurrent provisioning (TC-011).
  - Dev seed isolation in Supabase mode (TC-013).
  - 0-write verification on PostgreSQL for rejected calls (TC-002, TC-003, TC-006, TC-008).
  - Note container runtime availability: if Docker is unavailable, Testcontainers tests report UNAVAILABLE per QA policy.

## Out of Scope

- Modifying `src/**` (frontend UI/client).
- Modifying `ai/**` (AI providers/capabilities).
- Modifying frozen contracts or OpenAPI specs (`contracts/frozen/**`, `contracts/openapi/**`, `contracts/schemas/**`).
- Modifying database migrations or schema (`database/schema/**`, `database/migrations/**`).
- Implementing live Google OAuth provider integration (reserved for FE / INTEGRATION).

## Allowed Paths

- `tasks/AUTH-BE-02.md`
- `server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts`
- `server/src/main.ts`
- `server/src/fastify-app.ts`
- `server/src/shared/persistence/postgresFoundationRepository.ts`
- `tests/auth.test.ts`
- `tests/auth-config.test.ts`
- `tests/database/auth.test.ts`

## Protected Paths

- `contracts/frozen/**`
- `contracts/openapi/**`
- `contracts/schemas/**`
- `contracts/generated/**`
- `src/**`
- `ai/**`
- `database/schema/**`
- `database/migrations/**`
- `.agents/teamwork/**`

## Test Contract

| Case ID | Given | When | Then: HTTP / Domain Result | DB Effects / Test Level | Evidence Status |
|---|---|---|---|---|---|
| AUTH-BE-02-TC-001 | Trusted-key JWT has valid iss/aud/UUID sub but no exp | Verify and call protected Fastify route | Missing-exp token returns 401 UNAUTHORIZED with empty details `{}` | No user provisioned, no business use case called. Verifier + HTTP injection | PASS (`tests/auth.test.ts`) |
| AUTH-BE-02-TC-002 | Tokens before/at/after exp with 5s clock tolerance, including pre-logout token copy | Verify at controlled clock times including `exp + 4.999s` and `exp + 5.000s` | 201 before the cutoff; 401 at and after `exp + 5s`; replacement token does not revoke the prior valid token | 0 writes in PostgreSQL users and projects for rejected calls. Verifier + HTTP injection + DB | PASS (`tests/auth.test.ts`, `tests/database/auth.test.ts`) |
| AUTH-BE-02-TC-003 | Signed token has missing iat, future iat, exp - iat > 900s, exp <= iat, or string timestamps | Verify and call Fastify route | Rejection with 401 UNAUTHORIZED, details `{}`; control token with 900s lifetime returns 201 | 0 writes in PostgreSQL users and projects for rejected calls. Unit + HTTP injection + DB | PASS (`tests/auth.test.ts`, `tests/database/auth.test.ts`) |
| AUTH-BE-02-TC-004 | AUTH_MODE unset, empty, misspelled ('Supabase', 'development') while dev token exists | Initialize backend configuration | Throws configuration error before DB connection or HTTP listen; explicit dev and supabase select only their own verifier | Zero DB connection, zero side-effects. Unit / Config test | PASS (`tests/auth-config.test.ts`) |
| AUTH-BE-02-TC-005 | Supabase mode with absent issuer/audience, invalid or untrusted JWKS URI, or tolerance outside 0..5 | Build backend configuration | Throws before DB connection or listen; `NODE_ENV=test` alone cannot enable HTTP, only an explicit test-only option can | Zero DB connection. Unit / Config test | PASS, including 2026-10-16 RED→GREEN (`tests/auth-config.test.ts`) |
| AUTH-BE-02-TC-006 | Token header contains attacker URL (`jku`, `x5u`); verifier has fixed trusted endpoint; user_metadata privilege escalation | Verify and call Fastify route | Attacker server receives strictly 0 requests; wrong/attacker key returns 401; user_metadata ignored (owner derived only from sub) | 0 writes in PostgreSQL users and projects for rejected calls. Verifier + Local attacker HTTP stub + DB | PASS (`tests/auth.test.ts`, `tests/database/auth.test.ts`) |
| AUTH-BE-02-TC-007 | Warm cache, 5 distinct unknown-kid tokens within cooldown window | Verify each and call Fastify | Every token returns 401; remote JWKS fetch count bounded (does not fetch 5 times) | Zero service/provision calls. Local stub with request counter | PASS (`tests/auth.test.ts`) |
| AUTH-BE-02-TC-008 | Healthy JWKS unknown kid; cold JWKS outage (500); cache warm and key-2 added after rotation | Verify and call Fastify route | Healthy unknown kid returns 401 UNAUTHORIZED (retryable: false); outage returns 503 SERVICE_UNAVAILABLE (retryable: true); rotated key-2 succeeds 201 CREATED; bounded fetches | 0 writes on rejection. Verifier + Fastify HTTP injection + DB | PASS (`tests/auth.test.ts`, `tests/database/auth.test.ts`) |
| AUTH-BE-02-TC-009 | User A exists with email E; user B has different verified sub but same email E | B calls real protected Fastify route with owned PostgreSQL | 409 IDENTITY_COLLISION with generic safe error, no email/ID of User A leaked | User A untouched (snapshot verified); User B not created; zero business rows. HTTP + DB | PASS on owned PostgreSQL, 2026-10-16 |
| AUTH-BE-02-TC-010 | Active user has valid JWT; user status updated to 'disabled' in DB between requests | Fastify call before and after update | First call 200/201; subsequent call 401 UNAUTHORIZED with safe message | Zero business write after disable, user project count remains 1. HTTP + DB | PASS on owned PostgreSQL, 2026-10-16 |
| AUTH-BE-02-TC-011 | Fastify provisioning request blocked by concurrent actor lock contention | Hold barrier on users tuple; issue Fastify provisioning requests concurrently | Fastify request observed blocked via pg_blocking_pids; unblocks cleanly on barrier commit; both 201 | Exactly one row in users table, zero duplicates, correct owner. Fastify HTTP + Observed PG lock barrier | PASS on owned PostgreSQL, 2026-10-16 |
| AUTH-BE-02-TC-012 | 401, 409, 503, 500 error scenarios | Call Fastify routes with captured logger | Structured error envelope `{ code, message, details: {}, requestId, retryable }`; `requestId` matches `X-Request-Id`; zero leakage of bearer token, victim email, SQL, or stack traces in response or logs | Redaction and envelope verified across 4 error codes. HTTP + Logger test | PASS (`tests/auth.test.ts`) |
| AUTH-BE-02-TC-013 | Supabase mode configured with fresh DB; RECUT_DEV_TOKEN also present | Run production composition (composeApp) with isolated env | Dev token rejected with 401 and details `{}`; dev user row (localOwnerId) is NOT seeded | Dev seed isolated to dev mode only; zero project rows. Production composition + DB | PASS on owned PostgreSQL, 2026-10-16 |
| AUTH-BE-02-TC-014 | Existing Job/Project regression fixtures (Owner A/B tenant isolation) | Run regression suites | Cross-owner access returns 404 NOT_FOUND, never 403; existing P0 capabilities preserved | Regression suites PASS | PASS (`tests/auth.test.ts`) |

## Implementation Requirements

1. Do NOT modify contracts or OpenAPI specs (`contracts/**`).
2. Do NOT invent new database tables or migrations.
3. In `supabaseJwtVerifier.ts`, configure `jose.createRemoteJWKSet` with a positive cooldown (e.g., 30s) and require `exp` claim in `jose.jwtVerify`.
4. In `main.ts`, strictly validate `AUTH_MODE` to only allow `'dev'` or `'supabase'`; validate `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, and `AUTH_CLOCK_TOLERANCE_SECONDS`; isolate dev seed to `authMode === 'dev'`.
5. In `fastify-app.ts`, maintain safe error handling, redaction, and correct HTTP status codes (401, 404, 409, 503).
6. In `postgresFoundationRepository.ts`, maintain atomic `findOrProvisionUser` with unique email constraint classification to 409.

## Stop Conditions

- HARD_STOP if contract mutation is required (OpenAPI or frozen manifests).
- HARD_STOP if database migration or schema modification is required.
- HARD_STOP if cross-layer product changes (FE UI or AI provider) are required.

## Validation Commands

```bash
node --import tsx --test tests/auth.test.ts tests/auth-config.test.ts
node --import tsx --test --test-concurrency=1 tests/database/auth.test.ts
npm.cmd run task:check -- --task AUTH-BE-02 --validate
npm.cmd run contracts:validate
npm.cmd run contracts:check
npm.cmd run test:governance
npm.cmd run test
npm.cmd run boundaries:check
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run docs:check
npm.cmd run build
git diff --check
```

## Acceptance Criteria

1. `AUTH-BE-02-TC-001` (missing `exp`) produces RED before implementation, GREEN after.
2. `AUTH-BE-02-TC-004` (invalid `AUTH_MODE`) produces RED before implementation, GREEN after.
3. `AUTH-BE-02-TC-007` (unknown `kid` cooldown) produces RED before implementation, GREEN after.
4. `tests/auth.test.ts` and `tests/auth-config.test.ts` pass all unit and HTTP assertions.
5. In `tests/database/auth.test.ts`, tests are designed to assert HTTP + PostgreSQL effects; if container runtime is unavailable, report status as UNAVAILABLE honestly.
6. Scope check against pre-change baseline passes with zero allowed or protected path violations.
7. Verification results honestly distinguish BE DONE / PARTIAL and document any environmental/external dependencies.

## Final Report Format

Standard task report per `tasks/README.md#final-report`:
TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS, PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS, FOLLOW-UP TASKS, CURRENT-STATE UPDATED.

## Final Report

> Historical verification snapshot before branch packaging; the current closure follows below.

- **TASK**: AUTH-BE-02
- **TYPE**: BE
- **STATUS**: PARTIAL (Backend runtime and PostgreSQL verified; repo-wide GOV documentation gate remains red)
- **SUMMARY**: Implemented the frozen Auth v2 backend policy: HTTPS same-origin JWKS, 900s token lifetime, exact 5s expiry cutoff and 30s warm-resolver cooldown. The 2026-10-16 review follow-up removed the implicit `NODE_ENV=test` HTTP bypass (config test RED before fix, GREEN after) and narrowed the Auth DB setup catch to missing container runtime only; migration/setup errors now fail. Focused Auth/config 16/16, full Node 74/74, owned Auth PostgreSQL 5/5 and full DB 38/38 PASS. The task remains PARTIAL because `docs:check` fails on unrelated GOV-owned teamwork copies.
- **FILES CHANGED**:
  - `server/src/main.ts`
  - `server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts`
  - `tests/auth.test.ts`
  - `tests/auth-config.test.ts`
  - `tests/database/auth.test.ts`
  - `tasks/AUTH-BE-02.md`
  - `docs/report/current-state.md` (declared supporting change)
- **ALLOWED PATH VIOLATIONS**: None.
- **PROTECTED PATH MODIFICATIONS**: None. Contracts, database migrations/schema, src, and ai untouched.
- **CONTRACT MODIFICATIONS**: None.
- **OUT-OF-SCOPE CHANGES**: None.
- **VALIDATION**:
  - `node --import tsx --test --test-name-pattern='Group B1' tests/auth-config.test.ts`: expected RED before parser fix, then PASS (1/1).
  - `node --import tsx --test --test-concurrency=1 tests/database/auth.test.ts`: PASS (5/5, 0 skipped) on an owned Testcontainers PostgreSQL database.
  - `npm.cmd run db:test`: PASS (38/38, 0 skipped) on owned Testcontainers databases.
  - `npm.cmd run test`: PASS (74/74 tests, 9 suites).
  - `npm.cmd run contracts:check`: PASS (exit 0).
  - `npm.cmd run contracts:validate`: PASS (exit 0).
  - `npm.cmd run test:governance -- --test-concurrency=1`: PASS (115/115, 0 skipped) with TEMP/TMP inside the workspace; the default sandbox Temp path first caused fixture Git permission errors.
  - `npm.cmd run boundaries:check`: PASS (exit 0)
  - `npm.cmd run typecheck`: PASS (exit 0)
  - `npm.cmd run db:check`: PASS (exit 0).
  - `npm.cmd run lint`: PASS (0 errors, 10 existing FE Fast Refresh warnings).
  - `npm.cmd run build`: PASS (2643 modules; existing large-chunk and stale caniuse-lite warnings).
  - `npm.cmd run docs:check`: FAIL (30 broken links in GOV-owned `.agents/teamwork` copies, not edited by this BE task).
  - `npm.cmd run task:check -- --task AUTH-BE-02 --baseline .agent-runs/AUTH-BE-02/review-fix-20261016-baseline.json`: PASS (local path/content comparison for this follow-up).
  - `git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check`: PASS (exit 0; newline-conversion warnings only).
- **BLOCKERS**: Repo-wide `docs:check` fails on GOV-owned copied Markdown. No Auth DB runtime blocker remains in this local verification.
- **FOLLOW-UP TASKS**: Separate GOV Markdown cleanup/link decision; Google sign-in integration remains outside BE task acceptance.
- **CURRENT-STATE UPDATED**: YES.



## Closure Report — 2026-10-16

- TASK: AUTH-BE-02; TYPE: BE; STATUS: DONE for the backend scope.
- AUTHORIZATION: The user accepted completed BE Auth and requested stash, a correctly named feature branch, and separate code/document commits. No FE/AI integration or new security decision is added.
- SUMMARY: The original runtime/HTTP/PostgreSQL proof is retained. Fresh verification of the exact staged code passed Node 74/74, owned DB 38/38 (Auth 5/5), governance 115/115, contracts validate/check, typecheck and boundaries. All reported suites have zero skips.
- DOCUMENTATION DEPENDENCY: The feature branch excludes untracked local agent-run copies and unrelated skill installs; they are preserved in a separate stash, alongside the complete transfer stash. No CONTRACT/GOV copy is edited to obtain a green gate. The ignored historical audit was embedded in its existing task so the reference remains valid after a fresh clone. Actual docs:check and staged whitespace gates PASS.
- FILES CHANGED (closure-local): tasks/AUTH-BE-02.md; related Auth handoff/routing and current-state fields under AUTH-GIT-SPLIT-01. Runtime/assertion behavior is unchanged; only one extra EOF blank line was removed from tests/auth.test.ts for Git whitespace validation.
- SCOPE / LIMITS: Initial pre-stash operational hashes and original source-task baselines remain intact. Git transfer restored all 634 original files byte-exact before selecting the two commit groups. A separate documentation content checkpoint covers packaging edits; it does not fabricate historical implementation chronology or re-attest previous source-task scope.
- ALLOWED PATH VIOLATIONS: NONE for closure documentation. PROTECTED PATH MODIFICATIONS: NONE beyond committing already approved source/contract content. CONTRACT MODIFICATIONS: NONE new. OUT-OF-SCOPE CHANGES: NONE; unrelated local work remains recoverable.
- BLOCKERS: NONE for BE Auth. FOLLOW-UP: Google-only provider enablement, browser/session/logout proof and two real users remain FE/INTEGRATION acceptance; A0 overall remains PARTIAL.
- CURRENT-STATE UPDATED: YES, BE closure and actual branch documentation gate only.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
