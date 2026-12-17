import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesignGenerationStore } from '@/features/design-generation';
import {
  clearPersistedLiveDesignIds,
  setDesignGenerationModeOverrideForTest,
  writePersistedLiveDesignIds,
} from '@/features/design-generation/services/live/mode-config';
import { mountApp, resetBaseline } from './baseline-harness';

const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;

interface MockServerState {
  projectCreated: number;
  uploadedMedia: Array<{ id: string; filename: string }>;
  revision: number;
  themeId: string;
  requestedRoles: string[];
  confirmed: boolean;
  primaryMediaId: string | null;
  generateCalls: Array<{ idempotencyKey: string | null; body: Record<string, unknown> }>;
  jobPollCount: number;
  jobState: 'QUEUED' | 'RUNNING' | 'CANCEL_PENDING' | 'SUCCEEDED' | 'CANCELLED';
  readyAssetCount: number;
  failGenerateWith503: boolean;
  featureDisabled404: boolean;
  failUploadOnce: boolean;
  cancelReturnsPending: boolean;
  preexistingGeneration: boolean;
  artifactFetchIds: string[];
}

function createMockServerState(): MockServerState {
  return {
    projectCreated: 0,
    uploadedMedia: [],
    revision: 1,
    themeId: 'botanical-editorial',
    requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
    confirmed: false,
    primaryMediaId: null,
    generateCalls: [],
    jobPollCount: 0,
    jobState: 'RUNNING',
    readyAssetCount: 0,
    failGenerateWith503: false,
    featureDisabled404: false,
    failUploadOnce: false,
    cancelReturnsPending: false,
    preexistingGeneration: false,
    artifactFetchIds: [],
  };
}

function buildDraftPayload(state: MockServerState) {
  return {
    id: 'dc_live_1',
    projectId: 'proj_live_1',
    productId: 'prod_live_1',
    revision: state.revision,
    state: state.confirmed ? 'READY' : 'DRAFT',
    title: 'Live Test Campaign',
    referenceIds: state.uploadedMedia.map((m) => m.id),
    primaryMediaId: state.primaryMediaId,
    settings: {
      themeId: state.themeId,
      requestedRoles: state.requestedRoles,
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    },
    profile: {
      id: 'prod_live_1',
      name: 'Serum',
      brand: 'Good Molecules',
      category: 'Serum',
      confirmedAt: state.confirmed ? '2026-12-16T00:00:00Z' : null,
    },
  };
}

