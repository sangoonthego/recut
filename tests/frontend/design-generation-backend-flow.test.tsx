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
  adaptivePlanCalls: number;
  adaptiveConfirmCalls: number;
  adaptiveGenerateCalls: Array<{ idempotencyKey: string | null; body: Record<string, unknown> }>;
  adaptiveExecutionEnabled?: boolean;
  failAdaptivePlanWith503?: boolean;
  failAdaptiveConfirmWith503?: boolean;
  failAdaptiveGenerateWith503?: boolean;
  planGatePromise?: Promise<void> | null;
  adaptiveConfirmCallsBodies?: Array<Record<string, unknown>>;
  contentGenerateCalls: number;
  failContentGenerateStatus?: number | null;
  contentJobOutcome?: 'FAILED_INVALID' | 'FAILED_GROUNDING' | 'SUCCEEDED';
  contentVersions: Array<{
    id: string;
    version: number;
    source: 'MODEL' | 'USER';
    rewriteIntent: string | null;
    fields: { headline: string; caption: string; cta: string; hashtags: string[] };
    createdAt: string;
  }>;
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
    adaptivePlanCalls: 0,
    adaptiveConfirmCalls: 0,
    adaptiveGenerateCalls: [],
    adaptiveExecutionEnabled: false,
    failAdaptivePlanWith503: false,
    failAdaptiveConfirmWith503: false,
    failAdaptiveGenerateWith503: false,
    contentGenerateCalls: 0,
    failContentGenerateStatus: null,
    contentJobOutcome: 'SUCCEEDED',
    contentVersions: [],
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

  const hasGen =
    state.generateCalls.length > 0
    || state.adaptiveGenerateCalls.length > 0
    || state.preexistingGeneration;
  const generation =
    hasGen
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
    activeJobIds:
      (state.generateCalls.length > 0 || state.adaptiveGenerateCalls.length > 0) && state.jobState !== 'SUCCEEDED'
        ? ['job_gen_1']
        : [],
    generation,
  };
}

