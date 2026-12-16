import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProductMediaReaderAdapter } from '../server/src/modules/design-generation/adapters/outbound/media/product-media-reader-adapter';
import {
  decodeCampaignJobRow,
  encodeCampaignJobColumns,
} from '../server/src/modules/design-generation/adapters/outbound/persistence/campaign-state-codec';
import { InMemoryCampaignJobRepository } from '../server/src/modules/design-generation/adapters/outbound/persistence/in-memory-campaign-store';
import {
  PostgresCampaignJobRepository,
  buildCampaignJobInsertValues,
} from '../server/src/modules/design-generation/adapters/outbound/persistence/postgres-campaign-repository';
import {
  PostgresAdvisoryWorkerLease,
  computeAdvisoryLockId,
  type AdvisoryLockClientLike,
} from '../server/src/modules/design-generation/adapters/outbound/persistence/postgres-execution-lease';
import { DesignCampaignError } from '../server/src/modules/design-generation/domain/campaign/campaign-errors';
import {
  DESIGN_CAMPAIGN_JOB_TYPE,
  DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION,
  type PersistedCampaignJobState,
} from '../server/src/modules/design-generation/domain/campaign/campaign-state';
import { sha256Hex } from '../server/src/modules/design-generation/domain/media';
import { ProductMediaError } from '../server/src/modules/product-media';
import { SYNTH_PROFILE, makeSyntheticJpeg } from './design-generation-campaign-fixtures.test';

