import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BaselineAiPreparationAdapter } from '../server/src/modules/design-generation/adapters/outbound/ai/baseline-preparation-adapter';
import { SharpReferenceProcessor } from '../server/src/modules/design-generation/adapters/outbound/image/reference-normalizer';
import {
  InMemoryCampaignJobRepository,
  InProcessWorkerLease,
} from '../server/src/modules/design-generation/adapters/outbound/persistence/in-memory-campaign-store';
import { openLocalDesignArtifactStore } from '../server/src/modules/design-generation/adapters/outbound/storage/local-artifact-store';
import { openLocalProductMediaBlobStore } from '../server/src/modules/design-generation/adapters/outbound/storage/local-product-media-blob-store';
import { createCampaignGeneration } from '../server/src/modules/design-generation/application/campaign/create-generation';
import { executeNextCampaignJob } from '../server/src/modules/design-generation/application/campaign/execute-campaign';
import { assertValidAssetTransition } from '../server/src/modules/design-generation/domain/campaign/asset-state';
import { DesignCampaignError } from '../server/src/modules/design-generation/domain/campaign/campaign-errors';
import { DesignMediaError } from '../server/src/modules/design-generation/domain/errors';
import { MediaBlobNotFoundError } from '../server/src/modules/product-media';
import {
  FakeDesignWorker,
  FakeProductMediaReader,
  InMemoryDesignArtifactRepository,
  SYNTH_PROFILE,
  makeReferenceMetadata,
  makeSyntheticJpeg,
  makeSyntheticPng1024,
  makeSyntheticProductContext,
} from './design-generation-campaign-fixtures.test';

