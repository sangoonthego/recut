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
  confirmReviewedProduct,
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
        visualProfileId: 'vp_1', version: 1,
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
        projectId: 'proj_1', productId: 'prod_1', role: 'hero', sha256: '1'.repeat(64), width: 512, height: 512,
      },
    ],
    eligibility: {
      digest: 'e'.repeat(64),
      assignments: [
        { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
        { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' },
        { requestedRole: 'lifestyle', effectiveRole: 'lifestyle', status: 'ELIGIBLE' },
        { requestedRole: 'artistic', effectiveRole: 'artistic', status: 'ELIGIBLE' },
      ],
    },
    activeJobIds: [], analysis: null, analysisJobId: null,
    generation: {
      id: 'gen_1',
      jobId: 'job_1',
      revision: 3,
      title: 'Serum Campaign',
      outcome: 'REVIEW_REQUIRED', contentStatus: 'DISABLED', content: null,
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
        includeContent: false,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
      assets: [
        {
          id: 'da_1',
          requestedRole: 'hero',
          effectiveRole: 'hero',
          revision: 1, jobState: 'REVIEW_REQUIRED',
          current: null,
          candidate: {
            id: 'v1', version: 1,
            reviewState: 'PENDING',
            exportEligible: false,
            createdAt: '2026-12-16T00:00:10Z',
            artifact: {
              id: 'art_1',
              kind: 'IMAGE', mime: 'image/png',
              width: 1024,
              height: 1024,
              sizeBytes: 2048,
              sha256: 'a'.repeat(64),
            },
          },
        },
        {
          id: 'da_2',
          requestedRole: 'packaging',
          effectiveRole: 'alternate-hero',
          revision: 1, jobState: 'REVIEW_REQUIRED',
          current: null,
          candidate: {
            id: 'v2', version: 1,
            reviewState: 'PENDING',
            exportEligible: false,
            createdAt: '2026-12-16T00:00:20Z',
            artifact: {
              id: 'art_2',
              kind: 'IMAGE', mime: 'image/png',
              width: 1024,
              height: 1024,
              sizeBytes: 2048,
              sha256: 'b'.repeat(64),
            },
          },
        },
      ],
    },
    ...overrides,
  };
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
      campaignId: 'dc_1', operation: 'CAMPAIGN', generationId: 'gen_1',
      attempt: 1, revision: 2, outcome: 'REVIEW_REQUIRED', contentStatus: 'DISABLED',
      assets: [{id: 'w1', slotId: 'da_1', state: 'REVIEW_REQUIRED', attempt: 1},
        {id: 'w2', slotId: 'da_2', state: 'REVIEW_REQUIRED', attempt: 1}],
      state: 'SUCCEEDED',
      stage: null,
      simulated: true,
      progress: { total: 2, ready: 0, reviewRequired: 2, failed: 0, cancelled: 0, pending: 0 },
      updatedAt: '2026-12-16T00:01:00Z',
    };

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

  it('does not overwrite another editor after a 409 DESIGN_REVISION_CONFLICT', async () => {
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

    await expect(syncLiveDirectionDraft({
      projectId: 'proj_1',
      campaign,
      themeId: 'clinical-science',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic'],
    })).rejects.toMatchObject({ status: 409 });
    expect(patchCount).toBe(1);
  });

  it('does not silently create an unrelated project on a denied or stale link', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      code: 'NOT_FOUND', message: 'Missing project', details: {}, requestId: 'mock', retryable: false,
    }), { status: 404, headers: { 'content-type': 'application/json' } }));
    await expect(ensureLiveProjectAndCampaign({ existingProjectId: 'stale_proj', product: DEMO_PRODUCT_PROFILE }))
      .rejects.toMatchObject({ status: 404 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]?.method).toBe('GET');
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

  it('requires one explicit decision per candidate and never retries with automatic acceptance', async () => {
    const campaign = makeCampaign({ analysis: {
      id: 'analysis', sourceDraftRevision: 3, identityDigest: 'a'.repeat(64), missingFields: [],
      facts: ['brand','name','container'].map((field, index) => ({
        field: field as 'brand' | 'name' | 'container', factId: String(index), value: field, origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Label' }],
      })),
    } });
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      code: 'DESIGN_CONFIRMATION_INCOMPLETE', message: 'Incomplete', details: {}, requestId: 'req', retryable: false,
    }), { status: 422, headers: { 'Content-Type': 'application/json' } }));
    await expect(confirmReviewedProduct(campaign, [], 'invalid')).rejects.toMatchObject({ code: 'DESIGN_CONFIRMATION_INCOMPLETE' });
    expect(fetch).not.toHaveBeenCalled();
    const decisions = [{ factId: '0', action: 'REJECT' as const }, { factId: '1', action: 'ACCEPT' as const },
      { factId: '2', action: 'CORRECT' as const, value: 'Chai' }];
    await expect(confirmReviewedProduct(campaign, decisions, 'test-key')).rejects.toMatchObject({ status: 422 });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [path, options] = fetch.mock.calls[0];
    expect(path).toBe('/api/v1/design-campaigns/dc_1/confirm');
    expect(JSON.parse(String(options?.body))).toEqual({ expectedRevision: campaign.draft.revision, analysisId: 'analysis', decisions });
    expect(new Headers(options?.headers).get('Idempotency-Key')).toBe('test-key');
  });
});
