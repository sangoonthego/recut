# Handoff Report — Phase 1: Architectural Guidelines & Blueprint
## Task: JOB-REGRESSION-BE-01

**From**: Architect Agent (`architect_plan_1`)  
**To**: Orchestrator Agent (`a1ad89b3-0784-4ce5-88b4-14e89b08d78f`), Tester Agent, Coder Agent  
**Date**: 2026-10-08  
**Working Directory**: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1`  
**Handoff Type**: Hard (Phase 1 Complete)  

---

## 1. Observation

1. **Repository & Task Context**:
   - `tasks/JOB-REGRESSION-BE-01.md`: Status is `DRAFT`, owner is `BE`, `allowed_paths` strictly constrained to:
     * `tasks/JOB-REGRESSION-BE-01.md`
     * `server/src/shared/persistence/postgresProductProfileRepository.ts`
     * `server/src/workflows/generate-product-profile/mappers.ts`
     * `tests/job-regression.test.ts`
     * `tests/database/job-regression.test.ts`
     * `docs/report/current-state.md`
   - Git HEAD commit: `ff3a94a283a73eb154c7bcd1deed70e42dd7b849`.
   - Test Contract hash (`docs/quality/job-regression-test-contract.md` SHA256):
     `344603A2F12D8BF8C2CB7C58AC7AD5AC78021B41633A647942C6BE4F1A797D52`.

2. **Persistence Defect (`postgresProductProfileRepository.ts:296-304`)**:
   - Lines 301–303:
     ```typescript
     const [row] = await this.database.update(jobs).set({ status: 'CANCELLED', stage: null, updatedAt: now(), completedAt: now() })
       .where(eq(jobs.id, jobId)).returning();
     ```
     Observed: When cancelling a `FAILED_RETRYABLE` job, `errorCode` and `errorMessage` are NOT set to `null`.
   - Concurrency: `cancelProductProfileJob` reads `status` via un-locked `getOwnedProductProfileJob`, checks status in-memory, then runs an unconditional `update(jobs).where(eq(jobs.id, jobId))` without row locking or conditional `where` guard.
   - Conversely, `claimNextProductProfileJob` (lines 273–282) executes:
     ```sql
     select id from jobs where jobType = 'PRODUCT_PROFILE' and status = 'QUEUED'
     order by createdAt asc for update skip locked limit 1
     ```
     followed by `update(jobs).set({ status: 'RUNNING', ... })`. If a worker claims the row concurrently, cancel overwrites `RUNNING` back to `CANCELLED`.

3. **Mapper Defect (`server/src/workflows/generate-product-profile/mappers.ts:23-42`)**:
   - Lines 33–40:
     ```typescript
     if (job.stage) base.stage = job.stage;
     if (job.result) base.result = job.result;
     if (job.errorCode) base.error = {
       code: job.errorCode,
       message: job.errorMessage ?? 'Product Profile generation failed.',
       details: {},
       requestId: `job_${job.id}`,
       retryable: job.status === 'FAILED_RETRYABLE',
     };
     ```
     Observed: `base.error` is populated whenever `job.errorCode` exists, regardless of `job.status`.
   - Contract Schema (`contracts/schemas/foundation.json`, lines 614–618):
     ```json
     {
       "if": { "properties": { "state": { "enum": ["FAILED_RETRYABLE", "FAILED_FINAL"] } } },
       "then": { "required": ["error"] },
       "else": { "not": { "required": ["error"] } }
     }
     ```
     Observed: On non-failure states (`QUEUED`, `RUNNING`, `SUCCEEDED`, `CANCELLED`), the schema contains `"else": { "not": { "required": ["error"] } }`. Emitting `error` violates the schema.
   - Fastify Outbound Validation (`server/src/fastify-app.ts:24-34`):
     ```typescript
     function send(reply: FastifyReply, status: number, schema: SchemaName, value: unknown) {
       try {
         validateContract(schema, value);
       } catch (error) {
         throw new AppError(500, 'INTERNAL_ERROR', 'An internal error occurred.', { ... });
       }
       return reply.code(status).send(value);
     }
     ```
     Observed: When `validateContract('Job', value)` fails, Fastify returns HTTP 500 `INTERNAL_ERROR`.

4. **Harness & Existing Test Executions**:
   - Node test runner command `node --import tsx --test tests/product-profile.test.ts` passed 4/4 tests.
   - Node test runner command `node --import tsx --test tests/error-handling.test.ts` passed 12/12 tests.
   - Testcontainers PostgreSQL image in `tests/database/foundation.test.ts` is `pgvector/pgvector:0.8.6-pg18-bookworm` with `process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true'`.

---

## 2. Logic Chain

