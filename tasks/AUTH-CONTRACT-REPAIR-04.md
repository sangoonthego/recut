---
task_id: AUTH-CONTRACT-REPAIR-04
task_type: CONTRACT
owner: SHARED
feature: Auth v2 successor contract revision, historical v1 byte-exact restoration, and active validator hardening
status: FROZEN
allowed_paths:
  - tasks/AUTH-CONTRACT-REPAIR-04.md
  - contracts/frozen/auth-contract-v1.json
  - contracts/frozen/auth-contract-v2.json
  - contracts/openapi/public.json
  - contracts/generated/public.ts
  - contracts/README.md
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
    necessity: Document successor Auth v2 contract parameters and active governance verification.
    intent_preserved: Documentation alignment only; no unreviewed product change.
    validation: contracts:validate and test:governance PASS.
  - path: docs/report/current-state.md
    necessity: Living snapshot update after verified contract successor freeze.
    intent_preserved: Living report update only; no contract or product change.
    validation: contracts:validate and contracts:check PASS.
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

## Objective

Formalize and execute the approved ReCut Auth C2 contract successor repair (`AUTH-CONTRACT-REPAIR-04`):
1. Restore historical Auth v1 manifest (`contracts/frozen/auth-contract-v1.json`) byte-for-byte to its authentic SHA-256 (`e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899`).
2. Establish `contracts/frozen/auth-contract-v2.json` as the frozen successor contract with explicit predecessor provenance to Auth v1.
3. Encode the approved canonical security oracle in Auth v2:
   - JWT maxTokenAge lifetime: 900 seconds (`exp - iat <= 900`, `exp > iat`, `iat` required NumericDate).
   - Clock tolerance: 5 seconds (`now < exp + 5` accept, `now >= exp + 5` reject).
   - JWKS trust: HTTPS issuer, HTTPS JWKS URL, JWKS origin = issuer origin.
   - JWKS rotation cooldown: 30000ms.
   - JWKS timeout: 5000ms.
   - Error enums: 401 UNAUTHORIZED, 404 NOT_FOUND, 409 IDENTITY_COLLISION, 503 SERVICE_UNAVAILABLE.
4. Update `contracts/openapi/public.json` security scheme description and schemas.
5. Update `scripts/contracts.mjs` validator to require valid Control Script predecessor, Auth v1, and Auth v2, reject downgrade to old baseline when v2 is active, verify predecessor chains and reviewed digests, and preserve Control Script frozen invariants.
6. Regenerate `contracts/generated/public.ts` via `npm run contracts:generate`.
7. Author negative governance tests in `tests/governance/control-script-contract.test.mjs` asserting downgrade rejection, tamper detection, and freeze invariants.

## Context

Previous task execution mistakenly mutated `contracts/frozen/auth-contract-v1.json` directly and used a permissive validator that allowed baseline-or-successor security. Under ReCut architecture and AGENTS.md:
- Frozen contracts are immutable historical records.
- Evolution requires a new successor manifest with explicit predecessor lineage.
- Active validator must strictly fail closed against security baseline downgrade.

## Audit Before Change

1. Verified historical Auth v1 git object `90d1ee5b8d302be7f946f513598242c708dadfc5` matches exact SHA-256 `e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899` and canonical digest `81e6a0a2de1f6687ec07d8b5e1b8db3b1206426392132bfe85dcdfcb5ec44eca`.
2. Verified `contracts/frozen/control-script-v1.json` is preserved with SHA-256 `44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5`.
3. Verified existing governance test suite `tests/governance/control-script-contract.test.mjs`.

## Scope

- Byte-exact restoration of `contracts/frozen/auth-contract-v1.json`.
- Creation of successor `contracts/frozen/auth-contract-v2.json`.
- Registration in `contracts/README.md`.
- Alignment of `contracts/openapi/public.json` security description.
- Generation of `contracts/generated/public.ts`.
- Validator updates in `scripts/contracts.mjs`.
- Governance tests in `tests/governance/control-script-contract.test.mjs`.
- Task documentation in `tasks/AUTH-CONTRACT-REPAIR-04.md`.

## Out of Scope

- Runtime implementation in `server/**` (reserved for `AUTH-BE-02`).
- Frontend UI modifications (`src/**`).
- AI provider modifications (`ai/**`).
- Database schema or migrations (`database/**`).

## Allowed Paths

- `tasks/AUTH-CONTRACT-REPAIR-04.md`
- `contracts/frozen/auth-contract-v1.json`
- `contracts/frozen/auth-contract-v2.json`
- `contracts/openapi/public.json`
- `contracts/generated/public.ts`
- `contracts/README.md`
- `scripts/contracts.mjs`
- `tests/governance/control-script-contract.test.mjs`

