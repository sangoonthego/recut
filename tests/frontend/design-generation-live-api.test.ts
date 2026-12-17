import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fetchDesignArtifactBlob,
  type DesignCampaignDto,
  type DesignJobDto,
} from '../../src/api/design-generation';
import { PublicApiError } from '../../src/api/client';
import { LiveArtifactLoader } from '../../src/features/design-generation/services/live/artifact-loader';
import {
  clearPersistedLiveDesignIds,
  getDesignGenerationMode,
  isDesignBackendMode,
  readPersistedLiveDesignIds,
  setDesignGenerationModeOverrideForTest,
  writePersistedLiveDesignIds,
} from '../../src/features/design-generation/services/live/mode-config';
import {
  mapLiveCampaignSnapshot,
  mapLiveDeliveryToAssets,
  mapLiveJobProgress,
} from '../../src/features/design-generation/services/live/response-mapper';
import { deriveLiveReferenceGuidance } from '../../src/features/design-generation/services/live/reference-advisories';
import {
  confirmLiveBaselineProduct,
  ensureLiveProjectAndCampaign,
  normalizeRequestedWireRoles,
  syncLiveDirectionDraft,
} from '../../src/features/design-generation/services/live/workflow-actions';
import { DEMO_PRODUCT_PROFILE } from '../../src/features/design-generation/model/fixtures';

const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;