1. **Bug Mechanism Trace**:
   - From Observation 2: Cancelling a `FAILED_RETRYABLE` job leaves `errorCode` in the database.
   - From Observation 3: The mapper `jobDto` reads `errorCode` and blindly generates `base.error`.
   - From Observation 3: Schema `foundation.json` forbids `error` on `CANCELLED`.
   - From Observation 3: Fastify `send()` validates `Job` schema, throws `ContractViolation`, and returns 500 `INTERNAL_ERROR`.
   - Consequently, user cancellation returns 500, and subsequent GET requests for the job or product profile also return 500.

2. **Race Condition Trace**:
   - From Observation 2: If a user calls cancel on a `QUEUED` job while worker claims it:
     * Worker locks row, updates status to `RUNNING`, and commits.
     * Cancel has no row lock and does not verify status in the update query; it runs `update(jobs).set({ status: 'CANCELLED' }).where(eq(jobs.id, jobId))`.
     * `RUNNING` is overwritten with `CANCELLED`.
   - Under `JR-TC-005` and `JR-TC-015`, `RUNNING` is strictly non-cancellable (must return 409 `JOB_NOT_CANCELLABLE`).
   - Therefore, `cancelProductProfileJob` MUST execute inside a database transaction with row-level locking (`for update of j`) or conditional update, serializing against the worker. If status is `RUNNING`, it must throw `ProductProfileJobStateError('JOB_NOT_CANCELLABLE')`.

3. **Mapper Isolation Requirement**:
   - From Observation 3: In `jobDto`, `base.error` must ONLY be attached when `['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(job.status) && job.errorCode`.
   - On non-failure states (`CANCELLED`, `QUEUED`, `RUNNING`, `SUCCEEDED`), `error` property must be completely omitted (`Object.hasOwn(dto, 'error') === false`).
   - On `SUCCEEDED`, `result` is attached only if present. On non-success, `result` must never be attached.
   - On corrupted failure missing `errorCode`, `jobDto` must NOT fabricate a synthetic code (`JR-TC-014`). Fastify outbound validation will safely catch the missing error and return 500 `INTERNAL_ERROR` without leaking secrets.

---

## 3. Caveats

1. **Docker Environment Dependency**:
   - Testcontainers PostgreSQL requires an active Docker daemon.
   - If Docker is stopped on the host, `tests/database/job-regression.test.ts` will report environment `UNAVAILABLE`.
   - The Tester Agent must explicitly distinguish `UNAVAILABLE` from behavioral `RED`.
   - Unit tests in `tests/job-regression.test.ts` (using Fastify inject and fake service) do NOT require Docker and can always run independently.
2. **Schema & Migration Protection**:
   - No database schema or migration changes are authorized. All fixes must fit strictly within existing tables and queries.
3. **Adjacent Modules**:
   - Creative Angle, Creative Setup, and Control Script are completely out of scope and must not be touched.

---

## 4. Conclusion

The root causes are fully diagnosed and concrete blueprints are established:
1. **Tester Agent Action**:
   - Create `tests/job-regression.test.ts` and `tests/database/job-regression.test.ts` covering all 15 test groups (`JR-TC-001` through `JR-TC-015`) per `docs/quality/job-regression-test-contract.md`.
   - Run the pre-change baseline: empirically record behavioral RED on `JR-TC-001`, `JR-TC-009`, `JR-TC-010`.
   - Hand off baseline evidence to Coder Agent.
2. **Coder Agent Action**:
   - Implement the transaction-wrapped, row-locked `cancelProductProfileJob` in `server/src/shared/persistence/postgresProductProfileRepository.ts`.
   - Implement strict state-isolated `jobDto` in `server/src/workflows/generate-product-profile/mappers.ts`.
   - Hand off to Tester Agent for test execution and feedback loop.
3. **Artifact Location**:
   - Detailed blueprint and code templates: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1\architect_guidelines.md`.

---

## 5. Verification Method

1. **Baseline Execution (Tester)**:
   ```powershell
   node --import tsx --test tests/job-regression.test.ts
   node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
   ```
   *Pass Criteria for Baseline*: `JR-TC-001`, `JR-TC-009`, `JR-TC-010` fail due to behavioral assertions; no unexpected syntax/import errors.

2. **Final Focused Verification (Coder / Tester)**:
   ```powershell
   node --import tsx --test tests/job-regression.test.ts
   node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
   ```
   *Pass Criteria*: 15/15 test groups PASS.

3. **Full Quality Gates (Architect Final Review)**:
   ```powershell
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd run contracts:check
   npm.cmd run contracts:validate
   npm.cmd run boundaries:check
   npm.cmd run task:check -- --task JOB-REGRESSION-BE-01
   git -c safe.directory=D:/Hoclaptrinh/PBL6/recut diff --check
   ```
