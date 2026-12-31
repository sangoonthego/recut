import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DesignCampaignService,
  DesignDomainError,
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
} from '../server/src/modules/design-generation/index';

describe('RECUT Product Profile Viewer — Backend Confirmed Profile-Analysis Lineage', () => {
  it('resolves confirmed visualProfile.analysisId (A1) instead of latestAnalysis (A2) and enforces campaign/owner isolation', async () => {
    const campaignA = {
      id: 'camp-1',
      ownerUserId: 'owner-1',
      projectId: 'proj-1',
      productId: 'prod-1',
      approvedProfileId: 'profile-v1',
      approvedVisualProfileId: 'vp-1',
    };

    const visualProfiles = new Map([
      ['vp-1', { id: 'vp-1', campaignId: 'camp-1', analysisId: 'analysis-A1', profileVersionNo: 1 }],
      ['vp-other-campaign', { id: 'vp-other-campaign', campaignId: 'camp-2', analysisId: 'analysis-other', profileVersionNo: 1 }],
      ['vp-missing-analysis', { id: 'vp-missing-analysis', campaignId: 'camp-1', analysisId: 'analysis-deleted', profileVersionNo: 1 }],
    ]);

    const analyses = new Map([
      [
        'camp-1:analysis-A1',
        {
          id: 'analysis-A1',
          intelligence: {
            schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
            productIdentity: {
              consistency: 'MATCH',
              consistencyNote: 'Confirmed A1 match',
              unknownFields: [],
            },
            visualDna: {
              observations: [
                {
                  id: 'obs-a1',
                  group: 'geometry_silhouette',
                  attribute: 'Dáng chai A1',
                  value: 'Chai thủy tinh nâu A1',
                  status: 'OBSERVED',
                  evidence: [],
                },
              ],
              unknownAttributes: [],
            },
            fidelityConstraints: { locked: [], flexible: [] },
            photographyIntelligence: null,
          },
        },
      ],
      [
        'camp-1:analysis-A2',
        {
          id: 'analysis-A2',
          intelligence: {
            schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
            productIdentity: {
              consistency: 'CONFLICT',
              consistencyNote: 'Unconfirmed draft A2',
              unknownFields: [],
            },
            visualDna: {
              observations: [
                {
                  id: 'obs-a2',
                  group: 'geometry_silhouette',
                  attribute: 'Dáng chai A2',
                  value: 'Hũ nhựa A2 chưa xác nhận',
                  status: 'OBSERVED',
                  evidence: [],
                },
              ],
              unknownAttributes: [],
            },
            fidelityConstraints: { locked: [], flexible: [] },
            photographyIntelligence: null,
          },
        },
      ],
    ]);

    const fakeStore = {
      findOwnedCampaign: async (ownerUserId: string, campaignId: string) =>
        ownerUserId === 'owner-1' && campaignId === 'camp-1' ? campaignA : undefined,
      findVisualProfileById: async (visualProfileId: string) => visualProfiles.get(visualProfileId),
      findAnalysisById: async (campaignId: string, analysisId: string) =>
        analyses.get(`${campaignId}:${analysisId}`),
    };

    const service = new DesignCampaignService(
      fakeStore as never,
      {} as never,
    );

    // 1. Confirmed vp-1 resolves A1 (NOT newer draft A2)
    const result = await service.readDesignConfirmedProductIntelligence('owner-1', 'camp-1', 'vp-1');
    assert.equal(result.analysisId, 'analysis-A1');
    assert.equal(result.productIdentity?.consistencyNote, 'Confirmed A1 match');
    assert.equal(result.visualDna?.observations[0]?.value, 'Chai thủy tinh nâu A1');

    // 2. Non-owner rejected with NOT_FOUND
    await assert.rejects(
      () => service.readDesignConfirmedProductIntelligence('attacker-2', 'camp-1', 'vp-1'),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'NOT_FOUND',
    );

    // 3. Cross-campaign visualProfileId rejected with NOT_FOUND (IDOR prevention)
    await assert.rejects(
      () => service.readDesignConfirmedProductIntelligence('owner-1', 'camp-1', 'vp-other-campaign'),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'NOT_FOUND',
    );

    // 4. Missing linked analysis returns NOT_FOUND instead of falling back to latestAnalysis (A2)
    await assert.rejects(
      () => service.readDesignConfirmedProductIntelligence('owner-1', 'camp-1', 'vp-missing-analysis'),
      (err: unknown) => err instanceof DesignDomainError && err.code === 'NOT_FOUND',
    );
  });
});
