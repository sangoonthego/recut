---
task_id: AUTH-CONTRACT-01
task_type: CONTRACT
owner: SHARED
feature: A0 Backend Auth contract, successor freeze manifest, and error/env specification
status: FROZEN
allowed_paths:
  - tasks/AUTH-CONTRACT-01.md
  - contracts/frozen/auth-contract-v1.json
  - contracts/README.md
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
protected_paths:
  - server/**
  - src/**
  - ai/**
  - database/**
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - package.json
  - package-lock.json
  - .env*
  - AGENTS.md
contract_mutation: true
cross_layer_mutation: false
generated_paths: []
supporting_changes: []
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/engineering/tech-stack.md
  - server/README.md
  - tasks/AUTH-REVIEW-01.md
  - docs/report/current-state.md
referenced_contracts:
  - contracts/openapi/public.json
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
---

## Objective

Freeze Milestone AUTH-CONTRACT-01 establishing the successor freeze manifest mechanism for ReCut contracts
(preserving predecessor trace and provenance of `contracts/frozen/control-script-v1.json`), formalize HTTP error
standards (401 UNAUTHORIZED, 404 NOT_FOUND, 409 IDENTITY_COLLISION), and specify backend environment variables
(`AUTH_MODE`, `SUPABASE_JWKS_URL`, `SUPABASE_JWT_ISSUER`, `SUPABASE_JWT_AUDIENCE`, `AUTH_CLOCK_TOLERANCE_SECONDS`).

## Context

Authoritative user request under `## 2026-10-09T17:05:18Z` authorizes completing Milestone AUTH-CONTRACT-01 as the
governance and contract foundation prior to backend implementation task `AUTH-BE-01`.
Previous audit in `tasks/AUTH-REVIEW-01.md` proved that changing security scheme descriptions in `contracts/openapi/public.json`
mutates historical digests, causing validator failure if old freeze files are directly altered. The approved successor
manifest strategy preserves historical files and historical digests intact while allowing verified contract evolution
with explicit provenance.

## Audit Before Change

1. Verified `contracts/frozen/control-script-v1.json` has SHA-256 `44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5`
   and `baseline.security` digest `0c43ad3178618491880b7c6e85c1c2fef567dc7656bca88b9e79556e6c8ac6c5`.
2. Confirmed that modifying existing freeze files violates the AGENTS.md mandate against unauthorized historical digest mutation.
3. Designed successor manifest `contracts/frozen/auth-contract-v1.json` that binds to `contracts/frozen/control-script-v1.json`
   via explicit predecessor metadata (`taskId`, `schemaVersion`, `sha256`, `baselineSecurity`).
4. Extended `scripts/contracts.mjs` with `validateSuccessorFreeze` and integrated it into `runContracts`.
5. Added negative-gate tests in `tests/governance/control-script-contract.test.mjs` verifying predecessor trace integrity.

## Scope

- Successor freeze manifest creation: `contracts/frozen/auth-contract-v1.json`.
- Validator update in `scripts/contracts.mjs` (`validateSuccessorFreeze`).
- Governance tests in `tests/governance/control-script-contract.test.mjs`.
- Registration in `contracts/README.md`.
- HTTP error specifications (401, 404, 409 IDENTITY_COLLISION).
- Backend environment configuration specifications.

## Out of Scope

- Runtime implementation (reserved for `AUTH-BE-01`).
- Package installation (`jose` to be installed during `AUTH-BE-01`).
- Database schema changes or migrations.
- Frontend changes or Supabase UI forms.

## Allowed Paths

- `tasks/AUTH-CONTRACT-01.md`
- `contracts/frozen/auth-contract-v1.json`
- `contracts/README.md`
- `scripts/contracts.mjs`
- `tests/governance/control-script-contract.test.mjs`

## Protected Paths

All application source code (`server/**`, `src/**`, `ai/**`, `database/**`), OpenAPI documents, and lockfiles remain read-only.

## Implementation Requirements

### 1. Successor Freeze Manifest Invariants
- Predecessor manifest `contracts/frozen/control-script-v1.json` MUST remain immutable with all historical digests preserved.
- Successor manifest `contracts/frozen/auth-contract-v1.json` MUST explicitly record predecessor `taskId`, `schemaVersion`,
  `sha256`, and `baselineSecurity`.
- `scripts/contracts.mjs` MUST validate that any active successor manifest matches its audited predecessor.
- Negative tests MUST fail closed if predecessor taskId, baselineSecurity, or status is altered or forged.

### 2. HTTP Error Standards
- **401 `UNAUTHORIZED`**:
  - Condition: Bearer token is missing, malformed, expired, has an invalid signature, mismatched issuer/audience, unsupported algorithm, or unknown kid.
  - Wire envelope: `{ "code": "UNAUTHORIZED", "message": "Authentication required.", "details": {}, "requestId": "<id>", "retryable": false }`.
  - Behavior: Request is rejected immediately at the Fastify inbound boundary (`onRequest` hook); no downstream use case or user provisioning is executed.
- **404 `NOT_FOUND`**:
  - Condition: A verified principal (`request.ownerUserId`) attempts to access, mutate, or inspect a resource (project, product, profile, setup, angle, job) owned by a different user.
  - Wire envelope: `{ "code": "NOT_FOUND", "message": "Resource not found.", "details": {}, "requestId": "<id>", "retryable": false }`.
  - Behavior: Strict tenant isolation. Never return 403 FORBIDDEN, which would leak resource existence to an unauthorized tenant.
- **409 `IDENTITY_COLLISION`**:
  - Condition: A newly verified subject presents an email that already exists in ReCut's `users` table under a different `id` (subject).
  - Wire envelope: `{ "code": "IDENTITY_COLLISION", "message": "The email associated with this identity is already registered to a different account.", "details": {}, "requestId": "<id>", "retryable": false }`.
  - Behavior: Immediate transaction rollback. No account merging, no owner reassignment. Generic response without leaking the target user's email, internal ID, or account details.

### 3. Backend Environment Configuration Standards
- `AUTH_MODE`: `'dev' | 'supabase'`. Mandatory explicit mode. In `AUTH_MODE=supabase`, any missing or invalid token MUST be rejected with 401; silent dev fallback is strictly forbidden.
- `SUPABASE_JWKS_URL`: HTTPS URL pointing to Supabase JWKS endpoint.
- `SUPABASE_JWT_ISSUER`: Expected JWT issuer URL (`iss`).
- `SUPABASE_JWT_AUDIENCE`: Expected JWT audience (`aud`, typically `'authenticated'`).
- `AUTH_CLOCK_TOLERANCE_SECONDS`: Finite non-negative integer (default: 5) representing allowed clock skew in seconds.

## Stop Conditions

- Any mutation of historical digests in `contracts/frozen/control-script-v1.json`.
- Any failure in `npm run contracts:check` or `npm run contracts:validate`.
- Any failure in governance test suite `npm run test:governance`.

## Validation Commands

```bash
npm run contracts:validate
npm run contracts:check
node --test tests/governance/control-script-contract.test.mjs
npm run test:governance
npm run docs:check
git diff --check
```

## Acceptance Criteria

- [x] Successor freeze manifest `contracts/frozen/auth-contract-v1.json` exists with complete predecessor trace.
- [x] Predecessor manifest `contracts/frozen/control-script-v1.json` digests remain unmutated.
- [x] `scripts/contracts.mjs` validates predecessor-successor binding.
- [x] Governance tests cover positive successor verification and negative forgery gates.
- [x] `npm run contracts:check` and `npm run contracts:validate` PASS.
- [x] 105/105 governance tests PASS in `npm run test:governance`.
- [x] HTTP error standards and env vars are fully specified.

## Final Report Format

Standard tasks/README fields: TASK, TYPE, STATUS, SUMMARY, FILES CHANGED, ALLOWED PATH VIOLATIONS,
PROTECTED PATH MODIFICATIONS, CONTRACT MODIFICATIONS, OUT-OF-SCOPE CHANGES, VALIDATION, BLOCKERS,
FOLLOW-UP TASKS and CURRENT-STATE UPDATED.

## Execution Report

- **TASK**: AUTH-CONTRACT-01; **TYPE**: CONTRACT; **STATUS**: FROZEN.
- **SUMMARY**: Established successor freeze manifest mechanism for Backend Auth V1 preserving predecessor Control Script V1 trace without historical digest mutation. Specified HTTP errors (401, 404, 409 IDENTITY_COLLISION) and environment configuration.
- **FILES CHANGED**: `contracts/frozen/auth-contract-v1.json`, `contracts/README.md`, `scripts/contracts.mjs`, `tests/governance/control-script-contract.test.mjs`, `tasks/AUTH-CONTRACT-01.md`.
- **ALLOWED PATH VIOLATIONS**: NONE.
- **PROTECTED PATH MODIFICATIONS**: NONE.
- **CONTRACT MODIFICATIONS**: Authorized CONTRACT freeze with successor manifest.
- **OUT-OF-SCOPE CHANGES**: NONE.
- **VALIDATION**: `contracts:validate` PASS, `contracts:check` PASS, `test:governance` (105 tests) PASS, `docs:check` PASS.
- **BLOCKERS**: NONE.
- **FOLLOW-UP TASKS**: `AUTH-BE-01` (Backend runtime implementation & Fastify integration).

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
