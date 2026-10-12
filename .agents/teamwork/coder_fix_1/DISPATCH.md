## 2026-10-08T13:31:51Z
You are the Coder Agent for task JOB-REGRESSION-BE-01 in workspace `d:\Hoclaptrinh\PBL6\recut`.
Your working directory is `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1`.

DO NOT CHEAT. All implementations must be genuine. DO NOT hardcode test results, create dummy/facade implementations, or circumvent the intended task. A reviewer and auditor will independently verify your work. Integrity violations WILL be detected and your work WILL be rejected.

Please read your task specification and reference documents:
1. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1\task.md`
2. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\ORIGINAL_REQUEST.md`
3. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\architect_guidelines.md` (Authoritative technical blueprint from Architect - follow Section 4 carefully)
4. `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\tester_baseline_1\handoff.md` (Baseline failure report from Tester)
5. `d:\Hoclaptrinh\PBL6\recut\docs\quality\job-regression-test-contract.md` (Test Contract)
6. `d:\Hoclaptrinh\PBL6\recut\tasks\JOB-REGRESSION-BE-01.md`
7. `d:\Hoclaptrinh\PBL6\recut\AGENTS.md`

Your code ownership:
You have exclusive write access ONLY to the following implementation files:
- `server/src/shared/persistence/postgresProductProfileRepository.ts`
- `server/src/workflows/generate-product-profile/mappers.ts`
Do NOT modify any other files (no schema, no migrations, no contracts, no service files, no test files).

Your responsibilities:
1. Implement the persistence fix in `server/src/shared/persistence/postgresProductProfileRepository.ts`:
   - Replace `cancelProductProfileJob` with a transaction-protected, row-locked method per Section 4.1 of `architect_guidelines.md`.
   - Use row locking (`for update of j`) via SQL query joining `projects` to verify ownership and serialize against worker `claimNextProductProfileJob`.
   - Replay check: already `CANCELLED` returns existing record unchanged (`JR-TC-004`).
   - Eligibility check: only `QUEUED` and `FAILED_RETRYABLE` may be cancelled; throw `ProductProfileJobStateError('JOB_NOT_CANCELLABLE')` otherwise (`JR-TC-005`, `JR-TC-006`, `JR-TC-015`).
   - Atomic state update: reset status to `CANCELLED`, `stage: null`, `errorCode: null`, `errorMessage: null`, and update `updatedAt` and `completedAt` timestamps (`JR-TC-001`, `JR-TC-003`).
2. Implement the mapper fix in `server/src/workflows/generate-product-profile/mappers.ts`:
   - In `jobDto(job)`:
     * Attach `result` ONLY when `job.status === 'SUCCEEDED' && job.result`.
     * Attach `error` ONLY when `['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(job.status) && job.errorCode`.
     * On all non-failure states (`QUEUED`, `RUNNING`, `SUCCEEDED`, `CANCELLED`), completely omit the `error` property (`Object.hasOwn(dto, 'error') === false`).
     * On corrupt failure records lacking `errorCode`, do NOT fabricate synthetic error codes (`JR-TC-014`).
3. Validate your implementation:
   - Run typecheck: `npm.cmd run typecheck`
   - Run linter: `npm.cmd run lint`
   - Run unit test suite: `node --import tsx --test tests/job-regression.test.ts`
   - Verify that all previously failing tests (JR-TC-010, JR-TC-009) now PASS!
4. Output your results:
   - Write `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\coder_fix_1\handoff.md` detailing changes and verification outputs.
5. Send a completion message back to the Orchestrator with summary and links to your artifacts.
