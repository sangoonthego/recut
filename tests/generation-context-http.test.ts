import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { inspectGenerationContext } from '../contracts/generation-context';
import { validateContract } from '../contracts/runtime';
import { buildFastifyApp, type FastifyAppServices } from '../server/src/fastify-app';
import { AppError } from '../server/src/shared/errors';
import {
  GenerationContextAssemblyError,
  GenerationContextNotReadyError,
  GenerationContextService,
  type ApprovedPipelineReader,
  type GenerationContextNotReadyCode,
  type GenerationContextResult,
  type PipelineStates,
  type ProductImageAsset,
  type ProductImageSource,
} from '../server/src/modules/generation-context';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';

// BE-GENCTX-03 HTTP unit tests (GCX-BE-001 through GCX-BE-008) with a fake/in-memory GenerationContextService.
type Doc = Record<string, unknown>;
interface Artifact extends Doc { id: string; confirmedAt: string; context?: Doc }
const PROJECT_ID = '00000000-0000-4000-8000-000000000010';
const rawFixtureText = readFileSync(new URL('../contracts/fixtures/control-script-v1.json', import.meta.url), 'utf8');
const rawFixtureParsed = JSON.parse(rawFixtureText) as { input: { projectId: string } };
const fixture = JSON.parse(rawFixtureText.replaceAll(rawFixtureParsed.input.projectId, PROJECT_ID)) as {
  input: { projectId: string; profile: Artifact; setup: Artifact; angle: Artifact };
  approved: Artifact & { context: Doc };
};
fixture.approved.context.contextDigest = createHash('sha256')
  .update(
    JSON.stringify([
      'control-script-v1',
      PROJECT_ID,
      fixture.input.profile.id,
      fixture.input.profile.version,
      fixture.input.setup.id,
      fixture.input.setup.version,
      fixture.input.angle.id,
      fixture.input.angle.batch,
      fixture.input.angle.generationId,
    ]),
  )
  .digest('hex');
const copy = <T>(value: T): T => structuredClone(value);

const OWNER_A = '00000000-0000-4000-8000-0000000000a1';
const OWNER_B = '00000000-0000-4000-8000-0000000000b2';
const TOKEN_A = 'gcx-http-owner-a-token-00000001';
const TOKEN_B = 'gcx-http-owner-b-token-00000002';
const HERO_ASSET_ID = '00000000-0000-4000-8000-0000000000f1';
const GALLERY_ASSET_ID = '00000000-0000-4000-8000-0000000000f2';
const HERO_SHA = '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc';
const GALLERY_SHA = '1111111111111111111111111111111111111111111111111111111111111111';

function auth(token: string): Record<string, string> {
  return { authorization: 'Bearer ' + token };
}

function makeStates(): PipelineStates {
  const angle = copy(fixture.input.angle);
  const other = (id: string): Doc => ({ ...copy(angle), id, status: 'candidate', confirmedAt: undefined });
  return {
    angleState: {
      projectId: PROJECT_ID,
      profile: copy(fixture.input.profile),
      setup: copy(fixture.input.setup),
      candidates: [other('angle-other-1'), angle, other('angle-other-2')],
      history: [],
      contextCurrent: true,
      controlScriptReady: true,
    },
    scriptState: {
      projectId: PROJECT_ID,
      currentContext: copy(fixture.approved.context),
      contextCurrent: true,
      controlledVariantsReady: true,
      script: copy(fixture.approved),
      approvedScript: copy(fixture.approved),
    },
  };
}

function makeRealAssembler(images: readonly ProductImageAsset[] = []): GenerationContextService {
  const reader: ApprovedPipelineReader = {
    read: async (ownerId, projectId) => {
      if (ownerId !== OWNER_A || projectId !== PROJECT_ID) {
        throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
      }
      return makeStates();
    },
  };
  const imageSource: ProductImageSource = {
    listImages: async () => images,
  };
  return new GenerationContextService(reader, { inspect: inspectGenerationContext }, {
    now: () => new Date('2099-01-01T00:00:00.000Z'),
    images: imageSource,
  });
}

