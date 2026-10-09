import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ContractViolation, validateContract } from '../contracts/runtime';
import { buildFastifyApp } from '../server/src/fastify-app';
import { FakeProductIntelligenceProvider } from '../server/src/integrations/ai/product-intelligence';
import type { FoundationRepository } from '../server/src/modules/foundation/repository';
import type { ProductProfileJobRecord, ProductProfileRepository } from '../server/src/modules/product-profile/repository';
import { jobDto } from '../server/src/workflows/generate-product-profile/mappers';
import { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';

const testAuthHeader = { authorization: 'Bearer token-user-a' };
const wrongAuthHeader = { authorization: 'Bearer wrong-token' };

function createFakeService(overrides: Record<string, unknown> = {}): ProductProfileApplicationService {
  return {
    createProject: async () => ({ id: 'project-1', name: 'Project', createdAt: '2026-10-08T00:00:00.000Z' }),
    getProject: async () => ({ id: 'project-1', name: 'Project', createdAt: '2026-10-08T00:00:00.000Z' }),
    getJob: async () => { throw new Error('not implemented'); },
    cancelJob: async () => { throw new Error('not implemented'); },
    retryJob: async () => { throw new Error('not implemented'); },
    getState: async () => { throw new Error('not implemented'); },
    ...overrides,
  } as unknown as ProductProfileApplicationService;
}

async function withApp(
  service: ProductProfileApplicationService,
  fn: (app: ReturnType<typeof buildFastifyApp>) => Promise<void>,
) {
  const app = buildFastifyApp(
    service,
    new Map([['token-user-a', 'user-a']]),
    false,
  );
  try {
    await fn(app);
  } finally {
    await app.close();
  }
}

describe('Job Regression — Unit & HTTP Injection Suite', () => {
  // JR-TC-008: Reject unauthenticated job operations
  describe('JR-TC-008: reject unauthenticated job operations', () => {
    it('returns 401 UNAUTHORIZED for missing authorization header across get, cancel, retry', async () => {
      let callCount = 0;
      const service = createFakeService({
        getJob: async () => { callCount++; return {} as never; },
        cancelJob: async () => { callCount++; return {} as never; },
        retryJob: async () => { callCount++; return {} as never; },
      });

      await withApp(service, async (app) => {
        const routes = [
          { method: 'GET' as const, url: '/api/v1/jobs/00000000-0000-4000-8000-000000000001' },
          { method: 'POST' as const, url: '/api/v1/jobs/00000000-0000-4000-8000-000000000001/cancel' },
          { method: 'POST' as const, url: '/api/v1/jobs/00000000-0000-4000-8000-000000000001/retry' },
        ];

        for (const route of routes) {
          const response = await app.inject({ method: route.method, url: route.url });
          assert.equal(response.statusCode, 401);
          const payload = response.json();
          validateContract('Error', payload);
          assert.equal(payload.code, 'UNAUTHORIZED');
          assert.equal(payload.message, 'Authentication required.');
          assert.deepEqual(payload.details, {});
          assert.match(payload.requestId, /^[a-zA-Z0-9_-]{1,100}$/);
        }

        assert.equal(callCount, 0, 'Service methods must not be invoked when unauthenticated');
      });
    });

    it('returns 401 UNAUTHORIZED for invalid bearer token across get, cancel, retry', async () => {
      let callCount = 0;
      const service = createFakeService({
        getJob: async () => { callCount++; return {} as never; },
        cancelJob: async () => { callCount++; return {} as never; },
        retryJob: async () => { callCount++; return {} as never; },
      });

      await withApp(service, async (app) => {
        const routes = [
          { method: 'GET' as const, url: '/api/v1/jobs/00000000-0000-4000-8000-000000000001' },
          { method: 'POST' as const, url: '/api/v1/jobs/00000000-0000-4000-8000-000000000001/cancel' },
          { method: 'POST' as const, url: '/api/v1/jobs/00000000-0000-4000-8000-000000000001/retry' },
        ];

        for (const route of routes) {
          const response = await app.inject({ method: route.method, url: route.url, headers: wrongAuthHeader });
          assert.equal(response.statusCode, 401);
          const payload = response.json();
          validateContract('Error', payload);
          assert.equal(payload.code, 'UNAUTHORIZED');
        }

        assert.equal(callCount, 0, 'Service methods must not be invoked with invalid token');
      });
    });
  });

  // JR-TC-010: Omit stale errors in all non-failure states
  describe('JR-TC-010: omit stale errors in all non-failure states', () => {
    const nonFailureStates = [
      {
        state: 'QUEUED' as const,
        attempt: 0,
        stage: undefined,
        result: undefined,
      },
      {
        state: 'RUNNING' as const,
        attempt: 1,
        stage: 'ANALYZING' as const,
        result: undefined,
      },
      {
        state: 'SUCCEEDED' as const,
        attempt: 1,
        stage: undefined,
        result: {
          kind: 'PRODUCT_PROFILE' as const,
          id: '00000000-0000-4000-8000-000000000099',
          version: 1,
        },
      },
      {
        state: 'CANCELLED' as const,
        attempt: 1,
        stage: undefined,
        result: undefined,
      },
    ];

    for (const item of nonFailureStates) {
      it(`omits error property when job is in ${item.state} state even if errorCode exists`, () => {
        const record: ProductProfileJobRecord = {
          id: '00000000-0000-4000-8000-000000000001',
          projectId: '00000000-0000-4000-8000-000000000002',
          productId: '00000000-0000-4000-8000-000000000003',
          status: item.state,
          attempt: item.attempt,
          maxAttempts: 3,
          stage: item.stage,
          result: item.result,
          errorCode: 'AI_PROVIDER_ERROR',
          errorMessage: 'Stale error message from previous attempt',
          createdAt: new Date('2026-10-08T00:00:00.000Z'),
          updatedAt: new Date('2026-10-08T00:01:00.000Z'),
        };

        const snapshot = structuredClone(record);
        const dto = jobDto(record);

        // Core assertions per Test Contract JR-TC-010:
        assert.equal(
          Object.hasOwn(dto, 'error'),
          false,
          `DTO for ${item.state} must NOT possess the 'error' property`,
        );
        assert.equal(dto.error, undefined);

        if (item.state === 'RUNNING') {
          assert.equal(dto.stage, 'ANALYZING');
        }

        if (item.state === 'SUCCEEDED') {
          assert.deepEqual(dto.result, item.result);
        } else {
          assert.equal(
            Object.hasOwn(dto, 'result'),
            false,
            `DTO for non-SUCCEEDED state ${item.state} must NOT possess the 'result' property`,
          );
        }

        // Must strictly pass foundation.json schema validation
        validateContract('Job', dto);

        // Mapper must not mutate the input object
        assert.deepEqual(record, snapshot, 'Input record must not be mutated');
      });
    }
  });

  // JR-TC-011: Retain failure error semantics (Unit Part)
  describe('JR-TC-011: retain failure error semantics (unit)', () => {
    it('populates error with retryable: true for FAILED_RETRYABLE state', () => {
      const record: ProductProfileJobRecord = {
        id: '00000000-0000-4000-8000-000000000010',
        projectId: '00000000-0000-4000-8000-000000000002',
        productId: '00000000-0000-4000-8000-000000000003',
        status: 'FAILED_RETRYABLE',
        attempt: 1,
        maxAttempts: 3,
        stage: undefined,
        errorCode: 'AI_PROVIDER_ERROR',
        errorMessage: 'AI gateway connection timed out.',
        createdAt: new Date('2026-10-08T00:00:00.000Z'),
        updatedAt: new Date('2026-10-08T00:01:00.000Z'),
      };

      const dto = jobDto(record);

      assert.equal(Object.hasOwn(dto, 'error'), true);
      assert.equal(dto.error?.code, 'AI_PROVIDER_ERROR');
      assert.equal(dto.error?.message, 'AI gateway connection timed out.');
      assert.equal(dto.error?.retryable, true);
      assert.equal(Object.hasOwn(dto, 'result'), false);
      assert.equal(dto.result, undefined);

      validateContract('Job', dto);
    });

    it('populates error with retryable: false for FAILED_FINAL state', () => {
      const record: ProductProfileJobRecord = {
        id: '00000000-0000-4000-8000-000000000011',
        projectId: '00000000-0000-4000-8000-000000000002',
        productId: '00000000-0000-4000-8000-000000000003',
        status: 'FAILED_FINAL',
        attempt: 3,
        maxAttempts: 3,
        stage: undefined,
        errorCode: 'AI_SCHEMA_INVALID',
        errorMessage: 'AI output failed structural validation.',
        createdAt: new Date('2026-10-08T00:00:00.000Z'),
        updatedAt: new Date('2026-10-08T00:01:00.000Z'),
      };

      const dto = jobDto(record);

      assert.equal(Object.hasOwn(dto, 'error'), true);
      assert.equal(dto.error?.code, 'AI_SCHEMA_INVALID');
      assert.equal(dto.error?.message, 'AI output failed structural validation.');
      assert.equal(dto.error?.retryable, false);
      assert.equal(Object.hasOwn(dto, 'result'), false);
      assert.equal(dto.result, undefined);

      validateContract('Job', dto);
    });
  });

  // JR-TC-014: Preserve failure validation guard
  describe('JR-TC-014: preserve failure validation guard', () => {
    it('does not fabricate fake error for corrupt failed record and schema validation rejects it', () => {
      const corruptRecord = {
        id: '00000000-0000-4000-8000-000000000020',
        projectId: '00000000-0000-4000-8000-000000000002',
        status: 'FAILED_RETRYABLE' as const,
        attempt: 1,
        maxAttempts: 3,
        stage: null,
        errorCode: undefined,
        errorMessage: undefined,
        idempotencyKey: 'key-corrupt',
        payload: { productId: 'prod-1' },
        createdAt: new Date('2026-10-08T00:00:00.000Z'),
        updatedAt: new Date('2026-10-08T00:01:00.000Z'),
      } as unknown as ProductProfileJobRecord;

      const dto = jobDto(corruptRecord);

      // Mapper must not invent or fabricate an error code
      assert.equal(dto.error, undefined);
      assert.equal(Object.hasOwn(dto, 'error'), false);

      // Foundation schema strictly requires 'error' on FAILED_RETRYABLE
      assert.throws(
        () => validateContract('Job', dto),
        (err: unknown) => err instanceof ContractViolation,
      );
    });

    it('returns HTTP 500 INTERNAL_ERROR with safe envelope when outbound validation fails', async () => {
      const corruptDto = {
        id: '00000000-0000-4000-8000-000000000020',
        projectId: '00000000-0000-4000-8000-000000000002',
        state: 'FAILED_RETRYABLE' as const,
        attempt: 1,
        createdAt: '2026-10-08T00:00:00.000Z',
        updatedAt: '2026-10-08T00:01:00.000Z',
        // 'error' is intentionally omitted, violating Job schema for FAILED_RETRYABLE
      };

      const service = createFakeService({
        getJob: async () => corruptDto as never,
      });

      await withApp(service, async (app) => {
        const response = await app.inject({
          method: 'GET',
          url: `/api/v1/jobs/${corruptDto.id}`,
          headers: testAuthHeader,
        });

        assert.equal(response.statusCode, 500);
        const payload = response.json();
        validateContract('Error', payload);
        assert.equal(payload.code, 'INTERNAL_ERROR');
        assert.equal(payload.message, 'An internal error occurred.');
        assert.deepEqual(payload.details, {});
        assert.match(payload.requestId, /^[a-zA-Z0-9_-]{1,100}$/);

        // Must not leak internal stack, SQL, or schema diagnostics
        assert.doesNotMatch(response.body, /ContractViolation|schemaPath|instancePath|sql|table/i);
      });
    });
  });

  // JR-TC-009: Read legacy cancelled rows (Unit)
  describe('JR-TC-009: read legacy cancelled rows (unit)', () => {
    it('omits error property on legacy CANCELLED row with stale error_code and passes contract validation', () => {
      const legacyRecord: ProductProfileJobRecord = {
        id: '00000000-0000-4000-8000-000000000030',
        projectId: '00000000-0000-4000-8000-000000000002',
        productId: '00000000-0000-4000-8000-000000000003',
        status: 'CANCELLED',
        attempt: 1,
        maxAttempts: 3,
        stage: undefined,
        errorCode: 'LEGACY_ERR',
        errorMessage: 'Old error message from previous run',
        createdAt: new Date('2026-10-08T00:00:00.000Z'),
        updatedAt: new Date('2026-10-08T00:01:00.000Z'),
      };

      const dto = jobDto(legacyRecord);

      assert.equal(
        Object.hasOwn(dto, 'error'),
        false,
        'Legacy CANCELLED row DTO must NOT possess error property',
      );
      assert.equal(dto.error, undefined);
      validateContract('Job', dto);
    });
  });

  it('JRR-TC-001 / JR-TC-001 (HTTP only): real service and mapper return a valid positive cancel', async () => {
    const record: ProductProfileJobRecord = {
      id: '00000000-0000-4000-8000-000000000001',
      projectId: '00000000-0000-4000-8000-000000000002',
      productId: '00000000-0000-4000-8000-000000000003',
      status: 'CANCELLED', attempt: 1, maxAttempts: 3,
      createdAt: new Date('2026-10-08T00:00:00.000Z'),
      updatedAt: new Date('2026-10-08T00:01:00.000Z'),
    };
    const snapshot = structuredClone(record);
    const calls: unknown[][] = [];
    // Explicit persistence fake: this test proves HTTP/service/mapper, not SQL cancellation.
    const repository = {
      cancelProductProfileJob: async (jobId: string, ownerUserId: string) => {
        calls.push([jobId, ownerUserId]);
        return record;
      },
    } as unknown as ProductProfileRepository;
    const service = new ProductProfileApplicationService(
      {} as FoundationRepository, repository, new FakeProductIntelligenceProvider(),
    );
    await withApp(service, async app => {
      const response = await app.inject({
        method: 'POST', url: `/api/v1/jobs/${record.id}/cancel`, headers: testAuthHeader,
      });
      assert.equal(response.statusCode, 200);
      const dto = response.json();
      validateContract('Job', dto);
      assert.equal(dto.id, record.id);
      assert.equal(dto.projectId, record.projectId);
      assert.equal(dto.state, 'CANCELLED');
      assert.equal(dto.attempt, 1);
      assert.equal(Object.hasOwn(dto, 'error'), false);
      assert.equal(Object.hasOwn(dto, 'result'), false);
      assert.deepEqual(calls, [[record.id, 'user-a']]);
      assert.deepEqual(record, snapshot);
    });
  });

  describe('JRR-TC-002: outbound validator negative guard (invalid CANCELLED DTO)', () => {
    it('proves that returning a CANCELLED job with error property triggers HTTP 500 contract violation', async () => {
      // Intentionally bypass the real mapper to guard the frozen outbound schema.
      const unFixedCancelledDtoWithStaleError = {
        id: '00000000-0000-4000-8000-000000000001',
        projectId: '00000000-0000-4000-8000-000000000002',
        state: 'CANCELLED' as const,
        attempt: 1,
        createdAt: '2026-10-08T00:00:00.000Z',
        updatedAt: '2026-10-08T00:01:00.000Z',
        error: {
          code: 'AI_PROVIDER_ERROR',
          message: 'Timeout',
          details: {},
          requestId: 'job_00000000-0000-4000-8000-000000000001',
          retryable: false,
        },
      };

      const service = createFakeService({
        cancelJob: async () => unFixedCancelledDtoWithStaleError as never,
      });

      await withApp(service, async (app) => {
        const response = await app.inject({
          method: 'POST',
          url: `/api/v1/jobs/${unFixedCancelledDtoWithStaleError.id}/cancel`,
          headers: testAuthHeader,
        });

        // Fastify outbound validation catches this and converts to 500 INTERNAL_ERROR
        assert.equal(
          response.statusCode,
          500,
          'Attaching error to CANCELLED state causes Fastify outbound validation to fail with 500',
        );
        const error = response.json();
        validateContract('Error', error);
        assert.equal(error.code, 'INTERNAL_ERROR');
        assert.equal(error.message, 'An internal error occurred.');
        assert.deepEqual(error.details, {});
        assert.match(error.requestId, /^[a-zA-Z0-9_-]{1,100}$/);
        assert.doesNotMatch(response.body, /ContractViolation|schemaPath|instancePath|sql|stack|provider/i);
      });
    });
  });
});
