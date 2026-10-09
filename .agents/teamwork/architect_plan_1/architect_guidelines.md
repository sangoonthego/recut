# Architectural Guidelines & Technical Blueprint
## Task: JOB-REGRESSION-BE-01 — Product Profile Job Cancellation & State-Field Regression

**Author**: Architect Agent  
**Date**: 2026-10-08  
**Working Directory**: `d:\Hoclaptrinh\PBL6\recut\.agents\teamwork\architect_plan_1`  
**Target Roles**: Tester Agent, Coder Agent, Orchestrator  
**Status**: APPROVED ARCHITECTURAL SPECIFICATION  

---

## 1. Executive Summary & Mission Context

Task `JOB-REGRESSION-BE-01` addresses critical regression bugs in the asynchronous Job subsystem for Product Profile generation:
1. **Cancellation State & Error Reset**: Cancelling a `FAILED_RETRYABLE` job fails to clear `errorCode` and `errorMessage` in PostgreSQL, leaving corrupt error metadata on a `CANCELLED` job.
2. **Race Condition in Worker Claim vs User Cancellation**: `cancelProductProfileJob` performs an un-locked read followed by an unconditional update. If a worker concurrently claims a `QUEUED` job and transitions it to `RUNNING`, the cancel operation overwrites `RUNNING` back to `CANCELLED` from a stale read snapshot.
3. **Mapper Error & Result Leaks**: The workflow mapper `jobDto` attaches `error` whenever `job.errorCode` exists, regardless of whether `job.status` is `CANCELLED`, `QUEUED`, `RUNNING`, or `SUCCEEDED`. Because the canonical OpenAPI/JSON Schema (`contracts/schemas/foundation.json`) strictly forbids `error` on non-failure states, Fastify's outbound contract validation throws `ContractViolation`, returning HTTP 500 `INTERNAL_ERROR` to the client.

This document establishes the **authoritative architectural blueprint** for:
- **Tester Agent**: Constructing the 15 test groups matching `docs/quality/job-regression-test-contract.md` (v1, SHA256: `344603A2F12D8BF8C2CB7C58AC7AD5AC78021B41633A647942C6BE4F1A797D52`), structuring tests between Unit/HTTP injection and Testcontainers PostgreSQL, and capturing the pre-change baseline.
- **Coder Agent**: Implementing the precise database transactions, row-level locking queries, state machine guards, and mapper logic needed to fix all bugs while preserving existing behavior.

---

## 2. Strict Architectural Boundaries & Governance Rules

All agents must strictly obey `AGENTS.md` and `tasks/JOB-REGRESSION-BE-01.md`.

### 2.1 Allowed Paths (Mutation Authority: STRICTLY LIMITED)
Only the following 6 paths may be created or edited across this entire task:
```yaml
allowed_paths:
  - tasks/JOB-REGRESSION-BE-01.md
  - server/src/shared/persistence/postgresProductProfileRepository.ts
  - server/src/workflows/generate-product-profile/mappers.ts
  - tests/job-regression.test.ts
  - tests/database/job-regression.test.ts
  - docs/report/current-state.md
```
*(Agent workspace metadata under `.agents/teamwork/**` is governed by Teamwork protocols).*

### 2.2 Hard Protected Paths (ZERO MUTATION ALLOWED)
The following paths are **HARD_PROTECTED**. Modifying them is a critical boundary violation:
- `contracts/**` (OpenAPI definitions and `foundation.json` schemas are frozen authority; never weaken or relax a schema to make a test pass).
- `database/**` (NO database migrations, NO schema alters, NO Drizzle migrations).
- `server/src/shared/database/schema.ts` (Drizzle schema definitions must not be altered).
- `server/src/main.ts`, `server/src/fastify-app.ts` (Application wiring and routing are read-only).
- `server/src/workflows/generate-product-profile/service.ts` (Service layer already correctly delegates to repo and mapper; it must remain untouched).
- `server/src/modules/product-profile/repository.ts` (Repository interfaces and error classes are intact).
- `docs/quality/job-regression-test-contract.md` (Test Contract matrix is the frozen oracle).
- `.env`, `.env.*`, `package.json`, `package-lock.json`, `compose.yaml`.

