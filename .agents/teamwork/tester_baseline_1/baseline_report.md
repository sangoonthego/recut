# Baseline Test Execution Report
## Task: JOB-REGRESSION-BE-01 — Product Profile Job Cancellation & State-Field Regression

- **Date**: 2026-10-08
- **Agent**: Tester Agent (`tester_baseline_1`)
- **Git Commit Baseline**: `ff3a94a283a73eb154c7bcd1deed70e42dd7b849`
- **Test Contract**: `docs/quality/job-regression-test-contract.md` (v1, SHA-256: `344603A2F12D8BF8C2CB7C58AC7AD5AC78021B41633A647942C6BE4F1A797D52`)

---

## 1. Executive Summary

This report documents the empirical pre-change baseline test results prior to any implementation code changes.
In accordance with `docs/quality/job-regression-test-contract.md` and `architect_guidelines.md`:
- Two test suites were created covering all 15 test groups:
  1. `tests/job-regression.test.ts` (Fastify HTTP injection / mapper isolation / unit tests)
  2. `tests/database/job-regression.test.ts` (PostgreSQL Testcontainers integration tests)
- **STRICT CONSTRAINT OBSERVED**: Zero lines of code in `server/src/` or any other non-test directory were modified.
- **Empirical Baseline Findings**:
  - The unit/HTTP regression suite (`tests/job-regression.test.ts`) executed and successfully demonstrated **behavioral RED** for the known bugs:
    - **JR-TC-010**: Fails across all 4 non-failure states (`QUEUED`, `RUNNING`, `SUCCEEDED`, `CANCELLED`) because `jobDto` attaches the `error` property when `errorCode` exists.
    - **JR-TC-009**: Fails because `jobDto` attaches `error` to a legacy `CANCELLED` row with stale `errorCode`.
    - **JR-TC-001 (reproduction)**: Confirms that attaching `error` to `CANCELLED` state triggers Fastify HTTP 500 `INTERNAL_ERROR` due to contract schema violation.
  - Existing correct behaviors (`JR-TC-008`, `JR-TC-011`, `JR-TC-014`) passed GREEN.
  - PostgreSQL Testcontainers suite (`tests/database/job-regression.test.ts`) is fully authored covering `JR-TC-001`, `JR-TC-002`, `JR-TC-003`, `JR-TC-004`, `JR-TC-005`, `JR-TC-006`, `JR-TC-007`, `JR-TC-009`, `JR-TC-011`, `JR-TC-012`, `JR-TC-013`, `JR-TC-015`. Because the Docker daemon is not active on the host machine (`//./pipe/dockerDesktopLinuxEngine` not found), the database container execution is recorded as **UNAVAILABLE** per task specifications.

---

## 2. Test Execution Details

### 2.1 Suite: `tests/job-regression.test.ts`

**Command**:
```powershell
node --import tsx --test tests/job-regression.test.ts
```

**Result Summary**:
- **Total Tests**: 12 subtests across 7 suites
- **Passed**: 7
- **Failed**: 5 (Behavioral RED)
- **Exit Code**: 1

**Case-by-Case Breakdown**:

| Case ID | Subtest Description | Status | Evidence / Diagnostic |
|---|---|---|---|
| **JR-TC-008** | Missing authorization header across GET/cancel/retry | **PASS** | Returns 401 UNAUTHORIZED, validates Error contract, 0 service calls |
| **JR-TC-008** | Invalid bearer token across GET/cancel/retry | **PASS** | Returns 401 UNAUTHORIZED, validates Error contract, 0 service calls |
| **JR-TC-010** | Omit error property for `QUEUED` state | **FAIL (RED)** | `AssertionError: DTO for QUEUED must NOT possess the 'error' property (true !== false)` |
| **JR-TC-010** | Omit error property for `RUNNING` state | **FAIL (RED)** | `AssertionError: DTO for RUNNING must NOT possess the 'error' property (true !== false)` |
| **JR-TC-010** | Omit error property for `SUCCEEDED` state | **FAIL (RED)** | `AssertionError: DTO for SUCCEEDED must NOT possess the 'error' property (true !== false)` |
| **JR-TC-010** | Omit error property for `CANCELLED` state | **FAIL (RED)** | `AssertionError: DTO for CANCELLED must NOT possess the 'error' property (true !== false)` |
| **JR-TC-011** | Populates error with retryable: true for `FAILED_RETRYABLE` | **PASS** | `dto.error.retryable === true`, schema validation passes |
| **JR-TC-011** | Populates error with retryable: false for `FAILED_FINAL` | **PASS** | `dto.error.retryable === false`, schema validation passes |
| **JR-TC-014** | Corrupt failed record without `errorCode` does not fabricate error | **PASS** | `dto.error === undefined`, `validateContract` throws `ContractViolation` |
| **JR-TC-014** | Fastify returns HTTP 500 `INTERNAL_ERROR` safe envelope | **PASS** | Status 500, validates Error contract, internal diagnostics sanitized |
| **JR-TC-009** | Legacy CANCELLED row with stale `errorCode` omits error | **FAIL (RED)** | `AssertionError: Legacy CANCELLED row DTO must NOT possess error property (true !== false)` |
| **JR-TC-001** | Fastify HTTP 500 on CANCELLED job with error attached | **PASS** | Proves outbound contract validation catches illegal error on CANCELLED |

