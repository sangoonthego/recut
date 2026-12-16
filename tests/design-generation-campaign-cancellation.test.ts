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
import { createCampaignGeneration } from '../server/src/modules/design-generation/application/campaign/create-generation';
import { executeNextCampaignJob } from '../server/src/modules/design-generation/application/campaign/execute-campaign';
import { cancelCampaignGeneration } from '../server/src/modules/design-generation/application/recovery/cancel-campaign';
import { DesignCampaignError } from '../server/src/modules/design-generation/domain/campaign/campaign-errors';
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

test('DG-CAMP-CANCEL-01 cancels QUEUED campaign locally and enforces owner scoping', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-can1-'));
  try {
    const store = await openLocalDesignArtifactStore({ root: dir });
    const repo = new InMemoryCampaignJobRepository();
    const artifacts = new InMemoryDesignArtifactRepository();
    const reader = new FakeProductMediaReader();
    const jpg = await makeSyntheticJpeg();
    const med = reader.register({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med_1', bytes: jpg });

    const created = await createCampaignGeneration(
      {
        repository: repo,
        mediaReader: reader,
        referenceProcessor: new SharpReferenceProcessor(),
        artifactStore: store,
        artifactRepository: artifacts,
        aiPreparation: new BaselineAiPreparationAdapter(),
      },
      {
        ownerUserId: 'owner-1',
        projectId: 'proj-1',
        campaignId: 'camp_can_q',
        idempotencyKey: 'idem-can-q-1',
        themeId: 'modern-bold',
        requestedRoles: ['hero', 'artistic'],
        primaryMediaId: 'med_1',
        context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero', 'artistic'] }),
        mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
        profile: SYNTH_PROFILE,
      },
    );

    // Cross-owner cancel rejected with NOT_FOUND.
    await assert.rejects(
      () => cancelCampaignGeneration({ repository: repo }, { jobId: created.state.jobId, ownerUserId: 'owner-2' }),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_NOT_FOUND',
    );

    // Owner cancels locally while QUEUED.
    const cancelled = await cancelCampaignGeneration({ repository: repo }, { jobId: created.state.jobId, ownerUserId: 'owner-1' });
    assert.equal(cancelled.remoteCancelOutcome, 'CANCELLED_LOCALLY');
    assert.equal(cancelled.state.dbStatus, 'CANCELLED');
    assert.equal(cancelled.state.outcome, 'CANCELLED');
    assert.ok(cancelled.state.slots.every(s => s.phase === 'CANCELLED'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-CANCEL-02 honors QUEUED-only cancellation honestly: running GPU attempt completes, remaining slots skip, completed artifacts preserved', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-can2-'));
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

    const created = await createCampaignGeneration(
      { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation },
      {
        ownerUserId: 'owner-1',
        projectId: 'proj-1',
        campaignId: 'camp_can_run',
        idempotencyKey: 'idem-can-run-1',
        themeId: 'botanical-editorial',
        requestedRoles: ['hero', 'lifestyle', 'artistic'],
        primaryMediaId: 'med_1',
        context: makeSyntheticProductContext({ themeId: 'botanical-editorial', requestedRoles: ['hero', 'lifestyle', 'artistic'] }),
        mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
        profile: SYNTH_PROFILE,
      },
    );

    let cancelRequestedDuringRun = false;
    let remoteOutcomeOnRunning = '';
    const worker = new FakeDesignWorker({
      pngBytes: outPng,
      async onCancel() {
        throw Object.assign(new Error('Running GPU job cannot be cancelled'), {
          code: 'WORKER_NOT_CANCELLABLE',
          remoteCode: 'WORKER_NOT_CANCELLABLE',
          httpStatus: 409,
          category: 'DEFINITIVE_REJECTION',
        });
      },
      async onGetJob(input, calls) {
        if (calls === 2 && !cancelRequestedDuringRun) {
          cancelRequestedDuringRun = true;
          const res = await cancelCampaignGeneration(
            { repository: repo, worker },
            { jobId: created.state.jobId, ownerUserId: 'owner-1' },
          );
          remoteOutcomeOnRunning = res.remoteCancelOutcome;
        }
        return undefined;
      },
    });

    const outcome = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker,
      lease,
      holderId: 'exec-cancel',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });

    assert.equal(remoteOutcomeOnRunning, 'RUNNING_NOT_CANCELLABLE');
    assert.equal(outcome.kind, 'PROCESSED');
    assert.equal(outcome.state.dbStatus, 'SUCCEEDED');
    assert.equal(outcome.state.outcome, 'PARTIAL');
    assert.equal(outcome.state.slots[0]!.phase, 'COMPLETED', 'In-progress GPU asset must finish and preserve its artifact');
    assert.equal(outcome.state.slots[1]!.phase, 'CANCELLED', 'Remaining PENDING slots must be skipped as CANCELLED');
    assert.equal(outcome.state.slots[2]!.phase, 'CANCELLED');
    assert.equal(worker.submittedAttemptIds.length, 1, 'No new GPU jobs may be submitted after cancellation');

    // Verify already-completed artifact remains intact on disk.
    const slot0 = outcome.state.slots[0]!;
    const verified = await store.verify(slot0.artifactStorageKey!, { expectedSha256: slot0.artifactSha256! });
    assert.equal(verified.sha256, slot0.artifactSha256);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-CANCEL-03 cancels an ACCEPTED (queued on Worker) attempt cleanly via worker.cancelJob()', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-can3-'));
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

    const created = await createCampaignGeneration(
      { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation },
      {
        ownerUserId: 'owner-1',
        projectId: 'proj-1',
        campaignId: 'camp_can_acc',
        idempotencyKey: 'idem-can-acc-1',
        themeId: 'clinical-science',
        requestedRoles: ['hero', 'artistic'],
        primaryMediaId: 'med_1',
        context: makeSyntheticProductContext({ themeId: 'clinical-science', requestedRoles: ['hero', 'artistic'] }),
        mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
        profile: SYNTH_PROFILE,
      },
    );

    let remoteCancelled = false;
    const worker: FakeDesignWorker = new FakeDesignWorker({
      pngBytes: outPng,
      async onGetJob(input) {
        const receipt = worker.receipts.get(input.attemptId)!;
        if (!remoteCancelled) {
          remoteCancelled = true;
          await cancelCampaignGeneration({ repository: repo }, { jobId: created.state.jobId, ownerUserId: 'owner-1' });
        }
        return { receipt, state: 'QUEUED' };
      },
    });

    const outcome = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker,
      lease,
      holderId: 'exec-can-q',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });

    assert.equal(outcome.kind, 'PROCESSED');
    assert.equal(outcome.state.dbStatus, 'CANCELLED');
    assert.equal(outcome.state.outcome, 'CANCELLED');
    assert.ok(outcome.state.slots.every(s => s.phase === 'CANCELLED'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
