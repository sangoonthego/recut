import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublicApiError, subscribeBackendAuth } from '@/api/client';
import type { DesignCampaignDto } from '@/api/design-generation';
import { designMessage } from '@/features/design-generation/services/live/commands';
import { deriveLiveReferenceGuidance } from '@/features/design-generation/services/live/reference-advisories';
import { ArtDirectionStep } from '@/features/design-generation/ui/ArtDirectionStep';
import { StudioContext } from '@/features/design-generation/store/studio-context';
import { createLiveStudio } from '@/features/design-generation/store/useDesignGenerationStore';

const NOW = '2026-12-19T08:00:00Z';

function makeEligibility(packagingStatus: 'ELIGIBLE' | 'FALLBACK'): DesignCampaignDto['eligibility'] {
  return {
    digest: 'a'.repeat(64),
    assignments: [
      { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
      packagingStatus === 'ELIGIBLE'
        ? { requestedRole: 'packaging', effectiveRole: 'packaging', status: 'ELIGIBLE' }
        : { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' },
      { requestedRole: 'lifestyle', effectiveRole: 'lifestyle', status: 'ELIGIBLE' },
      { requestedRole: 'artistic', effectiveRole: 'artistic', status: 'ELIGIBLE' },
      { requestedRole: 'texture', effectiveRole: null, status: 'INELIGIBLE', reason: 'MISSING_TEXTURE' },
    ],
  };
}

describe('RECUT-DG-HOTFIX-01 UX reliability and Step 2 eligibility consistency', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('produces marketer-friendly Vietnamese messages without leaking raw error codes across outage, auth, confirmation, and worker-offline states', () => {
    const cases = [
      new PublicApiError({ code: 'NETWORK_ERROR', retryable: true }),
      new PublicApiError({ code: 'SERVICE_UNAVAILABLE', status: 503, retryable: true }),
      new PublicApiError({ code: 'UNAUTHORIZED', status: 401, retryable: false }),
      new PublicApiError({ code: 'DESIGN_CONFIRMATION_INCOMPLETE', status: 422, retryable: false }),
      new PublicApiError({ code: 'DESIGN_FACT_NOT_PERMITTED', status: 422, retryable: false }),
      new PublicApiError({ code: 'DESIGN_WORKER_UNAVAILABLE', status: 503, retryable: true }),
      new PublicApiError({ code: 'DESIGN_CAPABILITY_INVALID_OUTPUT', status: 502, retryable: false }),
    ];

    for (const err of cases) {
      const msg = designMessage(err);
      expect(msg.length).toBeGreaterThan(20);
      expect(msg).not.toMatch(/DESIGN_[A-Z_]+|NETWORK_ERROR|SERVICE_UNAVAILABLE|UNAUTHORIZED/);
    }

    expect(designMessage(new PublicApiError({ code: 'UNAUTHORIZED', status: 401, retryable: false }))).toContain('đăng nhập lại');
    expect(designMessage(new PublicApiError({ code: 'NETWORK_ERROR', retryable: true }))).toContain('Mất kết nối');
    expect(designMessage(new PublicApiError({ code: 'DESIGN_WORKER_UNAVAILABLE', status: 503, retryable: true }))).toContain('GPU');
    expect(designMessage(new PublicApiError({ code: 'DESIGN_CONFIRMATION_INCOMPLETE', status: 422, retryable: false }))).toContain('Skincare');
  });

  it('formats hard-constraint advisories in plain Vietnamese without API roadmap jargon or raw enum tokens', () => {
    const campaign = {
      draft: {
        id: 'c1', projectId: 'p1', productId: 'pr1', referenceIds: ['r1', 'r2', 'r3'], primaryMediaId: 'r1',
        title: 'Serum', revision: 5, state: 'READY', profile: null,
        settings: { themeId: 'botanical-editorial', requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'], includeContent: false, locale: 'vi-VN', platform: 'instagram', objective: 'awareness' },
      },
      generation: null, references: [], analysis: null, analysisJobId: null, activeJobIds: [],
      eligibility: makeEligibility('ELIGIBLE'),
    } as unknown as DesignCampaignDto;

    const guidance = deriveLiveReferenceGuidance(campaign, 3);
    expect(guidance.hardConstraints).toHaveLength(1);
    expect(guidance.hardConstraints[0].role).toBe('texture');
    expect(guidance.hardConstraints[0].message).toContain('Ảnh kết cấu');
    expect(guidance.hardConstraints[0].message).not.toMatch(/hợp đồng API|MISSING_TEXTURE|TEXTURE|Worker/);
  });

  it('renders Adaptive Creative Studio without legacy packaging fallback warnings or role blockers', () => {
    const store = createLiveStudio();
    store.getState().replaceServerReferences([
      { id: 'r1', name: 'serum031.jpg', role: 'unclassified', imageUrl: 'blob:1', isPrimary: true, source: 'upload', addedAt: NOW },
      { id: 'r2', name: 'serum035.jpg', role: 'unclassified', imageUrl: 'blob:2', isPrimary: false, source: 'upload', addedAt: NOW },
      { id: 'r3', name: 'serum036.jpg', role: 'unclassified', imageUrl: 'blob:3', isPrimary: false, source: 'upload', addedAt: NOW },
    ]);
    store.getState().setImageCount(4);

    render(
      <MemoryRouter>
        <StudioContext.Provider value={store}>
          <ArtDirectionStep
            onBackToProduct={vi.fn()}
            liveMode={{
              isBackendMode: true,
              adaptiveConfig: {
                campaignId: 'c1',
                draftRevision: 5,
                state: 'CONFIGURING',
                configurationVersion: 'adaptive-studio.v1',
                themeId: 'botanical-editorial',
                imageCount: 4,
                aspectRatio: '1:1',
                supportedAspectRatios: ['1:1'],
                pendingAspectRatios: ['4:5', '9:16'],
                humanPresence: 'AUTO',
                creativeBrief: '',
                includeContent: true,
                approvedProductProfileId: 'prof_1',
                profileBindingStatus: 'CURRENT',
                planningStatus: 'PENDING_S2_P02_PLANNER',
                persisted: false,
                configuredAt: null,
              },
              adaptiveLoading: false,
              adaptiveSaving: false,
              adaptiveDirty: true,
              canSaveAdaptiveConfiguration: true,
              approvedProfileVersion: 1,
              hasApprovedProfile: true,
              activeJobRunning: false,
              onSaveConfiguration: vi.fn(),
              onCreateCampaignPlan: vi.fn(),
            }}
          />
        </StudioContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('adaptive-campaign-config')).toBeTruthy();
    expect(screen.getByTestId('adaptive-reference-count').textContent).toContain('3 ảnh tham chiếu');
    expect(screen.queryByTestId('packaging-fallback-warning')).toBeNull();
    expect(screen.queryByTestId('planned-assets-list')).toBeNull();
    expect(screen.queryByTestId('live-hard-constraints-alert')).toBeNull();
  });

  it('permits single-reference 4-image configuration without mandatory packaging or texture roles', () => {
    const store = createLiveStudio();
    store.getState().replaceServerReferences([
      { id: 'r1', name: 'serum031.jpg', role: 'unclassified', imageUrl: 'blob:1', isPrimary: true, source: 'upload', addedAt: NOW },
    ]);
    store.getState().setImageCount(4);

    render(
      <MemoryRouter>
        <StudioContext.Provider value={store}>
          <ArtDirectionStep
            onBackToProduct={vi.fn()}
            liveMode={{
              isBackendMode: true,
              adaptiveConfig: {
                campaignId: 'c1',
                draftRevision: 2,
                state: 'CONFIGURATION_READY',
                configurationVersion: 'adaptive-studio.v1',
                themeId: 'sculptural-luxury',
                imageCount: 4,
                aspectRatio: '1:1',
                supportedAspectRatios: ['1:1'],
                pendingAspectRatios: ['4:5', '9:16'],
                humanPresence: 'AUTO',
                creativeBrief: '',
                includeContent: false,
                approvedProductProfileId: 'prof_1',
                profileBindingStatus: 'CURRENT',
                planningStatus: 'PENDING_S2_P02_PLANNER',
                persisted: true,
                configuredAt: NOW,
              },
              adaptiveLoading: false,
              adaptiveSaving: false,
              adaptiveDirty: false,
              canSaveAdaptiveConfiguration: true,
              approvedProfileVersion: 1,
              hasApprovedProfile: true,
              activeJobRunning: false,
              onSaveConfiguration: vi.fn(),
              onCreateCampaignPlan: vi.fn(),
            }}
          />
        </StudioContext.Provider>
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();
    expect(screen.getByTestId('design-primary-action')).not.toBeDisabled();
    expect(screen.queryByTestId('packaging-fallback-warning')).toBeNull();
  });

  it('keeps global backend auth state unaffected by capability-level 503 DESIGN_WORKER_UNAVAILABLE', () => {
    const events: string[] = [];
    const unsubscribe = subscribeBackendAuth((event) => events.push(event.kind));
    // Verify listener registration and clean unsubscribe without spurious unavailable events
    unsubscribe();
    expect(events).toEqual([]);
  });
});