function makeCampaign(overrides: Partial<DesignCampaignDto> = {}): DesignCampaignDto {
  return {
    draft: {
      id: 'dc_1',
      projectId: 'proj_1',
      productId: 'prod_1',
      revision: 3,
      state: 'READY',
      title: 'Serum Campaign',
      referenceIds: ['med_1'],
      primaryMediaId: 'med_1',
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
      profile: {
        id: 'prof_1',
        name: 'Serum',
        brand: 'Good Molecules',
        category: 'Serum',
        confirmedAt: '2026-12-16T00:00:00Z',
      },
    },
    references: [
      {
        id: 'med_1',
        mediaType: 'image/png',
        sizeBytes: 1024,
        originalFilename: 'bottle.png',
        createdAt: '2026-12-16T00:00:00Z',
        verified: true,
        tags: ['FRONT'],
        identityMatch: 'MATCH',
      },
    ],
    eligibility: {
      digest: 'elig_digest_1',
      assignments: [
        { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE', reason: null },
        { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' },
        { requestedRole: 'lifestyle', effectiveRole: 'lifestyle', status: 'ELIGIBLE', reason: null },
        { requestedRole: 'artistic', effectiveRole: 'artistic', status: 'ELIGIBLE', reason: null },
      ],
    },
    activeJobIds: ['job_1'],
    generation: {
      id: 'gen_1',
      jobId: 'job_1',
      campaignId: 'dc_1',
      revision: 3,
      title: 'Serum Campaign',
      status: 'COMPLETED',
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
      createdAt: '2026-12-16T00:00:00Z',
      assets: [
        {
          id: 'da_1',
          requestedRole: 'hero',
          effectiveRole: 'hero',
          jobState: 'READY',
          current: {
            version: 1,
            reviewState: 'PENDING',
            exportEligible: false,
            createdAt: '2026-12-16T00:00:10Z',
            artifact: {
              id: 'art_1',
              mediaType: 'image/png',
              width: 1024,
              height: 1024,
              sizeBytes: 2048,
              sha256: 'a'.repeat(64),
            },
          },
          candidate: null,
        },
        {
          id: 'da_2',
          requestedRole: 'packaging',
          effectiveRole: 'alternate-hero',
          jobState: 'READY',
          current: {
            version: 1,
            reviewState: 'PENDING',
            exportEligible: false,
            createdAt: '2026-12-16T00:00:20Z',
            artifact: {
              id: 'art_2',
              mediaType: 'image/png',
              width: 1024,
              height: 1024,
              sizeBytes: 2048,
              sha256: 'b'.repeat(64),
            },
          },
          candidate: null,
        },
      ],
    },
    ...overrides,
  } as unknown as DesignCampaignDto;
}

describe('Design Generation S7.5 live API, mode config, artifact loader & mappers', () => {
  beforeEach(() => {
    setDesignGenerationModeOverrideForTest(null);
    clearPersistedLiveDesignIds();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    setDesignGenerationModeOverrideForTest(null);
    clearPersistedLiveDesignIds();
  });

  it('defaults to mock mode and switches explicitly to backend mode while persisting only non-secret IDs', () => {
    expect(getDesignGenerationMode()).toBe('mock');
    expect(isDesignBackendMode()).toBe(false);

    setDesignGenerationModeOverrideForTest('backend');
    expect(getDesignGenerationMode()).toBe('backend');
    expect(isDesignBackendMode()).toBe(true);

    writePersistedLiveDesignIds({
      projectId: 'proj_123',
      campaignId: 'dc_123',
      activeJobId: 'job_123',
      activeGenerationId: 'gen_123',
    });
    expect(readPersistedLiveDesignIds()).toEqual({
      projectId: 'proj_123',
      campaignId: 'dc_123',
      activeJobId: 'job_123',
      activeGenerationId: 'gen_123',
    });
  });

  it('rejects non-image artifact content types safely in fetchDesignArtifactBlob', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('{"code":"BAD"}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(fetchDesignArtifactBlob('art_bad')).rejects.toBeInstanceOf(PublicApiError);
  });

  it('deduplicates concurrent artifact downloads and revokes all ObjectURLs on cleanup', async () => {
    let fetchCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      fetchCount += 1;
      return new Response(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    });

    const createSpy = vi.fn(() => 'blob:test-png-1');
    const revokeSpy = vi.fn();
    URL.createObjectURL = createSpy;
    URL.revokeObjectURL = revokeSpy;

    const loader = new LiveArtifactLoader();
    const [u1, u2] = await Promise.all([loader.load('art_1'), loader.load('art_1')]);
    expect(u1).toBe('blob:test-png-1');
    expect(u2).toBe('blob:test-png-1');
    expect(fetchCount).toBe(1);
    expect(createSpy).toHaveBeenCalledTimes(1);

    loader.revokeAll();
    expect(revokeSpy).toHaveBeenCalledWith('blob:test-png-1');
    expect(loader.getCachedUrl('art_1')).toBeUndefined();
  });

  it('maps requested vs effective roles, SIMULATED provenance, and pending review export restrictions honestly', () => {
    const campaign = makeCampaign();
    const job: DesignJobDto = {
      id: 'job_1',
      projectId: 'proj_1',
      kind: 'DESIGN_CAMPAIGN_GENERATE',
      state: 'SUCCEEDED',
      stage: 'COMPLETED',
      simulated: true,
      progress: { total: 2, ready: 2, reviewRequired: 0, failed: 0, cancelled: 0, pending: 0 },
      createdAt: '2026-12-16T00:00:00Z',
      updatedAt: '2026-12-16T00:01:00Z',
    } as unknown as DesignJobDto;

    const assets = mapLiveDeliveryToAssets({
      campaign,
      job,
      artifactStates: {
        art_1: { objectUrl: 'blob:hero', loading: false },
        art_2: { loading: false, error: 'HTTP 500' },
      },
      isSimulated: true,
    });

    expect(assets).toHaveLength(2);
    expect(assets[0].roleId).toBe('hero');
    expect(assets[0].status).toBe('completed');
    expect(assets[0].imageUrl).toBe('blob:hero');
    expect(assets[0].includedInExport).toBe(false);
    expect(assets[0].simulationNote).toContain('SIMULATED');

    // Packaging fallback preserved as alternate-hero, and image load failure surfaces honestly as failed
    expect(assets[1].roleId).toBe('alternate-hero');
    expect(assets[1].status).toBe('failed');
    expect(assets[1].errorMessage).toBe('HTTP 500');
    expect(assets[1].includedInExport).toBe(false);

    const progress = mapLiveJobProgress(job, assets);
    expect(progress.total).toBe(2);
    const snapshot = mapLiveCampaignSnapshot(campaign, DEMO_PRODUCT_PROFILE, assets);
    expect(snapshot?.themeId).toBe('botanical-editorial');
    expect(snapshot?.includeMarketingContent).toBe(false);
  });

  it('normalizes requested wire roles cleanly without duplicating or inventing roles', () => {
    expect(normalizeRequestedWireRoles(['hero', 'packaging', 'hero', 'texture'])).toEqual([
      'hero',
      'packaging',
      'texture',
    ]);
    expect(normalizeRequestedWireRoles([])).toEqual(['hero']);
  });

  it('retries direction draft PATCH once after a 409 DESIGN_REVISION_CONFLICT', async () => {
    let patchCount = 0;
    const campaign = makeCampaign();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PATCH' && url.includes('/api/v1/design-campaigns/dc_1')) {
        patchCount += 1;
        if (patchCount === 1) {
          return new Response(
            JSON.stringify({ code: 'DESIGN_REVISION_CONFLICT', message: 'Stale revision', retryable: false }),
            { status: 409, headers: { 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ ...campaign.draft, revision: 5 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (method === 'GET' && url.includes('/api/v1/projects/proj_1/design-campaign')) {
        return new Response(
          JSON.stringify({
            ...campaign,
            draft: { ...campaign.draft, revision: patchCount >= 2 ? 5 : 4 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch ${method} ${url}`);
    });

    const updated = await syncLiveDirectionDraft({
      projectId: 'proj_1',
      campaign,
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
    });
    expect(patchCount).toBe(2);
    expect(updated.draft.revision).toBe(5);
  });

  it('executes full baseline product confirmation sequence (PUT product -> PATCH draft -> POST analyses -> GET job -> POST confirm)', async () => {
    const calls: string[] = [];
    const campaign = makeCampaign();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push(`${method} ${new URL(url, 'http://localhost').pathname}`);
      if (method === 'PUT' && url.endsWith('/product')) {
        return new Response(JSON.stringify({ id: 'prod_1', projectId: 'proj_1', name: 'Serum' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'PATCH' && url.includes('/design-campaigns/dc_1')) {
        return new Response(JSON.stringify({ ...campaign.draft, revision: 4 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'POST' && url.endsWith('/analyses')) {
        return new Response(JSON.stringify({ campaignId: 'dc_1', jobId: 'job_ana_1', generationId: null }), {
          status: 202,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'GET' && url.endsWith('/design-jobs/job_ana_1')) {
        return new Response(
          JSON.stringify({
            id: 'job_ana_1',
            projectId: 'proj_1',
            kind: 'DESIGN_PRODUCT_ANALYSIS',
            state: 'SUCCEEDED',
            simulated: true,
            analysisId: 'ana_1',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (method === 'POST' && url.endsWith('/confirm')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body.analysisId).toBe('ana_1');
        expect(body.expectedRevision).toBe(4);
        expect(body.decisions).toEqual([]);
        return new Response(JSON.stringify({ confirmed: true, draftRevision: 5 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'GET' && url.includes('/design-campaign')) {
        return new Response(JSON.stringify({ ...campaign, draft: { ...campaign.draft, revision: 5 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call ${method} ${url}`);
    });

    const result = await confirmLiveBaselineProduct({
      projectId: 'proj_1',
      campaign,
      product: DEMO_PRODUCT_PROFILE,
      referenceIds: ['med_1'],
      primaryMediaId: 'med_1',
    });

    expect(result.draft.revision).toBe(5);
    expect(calls).toEqual([
      'PUT /api/v1/projects/proj_1/product',
      'PATCH /api/v1/design-campaigns/dc_1',
      'POST /api/v1/design-campaigns/dc_1/analyses',
      'GET /api/v1/design-jobs/job_ana_1',
      'POST /api/v1/design-campaigns/dc_1/confirm',
      'GET /api/v1/projects/proj_1/design-campaign',
    ]);
  });

  it('recovers once by creating a fresh project when a persisted projectId returns 404 NOT_FOUND', async () => {
    const campaign = makeCampaign();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT' && url.includes('/projects/stale_proj/product')) {
        return new Response(
          JSON.stringify({ code: 'NOT_FOUND', message: 'Project not found.', details: {}, requestId: 'req_1', retryable: false }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      }
      if (method === 'POST' && url.endsWith('/api/v1/projects')) {
        return new Response(JSON.stringify({ id: 'fresh_proj', name: 'Fresh' }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'PUT' && url.includes('/projects/fresh_proj/product')) {
        return new Response(JSON.stringify({ id: 'prod_fresh', projectId: 'fresh_proj' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'PUT' && url.includes('/projects/fresh_proj/design-campaign')) {
        return new Response(
          JSON.stringify({ ...campaign, draft: { ...campaign.draft, projectId: 'fresh_proj' } }),
          { status: 201, headers: { 'content-type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected call ${method} ${url}`);
    });

    const recovered = await ensureLiveProjectAndCampaign({
      existingProjectId: 'stale_proj',
      product: DEMO_PRODUCT_PROFILE,
    });
    expect(recovered.projectId).toBe('fresh_proj');
    expect(recovered.campaign.draft.projectId).toBe('fresh_proj');
  });

  it('derives qualitative reference coverage tiers and separates hard constraints from quality advisories without fake percentages', () => {
    const basicCampaign = makeCampaign({
      eligibility: {
        digest: 'e1',
        assignments: [
          { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
          { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' },
          { requestedRole: 'lifestyle', effectiveRole: 'lifestyle', status: 'ELIGIBLE' },
          { requestedRole: 'artistic', effectiveRole: 'artistic', status: 'ELIGIBLE' },
          { requestedRole: 'texture', effectiveRole: null, status: 'INELIGIBLE', reason: 'MISSING_TEXTURE' },
        ],
      },
    });
    // Single image: BASIC coverage, single-image-ready advisory, hard constraint only for texture
    const onePhoto = deriveLiveReferenceGuidance(basicCampaign, 1);
    expect(onePhoto.coverageTier).toBe('BASIC');
    expect(onePhoto.hardConstraints).toHaveLength(1);
    expect(onePhoto.hardConstraints[0].role).toBe('texture');
    expect(onePhoto.advisories.some(a => a.id === 'single-image-ready')).toBe(true);
    expect(onePhoto.coverageLabel).not.toMatch(/%/);

    // 5 uploaded images with no verified specialized roles stays BASIC (count != confidence)
    const fiveUnclassified = deriveLiveReferenceGuidance(basicCampaign, 5);
    expect(fiveUnclassified.coverageTier).toBe('BASIC');
    expect(fiveUnclassified.advisories.some(a => a.id === 'unclassified-secondary')).toBe(true);

    // Verified packaging + texture reaches RICH coverage with zero hard constraints
    const richCampaign = makeCampaign({
      eligibility: {
        digest: 'e2',
        assignments: [
          { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
          { requestedRole: 'packaging', effectiveRole: 'packaging', status: 'ELIGIBLE' },
          { requestedRole: 'texture', effectiveRole: 'texture', status: 'ELIGIBLE' },
        ],
      },
    });
    const rich = deriveLiveReferenceGuidance(richCampaign, 3);
    expect(rich.coverageTier).toBe('RICH');
    expect(rich.hardConstraints).toHaveLength(0);
  });

  it('polls async analysis job until SUCCEEDED and submits ACCEPT decisions when backend returns DESIGN_CONFIRMATION_INCOMPLETE', async () => {
    let jobPollCount = 0;
    let confirmCount = 0;
    const campaign = makeCampaign({
      analysis: {
        id: 'ana_async',
        sourceDraftRevision: 4,
        identityDigest: 'd1',
        facts: [
          { factId: 'fact_name', field: 'name', value: 'Serum', origin: 'OBSERVED', evidence: [] },
          { factId: 'fact_brand', field: 'brand', value: 'ReCut', origin: 'OBSERVED', evidence: [] },
        ],
        missingFields: [],
      },
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT' && url.endsWith('/product')) {
        return new Response(JSON.stringify({ id: 'prod_1', projectId: 'proj_1', name: 'Serum' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'PATCH' && url.includes('/design-campaigns/dc_1')) {
        return new Response(JSON.stringify({ ...campaign.draft, revision: 4 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'POST' && url.endsWith('/analyses')) {
        return new Response(JSON.stringify({ campaignId: 'dc_1', jobId: 'job_ana_async', generationId: null }), {
          status: 202,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'GET' && url.endsWith('/design-jobs/job_ana_async')) {
        jobPollCount += 1;
        return new Response(
          JSON.stringify(
            jobPollCount === 1
              ? { id: 'job_ana_async', campaignId: 'dc_1', operation: 'ANALYSIS', generationId: null, state: 'QUEUED', stage: null, attempt: 0, revision: 1, simulated: true, updatedAt: new Date().toISOString() }
              : { id: 'job_ana_async', campaignId: 'dc_1', operation: 'ANALYSIS', generationId: null, state: 'SUCCEEDED', stage: null, attempt: 1, revision: 2, simulated: true, updatedAt: new Date().toISOString(), analysisId: 'ana_async' },
          ),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (method === 'POST' && url.endsWith('/confirm')) {
        confirmCount += 1;
        const body = JSON.parse(String(init?.body ?? '{}'));
        if (confirmCount === 1) {
          expect(body.decisions).toEqual([]);
          return new Response(
            JSON.stringify({ code: 'DESIGN_CONFIRMATION_INCOMPLETE', message: 'Missing decisions', details: {}, requestId: 'req_c1', retryable: false }),
            { status: 422, headers: { 'content-type': 'application/json' } },
          );
        }
        expect(body.decisions).toEqual([
          { factId: 'fact_name', action: 'ACCEPT' },
          { factId: 'fact_brand', action: 'ACCEPT' },
        ]);
        return new Response(JSON.stringify({ profile: { id: 'prof_1', version: 1, visualProfileId: 'vp_1', confirmedAt: new Date().toISOString() }, draftRevision: 5 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (method === 'GET' && url.includes('/design-campaign')) {
        return new Response(JSON.stringify({ ...campaign, draft: { ...campaign.draft, revision: confirmCount < 2 ? 4 : 5 } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      throw new Error(`Unexpected call ${method} ${url}`);
    });

    const result = await confirmLiveBaselineProduct({
      projectId: 'proj_1',
      campaign,
      product: DEMO_PRODUCT_PROFILE,
      referenceIds: ['med_1'],
      primaryMediaId: 'med_1',
    });

    expect(jobPollCount).toBe(2);
    expect(confirmCount).toBe(2);
    expect(result.draft.revision).toBe(5);
  });
});