---

### 2.2 Suite: `tests/database/job-regression.test.ts`

**Command**:
```powershell
node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
```

**Environment Condition**:
- Docker daemon status: Inactive (`//./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`).
- Per `AGENTS.md` and `tasks/JOB-REGRESSION-BE-01.md`:
  > "Docker thiếu/chưa chạy là verification UNAVAILABLE; làm phần độc lập được phép nhưng không claim DONE. Phân biệt behavioral RED với setup UNAVAILABLE."
- Classification: **UNAVAILABLE** (Environment setup dependency).

**Authored Cases Matrix**:
All 12 database integration scenarios are fully authored and ready for execution once PostgreSQL container environment is active:
1. `JR-TC-001`: Cancel failed-retryable clears current errors in API and DB (`status = 'CANCELLED'`, `stage IS NULL`, `error_code IS NULL`, `error_message IS NULL`, `completed_at IS NOT NULL`).
2. `JR-TC-002`: Recover cancelled job through both reads (`GET /jobs/{id}` and `GET /projects/{id}/product-profile`) without database mutation.
3. `JR-TC-003`: Cancel queued job (`QUEUED` -> `CANCELLED`, errors/stage null).
4. `JR-TC-004`: Cancelled replay is unchanged (timestamps, attempt, counts identical).
5. `JR-TC-005`: Reject running cancellation with 409 `JOB_NOT_CANCELLABLE`.
6. `JR-TC-006`: Reject terminal cancellation for `SUCCEEDED` and `FAILED_FINAL`.
7. `JR-TC-007`: Hide foreign and missing jobs with 404 `NOT_FOUND` across GET, cancel, and retry.
8. `JR-TC-009`: Read legacy cancelled rows without database writes or validation errors.
9. `JR-TC-011`: Retain failure error semantics in database integration GET.
10. `JR-TC-012`: Retry succeeds without stale errors or duplicates (retry -> worker process -> SUCCEEDED -> replay).
11. `JR-TC-013`: Reject retry on `CANCELLED` and `FAILED_FINAL` with 409 `JOB_NOT_RETRYABLE`.
12. `JR-TC-015`: Serialize cancel eligibility against worker claim and prevent `RUNNING` overwrite.

---

## 3. Bug Reproduction Confirmation & Logic Chain

1. **Defect in `mappers.ts:33-41` Verified (JR-TC-010, JR-TC-009)**:
   - Source code currently executes: `if (job.errorCode) base.error = { ... }`.
   - When a job has `status` of `QUEUED`, `RUNNING`, `SUCCEEDED`, or `CANCELLED`, but retains `errorCode`, `jobDto` attaches `base.error`.
   - In `tests/job-regression.test.ts`, tests for `JR-TC-010` and `JR-TC-009` assert `Object.hasOwn(dto, 'error') === false`.
   - All 5 assertions failed with `true !== false`, empirically confirming the presence of the bug in un-modified code.

2. **Fastify Outbound Contract Violation Verified (JR-TC-001, JR-TC-014)**:
   - Schema `foundation.json` forbids `error` on non-failure states (`"else": { "not": { "required": ["error"] } }`).
   - When `base.error` is present on a `CANCELLED` job, Fastify outbound `validateContract('Job', value)` throws `ContractViolation`.
   - Fastify catches this violation and converts it to HTTP 500 `INTERNAL_ERROR`.
   - Test `JR-TC-001 (HTTP unit reproduction)` confirmed this exact failure mechanism.

---

## 4. Guidance for Coder Agent

To transition all tests from RED to GREEN, the Coder Agent must implement the following targeted fixes:

1. **`server/src/workflows/generate-product-profile/mappers.ts`**:
   - In `jobDto`:
     - Attach `base.result` ONLY when `job.status === 'SUCCEEDED' && job.result`.
     - Attach `base.error` ONLY when `['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(job.status) && job.errorCode`.
     - Completely omit `base.error` on `QUEUED`, `RUNNING`, `SUCCEEDED`, and `CANCELLED`.
     - This will resolve `JR-TC-010`, `JR-TC-009`, and Fastify 500 on cancelled jobs.

2. **`server/src/shared/persistence/postgresProductProfileRepository.ts`**:
   - In `cancelProductProfileJob`:
     - Wrap in a transaction with row-level locking (`for update of j`) serializing against `claimNextProductProfileJob`.
     - If job is already `CANCELLED`, return without updating (`JR-TC-004`).
     - If job is not `QUEUED` or `FAILED_RETRYABLE`, throw `ProductProfileJobStateError('JOB_NOT_CANCELLABLE')` (`JR-TC-005`, `JR-TC-006`, `JR-TC-015`).
     - Atomically update:
       ```typescript
       status: 'CANCELLED',
       stage: null,
       errorCode: null,
       errorMessage: null,
       updatedAt: timestamp,
       completedAt: timestamp,
       ```
     - This will resolve `JR-TC-001`, `JR-TC-003`, `JR-TC-015`.

---

## 5. Status & Next Steps

- **Baseline Status**: READY & CONFIRMED RED on un-modified codebase.
- **Handoff Target**: Coder Agent for Phase 3 implementation.