function makeBaseState(overrides?: Partial<PersistedCampaignJobState>): PersistedCampaignJobState {
  const nowIso = '2026-12-16T10:00:00.000Z';
  const base: PersistedCampaignJobState = {
    schemaVersion: DESIGN_CAMPAIGN_STATE_SCHEMA_VERSION,
    stateVersion: 1,
    jobId: '11111111-1111-4111-8111-111111111111',
    projectId: '22222222-2222-4222-8222-222222222222',
    ownerUserId: '33333333-3333-4333-8333-333333333333',
    campaignId: 'camp_persist_01',
    generationId: 'gen_persist_01',
    idempotencyKey: 'idem-persist-01',
    inputDigest: 'a'.repeat(64),
    dbStatus: 'QUEUED',
    dbStage: 'GENERATING',
    outcome: 'QUEUED',
    cancelRequested: false,
    snapshot: {
      generationId: 'gen_persist_01',
      campaignId: 'camp_persist_01',
      projectId: '22222222-2222-4222-8222-222222222222',
      ownerUserId: '33333333-3333-4333-8333-333333333333',
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero'],
      acknowledgedFallbackRoles: [],
      eligibilityDigest: 'b'.repeat(64),
      planDigest: 'c'.repeat(64),
      preparationDigest: 'd'.repeat(64),
      modelProfileId: SYNTH_PROFILE.id,
      modelDigest: SYNTH_PROFILE.modelDigest,
      workflowDigest: SYNTH_PROFILE.workflowDigest,
      runtimeRevision: SYNTH_PROFILE.runtimeRevision,
      maxOutputBytes: SYNTH_PROFILE.maxOutputBytes,
      maxReferenceBytes: SYNTH_PROFILE.maxReferenceBytes,
      maxReferences: SYNTH_PROFILE.maxReferences,
      cancellationMode: SYNTH_PROFILE.cancellation,
      derivatives: [],
      planningProvenance: null,
      createdAt: nowIso,
    },
    slots: [
      {
        slotId: 'hero-1',
        requestedRole: 'hero',
        effectiveRole: 'hero',
        phase: 'PENDING',
        spec: {
          specDigest: 'e'.repeat(64),
          promptTextDigest: 'f'.repeat(64),
          width: 1024,
          height: 1024,
          bindingMediaIds: ['med_1'],
          specPayload: { ok: true },
        },
        updatedAt: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
  return Object.freeze(base);
}

test('DG-CAMP-PERSIST-01 codec rejects tokens, private Worker URLs, inline image bytes, and validates round-trip', () => {
  const valid = makeBaseState();
  const encoded = encodeCampaignJobColumns(valid);
  const decoded = decodeCampaignJobRow({
    id: valid.jobId,
    projectId: valid.projectId,
    status: valid.dbStatus,
    stage: valid.dbStage,
    idempotencyKey: valid.idempotencyKey,
    payload: encoded.payload,
    result: encoded.result,
    errorCode: null,
    errorMessage: null,
    createdAt: new Date(valid.createdAt),
    updatedAt: new Date(valid.updatedAt),
    startedAt: null,
    completedAt: null,
  });
  assert.equal(decoded.jobId, valid.jobId);
  assert.equal(decoded.stateVersion, 1);

  // Rejects embedded Bearer token.
  assert.throws(
    () => encodeCampaignJobColumns(makeBaseState({ errorMessage: 'Authorization: Bearer secret-token-123456789' })),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_STATE_CORRUPT',
  );

  // Rejects private Worker URL.
  assert.throws(
    () => encodeCampaignJobColumns(makeBaseState({ errorMessage: 'Failed calling https://ngrok.example/worker/v1/jobs/1' })),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_STATE_CORRUPT',
  );

  // Rejects inline base64 image data.
  assert.throws(
    () => encodeCampaignJobColumns(makeBaseState({ errorMessage: 'data:image/png;base64,iVBORw0KGgo=' })),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_STATE_CORRUPT',
  );

  // Rejects forbidden credential key inside nested snapshot.
  assert.throws(
    () =>
      encodeCampaignJobColumns(
        makeBaseState({
          snapshot: {
            ...valid.snapshot,
            planningProvenance: { workerToken: 'never-persist-me' },
          },
        }),
      ),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_STATE_CORRUPT',
  );
});

test('DG-CAMP-PERSIST-02 enforces owner scoping, CAS conflict, and valid jobs table insert values', async () => {
  const state = makeBaseState();
  const insertValues = buildCampaignJobInsertValues(state);
  assert.equal(insertValues.jobType, DESIGN_CAMPAIGN_JOB_TYPE);
  assert.equal(insertValues.status, 'QUEUED');
  assert.equal(insertValues.stage, 'GENERATING');
  assert.equal(insertValues.attempt, 0);
  assert.equal(insertValues.maxAttempts, 1);

  const repo = new InMemoryCampaignJobRepository();
  await repo.createQueuedJob(state);
  assert.ok(await repo.findOwnedJob(state.jobId, state.ownerUserId));
  assert.equal(await repo.findOwnedJob(state.jobId, '99999999-9999-4999-8999-999999999999'), undefined);

  // Stale expectedStateVersion throws DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT.
  await assert.rejects(
    () => repo.saveState({ ...state, stateVersion: 2 }, 99),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT',
  );

  // Verify PostgresCampaignJobRepository saveState conflict handling with isolated query double.
  const emptyUpdateDb = {
    update: () => ({
      set: () => ({
        where: () => ({
          returning: async () => [],
        }),
      }),
    }),
  };
  const pgRepo = new PostgresCampaignJobRepository(emptyUpdateDb as never);
  await assert.rejects(
    () => pgRepo.saveState({ ...state, stateVersion: 2 }, 1),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_PERSISTENCE_CONFLICT',
  );
});

test('DG-CAMP-PERSIST-03 PostgresAdvisoryWorkerLease executes pg_try_advisory_lock / renew / unlock cleanly', async () => {
  const idA = computeAdvisoryLockId('worker-a');
  const idB = computeAdvisoryLockId('worker-a');
  assert.equal(idA, idB);
  assert.ok(/^-?\d+$/.test(idA));

  let lockHeldInFakePg = false;
  const queries: string[] = [];
  const pool = {
    async connect(): Promise<AdvisoryLockClientLike> {
      return {
        async query(text: string) {
          queries.push(text);
          if (text.includes('pg_try_advisory_lock')) {
            if (lockHeldInFakePg) return { rows: [{ locked: false }] as never };
            lockHeldInFakePg = true;
            return { rows: [{ locked: true }] as never };
          }
          if (text.includes('pg_advisory_unlock')) {
            lockHeldInFakePg = false;
            return { rows: [{ pg_advisory_unlock: true }] as never };
          }
          return { rows: [{ '?column?': 1 }] as never };
        },
        release() {
          // Released cleanly.
        },
      };
    },
  };

  const lease = new PostgresAdvisoryWorkerLease(pool, 'design-worker:test');
  const h1 = await lease.acquire('holder-1', 30_000);
  assert.ok(h1);
  assert.equal(await lease.isHeld(h1), true);

  // Second acquire fails while advisory lock is held.
  const h2 = await lease.acquire('holder-2', 30_000);
  assert.equal(h2, undefined);

  const renewed = await lease.renew(h1, 30_000);
  assert.ok(renewed);

  await lease.release(h1);
  assert.equal(await lease.isHeld(h1), false);
  assert.ok(queries.some(q => q.includes('pg_try_advisory_lock')));
  assert.ok(queries.some(q => q.includes('pg_advisory_unlock')));
});

test('DG-CAMP-PERSIST-04 ProductMediaReaderAdapter verifies ownership, project match, and SHA-256', async () => {
  const jpg = await makeSyntheticJpeg();
  const sha = sha256Hex(jpg);

  const adapter = new ProductMediaReaderAdapter({
    async getContent(ownerUserId, mediaId) {
      if (ownerUserId !== 'owner-1' || mediaId === 'missing') {
        throw new ProductMediaError('NOT_FOUND', 'Not found');
      }
      return {
        media: {
          id: mediaId,
          projectId: mediaId === 'other-proj' ? 'proj-2' : 'proj-1',
          productId: 'prod-1',
          role: 'hero',
          mediaType: 'image/jpeg',
          sizeBytes: jpg.byteLength,
          sha256: mediaId === 'corrupt' ? '0'.repeat(64) : sha,
          width: 256,
          height: 256,
          originalFilename: 'jar.jpg',
          createdAt: new Date(),
        },
        bytes: jpg,
      };
    },
  });

  const ok = await adapter.readOwnedMedia({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med-1' });
  assert.ok(ok);
  assert.equal(ok.sha256, sha);

  assert.equal(await adapter.readOwnedMedia({ ownerUserId: 'owner-2', projectId: 'proj-1', mediaId: 'med-1' }), undefined);
  assert.equal(await adapter.readOwnedMedia({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'other-proj' }), undefined);

  await assert.rejects(
    () => adapter.readOwnedMedia({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'corrupt' }),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_MEDIA_MISMATCH',
  );
});