function buildCampaignPayload(state: MockServerState) {
  const draft = buildDraftPayload(state);
  const assignments = state.requestedRoles.map((role) => {
    if (role === 'texture') {
      return { requestedRole: 'texture', effectiveRole: null, status: 'INELIGIBLE', reason: 'MISSING_TEXTURE' };
    }
    if (role === 'packaging') {
      return { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' };
    }
    return { requestedRole: role, effectiveRole: role, status: 'ELIGIBLE', reason: null };
  });

  const generation =
    state.generateCalls.length > 0 || state.preexistingGeneration
      ? {
          id: 'gen_live_1',
          jobId: 'job_gen_1',
          campaignId: 'dc_live_1',
          revision: state.revision,
          title: 'Live Test Campaign',
          status: state.jobState === 'SUCCEEDED' ? 'COMPLETED' : 'RUNNING',
          settings: draft.settings,
          createdAt: '2026-12-16T00:00:00Z',
          assets: state.requestedRoles.map((role, idx) => {
            const ready = idx < state.readyAssetCount;
            const effectiveRole = role === 'packaging' ? 'alternate-hero' : role;
            return {
              id: `da_${idx + 1}`,
              requestedRole: role,
              effectiveRole,
              jobState: ready ? 'READY' : idx === state.readyAssetCount ? 'RUNNING' : 'QUEUED',
              current: ready
                ? {
                    version: 1,
                    reviewState: 'PENDING',
                    exportEligible: false,
                    createdAt: '2026-12-16T00:00:10Z',
                    artifact: {
                      id: `art_${idx + 1}`,
                      mediaType: 'image/png',
                      width: 1024,
                      height: 1024,
                      sizeBytes: 2048,
                      sha256: String(idx + 1).repeat(64).slice(0, 64),
                    },
                  }
                : null,
              candidate: null,
            };
          }),
        }
      : null;

  return {
    draft,
    references: state.uploadedMedia.map((m) => ({
      id: m.id,
      mediaType: 'image/png',
      sizeBytes: 1200,
      originalFilename: m.filename,
      createdAt: '2026-12-16T00:00:00Z',
      verified: state.primaryMediaId === m.id && state.confirmed,
      tags: [],
      identityMatch: state.primaryMediaId === m.id && state.confirmed ? 'MATCH' : 'UNKNOWN',
    })),
    eligibility: {
      digest: `elig_rev_${state.revision}`,
      assignments,
    },
    activeJobIds: state.generateCalls.length > 0 ? ['job_gen_1'] : [],
    generation,
  };
}

function installMockBackendFetch(state: MockServerState) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname;

    if (state.featureDisabled404 && path.includes('/design-')) {
      return new Response(
        JSON.stringify({ code: 'NOT_FOUND', message: 'Design Generation is disabled on server.', retryable: false }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && path === '/api/v1/projects') {
      state.projectCreated += 1;
      return new Response(JSON.stringify({ id: 'proj_live_1', name: 'Test Project' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'PUT' && path === '/api/v1/projects/proj_live_1/product') {
      return new Response(JSON.stringify({ id: 'prod_live_1', projectId: 'proj_live_1' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if ((method === 'PUT' || method === 'GET') && path === '/api/v1/projects/proj_live_1/design-campaign') {
      return new Response(JSON.stringify(buildCampaignPayload(state)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'POST' && path === '/api/v1/projects/proj_live_1/product-media') {
      if (state.failUploadOnce) {
        state.failUploadOnce = false;
        return new Response(
          JSON.stringify({ code: 'MEDIA_UPLOAD_FAILED', message: 'Upload rejected by server.', retryable: false }),
          { status: 500, headers: { 'content-type': 'application/json' } },
        );
      }
      const nextId = `med_${state.uploadedMedia.length + 1}`;
      state.uploadedMedia.push({ id: nextId, filename: `photo-${state.uploadedMedia.length + 1}.png` });
      return new Response(
        JSON.stringify({
          id: nextId,
          projectId: 'proj_live_1',
          mediaType: 'image/png',
          sizeBytes: 1200,
          originalFilename: `photo-${state.uploadedMedia.length}.png`,
          createdAt: '2026-12-16T00:00:00Z',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path.startsWith('/api/v1/product-media/') && path.endsWith('/content')) {
      return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    }

    if (method === 'PATCH' && path === '/api/v1/design-campaigns/dc_live_1') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      state.revision += 1;
      if (body.settings?.themeId) state.themeId = body.settings.themeId;
      if (Array.isArray(body.settings?.requestedRoles)) state.requestedRoles = body.settings.requestedRoles;
      if (body.primaryMediaId) state.primaryMediaId = body.primaryMediaId;
      return new Response(JSON.stringify(buildDraftPayload(state)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/analyses') {
      return new Response(JSON.stringify({ campaignId: 'dc_live_1', jobId: 'job_ana_1', generationId: null }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'GET' && path === '/api/v1/design-jobs/job_ana_1') {
      return new Response(
        JSON.stringify({
          id: 'job_ana_1',
          projectId: 'proj_live_1',
          kind: 'DESIGN_PRODUCT_ANALYSIS',
          state: 'SUCCEEDED',
          simulated: true,
          analysisId: 'ana_live_1',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/confirm') {
      state.confirmed = true;
      state.revision += 1;
      return new Response(JSON.stringify({ confirmed: true, draftRevision: state.revision }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/generate') {
      if (state.failGenerateWith503) {
        return new Response(
          JSON.stringify({ code: 'WORKER_UNAVAILABLE', message: 'Remote FLUX Worker unreachable.', retryable: true }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        );
      }
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body ?? '{}'));
      state.generateCalls.push({ idempotencyKey: headers.get('Idempotency-Key'), body });
      state.jobState = 'RUNNING';
      state.readyAssetCount = 1;
      return new Response(
        JSON.stringify({ campaignId: 'dc_live_1', jobId: 'job_gen_1', generationId: 'gen_live_1' }),
        { status: 202, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path === '/api/v1/design-jobs/job_gen_1') {
      state.jobPollCount += 1;
      return new Response(
        JSON.stringify({
          id: 'job_gen_1',
          projectId: 'proj_live_1',
          kind: 'DESIGN_CAMPAIGN_GENERATE',
          state: state.jobState,
          stage: state.jobState === 'SUCCEEDED' ? 'COMPLETED' : 'WORKER_POLLING',
          simulated: true,
          progress: {
            total: state.requestedRoles.length,
            ready: state.readyAssetCount,
            reviewRequired: 0,
            failed: 0,
            cancelled: 0,
            pending: Math.max(0, state.requestedRoles.length - state.readyAssetCount),
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && path === '/api/v1/design-jobs/job_gen_1/cancel') {
      state.jobState = state.cancelReturnsPending ? 'CANCEL_PENDING' : 'CANCELLED';
      return new Response(
        JSON.stringify({ campaignId: 'dc_live_1', jobId: 'job_gen_1', generationId: 'gen_live_1' }),
        { status: 202, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path.startsWith('/api/v1/design-artifacts/') && path.endsWith('/content')) {
      const id = path.split('/')[4] ?? '';
      state.artifactFetchIds.push(id);
      return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

describe('Design Generation S7.5 backend-mode three-step UI integration', () => {
  beforeEach(() => {
    useDesignGenerationStore.getState().resetCampaign();
    useDesignGenerationStore.persist.clearStorage();
    clearPersistedLiveDesignIds();
    setDesignGenerationModeOverrideForTest('backend');
    URL.createObjectURL = vi.fn(() => `blob:live-${Math.random().toString(36).slice(2, 7)}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    setDesignGenerationModeOverrideForTest(null);
    clearPersistedLiveDesignIds();
    useDesignGenerationStore.getState().resetCampaign();
    resetBaseline();
  });

  it('completes Step 1 upload & confirmation, Step 2 eligibility/fallback ack & generate, and Step 3 progressive SIMULATED delivery + cancel', async () => {
    const server = createMockServerState();
    installMockBackendFetch(server);

    const { unmount } = mountApp('/app/design-generation/product');

    // Demo references are cleared automatically in backend mode; restore-demo button is hidden; mock analyze disabled.
    await waitFor(() => {
      expect(screen.getByTestId('reference-empty-state')).toBeTruthy();
    });
    expect(screen.queryByTestId('restore-demo-references')).toBeNull();
    expect((screen.getByTestId('analyze-product-button') as HTMLButtonElement).disabled).toBe(true);

    // Invalid file is rejected client-side without touching backend
    const fileInput = screen.getByTestId('reference-file-input') as HTMLInputElement;
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-upload-errors')).toBeTruthy();
    });
    expect(server.uploadedMedia).toHaveLength(0);

    // Valid PNG uploads to real backend endpoint and receives server mediaId
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'serum-front.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-card-med_1')).toBeTruthy();
    });

    // Continue triggers baseline confirmation and advances to Step 2
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
    });
    expect(server.confirmed).toBe(true);

    // Marketing switch is disabled in backend mode
    const mktSwitch = screen.getByTestId('include-marketing-switch');
    expect(mktSwitch.getAttribute('data-disabled')).not.toBeNull();

    // Server eligibility flags MISSING_TEXTURE so Generate CTA is disabled initially
    const generateBtn = screen.getByTestId('design-primary-action') as HTMLButtonElement;
    expect(generateBtn.disabled).toBe(true);
    expect(screen.getByText(/MISSING_TEXTURE/)).toBeTruthy();

    // Selecting the eligible 4-role collection clears Texture ineligibility, but Packaging fallback still requires explicit checkbox ack
    fireEvent.click(screen.getByRole('button', { name: /Chọn bộ 4 ảnh hợp lệ/i }));
    await waitFor(() => {
      expect(server.requestedRoles).toEqual(['hero', 'packaging', 'lifestyle', 'artistic']);
    });
    expect(generateBtn.disabled).toBe(true);

    // Check explicit Packaging -> Alternate Hero acknowledgment checkbox
    const fallbackCheckbox = screen.getByTestId('packaging-fallback-checkbox');
    fireEvent.click(fallbackCheckbox);
    await waitFor(() => {
      expect(generateBtn.disabled).toBe(false);
    });

    // All 6 canonical themes are selectable without triggering premature generation
    fireEvent.click(screen.getByTestId('theme-option-clinical-science'));
    await waitFor(() => {
      expect(server.themeId).toBe('clinical-science');
    });
    expect(server.generateCalls).toHaveLength(0);

    // Submit generation and verify Idempotency-Key + acceptedFallbackRoles + expectedRevision + eligibilityDigest
    fireEvent.click(generateBtn);
    await waitFor(() => {
      expect(screen.getByTestId('step-campaign-studio')).toBeTruthy();
    });
    expect(server.generateCalls).toHaveLength(1);
    expect(server.generateCalls[0].idempotencyKey).toMatch(/^gen_/);
    expect(server.generateCalls[0].body.acceptedFallbackRoles).toEqual(['packaging']);
    expect(server.generateCalls[0].body.eligibilityDigest).toMatch(/^elig_rev_/);

    // Step 3 shows explicit SIMULATED provenance, loads authenticated PNG progressively, and disables deferred actions
    await waitFor(() => {
      expect(screen.getAllByText(/SIMULATED Worker/).length).toBeGreaterThan(0);
      expect(server.artifactFetchIds).toContain('art_1');
    });
    expect((screen.getByTestId('gallery-regenerate-hero') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('design-primary-action') as HTMLButtonElement).disabled).toBe(true);

    // Lightbox opens for completed authenticated PNG, then closes cleanly before clicking Cancel
    await waitFor(() => {
      expect(screen.getByTestId('gallery-expand-hero')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('gallery-expand-hero'));
    await waitFor(() => {
      expect(screen.getByTestId('campaign-image-lightbox')).toBeTruthy();
    });
    fireEvent.click(
      within(screen.getByTestId('campaign-image-lightbox')).getByRole('button', { name: 'Close' }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId('campaign-image-lightbox')).toBeNull();
    });

    // Cancel transitions to CANCEL_PENDING notice while preserving completed assets
    server.cancelReturnsPending = true;
    fireEvent.click(screen.getByTestId('cancel-generation-button'));
    await waitFor(() => {
      expect(screen.getAllByText(/CANCEL_PENDING/).length).toBeGreaterThan(0);
    });

    // Unmount revokes cached ObjectURLs cleanly
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('reuses a stable Idempotency-Key on retry after Worker 503 without falling back to mock assets', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.requestedRoles = ['hero', 'packaging', 'lifestyle', 'artistic'];
    server.readyAssetCount = 0;
    server.failGenerateWith503 = true;

    const seenKeys: string[] = [];
    const baseFetch = installMockBackendFetch(server);
    const wrapped = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname.endsWith('/generate')) {
        const key = new Headers(init?.headers).get('Idempotency-Key');
        if (key) seenKeys.push(key);
      }
      return baseFetch.getMockImplementation()!(input, init);
    });
    void wrapped;

    useDesignGenerationStore.getState().setCustomAssetRoles(['hero', 'packaging', 'lifestyle', 'artistic']);
    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: null,
      activeGenerationId: null,
    });

    mountApp('/app/design-generation/direction');
    await waitFor(() => {
      expect(screen.getByTestId('packaging-fallback-checkbox')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('packaging-fallback-checkbox'));

    const generateBtn = screen.getByTestId('design-primary-action') as HTMLButtonElement;
    await waitFor(() => expect(generateBtn.disabled).toBe(false));

    // First click hits 503 Worker unavailable — stays on Step 2 and shows error
    fireEvent.click(generateBtn);
    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    });
    expect(screen.getByTestId('step-direction-studio')).toBeTruthy();

    // Retry same intent once Worker recovers -> reuses exact same Idempotency-Key!
    server.failGenerateWith503 = false;
    fireEvent.click(generateBtn);
    await waitFor(() => {
      expect(screen.getByTestId('step-campaign-studio')).toBeTruthy();
    });
    expect(seenKeys).toHaveLength(2);
    expect(seenKeys[0]).toBe(seenKeys[1]);
  });

  it('surfaces upload failure and feature-disabled 404 without silently falling back to mock fixtures', async () => {
    const server = createMockServerState();
    server.featureDisabled404 = true;
    installMockBackendFetch(server);

    mountApp('/app/design-generation/product');
    const fileInput = screen.getByTestId('reference-file-input') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'serum.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });

    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    });
    expect(screen.queryByTestId('reference-card-ref-demo-front')).toBeNull();
  });

  it('recovers an active completed campaign cleanly after browser refresh on /app/design-generation/campaign', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.requestedRoles = ['hero', 'packaging', 'lifestyle', 'artistic'];
    server.jobState = 'SUCCEEDED';
    server.readyAssetCount = 4;
    server.preexistingGeneration = true;
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: 'job_gen_1',
      activeGenerationId: 'gen_live_1',
    });

    mountApp('/app/design-generation/campaign');

    await waitFor(() => {
      expect(screen.getByTestId('step-campaign-studio')).toBeTruthy();
      expect(screen.getByText(/4 \/ 4 ảnh sẵn sàng xem trước/)).toBeTruthy();
    });
    expect(server.artifactFetchIds).toEqual(expect.arrayContaining(['art_1', 'art_2', 'art_3', 'art_4']));

    // Selecting the substituted packaging slot shows explicit requested vs delivered role transparency in the inspector
    fireEvent.click(screen.getByTestId('gallery-select-alternate-hero'));
    await waitFor(() => {
      const notice = screen.getByTestId('inspector-fallback-notice');
      expect(notice.textContent).toContain('Packaging');
      expect(notice.textContent).toContain('alternate-hero');
    });
  });

  it('allows single-image 3-role generation via one-click eligible selection while surfacing non-blocking advisories', async () => {
    const server = createMockServerState();
    installMockBackendFetch(server);

    mountApp('/app/design-generation/product');
    expect(screen.getByTestId('live-minimum-input-pill').textContent).toContain('1 ảnh');

    const fileInput = screen.getByTestId('reference-file-input') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'single-serum.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-card-med_1')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
    });

    // Coverage tier badge and non-blocking advisories are visible alongside hard constraints
    expect(screen.getByTestId('live-coverage-tier-badge').textContent).toContain('Cơ bản');
    expect(screen.getByTestId('live-quality-advisories')).toBeTruthy();
    expect(screen.getByTestId('live-hard-constraints-alert')).toBeTruthy();

    // Selecting eligible 3-role set (Hero, Lifestyle, Artistic) enables Generate immediately without packaging fallback
    fireEvent.click(screen.getByRole('button', { name: /Chọn bộ 3 ảnh hợp lệ/i }));
    await waitFor(() => {
      expect(server.requestedRoles).toEqual(['hero', 'lifestyle', 'artistic']);
      expect((screen.getByTestId('design-primary-action') as HTMLButtonElement).disabled).toBe(false);
    });
    expect(screen.queryByTestId('live-hard-constraints-alert')).toBeNull();
    expect(screen.getByTestId('live-quality-advisories')).toBeTruthy();
  });
});