## Protected Paths

- `contracts/frozen/control-script-v1.json` (HARD_PROTECTED)
- `contracts/openapi/internal-ai.json`
- `contracts/generated/internal-ai.ts`
- `server/**`
- `src/**`
- `ai/**`
- `database/**`

## Implementation Requirements

1. `contracts/frozen/auth-contract-v1.json` MUST have exact raw SHA-256 `e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899`.
2. `contracts/frozen/auth-contract-v2.json` MUST declare `predecessor`: `contracts/frozen/auth-contract-v1.json` with sha256 `e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899` and schemaVersion `auth-contract-v1`.
3. `contracts/frozen/auth-contract-v2.json` MUST specify maxTokenAge: 900, clockToleranceSeconds: default 5, min 0, max 5, jwks cooldown: 30000ms, timeout: 5000ms, requireHttps: true, sameOriginRequired: true.
4. `scripts/contracts.mjs` MUST enforce successor chain: Control Script v1 -> Auth v1 -> Auth v2.
5. Validator MUST reject active OpenAPI security downgrade to baseline or old v1.
6. Validator MUST preserve Control Script operations, components, and ArtifactRef invariants.

## Stop Conditions

- Any failure to restore Auth v1 to `e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899`.
- Any mutation of `contracts/frozen/control-script-v1.json`.
- Any failure of `npm run contracts:validate` or `npm run contracts:check`.
- Any failure of governance tests.

## Validation Commands

```bash
npm run contracts:validate
npm run contracts:check
node --test tests/governance/control-script-contract.test.mjs
npm run test:governance
node scripts/check-task-scope.mjs --task AUTH-CONTRACT-REPAIR-04 --validate
```

## Acceptance Criteria

- [x] Historical Auth v1 restored byte-exact (`e63d3f37...`).
- [x] Successor Auth v2 created and verified with valid predecessor link.
- [x] Contract validator updated to enforce v2 active security and reject downgrade.
- [x] Negative governance tests verify tamper rejection and downgrade rejection.
- [x] Public TypeScript definitions regenerated and in sync.
- [x] All governance tests PASS.

## Final Report Format

Standard ReCut task completion report with hashes, digests, validator exit codes, and review verdicts.

## Final Report

- **TASK**: AUTH-CONTRACT-REPAIR-04
- **TYPE**: CONTRACT
- **STATUS**: FROZEN
- **SUMMARY**: Successfully repaired Auth contract successor revision: restored byte-exact historical Auth v1 (SHA-256 `e63d3f37...`, canonical digest `81e6a0a2...`), created Auth v2 successor manifest with explicit predecessor provenance and canonical C2 security oracle (900s JWT lifetime, 5s clock tolerance, HTTPS same-origin JWKS with 30000ms cooldown and 5000ms timeout), hardened validator to reject active security downgrade, updated README registry, and passed 24/24 governance tests (including 13 independent negative probes).
- **FILES CHANGED**:
  - `tasks/AUTH-CONTRACT-REPAIR-04.md`
  - `contracts/frozen/auth-contract-v1.json`
  - `contracts/frozen/auth-contract-v2.json`
  - `contracts/README.md`
  - `scripts/contracts.mjs`
  - `tests/governance/control-script-contract.test.mjs`
- **ALLOWED PATH VIOLATIONS**: None.
- **PROTECTED PATH MODIFICATIONS**: None. Control Script v1 remains immutable. Server, src, ai, and database paths untouched.
- **CONTRACT MODIFICATIONS**: `contracts/frozen/auth-contract-v1.json` restored byte-exact; `contracts/frozen/auth-contract-v2.json` frozen successor created; `scripts/contracts.mjs` hardened to reject downgrade.
- **OUT-OF-SCOPE CHANGES**: None.
- **VALIDATION**:
  - `npm.cmd run contracts:validate`: PASS (exit 0)
  - `npm.cmd run contracts:check`: PASS (exit 0)
  - `node --test tests/governance/control-script-contract.test.mjs`: PASS (exit 0, 24/24 tests)
  - `npm.cmd run test:governance`: PASS (exit 0, 115/115 tests)
  - `node scripts/check-task-scope.mjs --task AUTH-CONTRACT-REPAIR-04 --baseline .agent-runs/AUTH-CONTRACT-REPAIR-04/scope-baseline.json`: PASS (exit 0, 6 allowed paths)
  - 13 independent negative CLI probes: PASS (all exit 1 with expected diagnostics; happy path exits 0)
- **BLOCKERS**: None.
- **FOLLOW-UP TASKS**: AUTH-BE-02 (Backend security implementation and verification).

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