function buildAdaptiveExecutionPayload(state: MockServerState) {
  const count = state.adaptiveImageCount ?? 3;
  const plan = state.lastAdaptivePlan as {
    planId?: string;
    planRevision?: number;
    planDigest?: string;
    imagePlans?: Array<{ id: string; concept: string; creativeIntent: string; subjectType: string }>;
  } | null;
  const items = Array.from({ length: count }, (_, idx) => {
    const planImg = plan?.imagePlans?.[idx];
    const imagePlanId = planImg?.id ?? `image-0${idx + 1}`;
    const completed = state.jobState === 'SUCCEEDED' || idx < state.readyAssetCount;
    const itemJobState = completed
      ? 'REVIEW_REQUIRED'
      : idx === state.readyAssetCount && state.jobState === 'RUNNING'
        ? 'RUNNING'
        : 'QUEUED';
    return {
      slotId: `slot_${idx + 1}`,
      slotRevision: 1,
      ordinal: idx + 1,
      imagePlanId,
      title: planImg?.concept ?? `Ảnh quảng cáo ${idx + 1}`,
      description: planImg?.creativeIntent ?? `Ý tưởng ${idx + 1}`,
      subjectType: planImg?.subjectType ?? 'PRODUCT_ONLY',
      jobState: itemJobState,
      outputAssetVersionId: completed ? `ver_${idx + 1}` : null,
      selectedVersionId: completed ? `ver_${idx + 1}` : null,
      candidateVersionId: null,
      artifact: completed
        ? {
            id: `art_${idx + 1}`,
            mime: 'image/png',
            sizeBytes: 1200,
            sha256: String(idx + 1).repeat(64).slice(0, 64),
            width: 1024,
            height: 1024,
          }
        : null,
      versions: completed
        ? [
            {
              versionId: `ver_${idx + 1}`,
              version: 1,
              kind: 'ORIGINAL',
              isSelected: true,
              reviewState: 'PENDING',
              sourceVersionId: null,
              refinementIntent: null,
              userReportedIssue: null,
              createdAt: '2026-12-16T00:06:00Z',
              artifact: {
                id: `art_${idx + 1}`,
                mime: 'image/png',
                sizeBytes: 1200,
                sha256: String(idx + 1).repeat(64).slice(0, 64),
                width: 1024,
                height: 1024,
              },
            },
          ]
        : [],
      error: null,
      lastRegenerationError: null,
      canRetry: false,
      canRefine: completed,
      refinementOptions: [],
    };
  });
  const completedCount = items.filter((item) => item.jobState === 'REVIEW_REQUIRED').length;
  return {
    campaignId: 'dc_live_1',
    generationId: 'gen_live_1',
    jobId: 'job_gen_1',
    planId: plan?.planId ?? 'plan_mock_1',
    planRevision: plan?.planRevision ?? 1,
    planDigest: plan?.planDigest ?? 'b'.repeat(64),
    themeId: state.themeId,
    width: 1024,
    height: 1024,
    jobState: state.jobState,
    outcome: state.jobState === 'SUCCEEDED' ? 'COMPLETED' : null,
    simulated: false,
    progress: {
      total: count,
      completed: completedCount,
      failed: 0,
      cancelled: 0,
      pending: Math.max(0, count - completedCount),
    },
    items,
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
      if (state.planGatePromise) {
        const gate = state.planGatePromise;
        state.planGatePromise = null;
        await gate;
      }
      if (state.failAdaptivePlanWith503) {
        return new Response(
          JSON.stringify({ code: 'AI_PLANNER_UNAVAILABLE', message: 'Planner service unavailable.', retryable: true }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        );
      }
      state.adaptivePlanCalls += 1;
      state.revision += 2;
      const count = state.adaptiveImageCount ?? 3;
      const planRev = state.adaptivePlanCalls;
      const digestChar = String(planRev).slice(-1);
      const planDigest = digestChar.repeat(64);
      const planBody = {
        campaignId: 'dc_live_1',
        draftRevision: state.revision,
        status: 'PLAN_REVIEW',
        compatibilityStatus: 'CURRENT',
        staleReasons: [],
        planId: `plan_mock_${planRev}`,
        planRevision: planRev,
        planDigest,
        trustedContextVersion: 'adaptive-planning-context.v1',
        plannerPromptVersion: 'adaptive_campaign_planner_v1',
        compilerVersion: 'design-image-compiler.v3-adaptive',
        configurationSnapshot: {
          configurationVersion: 'adaptive-studio.v1',
          approvedProductProfileId: state.confirmed ? 'prof_1' : null,
          approvedProfileVersion: 1,
          approvedVisualProfileId: 'vp_1',
          referenceMediaDigests: state.uploadedMedia.map((m) => ({ mediaId: m.id, sha256: 'e'.repeat(64) })),
          themeId: state.themeId,
          imageCount: count,
          aspectRatio: '1:1',
          humanPresence: state.adaptiveHumanPresence ?? 'AUTO',
          creativeBrief: state.adaptiveBrief ?? '',
          includeContent: Boolean(state.includeContent),
        },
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
          prompt: `Compiled prompt rev${planRev} #${i + 1} for ${state.themeId}`,
          promptBytes: 420,
          textDigest: String((i + planRev) % 10).repeat(64),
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

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/plan/confirm') {
      if (state.failAdaptiveConfirmWith503) {
        return new Response(
          JSON.stringify({ code: 'CONFIRM_UNAVAILABLE', message: 'Confirm temporarily unavailable.', retryable: true }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        );
      }
      const confirmBody = JSON.parse(String(init?.body ?? '{}'));
      state.adaptiveConfirmCallsBodies = [...(state.adaptiveConfirmCallsBodies ?? []), confirmBody];
      state.adaptiveConfirmCalls += 1;
      state.revision += 1;
      const confirmed = {
        ...(state.lastAdaptivePlan ?? {}),
        draftRevision: state.revision,
        status: 'PLAN_CONFIRMED',
        compatibilityStatus: 'CURRENT',
        confirmedAt: '2026-12-16T00:05:10Z',
        updatedAt: '2026-12-16T00:05:10Z',
      };
      state.lastAdaptivePlan = confirmed;
      return new Response(JSON.stringify(confirmed), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/plan/generate') {
      if (state.failAdaptiveGenerateWith503) {
        return new Response(
          JSON.stringify({ code: 'WORKER_UNAVAILABLE', message: 'GPU worker unreachable.', retryable: true }),
          { status: 503, headers: { 'content-type': 'application/json' } },
        );
      }
      const headers = new Headers(init?.headers);
      const body = JSON.parse(String(init?.body ?? '{}'));
      state.adaptiveGenerateCalls.push({ idempotencyKey: headers.get('Idempotency-Key'), body });
      state.adaptiveExecutionEnabled = true;
      return new Response(
        JSON.stringify({
          campaignId: 'dc_live_1',
          jobId: 'job_gen_1',
          generationId: 'gen_live_1',
          simulated: false,
          statusUrl: '/api/v1/design-jobs/job_gen_1',
        }),
        { status: 202, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path === '/api/v1/design-campaigns/dc_live_1/generations/gen_live_1/execution') {
      if (!state.adaptiveExecutionEnabled) {
        return new Response(
          JSON.stringify({ code: 'NOT_FOUND', message: 'Not an adaptive generation.' }),
          { status: 404, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(buildAdaptiveExecutionPayload(state)), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }

    if (method === 'GET' && path === '/api/v1/design-campaigns/dc_live_1/generations/gen_live_1/content/versions') {
      return new Response(
        JSON.stringify({
          generationId: 'gen_live_1',
          contentStatus: state.contentVersions.length > 0 ? 'READY' : 'DISABLED',
          latestVersion: state.contentVersions.length,
          activeJobId: null,
          versions: state.contentVersions.map((v) => ({
            id: v.id,
            version: v.version,
            source: v.source,
            rewriteIntent: v.rewriteIntent,
            fields: v.fields,
            createdAt: v.createdAt,
            simulated: false,
            model: 'openai/gpt-oss-20b',
          })),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'POST' && path === '/api/v1/design-campaigns/dc_live_1/generations/gen_live_1/content/generate') {
      state.contentGenerateCalls += 1;
      if (state.failContentGenerateStatus) {
        const status = state.failContentGenerateStatus;
        const code = status === 429 ? 'RATE_LIMITED' : 'SERVICE_UNAVAILABLE';
        return new Response(
          JSON.stringify({ code, message: 'Content provider error', retryable: true }),
          { status, headers: { 'content-type': 'application/json' } },
        );
      }
      const nextJobId = `job_copy_${state.contentGenerateCalls}`;
      if (state.contentJobOutcome === 'SUCCEEDED') {
        state.contentVersions.push({
          id: `cv_${state.contentVersions.length + 1}`,
          version: state.contentVersions.length + 1,
          source: 'MODEL',
          rewriteIntent: 'REGENERATE',
          fields: {
            headline: 'IMAGE MD Restoring Power-C Serum — Dưỡng sáng rạng rỡ',
            caption: 'IMAGE MD Restoring Power-C Serum hỗ trợ làm sáng da, tăng cường vẻ rạng rỡ tự nhiên và chăm sóc da chống oxy hóa.',
            cta: 'Khám phá ngay hôm nay.',
            hashtags: ['#IMAGEMD', '#RestoringPowerCSerum', '#Skincare'],
          },
          createdAt: '2026-12-30T19:15:00Z',
        });
      }
      return new Response(
        JSON.stringify({
          campaignId: 'dc_live_1',
          jobId: nextJobId,
          generationId: 'gen_live_1',
          simulated: false,
          statusUrl: `/api/v1/design-jobs/${nextJobId}`,
        }),
        { status: 202, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path.startsWith('/api/v1/design-jobs/job_copy_')) {
      const id = path.split('/').pop()!;
      const failed = state.contentJobOutcome === 'FAILED_INVALID' || state.contentJobOutcome === 'FAILED_GROUNDING';
      return new Response(
        JSON.stringify({
          id,
          updatedAt: '2026-12-30T19:15:01Z',
          attempt: 1,
          operation: 'CONTENT_REGEN',
          campaignId: 'dc_live_1',
          generationId: 'gen_live_1',
          revision: 2,
          state: failed ? 'FAILED_FINAL' : 'SUCCEEDED',
          stage: null,
          simulated: false,
          ...(failed
            ? {
                error: {
                  code: state.contentJobOutcome === 'FAILED_GROUNDING'
                    ? 'DESIGN_FACT_NOT_PERMITTED'
                    : 'DESIGN_CAPABILITY_INVALID_OUTPUT',
                  message: "AI capability 'marketing-content' output failed schema validation.",
                  details: {},
                  requestId: `job_${id}`,
                  retryable: false,
                },
              }
            : { resultVersionId: `cv_${state.contentVersions.length}` }),
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }

    if (method === 'GET' && path === '/api/v1/design-campaigns/dc_live_1/generations/gen_live_1/content') {
      return new Response(
        JSON.stringify({ code: 'NOT_FOUND', message: 'No content yet.' }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      );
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
    // Single canonical analysis CTA lives in sticky footer (no duplicate card header button in pre-analysis backend mode)
    expect(screen.queryByTestId('analyze-product-button')).toBeNull();
    expect(screen.getByTestId('design-primary-action').textContent).toContain('Phân tích sản phẩm');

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

    // Step 2 Preparation Gate: Primary CTA ("Xây dựng kế hoạch sáng tạo") saves config, plans & compiles prompts, STAYS in Step 2, and triggers ZERO GPU submissions!
    const planBtn = screen.getByTestId('design-primary-action') as HTMLButtonElement;
    expect(planBtn.textContent).toContain('Xây dựng kế hoạch sáng tạo');
    expect(planBtn.disabled).toBe(false);
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      expect(screen.getByTestId('plan-review-card-image-04')).toBeTruthy();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 4 ảnh');
    });
    expect(server.adaptiveSaveCalls).toHaveLength(1);
    expect(server.adaptiveSaveCalls[0].themeId).toBe('clinical-science');
    expect(server.adaptiveSaveCalls[0].imageCount).toBe(4);
    expect(server.adaptiveSaveCalls[0].humanPresence).toBe('AUTO');
    expect(server.adaptiveSaveCalls[0].creativeBrief).toBe('Clean glass studio aesthetics.');
    expect(server.adaptivePlanCalls).toBe(1);
    expect(server.adaptiveConfirmCalls).toBe(0);
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    // Every requested image exposes bilingual review (Tiếng Việt default + English (gốc) verbatim) before approval
    fireEvent.click(screen.getByTestId('plan-review-expand-image-01'));
    expect(screen.getByTestId('plan-review-tab-vi-image-01')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('plan-review-bilingual-note-image-01').textContent).toBe(
      'Bản tiếng Việt giúp bạn kiểm tra ý tưởng. Hệ thống sử dụng prompt tiếng Anh gốc để tạo ảnh.',
    );
    fireEvent.click(screen.getByTestId('plan-review-tab-en-image-01'));
    expect(screen.getByTestId('plan-review-prompt-text-image-01').textContent).toBe(
      'Compiled prompt rev1 #1 for clinical-science',
    );

    // Explicit Approval Gate ("Xác nhận và tạo 4 ảnh") confirms exact reviewed planDigest, submits generation, and enters Step 3 monitoring
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 0/4 ảnh');
    });
    expect(screen.queryByTestId('adaptive-generate-button')).toBeNull();
    expect(server.adaptiveConfirmCalls).toBe(1);
    expect(server.adaptiveGenerateCalls).toHaveLength(1);
    expect(server.adaptiveGenerateCalls[0]!.body.expectedPlanDigest).toBe('1'.repeat(64));
    expect(server.generateCalls).toHaveLength(0);

    // Unmount revokes cached ObjectURLs cleanly
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('keeps preparation failure inside Step 2 and recovers on explicit retry without navigating to Step 3 or falling back to mock assets', async () => {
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
    expect(planBtn.textContent).toContain('Xây dựng kế hoạch sáng tạo');

    // First click hits 503 during config persistence — stays inside Step 2 with clear error alert, ZERO GPU submission
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      expect(screen.getByTestId('step2-action-error')).toBeTruthy();
    });
    expect(screen.queryByTestId('adaptive-step3-workspace')).toBeNull();
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    // Retry once server recovers -> prepares plan in Step 2 -> explicit approval submits generation to Step 3
    server.failGenerateWith503 = false;
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('plan-review-card-image-03')).toBeTruthy();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 3 ảnh');
    });
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 0/3 ảnh');
    });
    expect(screen.queryByTestId('adaptive-generate-button')).toBeNull();
    expect(server.adaptiveSaveCalls).toHaveLength(1);
    expect(server.adaptivePlanCalls).toBe(1);
    expect(server.adaptiveConfirmCalls).toBe(1);
    expect(server.adaptiveGenerateCalls).toHaveLength(1);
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

    // Requesting 4 images from 1 reference via Quantity Stepper prepares plan in Step 2 first (0 GPU calls), then approves to enter Step 3
    fireEvent.click(screen.getByTestId('image-count-increment'));
    expect(screen.getByTestId('image-count-value')).toHaveAttribute('aria-valuenow', '4');
    const planBtn = screen.getByTestId('design-primary-action') as HTMLButtonElement;
    expect(planBtn.disabled).toBe(false);
    expect(planBtn.textContent).toContain('Xây dựng kế hoạch sáng tạo');
    fireEvent.click(planBtn);
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      expect(screen.getByTestId('plan-review-card-image-04')).toBeTruthy();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 4 ảnh');
    });
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 0/4 ảnh');
    });
    expect(screen.queryByTestId('adaptive-generate-button')).toBeNull();
    expect(server.adaptiveSaveCalls.at(-1)?.imageCount).toBe(4);
    expect(server.adaptiveSaveCalls.at(-1)?.humanPresence).toBe('AUTO');
    expect(server.adaptiveGenerateCalls).toHaveLength(1);
    expect(server.generateCalls).toHaveLength(0);
  });

  it('RECUT-DG-S2-PLAN-REVIEW-GATE-01: enforces Step 2 plan review gate, invalidates on config edits, blocks duplicate approval submissions, and restores prepared plan after refresh with 0 GPU calls', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.adaptiveImageCount = 3;
    server.adaptivePersisted = true;
    server.readyAssetCount = 1;
    server.jobState = 'RUNNING';
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: null,
      activeGenerationId: null,
    });

    const firstMount = mountApp('/app/design-generation/direction');

    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      expect(screen.getByTestId('step-direction-action-bar')).toBeTruthy();
    });

    // Exactly ONE primary CTA in Step 2 sticky footer, initially "Xây dựng kế hoạch sáng tạo"
    const primaryButtons = screen.getAllByTestId('design-primary-action');
    expect(primaryButtons).toHaveLength(1);
    expect(primaryButtons[0]!.textContent).toContain('Xây dựng kế hoạch sáng tạo');
    const stickyFooter = screen.getByTestId('step-direction-action-bar');
    expect(within(stickyFooter).getByTestId('design-primary-action')).toBe(primaryButtons[0]);

    // 1. Prepare plan -> stays in Step 2, 0 confirm/generate calls, exposes compiled prompt for every image
    fireEvent.click(primaryButtons[0]!);
    await waitFor(() => {
      expect(screen.getByTestId('plan-review-card-image-01')).toBeTruthy();
      expect(screen.getByTestId('plan-review-card-image-02')).toBeTruthy();
      expect(screen.getByTestId('plan-review-card-image-03')).toBeTruthy();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 3 ảnh');
    });
    expect(server.adaptivePlanCalls).toBe(1);
    expect(server.adaptiveConfirmCalls).toBe(0);
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    // 2. Refresh (unmount + clear React Query cache while preserving persisted session IDs) restores prepared plan in Step 2 with ZERO redundant compilation and ZERO GPU submission
    firstMount.unmount();
    firstMount.client.clear();
    mountApp('/app/design-generation/direction');
    await waitFor(() => {
      expect(screen.getByTestId('plan-review-card-image-03')).toBeTruthy();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 3 ảnh');
    });
    expect(server.adaptivePlanCalls).toBe(1);
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    // 3. Changing creative configuration (theme / count) invalidates previous plan & blocks generation until re-prepared
    fireEvent.click(screen.getByTestId('theme-option-sculptural-luxury'));
    await waitFor(() => {
      expect(screen.getByTestId('plan-stale-invalidation-alert')).toBeTruthy();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xây dựng kế hoạch sáng tạo');
    });

    // Re-prepare for updated config
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.queryByTestId('plan-stale-invalidation-alert')).toBeNull();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 3 ảnh');
    });
    expect(server.adaptivePlanCalls).toBe(2);
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    // Verify reviewed prompt reflects rev2 sculptural-luxury in English (gốc) before approval
    fireEvent.click(screen.getByTestId('plan-review-expand-image-01'));
    fireEvent.click(screen.getByTestId('plan-review-tab-en-image-01'));
    expect(screen.getByTestId('plan-review-prompt-text-image-01').textContent).toBe(
      'Compiled prompt rev2 #1 for sculptural-luxury',
    );

    // 4. Rapid clicks on "Xác nhận và tạo 3 ảnh" submit EXACTLY ONE generation with exact reviewed planDigest ('2'.repeat(64))
    const approveBtn = screen.getByTestId('design-primary-action');
    fireEvent.click(approveBtn);
    fireEvent.click(approveBtn);
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 1/3 ảnh');
    });
    expect(screen.queryByTestId('adaptive-generate-button')).toBeNull();
    expect(server.adaptiveConfirmCalls).toBe(1);
    expect(server.adaptiveGenerateCalls).toHaveLength(1);
    expect(server.adaptiveGenerateCalls[0]!.body.planId).toBe('plan_mock_2');
    expect(server.adaptiveGenerateCalls[0]!.body.expectedPlanRevision).toBe(2);
    expect(server.adaptiveGenerateCalls[0]!.body.expectedPlanDigest).toBe('2'.repeat(64));
  });

  it('RECUT-DG-S2-PLAN-REVIEW-GATE-01: discards stale delayed preparation response if user changes config while POST /plan is in flight', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.adaptiveImageCount = 3;
    server.adaptivePersisted = true;

    let releaseSlowPlan!: () => void;
    server.planGatePromise = new Promise<void>((resolve) => {
      releaseSlowPlan = resolve;
    });
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: null,
      activeGenerationId: null,
    });

    mountApp('/app/design-generation/direction');
    const prepBtn = await screen.findByTestId('design-primary-action') as HTMLButtonElement;
    await waitFor(() => expect(prepBtn.disabled).toBe(false));

    // Start preparing plan for botanical-editorial / 3 images
    fireEvent.click(prepBtn);
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-planning-loading')).toBeTruthy();
    });

    // While POST /plan is still in flight, user changes creative theme to optical-art
    fireEvent.click(screen.getByTestId('theme-option-optical-art'));

    // Release delayed stale response from botanical-editorial
    releaseSlowPlan();

    // Delayed response must NOT unlock "Xác nhận và tạo 3 ảnh" for the newer optical-art config
    await waitFor(() => {
      expect(screen.queryByTestId('adaptive-planning-loading')).toBeNull();
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xây dựng kế hoạch sáng tạo');
    });
    expect(server.adaptiveGenerateCalls).toHaveLength(0);
  });

  it('RECUT-DG-S2-PLAN-REVIEW-GATE-01: keeps approval/submission failure in Step 2 and retries ONLY POST /plan/generate after confirm succeeded', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.adaptiveImageCount = 3;
    server.adaptivePersisted = false;
    server.failAdaptiveGenerateWith503 = true;
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: null,
      activeGenerationId: null,
    });

    mountApp('/app/design-generation/direction');
    const ctaBtn = await screen.findByTestId('design-primary-action') as HTMLButtonElement;
    await waitFor(() => expect(ctaBtn.disabled).toBe(false));

    // Step 2: Prepare plan first
    fireEvent.click(ctaBtn);
    await waitFor(() => {
      expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 3 ảnh');
    });
    expect(server.adaptiveSaveCalls).toHaveLength(1);
    expect(server.adaptivePlanCalls).toBe(1);
    expect(server.adaptiveConfirmCalls).toBe(0);

    // Step 2: Approve -> confirm succeeds, then POST /plan/generate fails 503 -> stays in Step 2 with clear error
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      expect(screen.getByTestId('step2-action-error')).toHaveTextContent(
        'Không thể gửi yêu cầu tạo bộ ảnh quảng cáo.',
      );
    });
    expect(screen.queryByTestId('adaptive-step3-workspace')).toBeNull();
    expect(server.adaptiveConfirmCalls).toBe(1);
    expect(server.adaptiveGenerateCalls).toHaveLength(0);

    // Retry skips already-confirmed plan and submits ONLY POST /plan/generate -> navigates to Step 3
    server.failAdaptiveGenerateWith503 = false;
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 0/3 ảnh');
    });
    expect(screen.queryByTestId('adaptive-generate-button')).toBeNull();
    expect(server.adaptiveSaveCalls).toHaveLength(1);
    expect(server.adaptivePlanCalls).toBe(1);
    expect(server.adaptiveConfirmCalls).toBe(1);
    expect(server.adaptiveGenerateCalls).toHaveLength(1);
  });

  it('RECUT-DG-S2-PLAN-REVIEW-GATE-01: prevents unapproved direct navigation to Step 3 and redirects back to Step 2', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.adaptivePersisted = true;
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: null,
      activeGenerationId: null,
    });

    mountApp('/app/design-generation/campaign');

    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
    });
    expect(screen.queryByTestId('adaptive-step3-workspace')).toBeNull();
    expect(server.adaptiveGenerateCalls).toHaveLength(0);
  });

  it('RECUT-DG-S2-S3-ONE-CLICK: restores existing completed adaptive campaign on Step 3 reload/navigation without auto-regenerating', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.adaptiveImageCount = 3;
    server.adaptivePersisted = true;
    server.adaptiveExecutionEnabled = true;
    server.preexistingGeneration = true;
    server.jobState = 'SUCCEEDED';
    server.readyAssetCount = 3;
    server.lastAdaptivePlan = {
      campaignId: 'dc_live_1',
      draftRevision: 4,
      status: 'PLAN_CONFIRMED',
      compatibilityStatus: 'CURRENT',
      staleReasons: [],
      planId: 'plan_mock_1',
      planRevision: 1,
      planDigest: 'b'.repeat(64),
      trustedContextVersion: 'adaptive-planning-context.v1',
      plannerPromptVersion: 'adaptive_campaign_planner_v1',
      compilerVersion: 'design-image-compiler.v3-adaptive',
      configurationSnapshot: { themeId: 'botanical-editorial' },
      artDirection: null,
      imagePlans: [1, 2, 3].map((n) => ({
        id: `image-0${n}`,
        concept: `Concept ${n}`,
        creativeIntent: `Intent ${n}`,
        subjectType: 'PRODUCT_ONLY',
        scene: `Scene ${n}`,
        productPlacement: 'Center',
        camera: 'Front',
        composition: 'Clean',
        lighting: 'Studio',
        referenceIntent: 'Front',
      })),
      compiledPrompts: [1, 2, 3].map((n) => ({
        imageId: `image-0${n}`,
        prompt: `Prompt ${n}`,
        promptBytes: 40,
        referenceBindings: [],
      })),
      referenceRankings: [],
      validationTrace: { valid: true },
      telemetry: null,
      errorCode: null,
      errorMessage: null,
      createdAt: '2026-12-16T00:05:00Z',
      updatedAt: '2026-12-16T00:05:10Z',
      confirmedAt: '2026-12-16T00:05:10Z',
      historyCount: 0,
    };
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: 'job_gen_1',
      activeGenerationId: 'gen_live_1',
    });

    mountApp('/app/design-generation/campaign?projectId=proj_live_1&generationId=gen_live_1');

    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 3/3 ảnh');
    });

    // Zero automatic resubmission on mount/reload, and no redundant generation button
    expect(server.adaptiveSaveCalls).toHaveLength(0);
    expect(server.adaptivePlanCalls).toBe(0);
    expect(server.adaptiveConfirmCalls).toBe(0);
    expect(server.adaptiveGenerateCalls).toHaveLength(0);
    expect(server.generateCalls).toHaveLength(0);
    expect(screen.queryByTestId('adaptive-generate-button')).toBeNull();
  });

  it('RECUT-DG-MARKETING-CONTENT-CRASH-01: isolates Marketing Content failures inside Step 3 panel without unmounting workspace, blocks duplicate clicks, preserves images, and recovers on explicit Thử lại', async () => {
    const server = createMockServerState();
    server.uploadedMedia = [{ id: 'med_1', filename: 'bottle.png' }];
    server.confirmed = true;
    server.primaryMediaId = 'med_1';
    server.adaptiveImageCount = 3;
    server.adaptivePersisted = true;
    server.adaptiveExecutionEnabled = true;
    server.preexistingGeneration = true;
    server.jobState = 'SUCCEEDED';
    server.readyAssetCount = 3;
    server.failContentGenerateStatus = 503;
    installMockBackendFetch(server);

    writePersistedLiveDesignIds({
      projectId: 'proj_live_1',
      campaignId: 'dc_live_1',
      activeJobId: 'job_gen_1',
      activeGenerationId: 'gen_live_1',
    });

    mountApp('/app/design-generation/campaign?projectId=proj_live_1&generationId=gen_live_1');

    await waitFor(() => {
      expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
      expect(screen.getByTestId('adaptive-generate-content-button')).toBeTruthy();
    });

    // 1. Rapid double-click during 503 failure fires ONLY 1 request and isolates error inside Marketing Content panel
    const genCopyBtn = screen.getByTestId('adaptive-generate-content-button');
    fireEvent.click(genCopyBtn);
    fireEvent.click(genCopyBtn);
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-content-error')).toBeTruthy();
      expect(screen.getByTestId('adaptive-content-retry-button')).toBeTruthy();
    });
    expect(server.contentGenerateCalls).toBe(1);
    // Campaign workspace & generated images remain intact; no global workspace crash
    expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
    expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 3/3 ảnh');
    expect(screen.queryByTestId('adaptive-step3-error')).toBeNull();
    expect(screen.queryByText('Máy chủ tạm thời chưa sẵn sàng.')).toBeNull();

    // 2. Async CONTENT_REGEN job failure (DESIGN_CAPABILITY_INVALID_OUTPUT) surfaces localized Vietnamese error locally
    server.failContentGenerateStatus = null;
    server.contentJobOutcome = 'FAILED_INVALID';
    fireEvent.click(screen.getByTestId('adaptive-content-retry-button'));
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-content-error').textContent).toContain('chưa đúng định dạng');
    });
    expect(screen.getByTestId('adaptive-step3-workspace')).toBeTruthy();
    expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 3/3 ảnh');

    // 3. Explicit retry succeeds without triggering image regeneration
    server.contentJobOutcome = 'SUCCEEDED';
    fireEvent.click(screen.getByTestId('adaptive-content-retry-button'));
    await waitFor(() => {
      expect(screen.getByTestId('adaptive-content-status-badge').textContent).toContain('Sẵn sàng · v1');
    });
    expect(screen.queryByTestId('adaptive-content-error')).toBeNull();
    expect(server.adaptiveGenerateCalls).toHaveLength(0);
    expect(server.generateCalls).toHaveLength(0);
  });
});
