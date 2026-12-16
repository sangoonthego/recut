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
import { pollAndPersistSlot } from '../server/src/modules/design-generation/application/execution/poll-and-persist';
import { transitionSlot } from '../server/src/modules/design-generation/domain/campaign/asset-state';
import { DesignCampaignError } from '../server/src/modules/design-generation/domain/campaign/campaign-errors';
import { replaceSlotRecord, updateCampaignState } from '../server/src/modules/design-generation/domain/campaign/campaign-state';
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

test('DG-CAMP-CONC-01 serializes competing campaigns and executors on the same Worker lease', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-conc-'));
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

    for (const id of ['1', '2']) {
      await createCampaignGeneration(prepDeps, {
        ownerUserId: 'owner-1',
        projectId: 'proj-1',
        campaignId: `camp_conc_${id}`,
        idempotencyKey: `idem-conc-${id}`,
        themeId: 'clinical-science',
        requestedRoles: ['hero'],
        primaryMediaId: 'med_1',
        context: makeSyntheticProductContext({ themeId: 'clinical-science', requestedRoles: ['hero'] }),
        mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
        profile: SYNTH_PROFILE,
      });
    }

    let releaseFirstPoll!: () => void;
    const firstPollStarted = new Promise<void>(resolve => {
      releaseFirstPoll = resolve;
    });
    let allowFirstFinish!: () => void;
    const firstCanFinish = new Promise<void>(resolve => {
      allowFirstFinish = resolve;
    });
    let pollCounter = 0;

    const worker = new FakeDesignWorker({
      pngBytes: outPng,
      async onGetJob() {
        pollCounter++;
        if (pollCounter === 1) {
          releaseFirstPoll();
          await firstCanFinish;
        }
        return undefined;
      },
    });

    const execDeps = {
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker,
      lease,
      pollIntervalMs: 1,
      sleep: async () => undefined,
    };

    const run1 = executeNextCampaignJob({ ...execDeps, holderId: 'worker-A' });
    await firstPollStarted;

    // Competing executor must observe LEASE_BUSY and never touch the Worker.
    const competing = await executeNextCampaignJob({ ...execDeps, holderId: 'worker-B' });
    assert.equal(competing.kind, 'LEASE_BUSY');

    allowFirstFinish();
    const res1 = await run1;
    assert.equal(res1.kind, 'PROCESSED');
    assert.equal(res1.state.outcome, 'COMPLETED');

    // Once lease is released, second campaign executes cleanly.
    const res2 = await executeNextCampaignJob({ ...execDeps, holderId: 'worker-B' });
    assert.equal(res2.kind, 'PROCESSED');
    assert.equal(res2.state.outcome, 'COMPLETED');
    assert.equal(worker.maxObservedInFlight, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-CONC-02 detects stale lease expiry and blocks new dispatch when an earlier attempt is ambiguously active', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-stale-'));
  try {
    let nowMs = Date.parse('2026-12-16T12:00:00.000Z');
    const now = () => new Date(nowMs);
    const store = await openLocalDesignArtifactStore({ root: dir });
    const repo = new InMemoryCampaignJobRepository();
    const artifacts = new InMemoryDesignArtifactRepository();
    const reader = new FakeProductMediaReader();
    const lease = new InProcessWorkerLease('design-worker:test', now);
    const aiPreparation = new BaselineAiPreparationAdapter();
    const referenceProcessor = new SharpReferenceProcessor();

    const jpg = await makeSyntheticJpeg();
    const outPng = await makeSyntheticPng1024();
    const med = reader.register({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med_1', bytes: jpg });
    const prepDeps = { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation, now };

    const job1 = await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_stale_1',
      idempotencyKey: 'idem-stale-1',
      themeId: 'modern-bold',
      requestedRoles: ['hero'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    const job2 = await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_stale_2',
      idempotencyKey: 'idem-stale-2',
      themeId: 'modern-bold',
      requestedRoles: ['hero'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'modern-bold', requestedRoles: ['hero'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    // Put job1 into RUNNING/ACCEPTED and simulate expired lease before polling.
    const claimed = (await repo.claimNextQueuedJob(now().toISOString()))!;
    let slot = transitionSlot(claimed.slots[0]!, 'ATTEMPT_ALLOCATED', { attemptId: 'att_stale_1', workerEpoch: 'ep_1' }, now().toISOString());
    slot = transitionSlot(slot, 'STAGING', {}, now().toISOString());
    slot = transitionSlot(slot, 'REQUEST_PERSISTED', { requestDigest: 'a'.repeat(64) }, now().toISOString());
    slot = transitionSlot(slot, 'SUBMITTING', {}, now().toISOString());
    slot = transitionSlot(slot, 'ACCEPTED', {}, now().toISOString());
    const runningState = await repo.saveState(replaceSlotRecord(claimed, slot, now().toISOString()), claimed.stateVersion);

    const handle = (await lease.acquire('holder-1', 1000))!;
    nowMs += 5000; // Expire the lease!

    const worker = new FakeDesignWorker({ pngBytes: outPng, workerEpoch: 'ep_1' });
    await assert.rejects(
      () =>
        pollAndPersistSlot(
          {
            repository: repo,
            artifactStore: store,
            artifactRepository: artifacts,
            worker,
            lease,
            now,
            pollIntervalMs: 1,
            sleep: async () => undefined,
          },
          { state: runningState, slotId: slot.slotId, leaseHandle: handle },
        ),
      (err: unknown) => err instanceof DesignCampaignError && err.code === 'DESIGN_CAMPAIGN_LEASE_LOST',
    );

    // Even when a new holder acquires the lease, job2 MUST NOT be dispatched while job1 has an active/unknown attempt!
    const suspended = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker,
      lease,
      holderId: 'holder-2',
      now,
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(suspended.kind, 'SUSPENDED_ACTIVE_ATTEMPT');
    assert.equal((await repo.findJobById(job2.state.jobId))!.dbStatus, 'QUEUED');
    assert.equal(worker.submittedAttemptIds.length, 0);

    // Also verify SUSPENDED_UNKNOWN blocks new dispatches until reconciled/cleared.
    const unknownSlot = transitionSlot(slot, 'OUTCOME_UNKNOWN', {}, now().toISOString());
    const unknownJob = updateCampaignState(
      replaceSlotRecord(runningState, unknownSlot, now().toISOString()),
      { dbStatus: 'FAILED_RETRYABLE', outcome: 'SUSPENDED_UNKNOWN' },
      now().toISOString(),
    );
    await repo.saveState(unknownJob, runningState.stateVersion);
    assert.equal(await repo.hasAnyActiveRemoteAttempt(), true);
    assert.equal(job1.state.jobId, runningState.jobId);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