### 2.3 Forbidden Practices
- Do NOT perform opportunistic refactors, module moves, or code formatting sweeps.
- Do NOT fabricate error fields when a corrupt failure record lacks an error code.
- Do NOT alter retry budget, retry semantics, or eligibility rules (only `QUEUED` and `FAILED_RETRYABLE` may be cancelled).
- Do NOT mutate shared external databases or use `DATABASE_URL` from `.env`; integration tests MUST use isolated Testcontainers PostgreSQL.

---

## 3. In-Depth Root Cause Analysis

### 3.1 Core Bug 1: Cancellation State & Error Field Retention
- **Location**: `server/src/shared/persistence/postgresProductProfileRepository.ts`, lines 296–304:
  ```typescript
  async cancelProductProfileJob(jobId: string, ownerUserId: string) {
    const current = await this.getOwnedProductProfileJob(jobId, ownerUserId);
    if (!current) return undefined;
    if (current.status === 'CANCELLED') return current;
    if (!['QUEUED', 'FAILED_RETRYABLE'].includes(current.status)) throw new ProductProfileJobStateError('JOB_NOT_CANCELLABLE');
    const [row] = await this.database.update(jobs).set({ status: 'CANCELLED', stage: null, updatedAt: now(), completedAt: now() })
      .where(eq(jobs.id, jobId)).returning();
    return jobRecord(row);
  }
  ```
- **Defect**: The SQL UPDATE sets `status: 'CANCELLED'`, `stage: null`, `updatedAt`, `completedAt`, but leaves `errorCode` and `errorMessage` unchanged.
- **Consequence**: When cancelling a `FAILED_RETRYABLE` job, its previous failure code (e.g. `'AI_PROVIDER_ERROR'`) remains permanently persisted in the DB row.

### 3.2 Core Bug 2: Race Condition Between Worker Claim and User Cancellation
- **Location**: `claimNextProductProfileJob()` (lines 271–284) vs `cancelProductProfileJob()` (lines 296–304).
- **Defect**:
  1. User calls cancel: `getOwnedProductProfileJob` reads `status === 'QUEUED'`.
  2. Concurrently, worker calls `claimNextProductProfileJob`:
     ```sql
     select id from jobs where jobType = 'PRODUCT_PROFILE' and status = 'QUEUED'
     order by createdAt asc for update skip locked limit 1
     ```
     Worker locks the row, updates `status = 'RUNNING'`, increments attempt, and commits.
  3. Cancel resumes: It executes `update(jobs).set({ status: 'CANCELLED', ... }).where(eq(jobs.id, jobId))` unconditionally!
- **Consequence**: A job currently being actively processed by a worker (`RUNNING`) is overwritten to `CANCELLED` based on a stale read snapshot. This violates `JR-TC-005` and `JR-TC-015`.

### 3.3 Core Bug 3: Mapper Error & Result Leaks
- **Location**: `server/src/workflows/generate-product-profile/mappers.ts`, lines 23–42:
  ```typescript
  export function jobDto(job: ProductProfileJobRecord): Dto['Job'] {
    const base: Dto['Job'] = {
      id: job.id,
      projectId: job.projectId,
      state: job.status,
      attempt: job.attempt,
      createdAt: job.createdAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(),
    };
    if (job.stage) base.stage = job.stage;
    if (job.result) base.result = job.result;
    if (job.errorCode) base.error = {
      code: job.errorCode,
      message: job.errorMessage ?? 'Product Profile generation failed.',
      details: {},
      requestId: `job_${job.id}`,
      retryable: job.status === 'FAILED_RETRYABLE',
    };
    return base;
  }
  ```
- **Defect**:
  - `if (job.errorCode)` attaches `base.error` whenever `errorCode` is present, regardless of whether `job.status` is `CANCELLED`, `QUEUED`, `RUNNING`, or `SUCCEEDED`.
  - `if (job.result)` attaches `base.result` regardless of whether `job.status` is `SUCCEEDED`.
- **Contract Schema Invariant** (`contracts/schemas/foundation.json`, lines 608–623):
  ```json
  "allOf": [
    {
      "if": { "properties": { "state": { "const": "SUCCEEDED" } } },
      "then": { "required": ["result"] },
      "else": { "not": { "required": ["result"] } }
    },
    {
      "if": { "properties": { "state": { "enum": ["FAILED_RETRYABLE", "FAILED_FINAL"] } } },
      "then": { "required": ["error"] },
      "else": { "not": { "required": ["error"] } }
    },
    {
      "if": { "properties": { "state": { "const": "RUNNING" } } },
      "then": { "required": ["stage"], "properties": { "attempt": { "minimum": 1 } } }
    }
  ]
  ```