test('DG-CAMP-LIFE-01 enforces idempotent replay, conflict rejection, sequential 5-asset execution, and progressive persistence', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-life-'));
  try {
    const store = await openLocalDesignArtifactStore({ root: dir });
    const repo = new InMemoryCampaignJobRepository();
    const artifacts = new InMemoryDesignArtifactRepository();
    const reader = new FakeProductMediaReader();
    const lease = new InProcessWorkerLease();
    const aiPreparation = new BaselineAiPreparationAdapter();
    const referenceProcessor = new SharpReferenceProcessor();

    const frontJpg = await makeSyntheticJpeg(185, 205, 225);
    const texJpg = await makeSyntheticJpeg(240, 235, 230);
    const outPng = await makeSyntheticPng1024(190, 210, 225);
    const medFront = reader.register({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med_front', bytes: frontJpg });
    const medTex = reader.register({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med_tex', bytes: texJpg });

    const roles = ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] as const;
    const baseInput = {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_five_seq',
      idempotencyKey: 'idem-five-001',
      themeId: 'botanical-editorial' as const,
      requestedRoles: roles,
      primaryMediaId: 'med_front',
      context: makeSyntheticProductContext({ themeId: 'botanical-editorial', requestedRoles: roles }),
      mediaReferences: [
        { mediaId: 'med_front', metadata: makeReferenceMetadata({ mediaId: 'med_front', sha256: medFront.sha256, roles: ['FRONT'] }) },
        { mediaId: 'med_tex', metadata: makeReferenceMetadata({ mediaId: 'med_tex', sha256: medTex.sha256, roles: ['TEXTURE'] }) },
      ],
      acknowledgedFallbackRoles: ['packaging' as const],
      profile: SYNTH_PROFILE,
    };

    const prepDeps = { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation };
    const first = await createCampaignGeneration(prepDeps, baseInput);
    assert.equal(first.replayed, false);
    assert.equal(first.state.dbStatus, 'QUEUED');

    // Exact replay returns the same jobId with replayed = true.
    const second = await createCampaignGeneration(prepDeps, baseInput);
    assert.equal(second.replayed, true);
    assert.equal(second.state.jobId, first.state.jobId);

    // Conflicting payload under same idempotencyKey rejects cleanly.
    await assert.rejects(
      () =>
        createCampaignGeneration(prepDeps, {
          ...baseInput,
          themeId: 'optical-art',
          context: makeSyntheticProductContext({ themeId: 'optical-art', requestedRoles: roles }),
        }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_IDEMPOTENCY_CONFLICT',
    );

    const observedCompletedCounts: number[] = [];
    const worker = new FakeDesignWorker({
      pngBytes: outPng,
      async onSubmit() {
        const current = await repo.findJobById(first.state.jobId);
        observedCompletedCounts.push(current!.slots.filter(s => s.phase === 'COMPLETED').length);
      },
    });

    const outcome = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker,
      lease,
      holderId: 'exec-1',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });

    assert.equal(outcome.kind, 'PROCESSED');
    assert.equal(outcome.state.dbStatus, 'SUCCEEDED');
    assert.equal(outcome.state.outcome, 'COMPLETED');
    assert.equal(worker.maxObservedInFlight, 1, 'Remote Worker concurrency must never exceed 1');
    assert.deepEqual(observedCompletedCounts, [0, 1, 2, 3, 4], 'Artifacts must persist progressively after each slot');
    for (const slot of outcome.state.slots) {
      assert.equal(slot.phase, 'COMPLETED');
      assert.ok(slot.artifactId && slot.artifactStorageKey && slot.artifactSha256);
      const verified = await store.verify(slot.artifactStorageKey, { expectedSha256: slot.artifactSha256 });
      assert.equal(verified.sha256, slot.artifactSha256);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-LIFE-02 handles partial failure, zero-success failure, and illegal asset transitions', async () => {
  assert.throws(
    () => assertValidAssetTransition('COMPLETED', 'RUNNING', 'slot-1'),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_STATE_INVALID',
  );
  assert.throws(
    () => assertValidAssetTransition('PENDING', 'COMPLETED', 'slot-1'),
    (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_STATE_INVALID',
  );

  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-partial-'));
  try {
    const store = await openLocalDesignArtifactStore({ root: dir });
    const repo = new InMemoryCampaignJobRepository();
    const artifacts = new InMemoryDesignArtifactRepository();
    const reader = new FakeProductMediaReader();
    const lease = new InProcessWorkerLease();
    const aiPreparation = new BaselineAiPreparationAdapter();
    const referenceProcessor = new SharpReferenceProcessor();

    const jpg = await makeSyntheticJpeg();
    const outPng = await makeSyntheticPng1024();
    const med = reader.register({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med_1', bytes: jpg });
    const prepDeps = { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation };

    // Job A: 2 assets, 2nd fails remotely -> PARTIAL (1st artifact preserved).
    await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_part',
      idempotencyKey: 'idem-part-1',
      themeId: 'modern-bold',
      requestedRoles: ['hero', 'artistic'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero', 'artistic'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    let submitCount = 0;
    const partialWorker: FakeDesignWorker = new FakeDesignWorker({
      pngBytes: outPng,
      async onGetJob(input) {
        if (submitCount === 2) {
          const receipt = partialWorker.receipts.get(input.attemptId)!;
          return { receipt, state: 'FAILED', error: { code: 'WORKER_INFERENCE_FAILED', retryable: false } };
        }
        return undefined;
      },
      async onSubmit() {
        submitCount++;
      },
    });

    const partialResult = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker: partialWorker,
      lease,
      holderId: 'exec-partial',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(partialResult.kind, 'PROCESSED');
    assert.equal(partialResult.state.dbStatus, 'SUCCEEDED');
    assert.equal(partialResult.state.outcome, 'PARTIAL');
    assert.equal(partialResult.state.slots[0]!.phase, 'COMPLETED');
    assert.equal(partialResult.state.slots[1]!.phase, 'FAILED');

    // Job B: 1 asset, fails non-retryably -> FAILED_FINAL.
    await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_zero',
      idempotencyKey: 'idem-zero-1',
      themeId: 'modern-bold',
      requestedRoles: ['hero'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    const failingWorker: FakeDesignWorker = new FakeDesignWorker({
      pngBytes: outPng,
      async onGetJob(input) {
        const receipt = failingWorker.receipts.get(input.attemptId)!;
        return { receipt, state: 'FAILED', error: { code: 'WORKER_INFERENCE_FAILED', retryable: false } };
      },
    });
    const zeroResult = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker: failingWorker,
      lease,
      holderId: 'exec-zero',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(zeroResult.kind, 'PROCESSED');
    assert.equal(zeroResult.state.dbStatus, 'FAILED_FINAL');
    assert.equal(zeroResult.state.outcome, 'FAILED');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-LIFE-03 LocalProductMediaBlobStore enforces ProductMediaService key compatibility, atomic writes, and safe deletion', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-blob-'));
  try {
    const blobStore = await openLocalProductMediaBlobStore({ root: dir });
    const jpg = await makeSyntheticJpeg();
    const key = 'recut/dev/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222';

    const stored = await blobStore.put(key, jpg, 'image/jpeg');
    assert.equal(stored.key, key);
    assert.equal(stored.sizeBytes, jpg.byteLength);

    const loaded = await blobStore.get(key, 'image/jpeg');
    assert.ok(loaded.equals(jpg));

    // Rejects path traversal and unsupported key formats.
    await assert.rejects(
      () => blobStore.get('recut/dev/../escape/media', 'image/jpeg'),
      (err: unknown) => err instanceof DesignMediaError && err.code === 'DESIGN_STORAGE_PATH_UNSAFE',
    );

    // Rejects storage root inside repository or .recut-data.
    await assert.rejects(
      () => openLocalProductMediaBlobStore({ root: join(process.cwd(), '.recut-data', 'uploads') }),
      (err: unknown) => err instanceof DesignMediaError && err.code === 'DESIGN_STORAGE_ROOT_UNSAFE',
    );

    // Explicit deletion is idempotent and causes subsequent get() to raise MediaBlobNotFoundError.
    await blobStore.delete(key);
    await blobStore.delete(key);
    await assert.rejects(() => blobStore.get(key, 'image/jpeg'), MediaBlobNotFoundError);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
