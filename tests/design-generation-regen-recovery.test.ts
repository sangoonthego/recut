import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  DesignCampaignService,
  DesignDomainError,
  DesignWorkerError,
  EVIDENCE_CONDITIONED_COMPILER_VERSION,
  type DesignGenerationStore,
  type DesignMediaPort,
  type DesignStoredAssetMeta,
  type DesignWorkerPort,
  type DesignWorkerStatus,
  type StoredAssetVersionRecord,
  type StoredAttemptRecord,
  type StoredCampaignRecord,
  type StoredGenerationRecord,
  type StoredJobRecord,
  type StoredSlotRecord,
} from '../server/src/modules/design-generation';

const OWNER = 'owner-user-1';
const CAMPAIGN_ID = 'camp-1';
const GENERATION_ID = 'gen-1';
const SLOT_ID = 'slot-3';
const OTHER_SLOT_ID = 'slot-1';
const VER1_ID = 'ver-1';
const OTHER_VER_ID = 'ver-other-1';
const ASSET1_ID = 'asset-1';
const OTHER_ASSET_ID = 'asset-other-1';
const NOW = new Date('2026-12-30T16:00:00.000Z');

function makeFixture(options: {
  slotState: StoredSlotRecord['jobState'];
  attempts: StoredAttemptRecord[];
  activeJobs?: StoredJobRecord[];
  candidateVersionId?: string | null;
  versions?: StoredAssetVersionRecord[];
}) {
  const campaign: StoredCampaignRecord = {
    id: CAMPAIGN_ID,
    projectId: 'proj-1',
    productId: 'prod-1',
    ownerUserId: OWNER,
    title: 'Image MD Campaign',
    state: 'READY',
    revision: 5,
    referenceIds: ['med-1'],
    primaryMediaId: 'med-1',
    approvedProfileId: null,
    approvedVisualProfileId: null,
    identityDigest: 'a'.repeat(64),
    settings: {
      themeId: 'sculptural-luxury',
      requestedRoles: ['hero'],
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    },
    createdAt: NOW,
    updatedAt: NOW,
  };

  const snapshot = {
    schemaVersion: 'adaptive-execution-snapshot.v1',
    planId: 'plan-1',
    planRevision: 1,
    planDigest: 'a'.repeat(64),
    approvedProfileVersion: 1,
    themeId: 'sculptural-luxury',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    compilerVersion: 'design-image-compiler.v3.1-bilingual',
    images: [
      {
        imagePlanId: 'image-01',
        slotId: OTHER_SLOT_ID,
        ordinal: 1,
        subjectType: 'PRODUCT_ONLY',
        concept: 'Still life',
        creativeIntent: 'Detail',
        compiledPrompt: 'Still life serum bottle on stone.',
        compiledPromptHash: '1'.repeat(64),
        compiledPromptBytes: 34,
        referenceBindings: [{ slot: 1, mediaId: 'med-1', sha256: 'e'.repeat(64), role: 'FRONT', analyzed: true }],
        generationSettings: { seed: 101, steps: 20, cfg: 3.5, width: 1024, height: 1024 },
      },
      {
        imagePlanId: 'image-03',
        slotId: SLOT_ID,
        ordinal: 3,
        subjectType: 'HANDS',
        concept: 'Hand ritual close-up',
        creativeIntent: 'Demonstrate dropper usage',
        compiledPrompt: 'Woman holding amber glass dropper serum bottle in warm editorial light.',
        compiledPromptHash: '3'.repeat(64),
        compiledPromptBytes: 71,
        referenceBindings: [{ slot: 1, mediaId: 'med-1', sha256: 'e'.repeat(64), role: 'FRONT', analyzed: true }],
        generationSettings: { seed: 103, steps: 20, cfg: 3.5, width: 1024, height: 1024 },
      },
    ],
  };

  const generation: StoredGenerationRecord = {
    id: GENERATION_ID,
    campaignId: CAMPAIGN_ID,
    generationNo: 1,
    revision: 1,
    snapshotDigest: 'e'.repeat(64),
    title: 'Image MD Campaign',
    settings: { ...campaign.settings },
    frozenContext: {
      visualProfileId: 'vp-1',
      visualFacts: [],
    } as unknown as StoredGenerationRecord['frozenContext'],
    plan: {
      generationId: GENERATION_ID,
      theme: 'sculptural-luxury',
      concept: 'Sculptural Luxury',
      assets: [],
      adaptiveExecutionSnapshot: snapshot,
    } as unknown as StoredGenerationRecord['plan'],
    planDigest: 'b'.repeat(64),
    eligibilityDigest: 'f'.repeat(64),
    acceptedFallbacks: [],
    initialOutcome: 'COMPLETED',
    contentStatus: 'DISABLED',
    createdAt: NOW,
    updatedAt: NOW,
  };

  const primaryJob: StoredJobRecord = {
    id: 'job-primary-1',
    campaignId: CAMPAIGN_ID,
    generationId: GENERATION_ID,
    slotId: null,
    operation: 'CAMPAIGN',
    state: 'SUCCEEDED',
    stage: null,
    attempt: 1,
    maxAttempts: 2,
    revision: 3,
    simulated: false,
    leaseToken: null,
    leaseExpiresAt: null,
    nextRunAt: null,
    resultAnalysisId: null,
    resultVersionId: null,
    errorCode: null,
    errorMessage: null,
    errorRetryable: null,
    requestId: null,
    createdAt: NOW,
    updatedAt: NOW,
    startedAt: NOW,
    completedAt: NOW,
  };

  const slots: StoredSlotRecord[] = [
    {
      id: OTHER_SLOT_ID,
      generationId: GENERATION_ID,
      ordinal: 1,
      requestedRole: 'hero',
      effectiveRole: 'hero',
      jobState: 'READY',
      revision: 2,
      currentVersionId: OTHER_VER_ID,
      candidateVersionId: null,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: SLOT_ID,
      generationId: GENERATION_ID,
      ordinal: 3,
      requestedRole: 'lifestyle',
      effectiveRole: 'lifestyle',
      jobState: options.slotState,
      revision: 4,
      currentVersionId: VER1_ID,
      candidateVersionId: options.candidateVersionId ?? null,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const versionsBySlot = new Map<string, StoredAssetVersionRecord[]>([
    [
      OTHER_SLOT_ID,
      [
        {
          id: OTHER_VER_ID,
          slotId: OTHER_SLOT_ID,
          attemptId: 'att-other-1',
          version: 1,
          outputKind: 'IMAGE',
          artifactAssetId: OTHER_ASSET_ID,
          thumbnailAssetId: null,
          reviewState: 'PENDING',
          exportEligible: false,
          provenance: {},
          createdAt: NOW,
        },
      ],
    ],
    [
      SLOT_ID,
      options.versions ?? [
        {
          id: VER1_ID,
          slotId: SLOT_ID,
          attemptId: 'att-1',
          version: 1,
          outputKind: 'IMAGE',
          artifactAssetId: ASSET1_ID,
          thumbnailAssetId: null,
          reviewState: 'PENDING',
          exportEligible: false,
          provenance: {},
          createdAt: NOW,
        },
      ],
    ],
  ]);

  const attempts = [...options.attempts];
  const jobs: StoredJobRecord[] = [primaryJob, ...(options.activeJobs ?? [])];
  const insertedJobs: StoredJobRecord[] = [];
  const insertedAttempts: StoredAttemptRecord[] = [];
  const updatedAttempts: Array<{ attemptId: string; state: string }> = [];
  const updatedSlots: Array<{ slotId: string; jobState: string; currentVersionId?: string | null }> = [];
  const idempotency = new Map<string, unknown>();

  const assets = new Map<string, DesignStoredAssetMeta>([
    [
      ASSET1_ID,
      { id: ASSET1_ID, mimeType: 'image/png', sizeBytes: 1000, sha256: 'f'.repeat(64), width: 1024, height: 1024 },
    ],
    [
      OTHER_ASSET_ID,
      { id: OTHER_ASSET_ID, mimeType: 'image/png', sizeBytes: 1000, sha256: 'd'.repeat(64), width: 1024, height: 1024 },
    ],
  ]);

  const store = {
    async transaction<T>(fn: (tx: DesignGenerationStore) => Promise<T>): Promise<T> {
      return fn(store as unknown as DesignGenerationStore);
    },
    async findOwnedCampaign(ownerUserId: string, campaignId: string) {
      return ownerUserId === OWNER && campaignId === CAMPAIGN_ID ? campaign : undefined;
    },
    async findGenerationById(campaignId: string, generationId: string) {
      return campaignId === CAMPAIGN_ID && generationId === GENERATION_ID ? generation : undefined;
    },
    async findPrimaryJobForGeneration() {
      return primaryJob;
    },
    async listSlotsByGeneration() {
      return slots;
    },
    async findSlotById(slotId: string) {
      return slots.find((s) => s.id === slotId);
    },
    async lockOwnedSlot(ownerUserId: string, campaignId: string, generationId: string, slotId: string) {
      if (ownerUserId !== OWNER || campaignId !== CAMPAIGN_ID || generationId !== GENERATION_ID) return undefined;
      return slots.find((s) => s.id === slotId);
    },
    async findActiveJobs() {
      return jobs.filter((j) => j.state === 'QUEUED' || j.state === 'RUNNING' || j.state === 'CANCEL_PENDING');
    },
    async listAttemptsBySlot(slotId: string) {
      return slotId === SLOT_ID ? attempts : [];
    },
    async listAssetVersionsBySlot(slotId: string) {
      return versionsBySlot.get(slotId) ?? [];
    },
    async findAssetsByIds() {
      return assets;
    },
    async findLatestAnalysisByCampaign() {
      return undefined;
    },
    async findVisualProfileById() {
      return undefined;
    },
    async findAnalysisById() {
      return undefined;
    },
    async findIdempotencyKey(_owner: string, _op: string, _target: string, key: string) {
      return idempotency.get(key);
    },
    async recordIdempotencyKey(record: { idempotencyKey: string }) {
      idempotency.set(record.idempotencyKey, record);
    },
    async updateAttemptState(patch: { attemptId: string; state: StoredAttemptRecord['state']; errorCode?: string | null; errorRetryable?: boolean | null }) {
      updatedAttempts.push({ attemptId: patch.attemptId, state: patch.state });
      const target = attempts.find((a) => a.id === patch.attemptId);
      if (target) {
        (target as { state: StoredAttemptRecord['state'] }).state = patch.state;
        if (patch.errorCode !== undefined) (target as { errorCode: string | null }).errorCode = patch.errorCode;
      }
    },
    async updateSlotState(patch: {
      slotId: string;
      expectedRevision: number;
      jobState: StoredSlotRecord['jobState'];
      currentVersionId?: string | null;
      candidateVersionId?: string | null;
    }) {
      const slot = slots.find((s) => s.id === patch.slotId);
      if (!slot || slot.revision !== patch.expectedRevision) return false;
      (slot as { jobState: StoredSlotRecord['jobState'] }).jobState = patch.jobState;
      (slot as { revision: number }).revision += 1;
      if (patch.currentVersionId !== undefined) {
        (slot as { currentVersionId: string | null }).currentVersionId = patch.currentVersionId;
      }
      if (patch.candidateVersionId !== undefined) {
        (slot as { candidateVersionId: string | null }).candidateVersionId = patch.candidateVersionId;
      }
      updatedSlots.push({ slotId: patch.slotId, jobState: patch.jobState, currentVersionId: slot.currentVersionId });
      return true;
    },
    async insertJob(job: StoredJobRecord) {
      jobs.push(job);
      insertedJobs.push(job);
      return job;
    },
    async insertAttempt(attempt: StoredAttemptRecord) {
      attempts.push(attempt);
      insertedAttempts.push(attempt);
      return attempt;
    },
  } as unknown as DesignGenerationStore;

  return { store, slots, attempts, insertedJobs, insertedAttempts, updatedAttempts, updatedSlots };
}

function makeTargetedAttempt(overrides: Partial<StoredAttemptRecord>): StoredAttemptRecord {
  return {
    id: 'att-regen-2',
    slotId: SLOT_ID,
    jobId: 'job-regen-old',
    attemptNo: 2,
    state: 'FAILED_FINAL',
    specDigest: 'c'.repeat(64),
    requestDigest: 'd'.repeat(64),
    compiledSpec: {
      inference: { seed: 103, steps: 20, cfg: 3.5, width: 1024, height: 1024 },
    } as unknown as StoredAttemptRecord['compiledSpec'],
    workerEpoch: 'epoch-1',
    workerRemoteId: 'remote-2',
    stagedRefs: null,
    receiptExpiresAt: null,
    downloadExpiresAt: null,
    leaseToken: null,
    leaseExpiresAt: null,
    provenance: {
      targetedRegeneration: {
        schemaVersion: 'targeted-regeneration-provenance.v1',
        refinementIntent: 'SAME_CONCEPT_VARIATION',
        interventionMode: 'VARIATION_ONLY',
        compilerVersion: EVIDENCE_CONDITIONED_COMPILER_VERSION,
        sourceVersionId: VER1_ID,
        originalPromptHash: '3'.repeat(64),
        compiledPromptHash: '3'.repeat(64),
        compiledPromptText: 'Woman holding amber glass dropper serum bottle in warm editorial light.',
        compiledPromptBytes: 71,
        originalSeed: 103,
        seed: 203,
        userReportedIssue: 'Fix hand pose',
      },
    },
    errorCode: 'DESIGN_WORKER_UNAVAILABLE',
    errorRetryable: false,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('Design Generation regeneration failure recovery & worker reconciliation', () => {
  it('REGEN-REC-BE01: exposes canRetry=true on FAILED_FINAL regeneration (slot READY) and reuses targeted intent & seed policy on retry without touching other slots', async () => {
    const fixture = makeFixture({
      slotState: 'READY',
      attempts: [
        makeTargetedAttempt({ id: 'att-1', attemptNo: 1, state: 'SUCCEEDED', errorCode: null, provenance: {} }),
        makeTargetedAttempt({ id: 'att-2', attemptNo: 2, state: 'FAILED_FINAL', errorCode: 'DESIGN_WORKER_UNAVAILABLE' }),
      ],
    });
    const service = new DesignCampaignService(fixture.store, {} as DesignMediaPort, {
      clock: () => NOW,
      workerSimulated: false,
    });

    const view = await service.readDesignAdaptiveGenerationExecution(OWNER, CAMPAIGN_ID, GENERATION_ID);
    const target = view.items.find((i) => i.slotId === SLOT_ID)!;
    const other = view.items.find((i) => i.slotId === OTHER_SLOT_ID)!;

    assert.equal(target.canRetry, true);
    assert.equal(target.canRefine, true);
    assert.equal(target.selectedVersionId, VER1_ID);
    assert.ok(target.lastRegenerationError);
    assert.equal(other.canRetry, false);
    assert.equal(other.selectedVersionId, OTHER_VER_ID);

    const accepted = await service.regenerateDesignAsset(
      OWNER,
      CAMPAIGN_ID,
      GENERATION_ID,
      SLOT_ID,
      randomUUID(),
      { expectedSlotRevision: target.slotRevision },
    );
    assert.ok(accepted.jobId);
    assert.equal(fixture.insertedJobs.length, 1);
    assert.equal(fixture.insertedAttempts.length, 1);
    const queuedTargeted = fixture.insertedAttempts[0]!.provenance?.targetedRegeneration as {
      refinementIntent: string;
      sourceVersionId: string;
      seed: number;
      userReportedIssue: string | null;
    };
    assert.equal(queuedTargeted.refinementIntent, 'SAME_CONCEPT_VARIATION');
    assert.equal(queuedTargeted.sourceVersionId, VER1_ID);
    assert.equal(queuedTargeted.userReportedIssue, 'Fix hand pose');
    assert.notEqual(queuedTargeted.seed, 203, 'seed policy must advance past prior failed attempt seed');
    assert.equal(fixture.slots.find((s) => s.id === SLOT_ID)!.currentVersionId, VER1_ID);
    assert.equal(fixture.slots.find((s) => s.id === OTHER_SLOT_ID)!.jobState, 'READY');
  });

  it('REGEN-REC-BE02: reconciles OUTCOME_UNKNOWN by resuming an already SUCCEEDED/RUNNING worker job without creating a duplicate submission', async () => {
    let readJobCalls = 0;
    const worker: Pick<DesignWorkerPort, 'getHealth' | 'getCapabilities' | 'readJob'> = {
      async getHealth() {
        return { protocol: 'design-worker.v1', ready: true, workerEpoch: 'epoch-1' };
      },
      async getCapabilities() {
        return { protocol: 'design-worker.v1', ready: true, workerEpoch: 'epoch-1', minimumReceiptRetentionSec: 3600, profiles: [] };
      },
      async readJob(req): Promise<DesignWorkerStatus> {
        readJobCalls += 1;
        return {
          state: 'SUCCEEDED',
          receipt: {
            protocol: 'design-worker.v1',
            attemptId: req.attemptId,
            remoteId: 'remote-2',
            workerEpoch: 'epoch-1',
            requestDigest: 'd'.repeat(64),
            specDigest: 'c'.repeat(64),
            acceptedAt: NOW.toISOString(),
            receiptExpiresAt: new Date(NOW.getTime() + 60_000).toISOString(),
          },
          output: {
            id: 'out-2',
            mime: 'image/png',
            sizeBytes: 2048,
            sha256: '9'.repeat(64),
            width: 1024,
            height: 1024,
            downloadExpiresAt: new Date(NOW.getTime() + 60_000).toISOString(),
            inferenceMs: 1000,
          },
        };
      },
    };

    const fixture = makeFixture({
      slotState: 'READY',
      attempts: [
        makeTargetedAttempt({ id: 'att-1', attemptNo: 1, state: 'SUCCEEDED', errorCode: null, provenance: {} }),
        makeTargetedAttempt({
          id: 'att-unknown-2',
          attemptNo: 2,
          state: 'OUTCOME_UNKNOWN',
          errorCode: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
        }),
      ],
    });
    const service = new DesignCampaignService(fixture.store, {} as DesignMediaPort, {
      clock: () => NOW,
      workerSimulated: false,
      worker,
    });

    const view = await service.readDesignAdaptiveGenerationExecution(OWNER, CAMPAIGN_ID, GENERATION_ID);
    const target = view.items.find((i) => i.slotId === SLOT_ID)!;
    assert.equal(target.canRetry, true);
    assert.equal(target.canRefine, false);

    await service.regenerateDesignAsset(
      OWNER,
      CAMPAIGN_ID,
      GENERATION_ID,
      SLOT_ID,
      randomUUID(),
      { expectedSlotRevision: target.slotRevision },
    );

    assert.equal(readJobCalls, 1);
    assert.equal(fixture.updatedAttempts.some((u) => u.attemptId === 'att-unknown-2' && u.state === 'RUNNING'), true);
    assert.equal(fixture.insertedAttempts[0]!.provenance?.reconcileAttemptId, 'att-unknown-2');
  });

  it('REGEN-REC-BE03: confirms dead OUTCOME_UNKNOWN worker job (WORKER_NOT_FOUND) and queues a fresh retry; blocks retry when worker is unreachable', async () => {
    let mode: 'unreachable' | 'not_found' = 'unreachable';
    const worker: Pick<DesignWorkerPort, 'getHealth' | 'getCapabilities' | 'readJob'> = {
      async getHealth() {
        return { protocol: 'design-worker.v1', ready: true, workerEpoch: 'epoch-1' };
      },
      async getCapabilities() {
        return { protocol: 'design-worker.v1', ready: true, workerEpoch: 'epoch-1', minimumReceiptRetentionSec: 3600, profiles: [] };
      },
      async readJob(): Promise<DesignWorkerStatus> {
        if (mode === 'unreachable') {
          throw new DesignWorkerError('WORKER_UNAVAILABLE', 'Worker unreachable', true);
        }
        throw new DesignWorkerError('WORKER_NOT_FOUND', 'Receipt expired', false);
      },
    };

    const fixture = makeFixture({
      slotState: 'READY',
      attempts: [
        makeTargetedAttempt({ id: 'att-1', attemptNo: 1, state: 'SUCCEEDED', errorCode: null, provenance: {} }),
        makeTargetedAttempt({
          id: 'att-unknown-2',
          attemptNo: 2,
          state: 'OUTCOME_UNKNOWN',
          errorCode: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
        }),
      ],
    });
    const service = new DesignCampaignService(fixture.store, {} as DesignMediaPort, {
      clock: () => NOW,
      workerSimulated: false,
      worker,
    });

    await assert.rejects(
      () =>
        service.regenerateDesignAsset(OWNER, CAMPAIGN_ID, GENERATION_ID, SLOT_ID, randomUUID(), {
          expectedSlotRevision: 4,
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_WORKER_UNAVAILABLE',
    );
    assert.equal(fixture.insertedJobs.length, 0, 'must not create duplicate job when reconciliation is unreachable');

    mode = 'not_found';
    await service.regenerateDesignAsset(OWNER, CAMPAIGN_ID, GENERATION_ID, SLOT_ID, randomUUID(), {
      expectedSlotRevision: 4,
    });
    assert.equal(
      fixture.updatedAttempts.some((u) => u.attemptId === 'att-unknown-2' && u.state === 'FAILED_FINAL'),
      true,
    );
    assert.equal(fixture.insertedJobs.length, 1);
    assert.equal(fixture.insertedAttempts[0]!.provenance?.reconcileAttemptId, undefined);
  });

  it('REGEN-REC-BE04: blocks duplicate retry/refine while regeneration is RUNNING and clears error once succeeded', async () => {
    const runningFixture = makeFixture({
      slotState: 'RUNNING',
      attempts: [
        makeTargetedAttempt({ id: 'att-1', attemptNo: 1, state: 'SUCCEEDED', errorCode: null, provenance: {} }),
        makeTargetedAttempt({ id: 'att-2', attemptNo: 2, state: 'RUNNING', errorCode: null }),
      ],
      activeJobs: [
        {
          id: 'job-regen-active',
          campaignId: CAMPAIGN_ID,
          generationId: GENERATION_ID,
          slotId: SLOT_ID,
          operation: 'ASSET_REGEN',
          state: 'RUNNING',
          stage: 'GENERATING',
          attempt: 1,
          maxAttempts: 2,
          revision: 2,
          simulated: false,
          leaseToken: 'lease-1',
          leaseExpiresAt: new Date(NOW.getTime() + 60_000),
          nextRunAt: null,
          resultAnalysisId: null,
          resultVersionId: null,
          errorCode: null,
          errorMessage: null,
          errorRetryable: null,
          requestId: null,
          createdAt: NOW,
          updatedAt: NOW,
          startedAt: NOW,
          completedAt: null,
        },
      ],
    });
    const runningService = new DesignCampaignService(runningFixture.store, {} as DesignMediaPort, { clock: () => NOW });
    const runningView = await runningService.readDesignAdaptiveGenerationExecution(OWNER, CAMPAIGN_ID, GENERATION_ID);
    const runningTarget = runningView.items.find((i) => i.slotId === SLOT_ID)!;
    assert.equal(runningTarget.canRetry, false);
    assert.equal(runningTarget.canRefine, false);
    assert.equal(runningTarget.lastRegenerationError, null);
    await assert.rejects(
      () =>
        runningService.regenerateDesignAsset(OWNER, CAMPAIGN_ID, GENERATION_ID, SLOT_ID, randomUUID(), {
          expectedSlotRevision: runningTarget.slotRevision,
        }),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'DESIGN_JOB_ACTIVE',
    );

    const succeededFixture = makeFixture({
      slotState: 'READY',
      candidateVersionId: 'ver-2',
      versions: [
        {
          id: VER1_ID,
          slotId: SLOT_ID,
          attemptId: 'att-1',
          version: 1,
          outputKind: 'IMAGE',
          artifactAssetId: ASSET1_ID,
          thumbnailAssetId: null,
          reviewState: 'PENDING',
          exportEligible: false,
          provenance: {},
          createdAt: NOW,
        },
        {
          id: 'ver-2',
          slotId: SLOT_ID,
          attemptId: 'att-2',
          version: 2,
          outputKind: 'IMAGE',
          artifactAssetId: ASSET1_ID,
          thumbnailAssetId: null,
          reviewState: 'PENDING',
          exportEligible: false,
          provenance: {},
          createdAt: NOW,
        },
      ],
      attempts: [
        makeTargetedAttempt({ id: 'att-1', attemptNo: 1, state: 'SUCCEEDED', errorCode: null, provenance: {} }),
        makeTargetedAttempt({ id: 'att-2', attemptNo: 2, state: 'SUCCEEDED', errorCode: null }),
      ],
    });
    const succeededService = new DesignCampaignService(succeededFixture.store, {} as DesignMediaPort, { clock: () => NOW });
    const succeededView = await succeededService.readDesignAdaptiveGenerationExecution(OWNER, CAMPAIGN_ID, GENERATION_ID);
    const succeededTarget = succeededView.items.find((i) => i.slotId === SLOT_ID)!;
    assert.equal(succeededTarget.canRetry, false);
    assert.equal(succeededTarget.canRefine, true);
    assert.equal(succeededTarget.candidateVersionId, 'ver-2');
    assert.equal(succeededTarget.lastRegenerationError, null);
  });
});