- **Consequence**:
  - `not: { required: ["error"] }` forbids the `error` property on non-failure states.
  - `not: { required: ["result"] }` forbids the `result` property on non-success states.
  - In `fastify-app.ts:24-35`, `send()` calls `validateContract('Job', value)`. If `error` is present on a `CANCELLED` job, `validateContract` throws `ContractViolation`, and Fastify converts it to HTTP 500 `INTERNAL_ERROR`.
  - Similarly, legacy database records that already have stale error fields fail HTTP GET reads with 500 (`JR-TC-009`).

---

## 4. Blueprint for Coder Agent

The Coder Agent must implement the following exact changes in the two allowed runtime files.

### 4.1 Persistence Fix: `server/src/shared/persistence/postgresProductProfileRepository.ts`

Replace the implementation of `cancelProductProfileJob` with a transaction-protected, row-locked method:

```typescript
  async cancelProductProfileJob(jobId: string, ownerUserId: string) {
    return this.database.transaction(async (transaction) => {
      // 1. Validate ownership and lock the specific job row atomically
      // This serializes cancel against worker claimNextProductProfileJob()
      const locked = await transaction.execute<{ id: string }>(sql`
        select j.id from ${jobs} j
        inner join ${projects} p on p.id = j.project_id
        where j.id = ${jobId} and j.job_type = 'PRODUCT_PROFILE' and p.owner_user_id = ${ownerUserId}
        for update of j
      `);

      if (!locked.rows[0]) {
        // Job not found or not owned by the requesting user
        return undefined;
      }

      // 2. Read the authoritative locked job state within this transaction
      const [current] = await transaction.select().from(jobs)
        .where(eq(jobs.id, jobId)).limit(1);
      if (!current) return undefined;

      // 3. Replay check: already CANCELLED returns existing record unchanged (JR-TC-004)
      if (current.status === 'CANCELLED') {
        return jobRecord(current);
      }

      // 4. Eligibility check: only QUEUED and FAILED_RETRYABLE may be cancelled (JR-TC-005, JR-TC-006, JR-TC-015)
      if (!['QUEUED', 'FAILED_RETRYABLE'].includes(current.status)) {
        throw new ProductProfileJobStateError('JOB_NOT_CANCELLABLE');
      }

      // 5. Atomic state update: reset status, stage, error fields, and update timestamps (JR-TC-001, JR-TC-003)
      const timestamp = now();
      const [updated] = await transaction.update(jobs).set({
        status: 'CANCELLED',
        stage: null,
        errorCode: null,
        errorMessage: null,
        updatedAt: timestamp,
        completedAt: timestamp,
      }).where(eq(jobs.id, jobId)).returning();

      return jobRecord(updated);
    });
  }
```

#### Key Properties of this Fix:
1. **Ownership verification**: The `INNER JOIN projects` on `projects.ownerUserId = ownerUserId` guarantees foreign jobs are hidden (returns `undefined` -> Fastify 404 `NOT_FOUND` per `JR-TC-007`).
2. **Row Locking (`for update of j`)**: Directly serializes concurrent calls with worker `claimNextProductProfileJob`.
   - If worker claims first, it locks the row, updates `status = 'RUNNING'`, and commits. The cancel transaction unblocks, reads `status === 'RUNNING'`, and throws `JOB_NOT_CANCELLABLE` -> Fastify 409 `JOB_NOT_CANCELLABLE` (`JR-TC-015`).
   - If cancel claims first, it locks the row, updates `status = 'CANCELLED'`, and commits. The worker query (`where status = 'QUEUED'`) skips the row.
3. **Replay Invariance**: An already `CANCELLED` job returns `jobRecord(current)` without executing an update, preserving `createdAt`, `updatedAt`, `completedAt`, and `attempt` (`JR-TC-004`).
4. **Clean Error Reset**: `errorCode: null` and `errorMessage: null` are atomically set along with `stage: null` (`JR-TC-001`, `JR-TC-003`).

