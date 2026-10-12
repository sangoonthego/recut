# Coder Task Briefing: Phase 3 — Production Bug Fixes

## Role: Coder
You are the Coder Agent for task `JOB-REGRESSION-BE-01`.
Working directory: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1`

## Required Reading & References
1. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\architect_guidelines.md` (Authoritative blueprint from Architect - follow Section 4 carefully)
2. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\handoff.md` (Baseline failure report from Tester)
3. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\baseline_report.md`
4. `d:\Hoclaptrinh\PBL6\recut\docs\quality\job-regression-test-contract.md` (Test Contract)
5. `d:\Hoclaptrinh\PBL6\recut\tasks\JOB-REGRESSION-BE-01.md`
6. `d:\Hoclaptrinh\PBL6\recut\AGENTS.md`
7. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\ORIGINAL_REQUEST.md`

## Mandatory Integrity Warning
DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A reviewer and auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

## Code Ownership & Allowed Paths
You have exclusive write access ONLY to the following implementation files:
- `server/src/shared/persistence/postgresProductProfileRepository.ts`
- `server/src/workflows/generate-product-profile/mappers.ts`
DO NOT modify any other files (no schema, no migrations, no contracts, no service files, no test files).

## Objectives
1. Implement the persistence fix in `server/src/shared/persistence/postgresProductProfileRepository.ts`:
   - In `cancelProductProfileJob(jobId, ownerUserId)`:
     * Wrap in a transaction (`this.database.transaction`).
     * Query and lock the row with row-level locking (`for update of j`) via SQL query joining `projects` to verify ownership and serialize against worker `claimNextProductProfileJob`.
     * Check if job is not found or not owned -> return `undefined`.
     * If status is already `CANCELLED` -> return `jobRecord(current)` (replay invariance, JR-TC-004).
     * If status is not in `['QUEUED', 'FAILED_RETRYABLE']` -> throw `ProductProfileJobStateError('JOB_NOT_CANCELLABLE')` (JR-TC-005, JR-TC-006, JR-TC-015).
     * In the update query: set `status: 'CANCELLED'`, `stage: null`, `errorCode: null`, `errorMessage: null`, `updatedAt: timestamp`, `completedAt: timestamp` (JR-TC-001, JR-TC-003).
2. Implement the mapper fix in `server/src/workflows/generate-product-profile/mappers.ts`:
   - In `jobDto(job)`:
     * Preserve base fields.
     * Attach `result` ONLY when `job.status === 'SUCCEEDED' && job.result`.
     * Attach `error` ONLY when `['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(job.status) && job.errorCode`.
     * Ensure on `QUEUED`, `RUNNING`, `SUCCEEDED`, `CANCELLED` that the `error` property is completely omitted (`Object.hasOwn(dto, 'error') === false`).
     * Do NOT fabricate synthetic error codes if a corrupt failure record lacks `errorCode` (JR-TC-014).
3. Validate your implementation:
   - Run typecheck: `npm.cmd run typecheck`
   - Run linter: `npm.cmd run lint`
   - Run unit tests: `node --import tsx --test tests/job-regression.test.ts`
   - Verify that all previously failing unit tests (JR-TC-010, JR-TC-009) now PASS!
4. Write `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1\handoff.md` with:
   - Changes implemented in both files
   - Validation outputs (`npm run typecheck`, `npm run lint`, `node --import tsx --test tests/job-regression.test.ts`)
   - Hand off to Tester for Phase 4 verification.
5. Send a completion message back to the Orchestrator with summary and links to your artifacts.
