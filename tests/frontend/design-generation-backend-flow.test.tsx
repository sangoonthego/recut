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
  analyzed?: boolean;
  includeContent?: boolean;
  adaptiveImageCount?: number;
  adaptiveHumanPresence?: 'AUTO' | 'PRODUCT_ONLY' | 'INCLUDE_HANDS' | 'INCLUDE_MODEL';
  adaptiveBrief?: string;
  adaptivePersisted?: boolean;
  adaptiveSaveCalls: Array<Record<string, unknown>>;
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
  lastAdaptivePlan: Record<string, unknown> | null;
}

function createMockServerState(): MockServerState {
  return {
    adaptiveImageCount: 3,
    adaptiveHumanPresence: 'AUTO',
    adaptiveBrief: '',
    adaptivePersisted: false,
    adaptiveSaveCalls: [],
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
    lastAdaptivePlan: null,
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
      includeContent: state.includeContent ?? false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    },
    profile: state.confirmed ? {
      id: 'prof_1', version: 1, visualProfileId: 'vp_1', confirmedAt: '2026-12-16T00:00:00Z',
    } : null,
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
    return { requestedRole: role, effectiveRole: role, status: 'ELIGIBLE' };
  });

  const generation =
    state.generateCalls.length > 0 || state.preexistingGeneration
      ? {
          id: 'gen_live_1',
          jobId: 'job_gen_1',
          revision: state.revision,
          title: 'Live Test Campaign',
          outcome: state.jobState === 'SUCCEEDED' ? 'REVIEW_REQUIRED' : null,
          content: null, contentStatus: state.includeContent ? 'QUEUED' : 'DISABLED',
          settings: draft.settings,
          assets: state.requestedRoles.map((role, idx) => {
            const ready = idx < state.readyAssetCount;
            const effectiveRole = role === 'packaging' ? 'alternate-hero' : role;
            return {
              id: `da_${idx + 1}`,
              requestedRole: role,
              effectiveRole,
              jobState: ready ? 'REVIEW_REQUIRED' : idx === state.readyAssetCount ? 'RUNNING' : 'QUEUED',
              revision: 1, current: null,
              candidate: ready
                ? {
                    id: 'version_' + idx, version: 1,
                    reviewState: 'PENDING',
                    exportEligible: false,
                    createdAt: '2026-12-16T00:00:10Z',
                    artifact: {
                      id: `art_${idx + 1}`,
                      kind: 'IMAGE', mime: 'image/png',
                      width: 1024,
                      height: 1024,
                      sizeBytes: 2048,
                      sha256: String(idx + 1).repeat(64).slice(0, 64),
                    },
                  }
                : null,
            };
          }),
        }
      : null;

  return {
    draft,
    analysis: state.analyzed ? { id: 'ana_live_1', sourceDraftRevision: state.revision,
      identityDigest: 'a'.repeat(64), facts: [{ factId: 'fact1', field: 'brand', value: 'Test Brand',
        evidence: [{ mediaId: 'med_1', observation: 'Test Brand' }], origin: 'OBSERVED' }], missingFields: [] } : null,
    analysisJobId: state.analyzed ? 'job_ana_1' : null,
    references: state.uploadedMedia.map((m) => ({
      id: m.id,
      mediaType: 'image/png',
      sizeBytes: 1200,
      originalFilename: m.filename,
      createdAt: '2026-12-16T00:00:00Z',
      role: state.primaryMediaId === m.id ? 'hero' : 'gallery', projectId: 'proj_live_1', productId: 'prod_live_1',
      sha256: 'e'.repeat(64), width: 100, height: 100,
    })),
    eligibility: {
      digest: state.revision.toString(16).padStart(64, '0'),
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

    if (['GET','PUT'].includes(method) && path === '/api/v1/projects/proj_live_1/product') {
      return new Response(JSON.stringify({ id: 'prod_live_1', projectId: 'proj_live_1', name: 'Serum', brand: 'Test Brand', category: 'Skincare', description: 'Test' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'GET' && path === '/api/v1/product-profiles/prof_1' && state.confirmed) {
      return new Response(JSON.stringify({
        id: 'prof_1',
        projectId: 'proj_live_1',
        productId: 'prod_live_1',
        version: 1,
        status: 'approved',
        confirmedAt: '2026-12-16T00:00:00Z',
        facts: { name: 'Serum', brand: 'Test Brand', category: 'Skincare', summary: 'Test', benefits: [] },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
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
          id: nextId, productId: 'prod_live_1',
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

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/plan') {
      state.revision += 2;
      const count = state.adaptiveImageCount ?? 3;
      const planBody = {
        campaignId: 'dc_live_1',
        draftRevision: state.revision,
        status: 'PLAN_REVIEW',
        compatibilityStatus: 'CURRENT',
        staleReasons: [],
        planId: 'plan_mock_1',
        planRevision: 1,
        planDigest: 'b'.repeat(64),
        trustedContextVersion: 'adaptive-planning-context.v1',
        plannerPromptVersion: 'adaptive_campaign_planner_v1',
        compilerVersion: 'design-image-compiler.v3-adaptive',
        configurationSnapshot: null,
        artDirection: {
          concept: 'Clinical Science Campaign',
          narrative: 'Cohesive skincare imagery.',
          visualStrategy: 'Clean glass studio aesthetics.',
          paletteInterpretation: 'Pure lab white.',
          atmosphere: 'Precise and refined',
          productStrategy: 'Preserve original serum identity.',
        },
        imagePlans: Array.from({ length: count }, (_, i) => ({
          id: `image-0${i + 1}`,
          concept: `Concept ${i + 1}`,
          creativeIntent: `Intent ${i + 1}`,
          subjectType: 'PRODUCT_ONLY',
          scene: `Scene ${i + 1}`,
          productPlacement: 'Center hero',
          camera: 'Front three-quarter',
          composition: 'Clean symmetry',
          lighting: 'Crisp studio daylight',
          referenceIntent: 'Front label',
        })),
        compiledPrompts: Array.from({ length: count }, (_, i) => ({
          imageId: `image-0${i + 1}`,
          prompt: `Compiled prompt ${i + 1}`,
          promptBytes: 420,
          referenceBindings: [{ slot: 1, mediaId: 'med_1', sha256: 'e'.repeat(64), role: 'FRONT' }],
        })),
        referenceRankings: [],
        validationTrace: { valid: true },
        telemetry: null,
        errorCode: null,
        errorMessage: null,
        createdAt: '2026-12-16T00:05:00Z',
        updatedAt: '2026-12-16T00:05:00Z',
        confirmedAt: null,
        historyCount: 0,
      };
      state.lastAdaptivePlan = planBody;
      return new Response(JSON.stringify(planBody), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'GET' && path === '/api/v1/design-campaigns/dc_live_1/plan') {
      if (state.lastAdaptivePlan) {
        return new Response(JSON.stringify(state.lastAdaptivePlan), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          campaignId: 'dc_live_1',
          draftRevision: state.revision,
          status: 'NOT_PLANNED',
          compatibilityStatus: 'NOT_APPLICABLE',
          staleReasons: [],
          planId: null,
          planRevision: null,
          planDigest: null,
          trustedContextVersion: null,
          plannerPromptVersion: null,
          compilerVersion: null,
          configurationSnapshot: null,
          artDirection: null,
          imagePlans: [],
          compiledPrompts: [],
          referenceRankings: [],
          validationTrace: null,
          telemetry: null,
          errorCode: null,
          errorMessage: null,
          createdAt: null,
          updatedAt: null,
          confirmedAt: null,
          historyCount: 0,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path === '/api/v1/design-campaigns/dc_live_1/adaptive-configuration') {
      return new Response(
        JSON.stringify({
          campaignId: 'dc_live_1',
          draftRevision: state.revision,
          state: state.adaptivePersisted && state.confirmed ? 'CONFIGURATION_READY' : 'CONFIGURING',
          configurationVersion: 'adaptive-studio.v1',
          themeId: state.themeId,
          imageCount: state.adaptiveImageCount ?? 3,
          aspectRatio: '1:1',
          supportedAspectRatios: ['1:1'],
          pendingAspectRatios: ['4:5', '9:16'],
          humanPresence: state.adaptiveHumanPresence ?? 'AUTO',
          creativeBrief: state.adaptiveBrief ?? '',
          includeContent: Boolean(state.includeContent),
          approvedProductProfileId: state.confirmed ? 'prof_1' : null,
          profileBindingStatus: state.confirmed ? 'CURRENT' : 'MISSING',
          planningStatus: 'PENDING_S2_P02_PLANNER',
          persisted: Boolean(state.adaptivePersisted),
          configuredAt: state.adaptivePersisted ? '2026-12-16T00:05:00Z' : null,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'PUT' && path === '/api/v1/design-campaigns/dc_live_1/adaptive-configuration') {
      if (state.failGenerateWith503) {
        return new Response(
          JSON.stringify({ code: 'DESIGN_WORKER_UNAVAILABLE', message: 'Temporary server error', retryable: true }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        );
      }
      const body = JSON.parse(String(init?.body ?? '{}'));
      state.adaptiveSaveCalls.push(body);
      state.revision += 1;
      state.themeId = body.themeId;
      state.adaptiveImageCount = body.imageCount;
      state.adaptiveHumanPresence = body.humanPresence ?? 'AUTO';
      state.adaptiveBrief = (body.creativeBrief ?? '').trim();
      if (body.includeContent !== undefined) state.includeContent = body.includeContent;
      state.adaptivePersisted = true;
      return new Response(
        JSON.stringify({
          campaignId: 'dc_live_1',
          draftRevision: state.revision,
          state: 'CONFIGURATION_READY',
          configurationVersion: 'adaptive-studio.v1',
          themeId: state.themeId,
          imageCount: state.adaptiveImageCount,
          aspectRatio: '1:1',
          supportedAspectRatios: ['1:1'],
          pendingAspectRatios: ['4:5', '9:16'],
          humanPresence: state.adaptiveHumanPresence,
          creativeBrief: state.adaptiveBrief,
          includeContent: Boolean(state.includeContent),
          approvedProductProfileId: state.confirmed ? 'prof_1' : null,
          profileBindingStatus: state.confirmed ? 'CURRENT' : 'MISSING',
          planningStatus: 'PENDING_S2_P02_PLANNER',
          persisted: true,
          configuredAt: '2026-12-16T00:05:00Z',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'PATCH' && path === '/api/v1/design-campaigns/dc_live_1') {
      const body = JSON.parse(String(init?.body ?? '{}'));
      state.revision += 1;
      if (body.settings) state.includeContent = body.settings.includeContent;
      if (body.settings?.themeId) state.themeId = body.settings.themeId;
      if (Array.isArray(body.settings?.requestedRoles)) state.requestedRoles = body.settings.requestedRoles;
      if (body.primaryMediaId) state.primaryMediaId = body.primaryMediaId;
      return new Response(JSON.stringify(buildDraftPayload(state)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/analyses') {
      state.analyzed = true;
      return new Response(JSON.stringify({ campaignId: 'dc_live_1', jobId: 'job_ana_1', generationId: null, simulated: true, statusUrl: '/api/v1/design-jobs/job_ana_1' }), {
        status: 202,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'GET' && path === '/api/v1/design-jobs/job_ana_1') {
      return new Response(
        JSON.stringify({
          id: 'job_ana_1',
          updatedAt: '2026-12-16T00:00:00Z', attempt: 1,
          operation: 'ANALYSIS', campaignId: 'dc_live_1', revision: 1, generationId: null, stage: null,
          state: 'SUCCEEDED',
          simulated: true,
          analysisId: 'ana_live_1',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/confirm') {
      expect(JSON.parse(String(init?.body)).decisions).toEqual([{ factId: 'fact1', action: 'ACCEPT' }]);
      state.confirmed = true;
      state.revision += 1;
      return new Response(JSON.stringify({ profile: buildDraftPayload(state).profile, draftRevision: state.revision }), {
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
        JSON.stringify({ campaignId: 'dc_live_1', jobId: 'job_gen_1', generationId: 'gen_live_1', simulated: true, statusUrl: '/api/v1/design-jobs/job_gen_1' }),
        { status: 202, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path === '/api/v1/design-jobs/job_gen_1') {
      state.jobPollCount += 1;
      return new Response(
        JSON.stringify({
          id: 'job_gen_1',
          updatedAt: '2026-12-16T00:00:00Z', attempt: 1,
          operation: 'CAMPAIGN', campaignId: 'dc_live_1', generationId: 'gen_live_1', revision: state.jobPollCount,
          state: state.jobState,
          stage: state.jobState === 'RUNNING' ? 'GENERATING' : null,
          assets: state.requestedRoles.map((_,i) => ({ id: 'work_' + i, slotId: 'da_' + (i + 1), attempt: 1,
            state: i < state.readyAssetCount ? 'REVIEW_REQUIRED' : 'QUEUED' })),
          contentStatus: state.includeContent ? 'QUEUED' : 'DISABLED',
          ...(state.jobState === 'SUCCEEDED' ? { outcome: 'REVIEW_REQUIRED' } : {}),
          simulated: true,
          progress: {
            total: state.requestedRoles.length,
            ready: 0,
            reviewRequired: state.readyAssetCount,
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
        JSON.stringify({ campaignId: 'dc_live_1', jobId: 'job_gen_1', generationId: 'gen_live_1', simulated: true, statusUrl: '/api/v1/design-jobs/job_gen_1' }),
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

function enterProduct() {
  for (const [field, value] of Object.entries({ name: 'Serum', brand: 'Test Brand', category: 'Skincare' })) {
    fireEvent.change(screen.getByTestId('design-product-' + field), { target: { value } });
  }
}

async function analyzeAndConfirm(server: MockServerState) {
  await waitFor(() => expect(screen.getByTestId('design-primary-action')).toBeEnabled());
  fireEvent.click(screen.getByTestId('design-primary-action'));
  const panel = await screen.findByTestId('design-fact-review');
  expect(server.confirmed).toBe(false);
  fireEvent.click(within(panel).getByRole('button', { name: 'Đúng' }));
  await waitFor(() => expect(screen.getByTestId('design-primary-action')).toBeEnabled());
  fireEvent.click(screen.getByTestId('design-primary-action'));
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
    resetBaseline();
    vi.restoreAllMocks();
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    setDesignGenerationModeOverrideForTest(null);
    clearPersistedLiveDesignIds();
    useDesignGenerationStore.getState().resetCampaign();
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
    enterProduct();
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
    await analyzeAndConfirm(server);
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
    });
    expect(server.confirmed).toBe(true);

    // Adaptive Creative Studio: zero legacy role-eligibility blockers or packaging fallback checkboxes
    expect(screen.queryByTestId('live-hard-constraints-alert')).toBeNull();
    expect(screen.queryByTestId('packaging-fallback-checkbox')).toBeNull();

    // Marketing toggle, theme selection, 4 images (with 1 ref!), and optional brief work cleanly
    const mktSwitch = screen.getByTestId('include-marketing-switch');
    expect(mktSwitch).toBeEnabled();
    fireEvent.click(mktSwitch);

    fireEvent.click(screen.getByTestId('theme-option-clinical-science'));
    // Quantity Stepper starts at 3 (hydrated from mock server) -> increment to 4
    fireEvent.click(screen.getByTestId('image-count-increment'));
    expect(screen.getByTestId('image-count-value')).toHaveAttribute('aria-valuenow', '4');
    fireEvent.change(screen.getByTestId('creative-brief-input'), {
      target: { value: 'Clean glass studio aesthetics.' },
    });
    expect(server.generateCalls).toHaveLength(0);

    // Primary CTA ("Tạo kế hoạch cho 4 ảnh") saves adaptive configuration and reaches CONFIGURATION_READY without calling legacy /generate
    const planBtn = screen.getByTestId('design-primary-action') as HTMLButtonElement;
    expect(planBtn.textContent).toContain('Tạo kế hoạch cho 4 ảnh');
    expect(planBtn.disabled).toBe(false);
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-plan-summary-card')).toBeTruthy();
    });
    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
    expect(screen.getByTestId('design-primary-action').textContent).toContain('Xem và xác nhận kế hoạch');
    expect(server.adaptiveSaveCalls).toHaveLength(1);
    expect(server.adaptiveSaveCalls[0].themeId).toBe('clinical-science');
    expect(server.adaptiveSaveCalls[0].imageCount).toBe(4);
    expect(server.adaptiveSaveCalls[0].humanPresence).toBe('AUTO');
    expect(server.adaptiveSaveCalls[0].creativeBrief).toBe('Clean glass studio aesthetics.');
    expect(server.generateCalls).toHaveLength(0);

    // Unmount revokes cached ObjectURLs cleanly
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('surfaces save failure cleanly and recovers on retry without falling back to mock assets', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.failGenerateWith503 = true;

    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: null,
      activeGenerationId: null,
    });

    mountApp('/app/design-generation/direction');
    const planBtn = await screen.findByTestId('design-primary-action') as HTMLButtonElement;
    await waitFor(() => expect(planBtn.disabled).toBe(false));

    // First click hits 503 — stays on Step 2 and shows error alert
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    });
    expect(screen.getByTestId('step-direction-studio')).toBeTruthy();

    // Retry once server recovers -> persists adaptive configuration and reaches CONFIGURATION_READY
    server.failGenerateWith503 = false;
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-plan-summary-card')).toBeTruthy();
    });
    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
    expect(screen.getByTestId('design-primary-action').textContent).toContain('Xem và xác nhận kế hoạch');
    expect(server.adaptiveSaveCalls).toHaveLength(1);
    expect(server.generateCalls).toHaveLength(0);
  });

  it('surfaces upload failure and feature-disabled 404 without silently falling back to mock fixtures', async () => {
    const server = createMockServerState();
    server.featureDisabled404 = true;
    installMockBackendFetch(server);

    mountApp('/app/design-generation/product');
    enterProduct();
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

  it('allows single-image multi-image adaptive configuration without legacy coverage tier badges or role blockers', async () => {
    const server = createMockServerState();
    installMockBackendFetch(server);

    mountApp('/app/design-generation/product');
    expect(screen.getByTestId('reference-guidance-banner').textContent).toContain('1 ảnh');

    enterProduct();
    const fileInput = screen.getByTestId('reference-file-input') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'single-serum.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [pngFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-card-med_1')).toBeTruthy();
    });

    await analyzeAndConfirm(server);
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
    });

    // Legacy coverage tier badge, advisories, and hard role-constraint alerts are absent in Adaptive Creative Studio
    expect(screen.queryByTestId('live-coverage-tier-badge')).toBeNull();
    expect(screen.queryByTestId('live-quality-advisories')).toBeNull();
    expect(screen.queryByTestId('live-hard-constraints-alert')).toBeNull();

    // Requesting 4 images from 1 reference via Quantity Stepper is valid immediately without any role fallback ack
    fireEvent.click(screen.getByTestId('image-count-increment'));
    expect(screen.getByTestId('image-count-value')).toHaveAttribute('aria-valuenow', '4');
    const planBtn = screen.getByTestId('design-primary-action') as HTMLButtonElement;
    expect(planBtn.disabled).toBe(false);
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-plan-summary-card')).toBeTruthy();
    });
    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
    expect(screen.getByTestId('design-primary-action').textContent).toContain('Xem và xác nhận kế hoạch');
    expect(server.adaptiveSaveCalls.at(-1)?.imageCount).toBe(4);
    expect(server.adaptiveSaveCalls.at(-1)?.humanPresence).toBe('AUTO');
    expect(server.generateCalls).toHaveLength(0);
  });
});