---

### 4.2 Mapper Fix: `server/src/workflows/generate-product-profile/mappers.ts`

Update `jobDto` to enforce strict state isolation:

```typescript
export function jobDto(job: ProductProfileJobRecord): Dto['Job'] {
  const base: Dto['Job'] = {
    id: job.id,
    projectId: job.projectId,
    state: job.status,
    attempt: job.attempt,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };

  // 1. Stage: attach only when present (primarily RUNNING state)
  if (job.stage) base.stage = job.stage;

  // 2. Result: attach ONLY when SUCCEEDED and result exists (JR-TC-010, schema invariant)
  if (job.status === 'SUCCEEDED' && job.result) {
    base.result = job.result;
  }

  // 3. Error: attach ONLY in failure states (FAILED_RETRYABLE or FAILED_FINAL) when errorCode exists (JR-TC-010, JR-TC-011)
  if (['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(job.status) && job.errorCode) {
    base.error = {
      code: job.errorCode,
      message: job.errorMessage ?? 'Product Profile generation failed.',
      details: {},
      requestId: `job_${job.id}`,
      retryable: job.status === 'FAILED_RETRYABLE',
    };
  }

  // Note on JR-TC-014: If job.status is FAILED_RETRYABLE or FAILED_FINAL but job.errorCode is missing/undefined,
  // base.error is intentionally left undefined. Outbound validateContract('Job', base) will strictly reject it,
  // causing Fastify to return 500 INTERNAL_ERROR safely without leaking SQL/secrets or fabricating fake errors.

  return base;
}
```

#### Key Properties of this Fix:
1. **Omit error on non-failure**: On `QUEUED`, `RUNNING`, `SUCCEEDED`, and `CANCELLED`, `base.error` is NEVER attached. `Object.hasOwn(dto, 'error') === false` holds strictly (`JR-TC-010`).
2. **Safe legacy reads**: If a legacy database record contains stale `error_code`, `jobDto` ignores it for non-failure states, producing valid 200 responses without modifying the database (`JR-TC-009`).
3. **Preserve failure semantics**: On `FAILED_RETRYABLE`, `retryable: true`. On `FAILED_FINAL`, `retryable: false` (`JR-TC-011`).
4. **No error fabrication**: If a failure record is corrupted and lacks `errorCode`, no error is invented. Outbound validation fails, Fastify returns 500 `INTERNAL_ERROR` safely (`JR-TC-014`).

---

## 5. Blueprint for Tester Agent

The Tester Agent must implement the 15 test groups specified in `docs/quality/job-regression-test-contract.md`.

### 5.1 Test Suite Division & File Paths
The tests must be divided into two dedicated files:
1. **`tests/job-regression.test.ts`** (Unit / HTTP Injection Suite):
   - Scope: Fastify injection with mock/fake service, direct mapper testing, schema validation.
   - Requires NO Docker / Testcontainers.
   - Primary cases: `JR-TC-008`, `JR-TC-010`, `JR-TC-011` (unit), `JR-TC-014`, plus fast unit reproduction for `JR-TC-001`.
2. **`tests/database/job-regression.test.ts`** (PostgreSQL Testcontainers Integration Suite):
   - Scope: Real `PostgreSqlContainer`, real `PostgresProductProfileRepository`, real `ProductProfileApplicationService`, real migrations, and Fastify injection.
   - Primary cases: `JR-TC-001`, `JR-TC-002`, `JR-TC-003`, `JR-TC-004`, `JR-TC-005`, `JR-TC-006`, `JR-TC-007`, `JR-TC-009`, `JR-TC-011` (integration), `JR-TC-012`, `JR-TC-013`, `JR-TC-015`.

### 5.2 Detailed Implementation Guide for 15 Test Groups

