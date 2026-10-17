---
task_id: AUTH-CONTRACT-GUARD-02
task_type: CONTRACT
owner: SHARED
feature: Governance / Contract Guard
status: DONE
allowed_paths:
  - tasks/AUTH-CONTRACT-GUARD-02.md
  - scripts/contracts.mjs
  - tests/governance/control-script-contract.test.mjs
protected_paths:
  - contracts/frozen/control-script-v1.json
  - contracts/frozen/auth-contract-v1.json
  - contracts/openapi/**
  - contracts/schemas/**
  - contracts/generated/**
  - server/**
  - src/**
  - ai/**
  - database/**
contract_mutation: false
cross_layer_mutation: false
generated_paths: []
supporting_changes:
  - path: docs/quality/auth-remediation-test-contract.md
    necessity: Correct the predecessor hash/EOL explanation to match the protected bytes and reviewed guard algorithm.
    intent_preserved: Documentation alignment only; no frozen contract, auth policy or public API change.
    validation: Verify both protected manifest hashes and run docs and contract checks.
  - path: docs/report/current-state.md
    necessity: Replace stale C1 acceptance and validation claims after the material contract-guard repair.
    intent_preserved: Empirical current-state reporting only; no contract or product behavior change.
    validation: Re-read the living snapshot after gates and report only observed results.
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

# AUTH-CONTRACT-GUARD-02: Predecessor SHA-256 Normalization & Fail-Closed Contract Guard

## Objective

Remediate and harden the contract governance validator (`scripts/contracts.mjs`) to verify successor freeze predecessor integrity via SHA-256 hash matching with newline normalization (CRLF -> LF), strictly validate predecessor metadata, enforce fail-closed execution for active FROZEN successors, and ensure CLI exit code 1 on any failure without swallowing errors. Cover all 10 governance test cases (`AUTH-CG-001` through `AUTH-CG-010`) while keeping frozen contract files byte-identical.

## Context

Authoritative user request under `## 2026-10-10T03:01:49Z` specifies task `AUTH-CONTRACT-GUARD-02`.
Previous contract milestone `AUTH-CONTRACT-01` created successor manifest `contracts/frozen/auth-contract-v1.json` referencing predecessor `contracts/frozen/control-script-v1.json`.
However, the initial validator implementation in `scripts/contracts.mjs`:
1. Swallowed errors in successor validation: `if (err && typeof err === 'object' && 'code' in err && err.code !== 'ENOENT') throw err;` silently caught `SyntaxError` (malformed JSON) and standard `Error` (missing `.code`), as well as ignoring missing `auth-contract-v1.json` (`ENOENT`).
2. Omitted predecessor SHA-256 calculation: `validateSuccessorFreeze` checked `taskId`, `schemaVersion`, and `baselineSecurity`, but did not compute or compare `predecessor.sha256`.
3. Did not normalize newlines: on Windows, files checked out with CRLF yield a different raw byte SHA-256 (`44c39500...`) than LF (`e01ecd33...`).
4. Lacked fail-closed CLI exit handling in `runContracts`: unhandled failures did not guarantee actionable diagnostics and explicit `process.exit(1)`.

This task establishes rock-solid governance verification without modifying any frozen contract files or runtime code.

## Audit Before Change

1. Verified `contracts/frozen/control-script-v1.json` on disk contains CRLF line endings on Windows with raw SHA-256 `44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5`, and normalized LF SHA-256 `e01ecd335de0fe05c9a228943d3ea0699bff271a2937afede22e8345abca1fd1`.
2. Verified `contracts/frozen/auth-contract-v1.json` has `predecessor.sha256` = `"44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5"`.
3. Audited `scripts/contracts.mjs` lines 92-102 (`validateSuccessorFreeze`) and 147-153 (`runContracts` successor loading), identifying silent error swallowing and missing SHA-256 validation.
4. Confirmed that both frozen contract files are `HARD_PROTECTED` and must remain byte-identical.
5. Confirmed that candidate test cases `AUTH-CG-001` to `AUTH-CG-010` are documented in `docs/quality/auth-remediation-test-contract.md`.

Reopened by the user's 2026-10-10 request to implement the independent audit's missing
`AUTH-CG-004`/`AUTH-CG-010` guards and complete the remaining case assertions. The repair
preserves the same task type, allowed paths and hard protections.

## Scope

- Hardening `scripts/contracts.mjs`:
  - Implement predecessor SHA-256 calculation with CRLF -> LF (`\r\n` -> `\n`) normalization. Match against `manifest.predecessor.sha256` (supporting canonical normalized LF hash and reference CRLF hash, so both LF and CRLF checkouts validate).
  - Strictly validate all predecessor metadata fields: `taskId`, `schemaVersion`, `baselineSecurity`, `manifestPath`, and predecessor `status` (`FROZEN`).
  - Enforce active FROZEN successor presence: if predecessor is `FROZEN`, successor file must exist and parse as valid JSON.
  - Fail-closed CLI execution in `runContracts`: any parse error, I/O error, or validation error must output diagnostics and terminate with `process.exit(1)`.
- Authoring test suite in `tests/governance/control-script-contract.test.mjs`:
  - Implement comprehensive coverage for `AUTH-CG-001` through `AUTH-CG-010`.
  - Assert both helper function behavior and actual CLI exit code (`0` vs `1`).

## Out of Scope

- Modifying `contracts/frozen/control-script-v1.json` or `contracts/frozen/auth-contract-v1.json` (strictly forbidden; byte-identical preservation required).
- Modifying `contracts/openapi/**`, `contracts/schemas/**`, or generated types.
- Modifying backend runtime code in `server/**`.
- Public contract activation or API endpoint modification (reserved for `AUTH-CONTRACT-ACTIVATE`).

## Allowed Paths

- `tasks/AUTH-CONTRACT-GUARD-02.md`
- `scripts/contracts.mjs`
- `tests/governance/control-script-contract.test.mjs`

## Protected Paths

- `contracts/frozen/control-script-v1.json`
- `contracts/frozen/auth-contract-v1.json`
- `contracts/openapi/**`
- `contracts/schemas/**`
- `contracts/generated/**`
- `server/**`
- `src/**`
- `ai/**`
- `database/**`

## Implementation Requirements

1. **Predecessor SHA-256 Verification with EOL Normalization**:
   - In `scripts/contracts.mjs`, calculate SHA-256 of predecessor raw content after replacing `\r\n` with `\n`.
   - Also account for reference hash so that both LF checkouts and CRLF checkouts successfully validate against `manifest.predecessor.sha256`.
   - Reject any corrupted, tampered, or mismatched predecessor content with explicit error: `Predecessor sha256 mismatch`.

2. **Metadata Validation**:
   - Validate `successorManifest.predecessor` exists.
   - Validate `successorManifest.predecessor.taskId === predecessorManifest.taskId`.
   - Validate `successorManifest.predecessor.schemaVersion === predecessorManifest.schemaVersion`.
   - Validate `successorManifest.predecessor.baselineSecurity === predecessorManifest.baseline.security`.
   - Validate predecessor status is `'FROZEN'`.
   - Validate `successorManifest.predecessor.manifestPath` is present and matches the predecessor location.
   - Validate `successorManifest.status` is either `'REVIEW'` or `'FROZEN'`.

3. **Active FROZEN Successor Enforcement**:
   - If predecessor manifest is `FROZEN`, loading successor contract `contracts/frozen/auth-contract-v1.json` must NOT swallow `ENOENT`, `SyntaxError`, or any validation error.
   - Any failure loading or validating the active successor must cause an immediate error.

4. **Fail-Closed CLI Runner**:
   - In `scripts/contracts.mjs`, wrap CLI invocation with top-level try/catch.
   - On error, log detailed diagnostic to stderr/stdout and terminate process with `process.exit(1)`.
   - Ensure child process executions in tests observe non-zero exit codes on bad fixtures.

## Stop Conditions

- Any requirement to modify `contracts/frozen/control-script-v1.json` or `contracts/frozen/auth-contract-v1.json`.
- Any requirement to modify `contracts/openapi/**` or `contracts/schemas/**`.
- Any requirement to touch `server/**` or database files.
- Inability to achieve exit code 1 on corrupted fixtures or exit code 0 on valid fixtures.

## Validation Commands

```bash
# 1. Contract validation
npm run contracts:validate

# 2. Contract check (including generated types verification)
npm run contracts:check

# 3. Governance test suite
npm run test:governance

# 4. Architecture boundaries check
npm run boundaries:check
```

## Acceptance Criteria

### Contract Integrity
- [x] `contracts/frozen/control-script-v1.json` is byte-identical to baseline.
- [x] `contracts/frozen/auth-contract-v1.json` is byte-identical to baseline.
- [x] No OpenAPI or schema files modified.

### Functional & Governance Verification
- [x] All 10 test cases `AUTH-CG-001` through `AUTH-CG-010` implemented and passing.
- [x] Forged predecessor SHA-256 or metadata mismatches cause helper to throw and CLI to exit code 1.
- [x] SHA-256 verification normalizes CRLF -> LF before computing hash.
- [x] Missing or malformed successor causes CLI to fail closed with exit code 1.

### Repository Gates
- [x] `npm run contracts:validate` — PASS.
- [x] `npm run contracts:check` — PASS.
- [x] `npm run test:governance` — PASS.
- [x] `npm run boundaries:check` — PASS.

## Final Report Format

Follow the standard AGENTS.md completion format:
- TASK: AUTH-CONTRACT-GUARD-02
- TYPE: CONTRACT
- STATUS: DONE / PARTIAL / BLOCKED
- SUMMARY: Concise description of guard hardening and test results.
- FILES CHANGED: Exact list of modified files within allowed_paths.
- ALLOWED PATH VIOLATIONS: None.
- PROTECTED PATH MODIFICATIONS: None.
- CONTRACT MODIFICATIONS: None.
- OUT-OF-SCOPE CHANGES: None.
- VALIDATION: Output of `contracts:validate`, `contracts:check`, `test:governance`, and `boundaries:check`.
- BLOCKERS: Any genuine unresolved items (or None).
- FOLLOW-UP TASKS: Smallest concrete next step.

## Final Report

- **TASK**: AUTH-CONTRACT-GUARD-02
- **TYPE**: CONTRACT
- **STATUS**: DONE
- **SUMMARY**: Repaired the independently reproduced C1 gaps. The guard now requires the exact predecessor path, verifies its SHA across LF/CRLF checkouts, and compares the full reviewed Auth V1 manifest against an independent canonical digest (with only the permitted REVIEW/FROZEN status normalized). Missing, malformed and unreviewed inputs fail closed. All ten AUTH-CG IDs include the required observable positive/negative paths; valid-JSON predecessor tampering reaches the SHA diagnostic.
- **FILES CHANGED**:
  - `tasks/AUTH-CONTRACT-GUARD-02.md`
  - `scripts/contracts.mjs`
  - `tests/governance/control-script-contract.test.mjs`
  - `docs/quality/auth-remediation-test-contract.md` (recorded documentation support)
  - `docs/report/current-state.md` (recorded living-state support)
- **ALLOWED PATH VIOLATIONS**: None; reviewed local before-edit scope baseline reports only the three primary paths and two recorded documentation support paths changed.
- **PROTECTED PATH MODIFICATIONS**: None in this repair. The predecessor raw SHA remains `44c39500de49fac7944f7888c1fe7c3595c726d0afe7d40e6e36dd3e52e347b5`; successor raw SHA remains `e63d3f3709e6fa5d4336173228f3bde83ce0ed24e0a5b88da56aad6007987899`. The successor is untracked, so preservation is attested only against this repair's local pre-edit snapshot, not a committed Git baseline.
- **CONTRACT MODIFICATIONS**: None
- **OUT-OF-SCOPE CHANGES**: None
- **VALIDATION**:
  - Before validator repair: automated AUTH-CG-004/010 test run RED 0/2 on wrong nonempty path and changed `AUTH_MODE.enum`; details and original dirty baseline are in `.agent-runs/AUTH-CONTRACT-GUARD-02-repair/`.
  - `npm.cmd run contracts:validate`: PASS (exit 0; public/internal-ai).
  - `npm.cmd run contracts:check`: PASS (exit 0; public/internal-ai).
  - `npm.cmd run boundaries:check`: PASS (exit 0).
  - `npm.cmd run test:governance -- --test-concurrency=1`: final PASS (exit 0; 114/114, including 23/23 Control Script tests and AUTH-CG-001..010). One earlier repeat hit an unrelated Fastify child-process timeout; the final complete run passed.
  - `npm.cmd run lint`: PASS (exit 0; ten existing React Fast Refresh warnings in FE files).
  - `node scripts/check-task-scope.mjs --task AUTH-CONTRACT-GUARD-02 --baseline .agent-runs/AUTH-CONTRACT-GUARD-02-repair/scope-baseline.json`: PASS, five task-local/support paths; pre-existing mixed dirty paths preserved.
  - `git diff --check -- scripts/contracts.mjs tests/governance/control-script-contract.test.mjs docs/report/current-state.md`: PASS.
  - `npm.cmd run docs:check`: FAIL on 30 pre-existing copied teamwork-skill links outside this CONTRACT task; GOV cleanup remains separate.
  - `npm.cmd run typecheck`: started but interrupted after no output/progress; this task changes JavaScript governance and Markdown only, and the required C1 gates above passed.
- **BLOCKERS**: None for C1. The copied-skill links block the broader documentation gate, not this guard repair.
- **FOLLOW-UP TASKS**: `AUTH-CONTRACT-ACTIVATE-03` for active public Auth contract decisions; `AUTH-BE-02` for runtime negative paths after C2; GOV link repair for the 30 copied-skill links.
- **CURRENT-STATE UPDATED**: YES, with C1 evidence and the remaining A0/GOV limits.

## Active teamwork summary

AUTH-MERGE-01 mechanically remapped `required_reading` to existing canonical sources. Original scope, status, frozen decisions and historical report text remain intact; retired paths and their exact content remain available in the pre-merge Git parent.
