import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  composeDesignGeneration,
  type DesignGenerationFeatureConfig,
} from '../server/src/app/composition/design-generation';
import { buildFastifyApp } from '../server/src/fastify-app';
import {
  InMemoryCampaignJobRepository,
  InMemoryDesignDraftRepository,
  InProcessWorkerLease,
  openLocalDesignArtifactStore,
  type ProjectProductReader,
} from '../server/src/modules/design-generation';
import {
  FakeDesignWorker,
  FakeProductMediaReader,
  InMemoryDesignArtifactRepository,
  SYNTH_PROFILE,
  makeSyntheticJpeg,
  makeSyntheticPng1024,
} from './design-generation-campaign-fixtures.test';

async function createHttpApiHarness(options?: {
  readonly worker?: FakeDesignWorker;
  readonly extraMediaCount?: number;
}) {
  const base = await realpath(tmpdir());
  const dir = await mkdtemp(join(base, 'recut-dg-s74c-api-'));
  const jpg = await makeSyntheticJpeg(180, 200, 215);
  const outPng = await makeSyntheticPng1024(185, 205, 220);

  const mediaReader = new FakeProductMediaReader();
  const registeredMedia = [
    mediaReader.register({
      ownerUserId: 'owner_1',
      projectId: 'proj_1',
      mediaId: 'med_1',
      bytes: jpg,
    }),
  ];
  for (let i = 0; i < (options?.extraMediaCount ?? 0); i++) {
    const extraJpg = await makeSyntheticJpeg(140 + i * 20, 180, 210);
    registeredMedia.push(
      mediaReader.register({
        ownerUserId: 'owner_1',
        projectId: 'proj_1',
        mediaId: `med_${i + 2}`,
        bytes: extraJpg,
      }),
    );
  }

  const projectProductReader: ProjectProductReader = {
    async findOwnedProjectProduct(ownerUserId, projectId) {
      if (ownerUserId === 'owner_1' && projectId === 'proj_1') {
        return {
          projectId: 'proj_1',
          projectTitle: 'Solara Barrier Campaign',
          productId: 'prod_1',
          name: 'Solara Calm Barrier Moisturizer',
          brand: 'Solara Derm',
          category: 'Moisturizer',
          summary: 'Fragrance-free barrier cream in a frosted pale-blue glass jar.',
        };
      }
      return undefined;
    },
    async listOwnedProductMedia(ownerUserId, projectId) {
      if (ownerUserId === 'owner_1' && projectId === 'proj_1') {
        return registeredMedia.map((med, idx) => ({
          id: med.mediaId,
          projectId: 'proj_1',
          productId: 'prod_1',
          role: idx === 0 ? ('hero' as const) : ('gallery' as const),
          mediaType: 'image/jpeg' as const,
          sizeBytes: med.sizeBytes,
          sha256: med.sha256,
          width: 256,
          height: 256,
          originalFilename: `jar-${idx + 1}.jpg`,
          createdAt: new Date('2026-12-16T10:00:00Z'),
        }));
      }
      return [];
    },
  };

  const artifactStore = await openLocalDesignArtifactStore({ root: dir });
  const artifactRepository = new InMemoryDesignArtifactRepository();
  const campaignRepository = new InMemoryCampaignJobRepository();
  const draftRepository = new InMemoryDesignDraftRepository();
  const lease = new InProcessWorkerLease();
  const worker = options?.worker ?? new FakeDesignWorker({ pngBytes: outPng });

  const cfg: DesignGenerationFeatureConfig = {
    enabled: true,
    storage: 'local',
    storageRoot: dir,
    simulated: true,
    workerConfig: {
      origin: 'http://127.0.0.1:8189',
      protocol: 'http:',
      hostname: '127.0.0.1',
      port: 8189,
      expectedHost: null,
      isLoopback: true,
      token: 'synth-api-test-token-0123456789abcdef',
      defaultTimeoutMs: 10_000,
    },
    profile: SYNTH_PROFILE,
    sampling: { steps: 16, guidance: 1, sampler: 'euler', scheduler: 'simple' },
  };

  const composed = await composeDesignGeneration(cfg, {
    worker,
    draftRepository,
    campaignRepository,
    artifactStore,
    artifactRepository,
    lease,
    projectProductReader,
    mediaReader,
    pollIntervalMs: 1,
  });

  const app = buildFastifyApp(
    { productProfile: {} as never, designGeneration: composed.facade },
    new Map([
      ['tok-owner-1', 'owner_1'],
      ['tok-owner-2', 'owner_2'],
    ]),
    false,
    undefined,
    { documentation: false },
  );

  return {
    dir,
    app,
    composed,
    worker,
    artifactStore,
    async close() {
      await app.close();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

test('DG-API-01 enforces authentication, owner scoping, draft revisions, and honest baseline product confirmation', async () => {
  const h = await createHttpApiHarness();
  try {
    // Missing auth -> 401.
    const unauth = await h.app.inject({ method: 'PUT', url: '/api/v1/projects/proj_1/design-campaign', payload: {} });
    assert.equal(unauth.statusCode, 401);

    // Foreign owner cannot ensure or read proj_1 campaign -> 404.
    const foreignEnsure = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/projects/proj_1/design-campaign',
      headers: { authorization: 'Bearer tok-owner-2' },
      payload: {},
    });
    assert.equal(foreignEnsure.statusCode, 404);

    // Owner ensures campaign -> 201, second call -> 200.
    const created = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/projects/proj_1/design-campaign',
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: {},
    });
    assert.equal(created.statusCode, 201);
    const camp1 = created.json();
    assert.equal(camp1.draft.revision, 1);
    assert.equal(camp1.draft.state, 'DRAFT');

    const ensuredAgain = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/projects/proj_1/design-campaign',
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: {},
    });
    assert.equal(ensuredAgain.statusCode, 200);
    assert.equal(ensuredAgain.json().draft.id, camp1.draft.id);

    // Invalid theme rejected 422.
    const badTheme = await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${camp1.draft.id}`,
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: {
        expectedRevision: 1,
        settings: {
          themeId: 'unknown-theme',
          requestedRoles: ['hero'],
          includeContent: false,
          locale: 'vi-VN',
          platform: 'instagram',
          objective: 'awareness',
        },
      },
    });
    assert.equal(badTheme.statusCode, 422);

    // Unauthorized reference media rejected 422.
    const badRef = await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${camp1.draft.id}`,
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: { expectedRevision: 1, referenceIds: ['med_foreign'], primaryMediaId: 'med_foreign' },
    });
    assert.equal(badRef.statusCode, 422);

    // Valid draft update attaches med_1 and selects clinical-science with 5 roles (including texture).
    const patched = await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${camp1.draft.id}`,
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: {
        expectedRevision: 1,
        referenceIds: ['med_1'],
        primaryMediaId: 'med_1',
        settings: {
          themeId: 'clinical-science',
          requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
          includeContent: false,
          locale: 'vi-VN',
          platform: 'instagram',
          objective: 'awareness',
        },
      },
    });
    assert.equal(patched.statusCode, 200);
    assert.equal(patched.json().revision, 2);

    // Stale expectedRevision rejected 409 DESIGN_REVISION_CONFLICT.
    const stalePatch = await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${camp1.draft.id}`,
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: { expectedRevision: 1, title: 'Stale' },
    });
    assert.equal(stalePatch.statusCode, 409);
    assert.equal(stalePatch.json().code, 'DESIGN_REVISION_CONFLICT');

    // Run baseline analysis -> 202 + Location.
    const analyzed = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${camp1.draft.id}/analyses`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'anl-key-1' },
      payload: { expectedRevision: 2 },
    });
    assert.equal(analyzed.statusCode, 202);
    assert.equal(analyzed.headers.location, analyzed.json().statusUrl);
    assert.equal(analyzed.json().simulated, true);

    const anlJobRes = await h.app.inject({
      method: 'GET',
      url: analyzed.json().statusUrl,
      headers: { authorization: 'Bearer tok-owner-1' },
    });
    assert.equal(anlJobRes.statusCode, 200);
    const anlJob = anlJobRes.json();
    assert.equal(anlJob.operation, 'ANALYSIS');
    assert.equal(anlJob.state, 'SUCCEEDED');
    assert.ok(anlJob.analysisId);

    // Confirm baseline product context -> 200, revision -> 3, state -> READY.
    const confirmed = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${camp1.draft.id}/confirm`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'cnf-key-1' },
      payload: { expectedRevision: 2, analysisId: anlJob.analysisId, decisions: [] },
    });
    assert.equal(confirmed.statusCode, 200);
    assert.equal(confirmed.json().draftRevision, 3);

    // Read campaign -> honest eligibility shows texture INELIGIBLE (MISSING_TEXTURE) and packaging FALLBACK.
    const readAfterConfirm = await h.app.inject({
      method: 'GET',
      url: '/api/v1/projects/proj_1/design-campaign',
      headers: { authorization: 'Bearer tok-owner-1' },
    });
    assert.equal(readAfterConfirm.statusCode, 200);
    const afterBody = readAfterConfirm.json();
    assert.equal(afterBody.analysis.facts.length, 0, 'No-VLM baseline must never fabricate observations');
    const texAssign = afterBody.eligibility.assignments.find((a: { requestedRole: string }) => a.requestedRole === 'texture');
    assert.equal(texAssign.status, 'INELIGIBLE');
    assert.equal(texAssign.reason, 'MISSING_TEXTURE');

    // Submitting generation with missing texture fails closed 422 DESIGN_REFERENCE_REQUIRED.
    const genWithTex = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${camp1.draft.id}/generate`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'gen-tex-1' },
      payload: {
        expectedRevision: 3,
        eligibilityDigest: afterBody.eligibility.digest,
        acceptedFallbackRoles: ['packaging'],
      },
    });
    assert.equal(genWithTex.statusCode, 422);
    assert.equal(genWithTex.json().code, 'DESIGN_REFERENCE_REQUIRED');
  } finally {
    await h.close();
  }
});

test('DG-API-02 handles fallback ack, idempotent generate, progressive delivery, cancel, and authenticated artifact integrity', async () => {
  const h = await createHttpApiHarness();
  try {
    const campId = (
      await h.app.inject({
        method: 'PUT',
        url: '/api/v1/projects/proj_1/design-campaign',
        headers: { authorization: 'Bearer tok-owner-1' },
        payload: {},
      })
    ).json().draft.id;

    // Select eligible 2-role subset (hero + packaging fallback) with med_1.
    await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${campId}`,
      headers: { authorization: 'Bearer tok-owner-1' },
      payload: {
        expectedRevision: 1,
        referenceIds: ['med_1'],
        primaryMediaId: 'med_1',
        settings: {
          themeId: 'modern-bold',
          requestedRoles: ['hero', 'packaging'],
          includeContent: false,
          locale: 'vi-VN',
          platform: 'instagram',
          objective: 'awareness',
        },
      },
    });

    const anl = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campId}/analyses`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'anl-2' },
      payload: { expectedRevision: 2 },
    });
    const analysisId = (
      await h.app.inject({ method: 'GET', url: anl.json().statusUrl, headers: { authorization: 'Bearer tok-owner-1' } })
    ).json().analysisId;
    await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campId}/confirm`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'cnf-2' },
      payload: { expectedRevision: 2, analysisId, decisions: [] },
    });

    const eligDigest = (
      await h.app.inject({ method: 'GET', url: '/api/v1/projects/proj_1/design-campaign', headers: { authorization: 'Bearer tok-owner-1' } })
    ).json().eligibility.digest;

    // Unacknowledged packaging fallback -> 422 DESIGN_FALLBACK_NOT_ACKNOWLEDGED.
    const noAck = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campId}/generate`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'gen-no-ack' },
      payload: { expectedRevision: 3, eligibilityDigest: eligDigest, acceptedFallbackRoles: [] },
    });
    assert.equal(noAck.statusCode, 422);
    assert.equal(noAck.json().code, 'DESIGN_FALLBACK_NOT_ACKNOWLEDGED');

    // Valid generation admission returns 202 immediately with Location (does not block on inference).
    const gen1 = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campId}/generate`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'gen-ok-1' },
      payload: { expectedRevision: 3, eligibilityDigest: eligDigest, acceptedFallbackRoles: ['packaging'] },
    });
    assert.equal(gen1.statusCode, 202);
    assert.equal(gen1.headers.location, gen1.json().statusUrl);

    // Duplicate replay with identical Idempotency-Key returns same jobId.
    const genReplay = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campId}/generate`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'gen-ok-1' },
      payload: { expectedRevision: 3, eligibilityDigest: eligDigest, acceptedFallbackRoles: ['packaging'] },
    });
    assert.equal(genReplay.statusCode, 202);
    assert.equal(genReplay.json().jobId, gen1.json().jobId);

    // Foreign owner polling job -> 404.
    const foreignPoll = await h.app.inject({
      method: 'GET',
      url: gen1.json().statusUrl,
      headers: { authorization: 'Bearer tok-owner-2' },
    });
    assert.equal(foreignPoll.statusCode, 404);

    // Run sequential worker tick -> completes both assets.
    assert.equal(await h.composed.worker.processNext(), true);

    const jobAfter = (
      await h.app.inject({ method: 'GET', url: gen1.json().statusUrl, headers: { authorization: 'Bearer tok-owner-1' } })
    ).json();
    assert.equal(jobAfter.state, 'SUCCEEDED');
    assert.equal(jobAfter.outcome, 'REVIEW_REQUIRED');
    assert.equal(jobAfter.progress.reviewRequired, 2);
    assert.equal(jobAfter.progress.ready, 0);

    const campaignAfter = (
      await h.app.inject({ method: 'GET', url: '/api/v1/projects/proj_1/design-campaign', headers: { authorization: 'Bearer tok-owner-1' } })
    ).json();
    const asset0 = campaignAfter.generation.assets[0];
    assert.equal(asset0.candidate.reviewState, 'PENDING');
    assert.equal(asset0.candidate.exportEligible, false);
    const artifactId = asset0.candidate.artifact.id;

    // Authenticated artifact delivery returns PNG with required security headers.
    const artRes = await h.app.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${artifactId}/content`,
      headers: { authorization: 'Bearer tok-owner-1' },
    });
    assert.equal(artRes.statusCode, 200);
    assert.equal(artRes.headers['content-type'], 'image/png');
    assert.equal(artRes.headers['cache-control'], 'private, no-store');
    assert.equal(artRes.headers['x-content-type-options'], 'nosniff');
    assert.equal(artRes.headers['x-content-sha256'], asset0.candidate.artifact.sha256);

    // Foreign owner requesting artifact content -> 404.
    const foreignArt = await h.app.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${artifactId}/content`,
      headers: { authorization: 'Bearer tok-owner-2' },
    });
    assert.equal(foreignArt.statusCode, 404);

    // Tampered local artifact file fails closed with 409 DESIGN_INTEGRITY_FAILED.
    const storagePath = join(
      h.dir,
      'campaigns',
      campId,
      'generations',
      campaignAfter.generation.id,
      'assets',
      `${artifactId}.png`,
    );
    await writeFile(storagePath, Buffer.from('tampered-bytes', 'utf8'));
    const tampered = await h.app.inject({
      method: 'GET',
      url: `/api/v1/design-artifacts/${artifactId}/content`,
      headers: { authorization: 'Bearer tok-owner-1' },
    });
    assert.equal(tampered.statusCode, 409);
    assert.equal(tampered.json().code, 'DESIGN_INTEGRITY_FAILED');

    // Submit a 2nd job and cancel while QUEUED -> 200 CANCELLED.
    const gen2 = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${campId}/generate`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'gen-cancel-1' },
      payload: { expectedRevision: 3, eligibilityDigest: eligDigest, acceptedFallbackRoles: ['packaging'] },
    });
    assert.equal(gen2.statusCode, 202);
    const cancelRes = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-jobs/${gen2.json().jobId}/cancel`,
      headers: { authorization: 'Bearer tok-owner-1', 'idempotency-key': 'can-1' },
      payload: {},
    });
    assert.equal(cancelRes.statusCode, 200);
    const cancelledJob = (
      await h.app.inject({ method: 'GET', url: gen2.json().statusUrl, headers: { authorization: 'Bearer tok-owner-1' } })
    ).json();
    assert.equal(cancelledJob.state, 'CANCELLED');
  } finally {
    await h.close();
  }
});

test('DG-API-03 (HOTFIX-01 regression) handles multiple uploaded references with unclassified secondary images cleanly', async () => {
  const h = await createHttpApiHarness({ extraMediaCount: 2 });
  try {
    const auth = { authorization: 'Bearer tok-owner-1' };
    const camp = (
      await h.app.inject({ method: 'PUT', url: '/api/v1/projects/proj_1/design-campaign', headers: auth, payload: {} })
    ).json();

    // Attach 3 uploaded references (1 primary + 2 secondary unclassified).
    const patched = await h.app.inject({
      method: 'PATCH',
      url: `/api/v1/design-campaigns/${camp.draft.id}`,
      headers: auth,
      payload: {
        expectedRevision: 1,
        referenceIds: ['med_1', 'med_2', 'med_3'],
        primaryMediaId: 'med_1',
        settings: {
          themeId: 'botanical-editorial',
          requestedRoles: ['hero'],
          includeContent: false,
          locale: 'vi-VN',
          platform: 'instagram',
          objective: 'awareness',
        },
      },
    });
    assert.equal(patched.statusCode, 200);

    const anl = (
      await h.app.inject({
        method: 'POST',
        url: `/api/v1/design-campaigns/${camp.draft.id}/analyses`,
        headers: { ...auth, 'idempotency-key': 'anl-multi-1' },
        payload: { expectedRevision: 2 },
      })
    ).json();
    const anlJob = (await h.app.inject({ method: 'GET', url: anl.statusUrl, headers: auth })).json();

    const confirmed = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${camp.draft.id}/confirm`,
      headers: { ...auth, 'idempotency-key': 'cnf-multi-1' },
      payload: { expectedRevision: 2, analysisId: anlJob.analysisId, decisions: [] },
    });
    assert.equal(confirmed.statusCode, 200);

    // Previously threw 500 DESIGN_SCHEMA_INVALID on secondary references with roles: [].
    const readRes = await h.app.inject({
      method: 'GET',
      url: '/api/v1/projects/proj_1/design-campaign',
      headers: auth,
    });
    assert.equal(readRes.statusCode, 200);
    const body = readRes.json();
    assert.equal(body.references.length, 3);
    assert.equal(body.eligibility.assignments[0].requestedRole, 'hero');
    assert.equal(body.eligibility.assignments[0].status, 'ELIGIBLE');

    // Re-ensuring campaign (as triggered on subsequent uploads) also succeeds 200.
    const ensureAgain = await h.app.inject({
      method: 'PUT',
      url: '/api/v1/projects/proj_1/design-campaign',
      headers: auth,
      payload: {},
    });
    assert.equal(ensureAgain.statusCode, 200);

    // Generation admission also succeeds 202 without fabricating roles on secondary uploads.
    const genRes = await h.app.inject({
      method: 'POST',
      url: `/api/v1/design-campaigns/${camp.draft.id}/generate`,
      headers: { ...auth, 'idempotency-key': 'gen-multi-1' },
      payload: {
        expectedRevision: 3,
        eligibilityDigest: body.eligibility.digest,
        acceptedFallbackRoles: [],
      },
    });
    assert.equal(genRes.statusCode, 202);
  } finally {
    await h.close();
  }
});