| Case ID | Suite | Given | When | Exact Then & Assertions |
|---|---|---|---|---|
| **JR-TC-001** | `tests/database/job-regression.test.ts` | Job in `FAILED_RETRYABLE`, `attempt: 1`, with `errorCode: 'AI_PROVIDER_ERROR'`, `errorMessage: 'Timeout'`, project owned by User A. | User A sends `POST /api/v1/jobs/{jobId}/cancel` | - HTTP status `200`.<br>- Response JSON: `state === 'CANCELLED'`, `Object.hasOwn(body, 'error') === false`, `result` undefined.<br>- Direct DB query: `status = 'CANCELLED'`, `stage IS NULL`, `error_code IS NULL`, `error_message IS NULL`, `completed_at IS NOT NULL`.<br>- `attempt` remains 1, `payload` unchanged, no artifact created. |
| **JR-TC-002** | `tests/database/job-regression.test.ts` | Job after JR-TC-001 (CANCELLED with cleared errors). | User A sends:<br>1. `GET /api/v1/jobs/{jobId}`<br>2. `GET /api/v1/projects/{projectId}/product-profile` | - Both return HTTP `200`.<br>- Both pass `validateContract('Job', ...)` and `validateContract('ProductProfileState', ...)`.<br>- In both, `job.state === 'CANCELLED'`, `Object.hasOwn(job, 'error') === false`.<br>- Direct DB count confirms NO database writes during reads. |
| **JR-TC-003** | `tests/database/job-regression.test.ts` | Job in `QUEUED`, `attempt: 0`, project owned by User A. | User A sends `POST /api/v1/jobs/{jobId}/cancel` | - HTTP `200` CANCELLED.<br>- `Object.hasOwn(body, 'error') === false`.<br>- DB: `stage IS NULL`, `error_code IS NULL`, `error_message IS NULL`.<br>- No provider call, no artifact created. |
| **JR-TC-004** | `tests/database/job-regression.test.ts` | Job already CANCELLED (from JR-TC-001). Record its `createdAt`, `updatedAt`, `completedAt`, `attempt`. | User A sends `POST /api/v1/jobs/{jobId}/cancel` again (replay). | - HTTP `200` CANCELLED.<br>- DB check: `createdAt`, `updatedAt`, `completedAt`, `attempt` are identical to pre-call values.<br>- No new rows in `ai_runs` or `product_profile_versions`. |
| **JR-TC-005** | `tests/database/job-regression.test.ts` | Job in `RUNNING` with `stage: 'ANALYZING'`, `attempt: 1`. | User A sends `POST /api/v1/jobs/{jobId}/cancel` | - HTTP `409`.<br>- Error payload matches contract: `code === 'JOB_NOT_CANCELLABLE'`, `retryable === false`.<br>- DB check: status remains `RUNNING`, stage remains `ANALYZING`, attempt and timestamps unchanged. |
| **JR-TC-006** | `tests/database/job-regression.test.ts` | Parameterized:<br>(a) `SUCCEEDED` with valid `result`.<br>(b) `FAILED_FINAL` with `errorCode`. | User A sends `POST /api/v1/jobs/{jobId}/cancel` | - HTTP `409` `JOB_NOT_CANCELLABLE` for both.<br>- DB check: `result` and `errorCode` remain intact; snapshot unchanged. |
| **JR-TC-007** | `tests/database/job-regression.test.ts` | Job owned by User A. User B is authenticated with their own token.<br>Also a random non-existent `jobId`. | User B sends `GET`, `POST cancel`, `POST retry` for User A's job.<br>User A sends `GET`, `POST cancel`, `POST retry` for missing `jobId`. | - All 6 requests return HTTP `404` `NOT_FOUND`.<br>- Safe error envelope, no state or error leaked.<br>- DB unchanged. |
| **JR-TC-008** | `tests/job-regression.test.ts` | No Authorization header, or invalid header `Bearer wrong-token`. | Send `GET /api/v1/jobs/{id}`, `POST cancel`, `POST retry`. | - HTTP `401` `UNAUTHORIZED`.<br>- Service / repository methods are NOT called. |
| **JR-TC-009** | `tests/database/job-regression.test.ts` | Direct DB insert of a legacy row: `status: 'CANCELLED'`, `error_code: 'LEGACY_ERR'`, `error_message: 'Old error'`, `stage: null`. | User A sends:<br>1. `GET /api/v1/jobs/{legacyId}`<br>2. `GET /api/v1/projects/{projectId}/product-profile` | - Both return HTTP `200`.<br>- Both pass contract validation.<br>- `Object.hasOwn(job, 'error') === false`.<br>- Direct DB query confirms DB still holds `error_code = 'LEGACY_ERR'` (GET does NOT modify DB). |
| **JR-TC-010** | `tests/job-regression.test.ts` | Parameterized for 4 non-failure states with synthetic `errorCode: 'STALE'`: `QUEUED`, `RUNNING` (with stage), `SUCCEEDED` (with result), `CANCELLED`. | Call `jobDto(job)` directly and validate with `validateContract('Job', dto)`. | - For all 4: `Object.hasOwn(dto, 'error') === false`.<br>- RUNNING retains `stage: 'ANALYZING'`.<br>- SUCCEEDED retains `result`.<br>- Input `job` object is not mutated. |
| **JR-TC-011** | `tests/job-regression.test.ts` & `tests/database/job-regression.test.ts` | Parameterized:<br>(a) `FAILED_RETRYABLE` with `errorCode`.<br>(b) `FAILED_FINAL` with `errorCode`. | Unit: `jobDto(job)` + `validateContract`.<br>Integration: User A sends `GET /api/v1/jobs/{id}`. | - In both: `dto.error` is present.<br>- For `FAILED_RETRYABLE`: `dto.error.retryable === true`.<br>- For `FAILED_FINAL`: `dto.error.retryable === false`.<br>- `dto.result` is undefined.<br>- Reads do not alter DB. |
| **JR-TC-012** | `tests/database/job-regression.test.ts` | Job in `FAILED_RETRYABLE`, `attempt: 1`, valid input. Fake provider configured to succeed. | 1. User A sends `POST /api/v1/jobs/{id}/retry`.<br>2. Worker processes job (`service.processNext()`).<br>3. User A replays `POST /api/v1/jobs/{id}/retry` on SUCCEEDED job. | - Step 1: Job becomes `QUEUED`, errors cleared.<br>- Step 2: Worker claims (RUNNING, attempt 2) -> completes to `SUCCEEDED` with valid `result` ArtifactRef and no error.<br>- Exactly one Profile version created.<br>- Step 3: Returns current SUCCEEDED job without creating new job/profile/attempt. |
| **JR-TC-013** | `tests/database/job-regression.test.ts` | Parameterized:<br>(a) Job `CANCELLED`.<br>(b) Job `FAILED_FINAL`. | User A sends `POST /api/v1/jobs/{id}/retry`. | - HTTP `409` `JOB_NOT_RETRYABLE`.<br>- DB snapshot unchanged. |
| **JR-TC-014** | `tests/job-regression.test.ts` | Corrupt record: `status: 'FAILED_RETRYABLE'`, `errorCode: undefined`. | 1. Call `jobDto(job)`.<br>2. Run `validateContract('Job', dto)`.<br>3. HTTP injection via Fastify app. | - `jobDto` does NOT fabricate fake error.<br>- `validateContract` throws `ContractViolation`.<br>- Fastify responds with HTTP `500` `INTERNAL_ERROR` safe envelope without leaking internal stack or SQL. |
| **JR-TC-015** | `tests/database/job-regression.test.ts` | Job in `QUEUED`. Two concurrent operations: worker `claimNextProductProfileJob()` and user `cancelProductProfileJob()`. | Run competing claim and cancel concurrently via `Promise.all` across DB connections with bounded timeout. | - Only two outcomes allowed:<br>  * **Outcome A (Claim wins)**: Worker gets job (`RUNNING`, `attempt: 1`); Cancel receives 409 `JOB_NOT_CANCELLABLE`.<br>  * **Outcome B (Cancel wins)**: Cancel succeeds (`CANCELLED`); Worker gets `undefined` or does not claim the cancelled job.<br>- **CRITICAL INVARIANT**: Under NO circumstances does Cancel overwrite `RUNNING` to `CANCELLED`! |

