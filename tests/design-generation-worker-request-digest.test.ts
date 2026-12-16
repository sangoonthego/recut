import assert from 'node:assert/strict';
import { test } from 'node:test';
import fluxProfileDoc from '../ai/design-worker/flux3-int8-convrot-profile.json';
import { designDigest, validateDesign, type WorkerProfile } from '../ai/src/design-generation/contract';
import { prepareDesignCampaign } from '../ai/src/design-generation/prepare-campaign';
import fixtures from '../contracts/fixtures/design-generation-v1.json';
import { buildCanonicalWorkerRequest } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-request';
import { DesignWorkerError } from '../server/src/modules/design-generation/adapters/outbound/worker/worker-errors';
import type { WorkerProfileCapabilities } from '../server/src/modules/design-generation/application/ports/design-worker';

const liveFluxProfile = validateDesign<WorkerProfile>('Profile', fluxProfileDoc.capabilities, 'worker');

test('DG-WK-REQ-01 matches pinned contract WORKER-SUBMIT RFC 8785 requestDigest exactly', () => {
  const submitFixture = fixtures.valid.find(item => item.caseId === 'WORKER-SUBMIT');
  assert.ok(submitFixture);
  const { requestDigest, ...unsigned } = submitFixture.value as Record<string, unknown>;
  assert.equal(designDigest(unsigned), requestDigest);
});

test('DG-WK-REQ-02 projects S7.2 ImageGenerationSpec + staged references into canonical design-worker.v1 Request', () => {
  const ref1Sha = '1'.repeat(64);
  const ref2Sha = '2'.repeat(64);
  const settings = {
    themeId: 'clinical-science' as const,
    requestedRoles: ['hero' as const],
    includeContent: false,
    locale: 'vi-VN' as const,
    platform: 'instagram' as const,
    objective: 'awareness' as const,
  };
  const snap = designDigest({ brand: 'Nori Derma', name: 'Mineral Sunscreen Tube', settings });
  const prepared = prepareDesignCampaign({
    context: {
      generationId: 'gen_req_01',
      snapshotDigest: snap,
      visualProfileId: 'vp_01',
      visualFacts: [],
      approvedFacts: [],
      settings,
      profile: {
        id: 'prof_01',
        projectId: 'proj_01',
        productId: 'prd_01',
        version: 1,
        status: 'approved',
        confirmedAt: '2026-12-16T00:00:00Z',
        facts: {
          brand: 'Nori Derma',
          name: 'Mineral Sunscreen Tube',
          category: 'Skincare',
          productType: 'sunscreen tube',
          summary: 'Synthetic mineral sunscreen tube fixture.',
          benefits: [],
          usps: [],
          ingredients: [],
          claims: [],
          useCases: [],
          evidence: [],
          missingFields: [],
        },
        provenance: {
          provider: 'baseline',
          modelVersion: 'fixture',
          promptVersion: 'v1',
          configurationVersion: 'v1',
          inputDigest: snap,
          simulated: true,
          createdAt: '2026-12-16T00:00:00Z',
        },
      },
    },
    references: [
      {
        derivativeAssetId: 'drv_1',
        derivativeSha256: ref1Sha,
        sizeBytes: 120_000,
        metadata: { mediaId: 'm_1', sha256: ref1Sha, roles: ['FRONT'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [] },
      },
      {
        derivativeAssetId: 'drv_2',
        derivativeSha256: ref2Sha,
        sizeBytes: 140_000,
        metadata: { mediaId: 'm_2', sha256: ref2Sha, roles: ['ALTERNATE'], identityMatch: 'MATCH', quality: 'USABLE', evidence: [] },
      },
    ],
    primaryMediaId: 'm_1',
    profile: liveFluxProfile,
  });

  const heroSpec = prepared.slots[0]!.spec;
  const built = buildCanonicalWorkerRequest({
    spec: heroSpec,
    stagedReferences: [
      { slot: 1, stageId: 'st_1', sha256: ref1Sha, sizeBytes: 120_000, mime: 'image/jpeg' },
      { slot: 2, stageId: 'st_2', sha256: ref2Sha, sizeBytes: 140_000, mime: 'image/png' },
    ],
    profile: liveFluxProfile as WorkerProfileCapabilities,
    attemptId: 'attempt_flux_01',
    workerEpoch: 'epoch_flux_01',
    deadlineAt: '2026-12-16T10:15:00.000Z',
  });

  assert.equal(built.request.protocol, 'design-worker.v1');
  assert.equal(built.request.attemptId, 'attempt_flux_01');
  assert.equal(built.request.expectedWorkerEpoch, 'epoch_flux_01');
  assert.equal(built.request.specDigest, heroSpec.specDigest);
  assert.equal(built.request.prompt, heroSpec.prompt.text);
  assert.deepEqual(built.request.inference, heroSpec.inference);

  const { requestDigest, ...unsigned } = built.request;
  assert.equal(designDigest(unsigned), requestDigest);

  // Tampered spec digest or mismatched staged SHA fails closed.
  assert.throws(
    () => buildCanonicalWorkerRequest({
      spec: { ...heroSpec, specDigest: '0'.repeat(64) },
      stagedReferences: [
        { slot: 1, stageId: 'st_1', sha256: ref1Sha, sizeBytes: 120_000, mime: 'image/jpeg' },
        { slot: 2, stageId: 'st_2', sha256: ref2Sha, sizeBytes: 140_000, mime: 'image/png' },
      ],
      profile: liveFluxProfile as WorkerProfileCapabilities,
      attemptId: 'attempt_flux_01',
      workerEpoch: 'epoch_flux_01',
      deadlineAt: '2026-12-16T10:15:00.000Z',
    }),
    (err: unknown) => err instanceof DesignWorkerError && err.code === 'WORKER_INTEGRITY_FAILED',
  );
});