function harness(assembleImpl: (ownerId: string, projectId: string) => Promise<GenerationContextResult>) {
  const calls: Array<{ ownerId: string; projectId: string }> = [];
  const fakeService = {
    assemble: async (ownerId: string, projectId: string) => {
      calls.push({ ownerId, projectId });
      return assembleImpl(ownerId, projectId);
    },
  } as unknown as GenerationContextService;
  const services: FastifyAppServices = {
    productProfile: {} as ProductProfileApplicationService,
    generationContext: fakeService,
  } as FastifyAppServices;
  const app = buildFastifyApp(
    services,
    new Map([[TOKEN_A, OWNER_A], [TOKEN_B, OWNER_B]]),
    false,
    undefined,
    { documentation: false },
  );
  return { app, calls };
}

function expectError(response: { statusCode: number; json: () => unknown }, status: number, code: string) {
  assert.equal(response.statusCode, status, `expected ${status} (${code}), got ${response.statusCode}: ${JSON.stringify(response.json())}`);
  const body = response.json() as { code: string; message: string; details: Record<string, unknown>; requestId: string; retryable: boolean };
  validateContract('Error', body);
  assert.equal(body.code, code);
  assert.deepEqual(body.details, {});
}

describe('BE-GENCTX-03 HTTP unit suite: GET /api/v1/projects/:projectId/generation-context', () => {
  it('GCX-BE-001: returns 200 with {context, report}, Cache-Control and nosniff headers, and contractReady true when hero is present', async (t) => {
    const real = makeRealAssembler([
      {
        assetId: HERO_ASSET_ID,
        role: 'hero',
        mediaType: 'image/png',
        sha256: HERO_SHA,
        sizeBytes: 2048,
        sortOrder: 0,
        createdAt: new Date('2026-11-08T00:00:00.000Z'),
      },
    ]);
    const { app, calls } = harness((ownerId, projectId) => real.assemble(ownerId, projectId));
    t.after(() => app.close());

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: auth(TOKEN_A),
    });

    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.match(String(response.headers['content-type']), /^application\/json\b/);

    const body = response.json() as { context: Doc; report: Doc };
    validateContract('GenerationContextExport', body);
    validateContract('GenerationContextV1', body.context);

    assert.equal(body.context.projectId, PROJECT_ID);
    assert.equal(body.report.schemaValid, true);
    assert.equal(body.report.semanticValid, true);
    assert.equal(body.report.contractReady, true);
    assert.equal(body.report.executionReady, false);
    assert.deepEqual(body.report.issues, []);
    assert.deepEqual(calls, [{ ownerId: OWNER_A, projectId: PROJECT_ID }]);
  });

  it('GCX-BE-002: returns 200 even when report.contractReady is false and preserves report.issues', async (t) => {
    const real = makeRealAssembler([]);
    const { app } = harness((ownerId, projectId) => real.assemble(ownerId, projectId));
    t.after(() => app.close());

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: auth(TOKEN_A),
    });

    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.headers['cache-control'], 'private, no-store');
    assert.equal(response.headers['x-content-type-options'], 'nosniff');

    const body = response.json() as { context: Doc; report: { schemaValid: boolean; semanticValid: boolean; contractReady: boolean; executionReady: boolean; issues: Array<{ code: string; path: string }> } };
    validateContract('GenerationContextExport', body);
    assert.equal(body.report.schemaValid, true);
    assert.equal(body.report.semanticValid, false);
    assert.equal(body.report.contractReady, false);
    assert.equal(body.report.executionReady, false);
    assert.deepEqual(body.report.issues, [{ code: 'GC_ASSET_NOT_READY', path: '/assets' }]);
  });

  it('GCX-BE-003: maps each of the four GenerationContextNotReadyError codes to 409 with the exact code', async (t) => {
    const codes: readonly GenerationContextNotReadyCode[] = [
      'ANGLE_NOT_SELECTED',
      'SCRIPT_NOT_APPROVED',
      'SCRIPT_CONTEXT_STALE',
      'UPSTREAM_INCONSISTENT',
    ];
    let currentCode: GenerationContextNotReadyCode = 'ANGLE_NOT_SELECTED';
    const { app } = harness(async () => {
      throw new GenerationContextNotReadyError(currentCode);
    });
    t.after(() => app.close());

    for (const code of codes) {
      currentCode = code;
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
        headers: auth(TOKEN_A),
      });
      expectError(response, 409, code);
      assert.equal((response.json() as { retryable: boolean }).retryable, false);
    }
  });

  it('GCX-BE-004: returns 404 NOT_FOUND for malformed projectId, missing project and cross-owner access', async (t) => {
    const missingProjectId = randomUUID();
    const readerNotFoundId = randomUUID();
    const { app, calls } = harness(async (ownerId, projectId) => {
      if (projectId === readerNotFoundId) {
        throw Object.assign(new Error('Not found in reader'), { code: 'NOT_FOUND' });
      }
      if (ownerId !== OWNER_A || projectId !== PROJECT_ID) {
        throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
      }
      return makeRealAssembler([]).assemble(ownerId, projectId);
    });
    t.after(() => app.close());

    // Malformed projectId -> 404 without calling the service
    for (const badId of ['not-a-uuid', '12345', '00000000-0000-4000-8000-00000000000g']) {
      const malformed = await app.inject({
        method: 'GET',
        url: `/api/v1/projects/${badId}/generation-context`,
        headers: auth(TOKEN_A),
      });
      expectError(malformed, 404, 'NOT_FOUND');
    }
    assert.equal(calls.length, 0, 'malformed projectId must be rejected before calling service.assemble');

    // Missing project (AppError 404)
    const missing = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${missingProjectId}/generation-context`,
      headers: auth(TOKEN_A),
    });
    expectError(missing, 404, 'NOT_FOUND');

    // Reader/source error carrying code === 'NOT_FOUND'
    const readerNotFound = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${readerNotFoundId}/generation-context`,
      headers: auth(TOKEN_A),
    });
    expectError(readerNotFound, 404, 'NOT_FOUND');

    // Cross-owner access -> 404 NOT_FOUND with no leak
    const crossOwner = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: auth(TOKEN_B),
    });
    expectError(crossOwner, 404, 'NOT_FOUND');
    assert.equal(crossOwner.body.includes(PROJECT_ID), false);
    assert.equal(calls.length, 3, 'valid UUIDs must reach service.assemble and propagate 404 NOT_FOUND');
  });

  it('GCX-BE-005: returns 401 UNAUTHORIZED without a Bearer token or with an invalid Bearer token', async (t) => {
    const { app, calls } = harness(async () => {
      throw new Error('should not be called');
    });
    t.after(() => app.close());

    const noHeader = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
    });
    expectError(noHeader, 401, 'UNAUTHORIZED');

    const invalidBearer = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: auth('invalid-bearer-token-00000000'),
    });
    expectError(invalidBearer, 401, 'UNAUTHORIZED');

    const basicHeader = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: { authorization: 'Basic dXNlcjpwYXNz' },
    });
    expectError(basicHeader, 401, 'UNAUTHORIZED');

    assert.equal(calls.length, 0, 'unauthenticated requests must not invoke service.assemble');
  });

  it('GCX-BE-006: maps GenerationContextAssemblyError, unknown errors and contract-invalid 200 payloads to generic 500 with no internal leak', async (t) => {
    let mode: 'assembly' | 'unknown' | 'invalid-contract' = 'assembly';
    const { app } = harness(async () => {
      if (mode === 'assembly') {
        throw new GenerationContextAssemblyError('GC_ASSEMBLED_SCHEMA_INVALID');
      }
      if (mode === 'unknown') {
        throw new Error('SELECT * FROM assets WHERE storage_key = recut/dev/secret-cloudinary-key');
      }
      return { context: { schemaVersion: 'generation-context-v2' }, report: {} } as unknown as GenerationContextResult;
    });
    t.after(() => app.close());

    for (const current of ['assembly', 'unknown', 'invalid-contract'] as const) {
      mode = current;
      const response = await app.inject({
        method: 'GET',
        url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
        headers: auth(TOKEN_A),
      });
      expectError(response, 500, 'INTERNAL_ERROR');
      const body = response.json() as { message: string; details: Record<string, unknown>; retryable: boolean };
      assert.equal(body.message, 'An internal error occurred.');
      assert.deepEqual(body.details, {});
      assert.equal(body.retryable, current !== 'invalid-contract');
      assert.equal(response.body.includes('GC_ASSEMBLED_SCHEMA_INVALID'), false);
      assert.equal(response.body.includes('storage_key'), false);
      assert.equal(response.body.includes('secret-cloudinary-key'), false);
      assert.equal(response.body.includes('generation-context-v2'), false);
    }
  });

  it('GCX-BE-007: payload privacy — serialized 200 response contains no storage keys, publicIds, cloudinary or signed URL strings', async (t) => {
    const real = makeRealAssembler([
      {
        assetId: HERO_ASSET_ID,
        role: 'hero',
        mediaType: 'image/png',
        sha256: HERO_SHA,
        sizeBytes: 4096,
        sortOrder: 0,
        createdAt: new Date('2026-11-08T01:00:00.000Z'),
      },
      {
        assetId: GALLERY_ASSET_ID,
        role: 'gallery',
        mediaType: 'image/webp',
        sha256: GALLERY_SHA,
        sizeBytes: 2048,
        sortOrder: 1,
        createdAt: new Date('2026-11-08T02:00:00.000Z'),
      },
    ]);
    const { app } = harness((ownerId, projectId) => real.assemble(ownerId, projectId));
    t.after(() => app.close());

    const response = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: auth(TOKEN_A),
    });
    assert.equal(response.statusCode, 200, response.body);

    const serialized = JSON.stringify(response.json());
    for (const forbidden of ['recut/', 'storage_key', 'storageKey', 'publicId', 'public_id', 'cloudinary', 'signedUrl', 'https://res.cloudinary.com']) {
      assert.equal(serialized.toLowerCase().includes(forbidden.toLowerCase()), false, `response must not contain "${forbidden}"`);
      assert.equal(response.body.toLowerCase().includes(forbidden.toLowerCase()), false, `raw body must not contain "${forbidden}"`);
    }

    const body = response.json() as { context: { assets: Array<Record<string, unknown>> } };
    assert.equal(body.context.assets.length, 2);
    for (const asset of body.context.assets) {
      assert.deepEqual(Object.keys(asset).sort(), ['id', 'mediaType', 'reference', 'required', 'role', 'sha256']);
      assert.deepEqual(asset.reference, { kind: 'backend-asset', assetId: asset.id });
    }
  });

  it('GCX-BE-008: route is strictly read-only (service called once per GET, mutating HTTP methods rejected with 404)', async (t) => {
    const real = makeRealAssembler([]);
    const { app, calls } = harness((ownerId, projectId) => real.assemble(ownerId, projectId));
    t.after(() => app.close());

    const getResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
      headers: auth(TOKEN_A),
    });
    assert.equal(getResponse.statusCode, 200);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { ownerId: OWNER_A, projectId: PROJECT_ID });

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const mutating = await app.inject({
        method,
        url: `/api/v1/projects/${PROJECT_ID}/generation-context`,
        headers: auth(TOKEN_A),
        payload: method === 'DELETE' ? undefined : {},
      });
      expectError(mutating, 404, 'NOT_FOUND');
    }
    assert.equal(calls.length, 1, 'non-GET methods must not call service.assemble');
  });
});