---

### 5.3 Testcontainers PostgreSQL Setup & Teardown Conventions

In `tests/database/job-regression.test.ts`:
```typescript
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/shared/persistence/postgresFoundationRepository';
import { PostgresProductProfileRepository } from '../../server/src/shared/persistence/postgresProductProfileRepository';
import { ProductProfileApplicationService } from '../../server/src/workflows/generate-product-profile/service';
import { FakeProductIntelligenceProvider } from '../../server/src/integrations/ai/product-intelligence';
import { buildFastifyApp } from '../../server/src/fastify-app';

// Avoid Ryuk privilege issues
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

describe('Job Regression — Database Integration', { concurrency: false }, () => {
  let container: StartedPostgreSqlContainer;
  let context: DatabaseContext;
  let foundationRepo: PostgresFoundationRepository;
  let profileRepo: PostgresProductProfileRepository;
  let service: ProductProfileApplicationService;
  let app: ReturnType<typeof buildFastifyApp>;

  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_test')
      .withUsername('recut_test')
      .withPassword('recut-test-password')
      .start();

    context = createDatabaseContext({
      connectionString: container.getConnectionUri(),
      poolMax: 4,
      idleTimeoutMs: 5_000,
      statementTimeoutMs: 10_000,
    });

    await migrateDatabase(context);
    foundationRepo = new PostgresFoundationRepository(context.db);
    profileRepo = new PostgresProductProfileRepository(context.db);
    service = new ProductProfileApplicationService(
      foundationRepo,
      profileRepo,
      new FakeProductIntelligenceProvider(),
    );
    app = buildFastifyApp(service, new Map([['token-user-a', 'user-a'], ['token-user-b', 'user-b']]), false);
  });

  after(async () => {
    await app?.close();
    await context?.close();
    await container?.stop();
  });

  // ... Implement JR-TC-001 through JR-TC-015 test cases here ...
});
```

