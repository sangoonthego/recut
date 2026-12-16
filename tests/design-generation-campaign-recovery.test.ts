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
import { recoverInterruptedCampaigns } from '../server/src/modules/design-generation/application/recovery/recover-campaign';
import { transitionSlot } from '../server/src/modules/design-generation/domain/campaign/asset-state';
import { replaceSlotRecord } from '../server/src/modules/design-generation/domain/campaign/campaign-state';
import { sha256Hex } from '../server/src/modules/design-generation/domain/media';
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

test('DG-CAMP-REC-01 reconciles lost PUT /jobs ack without duplicate attemptId, supports same-attempt replay, and preserves ACCEPTED/RUNNING across polling network failures', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-rec1-'));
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

    // Case A: Lost PUT /jobs response where Worker ACTUALLY accepted the job -> poll reconciles with ZERO duplicate attemptId!
    await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_lost_ack',
      idempotencyKey: 'idem-lost-ack-1',
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'sculptural-luxury', requestedRoles: ['hero'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    let pollErrorsInjected = 0;
    const workerA = new FakeDesignWorker({
      pngBytes: outPng,
      async onSubmit(input) {
        // Worker actually accepted and recorded receipt, then response dropped!
        workerA.receipts.set(input.request.attemptId, {
          protocol: 'design-worker.v1',
          attemptId: input.request.attemptId,
          specDigest: input.request.specDigest,
          requestDigest: input.request.requestDigest,
          workerEpoch: input.workerEpoch,
          remoteId: `rem_${input.request.attemptId}`,
          acceptedAt: new Date().toISOString(),
          receiptExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        });
        throw Object.assign(new Error('Socket reset during submit'), {
          code: 'WORKER_TRANSPORT_FAILED',
          category: 'AMBIGUOUS_SUBMISSION',
          retryable: true,
        });
      },
      async onGetJob(input, calls) {
        // On 2nd poll, inject NETWORK_FAILURE_BEFORE_SUBMISSION (S7.4A category on getJob transport failure).
        // Must NOT treat this as non-execution or fail the attempt!
        if (calls === 2 && pollErrorsInjected === 0) {
          pollErrorsInjected++;
          throw Object.assign(new Error('Transient poll disconnect'), {
            code: 'WORKER_TRANSPORT_FAILED',
            category: 'NETWORK_FAILURE_BEFORE_SUBMISSION',
            retryable: true,
          });
        }
        return undefined;
      },
    });

    const resA = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker: workerA,
      lease,
      holderId: 'rec-A',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(resA.kind, 'PROCESSED');
    assert.equal(resA.state.outcome, 'COMPLETED');
    assert.equal(workerA.submittedAttemptIds.length, 1, 'Must never allocate a second attemptId');
    assert.equal(workerA.replayedAttemptIds.length, 0);
    assert.equal(pollErrorsInjected, 1);

    // Case B: Lost PUT /jobs response where Worker returned 404 (never received) -> explicit same-attempt replay preserving requestDigest & deadlineAt!
    await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_replay',
      idempotencyKey: 'idem-replay-1',
      themeId: 'optical-art',
      requestedRoles: ['hero'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'optical-art', requestedRoles: ['hero'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    let initialDigest = '';
    let initialDeadline = '';
    let replayedDigest = '';
    let replayedDeadline = '';
    const workerB = new FakeDesignWorker({
      pngBytes: outPng,
      async onSubmit(input) {
        initialDigest = input.request.requestDigest;
        initialDeadline = input.request.deadlineAt;
        throw Object.assign(new Error('Dropped before reaching worker'), {
          code: 'WORKER_TRANSPORT_FAILED',
          category: 'AMBIGUOUS_SUBMISSION',
          retryable: true,
        });
      },
      async onReplay(input) {
        replayedDigest = input.request.requestDigest;
        replayedDeadline = input.request.deadlineAt;
        return undefined;
      },
    });

    const resB = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker: workerB,
      lease,
      holderId: 'rec-B',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(resB.kind, 'PROCESSED');
    assert.equal(resB.state.outcome, 'COMPLETED');
    assert.equal(workerB.submittedAttemptIds.length, 1);
    assert.equal(workerB.replayedAttemptIds.length, 1);
    assert.equal(workerB.replayedAttemptIds[0], workerB.submittedAttemptIds[0], 'Must replay exact attemptId');
    assert.equal(replayedDigest, initialDigest, 'Replay must preserve exact requestDigest');
    assert.equal(replayedDeadline, initialDeadline, 'Replay must not extend deadlineAt');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-REC-02 marks OUTCOME_UNKNOWN and suspends campaign on Worker epoch change without dispatching remaining slots', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-epoch-'));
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

    await createCampaignGeneration(
      { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation },
      {
        ownerUserId: 'owner-1',
        projectId: 'proj-1',
        campaignId: 'camp_epoch',
        idempotencyKey: 'idem-epoch-1',
        themeId: 'abstract-liquid',
        requestedRoles: ['hero', 'artistic'],
        primaryMediaId: 'med_1',
        context: makeSyntheticProductContext({ themeId: 'abstract-liquid', requestedRoles: ['hero', 'artistic'] }),
        mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
        profile: SYNTH_PROFILE,
      },
    );

    const worker = new FakeDesignWorker({
      pngBytes: outPng,
      async onGetJob() {
        throw Object.assign(new Error('Worker restarted with new epoch'), {
          code: 'WORKER_EPOCH_MISMATCH',
          remoteCode: 'WORKER_EPOCH_MISMATCH',
          httpStatus: 409,
          category: 'WORKER_EPOCH_MISMATCH',
          retryable: false,
        });
      },
    });

    const outcome = await executeNextCampaignJob({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      aiPreparation,
      worker,
      lease,
      holderId: 'rec-epoch',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(outcome.kind, 'PROCESSED');
    assert.equal(outcome.state.dbStatus, 'FAILED_RETRYABLE');
    assert.equal(outcome.state.outcome, 'SUSPENDED_UNKNOWN');
    assert.equal(outcome.state.slots[0]!.phase, 'OUTCOME_UNKNOWN');
    assert.equal(outcome.state.slots[1]!.phase, 'PENDING', 'Must NOT dispatch 2nd slot after OUTCOME_UNKNOWN');
    assert.equal(worker.submittedAttemptIds.length, 1);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('DG-CAMP-REC-03 recovers backend crashes across pre-submit, post-FS-write, post-DB-commit, and expired output download', async () => {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74b-crash-'));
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
    const outSha = sha256Hex(outPng);
    const med = reader.register({ ownerUserId: 'owner-1', projectId: 'proj-1', mediaId: 'med_1', bytes: jpg });
    const prepDeps = { repository: repo, mediaReader: reader, referenceProcessor, artifactStore: store, artifactRepository: artifacts, aiPreparation };

    // Create a 3-slot campaign and manually advance each slot to a distinct crash boundary:
    // Slot 0: ARTIFACT_STORED (file written to disk, DB row NOT yet committed -> must verify file & insert DB row without overwriting)
    // Slot 1: ARTIFACT_RECORDED (file + DB row exist, slot not promoted -> must promote to COMPLETED with ZERO duplicate DB inserts)
    // Slot 2: STAGING (crash pre-submit -> fails cleanly with ATTEMPT_INTERRUPTED_PRE_SUBMIT)
    const created = await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_crash_all',
      idempotencyKey: 'idem-crash-all-1',
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'lifestyle', 'artistic'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'botanical-editorial', requestedRoles: ['hero', 'lifestyle', 'artistic'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });

    const nowIso = new Date().toISOString();
    let state = (await repo.claimNextQueuedJob(nowIso))!;

    // Write immutable file for slot 0 (ARTIFACT_STORED) and slot 1 (ARTIFACT_RECORDED).
    const stored0 = await store.putGeneratedAsset({
      campaignId: state.campaignId,
      generationId: state.generationId,
      artifactId: 'art_crash_0',
      bytes: outPng,
      expectation: { expectedSha256: outSha, expectedWidth: 1024, expectedHeight: 1024, maxOutputBytes: SYNTH_PROFILE.maxOutputBytes },
    });
    const stored1 = await store.putGeneratedAsset({
      campaignId: state.campaignId,
      generationId: state.generationId,
      artifactId: 'art_crash_1',
      bytes: outPng,
      expectation: { expectedSha256: outSha, expectedWidth: 1024, expectedHeight: 1024, maxOutputBytes: SYNTH_PROFILE.maxOutputBytes },
    });
    await artifacts.recordReadyArtifact({
      id: 'art_crash_1',
      projectId: state.projectId,
      uploadedBy: state.ownerUserId,
      storageKey: stored1.storageKey,
      mime: 'image/png',
      sizeBytes: outPng.byteLength,
      width: 1024,
      height: 1024,
      sha256: outSha,
      metadata: { namespace: 'design-generation', kind: 'generated-asset', campaignId: state.campaignId, generationId: state.generationId, slotId: state.slots[1]!.slotId },
      createdAt: new Date(),
    });
    const insertsBeforeRecovery = artifacts.insertCount;

    let s0 = transitionSlot(state.slots[0]!, 'ATTEMPT_ALLOCATED', { attemptId: 'att_0', workerEpoch: 'ep_old' }, nowIso);
    s0 = transitionSlot(s0, 'STAGING', {}, nowIso);
    s0 = transitionSlot(s0, 'REQUEST_PERSISTED', {}, nowIso);
    s0 = transitionSlot(s0, 'SUBMITTING', {}, nowIso);
    s0 = transitionSlot(s0, 'REMOTE_SUCCEEDED', {}, nowIso);
    s0 = transitionSlot(s0, 'ARTIFACT_STORED', {
      artifactId: 'art_crash_0',
      artifactStorageKey: stored0.storageKey,
      artifactSha256: outSha,
      artifactSizeBytes: outPng.byteLength,
    }, nowIso);
    state = await repo.saveState(replaceSlotRecord(state, s0, nowIso), state.stateVersion);

    let s1 = transitionSlot(state.slots[1]!, 'ATTEMPT_ALLOCATED', { attemptId: 'att_1', workerEpoch: 'ep_old' }, nowIso);
    s1 = transitionSlot(s1, 'STAGING', {}, nowIso);
    s1 = transitionSlot(s1, 'REQUEST_PERSISTED', {}, nowIso);
    s1 = transitionSlot(s1, 'SUBMITTING', {}, nowIso);
    s1 = transitionSlot(s1, 'REMOTE_SUCCEEDED', {}, nowIso);
    s1 = transitionSlot(s1, 'ARTIFACT_STORED', {
      artifactId: 'art_crash_1',
      artifactStorageKey: stored1.storageKey,
      artifactSha256: outSha,
      artifactSizeBytes: outPng.byteLength,
    }, nowIso);
    s1 = transitionSlot(s1, 'ARTIFACT_RECORDED', {}, nowIso);
    state = await repo.saveState(replaceSlotRecord(state, s1, nowIso), state.stateVersion);

    let s2 = transitionSlot(state.slots[2]!, 'ATTEMPT_ALLOCATED', { attemptId: 'att_2', workerEpoch: 'ep_old' }, nowIso);
    s2 = transitionSlot(s2, 'STAGING', {}, nowIso);
    state = await repo.saveState(replaceSlotRecord(state, s2, nowIso), state.stateVersion);

    // Run startup recovery with a DIFFERENT Worker epoch to prove post-FS states recover independently!
    const worker = new FakeDesignWorker({ pngBytes: outPng, workerEpoch: 'ep_new_after_restart' });
    const summary = await recoverInterruptedCampaigns({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      worker,
      lease,
      holderId: 'boot-recovery',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    assert.equal(summary.inspected, 1);
    assert.deepEqual(summary.reconciledJobIds, [created.state.jobId]);

    const recovered = (await repo.findJobById(created.state.jobId))!;
    assert.equal(recovered.slots[0]!.phase, 'COMPLETED');
    assert.equal(recovered.slots[1]!.phase, 'COMPLETED');
    assert.equal(recovered.slots[2]!.phase, 'FAILED');
    assert.equal(recovered.slots[2]!.failure?.code, 'ATTEMPT_INTERRUPTED_PRE_SUBMIT');
    assert.equal(recovered.outcome, 'PARTIAL');
    assert.equal(artifacts.insertCount, insertsBeforeRecovery + 1, 'Exactly 1 new DB row for slot 0 and ZERO duplicate for slot 1');

    // Also test expired remote output download window in REMOTE_SUCCEEDED.
    const expiredJob = await createCampaignGeneration(prepDeps, {
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      campaignId: 'camp_exp_dl',
      idempotencyKey: 'idem-exp-dl-1',
      themeId: 'clinical-science',
      requestedRoles: ['hero'],
      primaryMediaId: 'med_1',
      context: makeSyntheticProductContext({ themeId: 'clinical-science', requestedRoles: ['hero'] }),
      mediaReferences: [{ mediaId: 'med_1', metadata: makeReferenceMetadata({ mediaId: 'med_1', sha256: med.sha256, roles: ['FRONT'] }) }],
      profile: SYNTH_PROFILE,
    });
    const expState = (await repo.claimNextQueuedJob(nowIso))!;
    let expSlot = transitionSlot(expState.slots[0]!, 'ATTEMPT_ALLOCATED', { attemptId: 'att_exp', workerEpoch: 'ep_new_after_restart' }, nowIso);
    expSlot = transitionSlot(expSlot, 'STAGING', {}, nowIso);
    expSlot = transitionSlot(expSlot, 'REQUEST_PERSISTED', {}, nowIso);
    expSlot = transitionSlot(expSlot, 'SUBMITTING', {}, nowIso);
    expSlot = transitionSlot(expSlot, 'REMOTE_SUCCEEDED', {
      remoteOutput: {
        id: 'out_exp',
        mime: 'image/png',
        sizeBytes: outPng.byteLength,
        sha256: outSha,
        width: 1024,
        height: 1024,
        downloadExpiresAt: '2020-01-01T00:00:00.000Z',
        inferenceMs: 50,
      },
    }, nowIso);
    await repo.saveState(replaceSlotRecord(expState, expSlot, nowIso), expState.stateVersion);

    await recoverInterruptedCampaigns({
      repository: repo,
      artifactStore: store,
      artifactRepository: artifacts,
      worker,
      lease,
      holderId: 'boot-recovery-2',
      pollIntervalMs: 1,
      sleep: async () => undefined,
    });
    const expAfter = (await repo.findJobById(expiredJob.state.jobId))!;
    assert.equal(expAfter.slots[0]!.phase, 'FAILED');
    assert.equal(expAfter.slots[0]!.failure?.code, 'WORKER_OUTPUT_EXPIRED');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
