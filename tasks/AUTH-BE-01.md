---
task_id: AUTH-BE-01
task_type: BE
owner: BE
feature: A0 Backend Auth runtime implementation and Fastify integration
status: DONE
allowed_paths:
  - tasks/AUTH-BE-01.md
  - server/src/fastify-app.ts
  - server/src/main.ts
  - server/src/modules/auth/**
  - server/src/shared/persistence/**
  - server/src/shared/database/schema.ts
  - server/src/shared/errors.ts
  - tests/auth.test.ts
  - tests/database/auth.test.ts
  - package.json
  - package-lock.json
  - docs/report/current-state.md
protected_paths:
  - src/**
  - ai/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/frozen/**
  - database/migrations/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
  - server/README.md
  - tasks/AUTH-REVIEW-01.md
  - tasks/AUTH-CONTRACT-01.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/auth-contract-v1.json
---

## Objective

Implement ReCut Backend Authentication (A0) runtime: install `jose`, build `IdentityVerifier` Port and Adapters
(`DevIdentityVerifier` and `SupabaseJwtVerifier`), implement PostgreSQL user auto-provisioning with race-condition
and unique-email collision protection in atomic transactions, and integrate the verifier into Fastify `onRequest` hook
with strict dual-mode behavior (`AUTH_MODE='dev' | 'supabase'`), verified by 13 Case IDs (`AUTH-BE-TC-001..013`).

## Context

Authoritative user request under `## 2026-10-09T17:05:18Z` and architecture blueprint in
`.agents/teamwork/architect_auth_1/architect_guidelines.md`.
Following Milestone `AUTH-CONTRACT-01` (frozen successor manifest `contracts/frozen/auth-contract-v1.json`), this task
executes the backend implementation following the testcase-first protocol: Tester establishes tests and captures baseline
before Coder modifies runtime code.

## Audit Before Change

1. Inspected `server/src/fastify-app.ts`: currently validates tokens using `tokenOwner(request.headers.authorization, identities)`
   against an in-memory `ReadonlyMap<string, string>`. Health endpoint `/api/v1/health` is unauthenticated.
2. Inspected `server/src/main.ts`: currently wires a fixed dev token to a static dev user UUID.
3. Inspected `server/src/shared/database/schema.ts`: table `users` contains `id` (uuid PK), `email` (unique not null),
   `role` (text default 'user'), `status` (text default 'active').
4. Existing tests in `tests/` inject identity maps via `buildFastifyApp(..., new Map([['token', 'owner']]))`. This seam
   must be preserved via `DevIdentityVerifier` to ensure zero regression across existing test suites.

## Scope

- Dependency addition: `jose` in `package.json` and `package-lock.json`.
- Core auth module: `server/src/modules/auth/`
  - Port: `IdentityVerifier`, `VerifiedPrincipal`, `VerificationResult` (`verified`, `invalid`, `unavailable`).
  - Adapters: `DevIdentityVerifier` (map-based) and `SupabaseJwtVerifier` (jose `jwtVerify` + `createRemoteJWKSet`).
- Persistence: atomic PostgreSQL user find/provisioning transaction in `server/src/shared/persistence/`
  with race protection (`ON CONFLICT (id)`), unique email collision detection (`409 IDENTITY_COLLISION` rollback),
  and immediate disabled account rejection.
- Fastify integration: `onRequest` hook in `server/src/fastify-app.ts` setting `request.ownerUserId`.
- Dual-mode composition: `AUTH_MODE='dev' | 'supabase'` in `server/src/main.ts`. In `supabase` mode, invalid or missing
  tokens MUST NOT fall back to dev identity.
- Automated tests: `tests/auth.test.ts` (unit & HTTP injection) and `tests/database/auth.test.ts` (PostgreSQL Testcontainers).

## Out of Scope

- Frontend integration, UI forms, session management, or browser cookies (owned by FE / `AUTH-FE-01`).
- Shared contract or schema modifications (frozen in `AUTH-CONTRACT-01`).
- Database schema changes or new migrations (existing schema is sufficient).
- AI capabilities, model providers, or workflow business logic changes.

## Allowed Paths

- `tasks/AUTH-BE-01.md`
- `server/src/fastify-app.ts`
- `server/src/main.ts`
- `server/src/modules/auth/**`
- `server/src/shared/persistence/**`
- `server/src/shared/database/schema.ts`
- `server/src/shared/errors.ts`
- `tests/auth.test.ts`
- `tests/database/auth.test.ts`
- `package.json`
- `package-lock.json`
- `docs/report/current-state.md`

## Protected Paths

All frontend paths (`src/**`), AI paths (`ai/**`), contracts (`contracts/**`), and migrations (`database/migrations/**`) are HARD_PROTECTED.

## Implementation Requirements

1. **IdentityVerifier Port & Adapters**:
   - `VerifiedPrincipal`: `{ subject: string; issuerEmail?: string }`.
   - `VerificationResult`: `{ kind: 'verified'; principal: VerifiedPrincipal } | { kind: 'invalid'; reason?: string } | { kind: 'unavailable'; reason?: string }`.
   - `DevIdentityVerifier`: implements port using injected token-to-owner map.
   - `SupabaseJwtVerifier`: implements port using `jose.createRemoteJWKSet` and `jose.jwtVerify`. Strict validation of `iss`, `aud`, `exp`, algorithms, and clock tolerance. Catches verification failures as `invalid` and network/fetch outages as `unavailable`.
2. **PostgreSQL User Provisioning**:
   - Atomic transaction setting `users.id = sub`.
   - Idempotent concurrency: two concurrent requests from same `sub` create exactly 1 user row.
   - Collision handling: if a new sub presents an email belonging to another user, catch unique violation, ROLLBACK, and throw `AppError(409, 'IDENTITY_COLLISION', 'The email associated with this identity is already registered to a different account.')`.
   - Disabled account rejection: query `status` authoritative from DB; if `status === 'disabled'`, immediately reject with 401 UNAUTHORIZED regardless of JWT expiration.
3. **Fastify onRequest Hook**:
   - Extract Bearer token; call verifier.
   - On `invalid`: 401 UNAUTHORIZED (`{ code: 'UNAUTHORIZED', details: {} }`).
   - On `unavailable`: 503 SERVICE_UNAVAILABLE (`{ code: 'SERVICE_UNAVAILABLE', details: {} }`, retryable).
   - On `verified`: resolve/provision user; set `request.ownerUserId = user.id`.
   - Dual-mode: in `AUTH_MODE=supabase`, missing or bad token NEVER falls back to dev identity.
4. **Zero Information Leakage**:
   - 404 NOT_FOUND for cross-tenant access.
   - 409 IDENTITY_COLLISION returns generic message with empty wire details (`details: {}`).
   - No Bearer tokens, passwords, or JWKS diagnostics in public HTTP responses or application logs.

## Test Contract

Status: VERIFIED (PASS).
Source SOT: `docs/implementation/auth-be-plan.md` (§6), `tasks/AUTH-REVIEW-01.md`, `.agents/teamwork/architect_auth_1/architect_guidelines.md`.

| Case ID | Acceptance Criterion | Given / Fixture | When | Then: Result & DB Effects | Test File & Level | Baseline | Result |
|---|---|---|---|---|---|---|---|
| AUTH-BE-TC-001 | Valid JWT -> verified owner | Valid signed JWT with matching iss/aud/exp | GET /api/v1/projects | 200/201, ownerUserId = sub, correct DTO | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-002 | Invalid/forged/expired JWT | Missing, altered signature, expired, wrong iss/aud | GET /api/v1/projects | 401 UNAUTHORIZED, 0 DB provisioning | tests/auth.test.ts (Unit/HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-003 | Cross-owner tenant isolation | User A tries accessing User B's project/job | GET /api/v1/projects/{bId} | 404 NOT_FOUND, no data leak | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-004 | Concurrent first requests | Same sub, 2 concurrent requests | POST /api/v1/projects x2 | Exactly 1 user row created, no duplicate | tests/database/auth.test.ts (DB) | FAIL (missing method) | PASS |
| AUTH-BE-TC-005 | Email collision between subs | Sub B presents email of Sub A | Request from Sub B | 409 IDENTITY_COLLISION, rollback, no merge | tests/database/auth.test.ts (DB) | FAIL (missing method) | PASS |
| AUTH-BE-TC-006 | Client metadata ignored | JWT user_metadata claims role=admin | POST /api/v1/projects | Business role from DB only, metadata ignored | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-007 | Dual-mode enforcement | AUTH_MODE=supabase, dev token supplied | GET /api/v1/projects | 401 UNAUTHORIZED, NO fallback to dev | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-008 | JWKS outage & key rotation | JWKS endpoint unavailable / network timeout | GET /api/v1/projects | 503 unavailable, fail-closed, not invalid | tests/auth.test.ts (Unit) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-009 | Logout Policy A window | Token issued before logout, near exp | GET /api/v1/projects | Accepted until exp; 401 after exp | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-010 | Disabled account rejection | User status='disabled' in DB, valid JWT | GET /api/v1/projects | 401 UNAUTHORIZED immediately | tests/database/auth.test.ts (DB) | FAIL (missing method) | PASS |
| AUTH-BE-TC-011 | Invalid token does not revoke | Bad token sent after valid token | Send bad then valid token | Valid token still succeeds; no phantom revocation | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-012 | Log redaction & error safety | Auth failure with Bearer token in header | Inbound 401 / 409 error | No token/email/secret in response details or logs | tests/auth.test.ts (HTTP) | FAIL (missing verifier) | PASS |
| AUTH-BE-TC-013 | Existing P0 zero regression | Projects, Products, Profiles, Setups, Angles | Existing test suites | 100% PASS, ownership & retry intact | tests/ regression suites | PASS | PASS |

## Stop Conditions

- Any attempt to weaken contract verification, historical digest checks, or boundaries.
- Any attempt to fall back to dev identity when `AUTH_MODE=supabase`.
- Any leak of private information in 404 or 409 error responses.
- Any unresolved regression in existing test suites (`npm run test`, `npm run db:test`, `npm run test:governance`).

## Validation Commands

```bash
npm run typecheck
node --import tsx --test tests/auth.test.ts
node --import tsx --test --test-concurrency=1 tests/database/auth.test.ts
npm run test
npm run db:test
npm run test:governance
npm run boundaries:check
npm run lint
node scripts/check-task-scope.mjs --task AUTH-BE-01 --validate
git diff --check
```

## Acceptance Criteria

- [x] All 13 Case IDs (`AUTH-BE-TC-001` to `AUTH-BE-TC-013`) automated and passing.
- [x] Pre-code baseline captured on clean worktree showing genuine RED/NOT_RUN before implementation.
- [x] PostgreSQL Testcontainers tests verify atomic provisioning, concurrency, collision rollback, and disabled rejection.
- [x] Strict dual-mode without dev fallback in `AUTH_MODE=supabase`.
- [x] Zero regression on existing system test suites (`test`, `db:test`, `test:governance`, `typecheck`, `lint`).
- [x] `npm run boundaries:check` PASS with zero boundary violations.
- [x] `docs/report/current-state.md` updated after all verifications PASS.

## Final Report Format

Standard tasks/README fields: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS,
PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS,
FOLLOW-UP TASKS and CURRENT-STATE UPDATED.
Include Test Contract path, baseline record, case coverage table, and execution evidence.

## Execution Report

- **TASK**: AUTH-BE-01
- **TYPE**: BE
- **STATUS**: DONE
- **SUMMARY**: Implemented ReCut Backend Auth (A0) runtime: installed `jose`, created `IdentityVerifier` Port with `DevIdentityVerifier` and `SupabaseJwtVerifier` adapters, implemented atomic PostgreSQL user provisioning with race condition protection and unique-email collision rollback (`409 IDENTITY_COLLISION`), integrated into Fastify `onRequest` hook enforcing strict dual-mode without dev fallback in `AUTH_MODE=supabase`, and added immediate rejection for disabled accounts (`401 UNAUTHORIZED`). All 13 Case IDs (`AUTH-BE-TC-001`..`013`) verified passing on authentic implementations with zero regressions across existing system suites.
- **FILES CHANGED**:
  - `server/src/modules/auth/domain/identityVerifier.ts`
  - `server/src/modules/auth/infrastructure/adapters/devIdentityVerifier.ts`
  - `server/src/modules/auth/infrastructure/adapters/supabaseJwtVerifier.ts`
  - `server/src/modules/auth/index.ts`
  - `server/src/fastify-app.ts`
  - `server/src/main.ts`
  - `server/src/shared/persistence/postgresFoundationRepository.ts`
  - `tests/auth.test.ts`
  - `tests/database/auth.test.ts`
  - `package.json`
  - `package-lock.json`
  - `tasks/AUTH-BE-01.md`
  - `docs/report/current-state.md`
- **ALLOWED PATH VIOLATIONS**: NONE.
- **PROTECTED PATH MODIFICATIONS**: NONE.
- **CONTRACT MODIFICATIONS**: NONE (runtime strictly adheres to frozen `contracts/frozen/auth-contract-v1.json`).
- **OUT-OF-SCOPE CHANGES**: NONE.
- **VALIDATION**:
  - `npm run contracts:validate`: PASS
  - `npm run contracts:check`: PASS
  - `npm run boundaries:check`: PASS
  - `npm run typecheck`: PASS (0 errors across `tsconfig.app.json` and `tsconfig.foundation.json`)
  - `npm run lint`: PASS (0 errors, 10 pre-existing UI Fast Refresh warnings)
  - `npm run test:governance`: PASS (105/105 tests)
  - `node --import tsx --test tests/auth.test.ts`: PASS (10/10 tests, duration 1.95s)
  - `node --import tsx --test --test-concurrency=1 tests/database/auth.test.ts`: PASS (3/3 tests, duration 5.13s)
  - `node scripts/check-task-scope.mjs --task AUTH-CONTRACT-01 --validate`: PASS
  - `node scripts/check-task-scope.mjs --task AUTH-BE-01 --validate`: PASS
  - Full system regression suites (`tests/foundation.test.ts`, `tests/error-handling.test.ts`, `tests/creative-setup.test.ts`, `tests/creative-angle.test.ts`, `tests/job-regression.test.ts`, `tests/database/foundation.test.ts`, `tests/database/job-regression.test.ts`): 100% PASS (77/77 tests)
- **BLOCKERS**: NONE.
- **FOLLOW-UP TASKS**:
  - `AUTH-FE-01`: Frontend authentication UI integration, TanStack Query auth hooks, login/signup forms, session handling.
  - `CS-BE-01`: Control Script & Storyboard backend runtime implementation under frozen `CS-CONTRACT-01`.
- **CURRENT-STATE UPDATED**: YES (in `docs/report/current-state.md`).

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
