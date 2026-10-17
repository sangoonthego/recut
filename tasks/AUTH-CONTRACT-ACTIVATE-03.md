---
task_id: AUTH-CONTRACT-ACTIVATE-03
task_type: CONTRACT
owner: SHARED
feature: Public Auth Contract Activation (C2)
status: FROZEN
allowed_paths:
  - tasks/AUTH-CONTRACT-ACTIVATE-03.md
  - contracts/frozen/auth-contract-v1.json
  - contracts/openapi/public.json
  - contracts/generated/public.ts
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
protected_paths:
  - contracts/frozen/control-script-v1.json
  - contracts/openapi/internal-ai.json
  - contracts/generated/internal-ai.ts
  - server/**
  - src/**
  - ai/**
  - database/**
contract_mutation: true
cross_layer_mutation: false
generated_paths:
  - contracts/generated/public.ts
supporting_changes:
  - path: docs/quality/auth-remediation-test-contract.md
    necessity: Record closure of AUTH-CA-001..004 gates and update active contract references.
    intent_preserved: Documentation alignment only; no unreviewed product change.
    validation: contracts:validate and test:governance PASS.
required_reading:
  - AGENTS.md
  - tasks/README.md
  - docs/architecture/app-architecture.md
  - contracts/README.md
  - docs/quality/qa-strategy.md
referenced_contracts:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
  - contracts/openapi/public.json
  - contracts/schemas/foundation.json
---

# AUTH-CONTRACT-ACTIVATE-03: Public Auth Contract Activation (C2)

## Objective

Activate the public authentication contract (C2 - Milestone AUTH-CONTRACT-ACTIVATE-03) by updating the successor freeze manifest (`contracts/frozen/auth-contract-v1.json`) with HTTP 503 SERVICE_UNAVAILABLE error and JWT/JWKS verification constraints, aligning `contracts/openapi/public.json` bearerAuth security scheme description and error semantics, regenerating TypeScript types in `contracts/generated/public.ts`, updating governance verification in `scripts/contracts.mjs` and `tests/governance/control-script-contract.test.mjs`, and recording the closure of AUTH-CA-001..004 gates in `docs/quality/auth-remediation-test-contract.md`.

## Context

Following Phase A architectural alignment and Phase B CONTRACT authorization:
1. `contracts/frozen/auth-contract-v1.json` defines the successor authentication specification for dual-mode Supabase Auth / development bearer identity.
2. In Phase A, key architectural decisions were approved:
   - Inclusion of HTTP 503 SERVICE_UNAVAILABLE for upstream identity provider or JWKS timeout/outage.
   - Exact constraints on token validation: maxTokenAge 3600, required claims `["exp", "iat"]`, clockToleranceSeconds (default 5, min 0, max 60), and JWKS limits (timeout 5000ms, cooldown 30000ms, requireHttps true).
3. The public OpenAPI document `contracts/openapi/public.json` bearerAuth description must be updated from local development token to reflect Supabase Auth JWT / local dev token.
4. The contract validator `scripts/contracts.mjs` must recognize the active successor security specification while rejecting any unreviewed security drift.
5. Historical predecessor `contracts/frozen/control-script-v1.json` and all existing Control Script operations, components, and schemas remain strictly protected and unchanged.

## Audit Before Change

1. Verified `contracts/frozen/control-script-v1.json` remains intact and protected.
2. Audited `contracts/frozen/auth-contract-v1.json`: status is FROZEN, contains predecessor metadata and securitySpecification without constraints and 503.
3. Audited `contracts/openapi/public.json`: lines 1160-1166 currently have bearerAuth description "Local RECut development token in this implementation; not production identity."
4. Audited `scripts/contracts.mjs`: `validateControlScriptFreeze` asserts `manifest.baseline.security`, which matches the old baseline. Pinned digest `reviewedAuthContractV1Digest` is `81e6a0a2de1f6687ec07d8b5e1b8db3b1206426392132bfe85dcdfcb5ec44eca`.
5. Audited `tests/governance/control-script-contract.test.mjs`: all 23 governance tests pass against baseline.

## Scope

- Update `contracts/frozen/auth-contract-v1.json`:
  - Add `503` (SERVICE_UNAVAILABLE) to `httpErrors`.
  - Add `constraints` structure (`maxTokenAge`, `requiredClaims`, `clockToleranceSeconds`, `jwks`) to `securitySpecification`.
- Update `contracts/openapi/public.json`:
  - Update `securitySchemes.bearerAuth.description` to `"Bearer access token (Supabase Auth JWT in Supabase mode or local dev token in development mode)."`.
- Update `scripts/contracts.mjs`:
  - Recompute canonical SHA-256 digest of `auth-contract-v1.json` and update `reviewedAuthContractV1Digest`.
  - Update security drift check in `validateControlScriptFreeze`: when `auth-contract-v1.json` is active successor, permit `publicDocument` transition to successor `securitySpecification` while failing any other unreviewed drift with `'Existing auth contract drift'`.
- Regenerate `contracts/generated/public.ts` via `npm run contracts:generate`.
- Update `tests/governance/control-script-contract.test.mjs` if needed to maintain 100% test pass rate for AUTH-CG-001..010.
- Record closure of gates `AUTH-CA-001`, `AUTH-CA-002`, `AUTH-CA-003`, `AUTH-CA-004` in `docs/quality/auth-remediation-test-contract.md`.

## Out of Scope

- Any modification to `contracts/frozen/control-script-v1.json` (HARD_PROTECTED).
- Any modification to `contracts/openapi/internal-ai.json` or `contracts/generated/internal-ai.ts`.
- Any runtime implementation changes in `server/**`, `src/**`, `ai/**`, or `database/**`.
- Any modification to `.agent-runs/AUTH-BE-02/scope-baseline.json`.
- Creating files in `.agents/teamwork/**`.

## Allowed Paths

- `tasks/AUTH-CONTRACT-ACTIVATE-03.md`
- `contracts/frozen/auth-contract-v1.json`
- `contracts/openapi/public.json`
- `contracts/generated/public.ts`
- `scripts/contracts.mjs`
- `tests/governance/control-script-contract.test.mjs`

## Protected Paths

- `contracts/frozen/control-script-v1.json`
- `contracts/openapi/internal-ai.json`
- `contracts/generated/internal-ai.ts`
- `server/**`
- `src/**`
- `ai/**`
- `database/**`

## Implementation Requirements

1. **Successor Freeze Manifest Update**:
   - `contracts/frozen/auth-contract-v1.json` must include HTTP 503 in `httpErrors` with `code: "SERVICE_UNAVAILABLE"`.
   - `securitySpecification` must contain `constraints` with `maxTokenAge: 3600`, `requiredClaims: ["exp", "iat"]`, `clockToleranceSeconds: { default: 5, minimum: 0, maximum: 60 }`, and `jwks: { timeoutDurationMs: 5000, cooldownDurationMs: 30000, requireHttps: true }`.
2. **OpenAPI Public Contract Alignment**:
   - `securitySchemes.bearerAuth.description` in `contracts/openapi/public.json` must be `"Bearer access token (Supabase Auth JWT in Supabase mode or local dev token in development mode)."`.
3. **Contract Validator Hardening**:
   - In `scripts/contracts.mjs`, update `reviewedAuthContractV1Digest` to the canonical digest of the updated `auth-contract-v1.json`.
   - Update `validateControlScriptFreeze` to accept either baseline security or active successor security specification, throwing `'Existing auth contract drift'` on any unauthorized modification.
4. **Generated Types Synchronization**:
   - Regenerate TypeScript types via `scripts/contracts.mjs generate` and ensure `contracts:check` passes cleanly.
5. **Governance Test Pass**:
   - Ensure all governance test cases (`AUTH-CG-001` through `AUTH-CG-010`) pass cleanly.
6. **Documentation Support**:
   - In `docs/quality/auth-remediation-test-contract.md`, mark `AUTH-CA-001` through `AUTH-CA-004` as CLOSED / FROZEN.

## Stop Conditions

- Any requirement to modify `contracts/frozen/control-script-v1.json`.
- Any required modification to `server/**`, `src/**`, `ai/**`, or `database/**`.
- Any tampering with `.agent-runs/AUTH-BE-02/scope-baseline.json`.
- Any failure in `contracts:validate`, `contracts:check`, or governance tests.

## Validation Commands

```bash
# 1. Contract validation
node scripts/contracts.mjs validate

# 2. Type generation and check
node scripts/contracts.mjs generate
node scripts/contracts.mjs check

# 3. Governance test suite
node --test tests/governance/control-script-contract.test.mjs

# 4. Scope baseline check
node scripts/check-task-scope.mjs --task AUTH-CONTRACT-ACTIVATE-03 --baseline .agent-runs/AUTH-CONTRACT-ACTIVATE-03/scope-baseline.json

# 5. Typecheck
npm.cmd run typecheck
```

## Acceptance Criteria

- [x] `contracts/frozen/auth-contract-v1.json` updated with 503 error and security constraints.
- [x] `contracts/openapi/public.json` bearerAuth description updated and schema validated.
- [x] `scripts/contracts.mjs` pinned digest updated and dual-security drift check active.
- [x] `contracts/generated/public.ts` synchronized with `public.json`.
- [x] `tests/governance/control-script-contract.test.mjs` 100% passing (including AUTH-CG-001..010).
- [x] `docs/quality/auth-remediation-test-contract.md` records AUTH-CA-001..004 as CLOSED / FROZEN.
- [x] `node scripts/check-task-scope.mjs` reports 0 path violations against baseline.
- [x] `status` transitions to `FROZEN` upon successful completion.

## Final Report Format

- TASK: AUTH-CONTRACT-ACTIVATE-03
- TYPE: CONTRACT
- STATUS: DONE / PARTIAL / BLOCKED
- SUMMARY: Concise description of activated auth contract changes and verification.
- FILES CHANGED: Exact list of modified files within allowed_paths and supporting_changes.
- ALLOWED PATH VIOLATIONS: None.
- PROTECTED PATH MODIFICATIONS: None.
- CONTRACT MODIFICATIONS: List of contract additions.
- OUT-OF-SCOPE CHANGES: None.
- VALIDATION: Output of contract validation, governance tests, scope checks, and typecheck.
- BLOCKERS: None.
- FOLLOW-UP TASKS: Next implementation phase (AUTH-BE-02).
- CURRENT-STATE UPDATED: NO (or YES if applicable).

## Final Report

- **TASK**: AUTH-CONTRACT-ACTIVATE-03
- **TYPE**: CONTRACT
- **STATUS**: DONE (FROZEN)
- **SUMMARY**: Public Auth Contract (C2) successfully activated and frozen. Successor manifest `contracts/frozen/auth-contract-v1.json` updated with HTTP 503 SERVICE_UNAVAILABLE and token/JWKS constraints. `contracts/openapi/public.json` bearerAuth description aligned to dual-mode Supabase/dev token. Canonical digest updated to `91ca42467ef4dad6a005132198094bb4e801bcc4b31933df720040d7faff313c` in `scripts/contracts.mjs`, supporting both baseline and successor security configurations while strictly failing unreviewed security drift. All 23 governance tests PASS. Generated types in `contracts/generated/public.ts` fully synchronized. Gates AUTH-CA-001..004 closed in `docs/quality/auth-remediation-test-contract.md`.
- **FILES CHANGED**:
  - `tasks/AUTH-CONTRACT-ACTIVATE-03.md` (allowed)
  - `contracts/frozen/auth-contract-v1.json` (allowed)
  - `contracts/openapi/public.json` (allowed)
  - `contracts/generated/public.ts` (allowed & generated)
  - `scripts/contracts.mjs` (allowed)
  - `tests/governance/control-script-contract.test.mjs` (allowed)
  - `docs/quality/auth-remediation-test-contract.md` (recorded supporting change)
- **ALLOWED PATH VIOLATIONS**: None.
- **PROTECTED PATH MODIFICATIONS**: None. Protected paths (`server/**`, `src/**`, `ai/**`, `database/**`, `contracts/frozen/control-script-v1.json`, `contracts/openapi/internal-ai.json`, `contracts/generated/internal-ai.ts`, `.agent-runs/AUTH-BE-02/scope-baseline.json`) strictly preserved.
- **CONTRACT MODIFICATIONS**:
  - `contracts/frozen/auth-contract-v1.json`: added `503` (SERVICE_UNAVAILABLE) to `httpErrors`, added `constraints` (maxTokenAge: 3600, requiredClaims: ["exp", "iat"], clockToleranceSeconds: default 5 min 0 max 60, jwks: timeoutDurationMs 5000 cooldownDurationMs 30000 requireHttps true) to `securitySpecification`.
  - `contracts/openapi/public.json`: updated `securitySchemes.bearerAuth.description` to `"Bearer access token (Supabase Auth JWT in Supabase mode or local dev token in development mode)."`.
- **OUT-OF-SCOPE CHANGES**: None.
- **VALIDATION**:
  - `node scripts/contracts.mjs validate`: PASS (exit 0; public, internal-ai).
  - `node scripts/contracts.mjs check`: PASS (exit 0; public, internal-ai).
  - `node --test tests/governance/control-script-contract.test.mjs`: PASS (exit 0; 23/23 tests, including AUTH-CG-001..010).
  - `node scripts/check-task-scope.mjs --task AUTH-CONTRACT-ACTIVATE-03 --baseline .agent-runs/AUTH-CONTRACT-ACTIVATE-03/scope-baseline.json`: PASS (exit 0; 0 path violations).
  - `npm.cmd run typecheck`: PASS (exit 0).
- **BLOCKERS**: None.
- **FOLLOW-UP TASKS**: AUTH-BE-02 backend runtime implementation under Phase C.
- **CURRENT-STATE UPDATED**: NO (as instructed, avoiding clobbering other phase owners; will be updated at final integration).

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