### 5.4 Pre-Change Baseline Protocol (Mandatory Before Coder Edits)

The Tester Agent must record the pre-change baseline:
1. Author tests in `tests/job-regression.test.ts` and `tests/database/job-regression.test.ts`.
2. Run the baseline validation commands:
   ```powershell
   node --import tsx --test tests/job-regression.test.ts
   node --import tsx --test --test-concurrency=1 tests/database/job-regression.test.ts
   ```
3. **Capture Empirical Baseline**:
   - `JR-TC-001`, `JR-TC-009`, `JR-TC-010` are expected to show **behavioral RED** (failing because the code has not yet been fixed).
   - Valid existing behaviors (e.g. `JR-TC-008`, `JR-TC-011`) should show **GREEN**.
   - Document the baseline results in `.agent-runs/job-regression-be-01/baseline.log` or your handoff report.
   - **Environment Guard**: If Docker is not running on the system, Testcontainers tests will fail with a Docker connection error. This must be recorded as **UNAVAILABLE**, NOT behavioral RED. The unit test suite (`tests/job-regression.test.ts`) must still execute completely.

---

## 6. Feedback Loop, Verification & Acceptance Checklist

### 6.1 Team Collaboration Sequence
1. **Architect** (Complete): Guidelines and blueprints published in `architect_guidelines.md` and `handoff.md`.
2. **Tester**: Implements 15 test groups, runs baseline on un-modified code, documents behavioral RED findings, hands off to Coder.
3. **Coder**: Implements minimal changes in `postgresProductProfileRepository.ts` and `mappers.ts`, validates with focused test runs, hands off to Tester.
4. **Tester**: Re-runs all test suites. If any test fails, provides actionable error diagnostic back to Coder in an iterative feedback loop until 15/15 PASS.
5. **Architect**: Conducts final architectural review:
   - Validates git diff against `allowed_paths` (zero protected path changes).
   - Confirms all 15 test groups PASS.
   - Runs boundary and contract checks (`boundaries:check`, `contracts:check`, `lint`, `typecheck`).
   - Updates `docs/report/current-state.md`.
   - Delivers final task completion report.

### 6.2 Acceptance Criteria Checklist
- [ ] 15/15 test groups matching `docs/quality/job-regression-test-contract.md` are implemented.
- [ ] Pre-change baseline is empirically recorded demonstrating the bugs.
- [ ] Cancel on `FAILED_RETRYABLE` returns 200 `CANCELLED`, clears `errorCode` and `errorMessage` in DB, and omits `error` from response DTO.
- [ ] Cancel serialized against worker claim: competing claim vs cancel never leaves `RUNNING` overwritten.
- [ ] `jobDto` omits `error` property on all non-failure states (`QUEUED`, `RUNNING`, `SUCCEEDED`, `CANCELLED`).
- [ ] Legacy records with stale error fields are read without error or DB mutation.
- [ ] Corrupt failure records missing `errorCode` trigger 500 without fabricating fake errors.
- [ ] No changes to schemas, contracts, migrations, or adjacent modules.
- [ ] Final verification passes without regression.
