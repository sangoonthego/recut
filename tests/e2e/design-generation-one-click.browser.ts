import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type {
  DesignAdaptiveCampaignPlanDto,
  DesignAdaptiveConfigurationDto,
  DesignAdaptiveGenerationExecutionDto,
  DesignCampaignDto,
  DesignJobDto,
} from '../../src/api/design-generation';

const sampleImageBytes = readFileSync(
  new URL('../../public/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png', import.meta.url),
);
const sampleSha256 = createHash('sha256').update(sampleImageBytes).digest('hex');
const NOW = '2026-12-30T12:00:00Z';

interface MockOneClickBackend {
  saveCalls: Array<Record<string, unknown>>;
  planCalls: number;
  confirmCalls: number;
  generateCalls: Array<Record<string, unknown>>;
  failGenerateOnce: boolean;
  settleExecution: boolean;
  planDelayMs: number;
}

async function installOneClickRoutes(
  page: import('@playwright/test').Page,
  options: { failGenerateOnce?: boolean; planDelayMs?: number } = {},
) {
  const state: MockOneClickBackend = {
    saveCalls: [],
    planCalls: 0,
    confirmCalls: 0,
    generateCalls: [],
    failGenerateOnce: Boolean(options.failGenerateOnce),
    settleExecution: false,
    planDelayMs: options.planDelayMs ?? 0,
  };

  let revision = 3;
  let themeId: DesignAdaptiveConfigurationDto['themeId'] = 'botanical-editorial';
  let imageCount = 3;
  let creativeBrief = '';
  let includeContent = false;
  let persistedConfig = false;
  let currentPlan: DesignAdaptiveCampaignPlanDto | null = null;
  let executionStarted = false;
  let executionPollCount = 0;

  const media = {
    id: 'ref_1',
    role: 'hero',
    productId: 'prod_1',
    projectId: 'project',
    mediaType: 'image/png',
    width: 1024,
    height: 1024,
    sizeBytes: sampleImageBytes.length,
    originalFilename: 'image-md-serum.png',
    sha256: sampleSha256,
    createdAt: NOW,
  } as const;

  const profile = {
    id: 'prof_1',
    version: 1,
    visualProfileId: 'vp_1',
    confirmedAt: NOW,
  };

  const buildCampaign = (): DesignCampaignDto => ({
    draft: {
      id: 'campaign',
      projectId: 'project',
      productId: 'prod_1',
      referenceIds: ['ref_1'],
      primaryMediaId: 'ref_1',
      title: 'IMAGE MD Restoring Power-C Serum',
      revision,
      state: 'READY',
      profile,
      settings: {
        themeId,
        requestedRoles: ['hero'],
        includeContent,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
    },
    generation: executionStarted
      ? {
          id: 'gen_one_click_1',
          jobId: 'job_one_click_1',
          revision,
          title: 'IMAGE MD Restoring Power-C Serum',
          settings: {
            themeId,
            requestedRoles: ['hero'],
            includeContent,
            locale: 'vi-VN',
            platform: 'instagram',
            objective: 'awareness',
          },
          content: null,
          contentStatus: 'DISABLED',
          assets: [],
          outcome: state.settleExecution ? 'COMPLETED' : null,
        }
      : null,
    references: [media],
    analysis: null,
    analysisJobId: null,
    activeJobIds: executionStarted && !state.settleExecution ? ['job_one_click_1'] : [],
    eligibility: {
      digest: sampleSha256,
      assignments: [{ requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' }],
    },
  });

  const buildExecution = (): DesignAdaptiveGenerationExecutionDto => {
    executionPollCount += 1;
    const completedCount = state.settleExecution
      ? imageCount
      : Math.min(imageCount, executionPollCount >= 2 ? imageCount : 1);
    const allDone = completedCount >= imageCount;
    if (allDone) {
      state.settleExecution = true;
    }

    const items: DesignAdaptiveGenerationExecutionDto['items'] = Array.from({ length: imageCount }, (_, idx) => {
      const done = idx < completedCount;
      const isRunningItem = !done && idx === completedCount;
      const artId = `art_img_${idx + 1}`;
      const verId = `ver_img_${idx + 1}`;
      const artifact = {
        id: artId,
        mime: 'image/png' as const,
        sizeBytes: sampleImageBytes.length,
        sha256: sampleSha256,
        width: 1024,
        height: 1024,
      };
      return {
        imagePlanId: `image-0${idx + 1}`,
        slotId: `slot_${idx + 1}`,
        slotRevision: 1,
        ordinal: idx + 1,
        subjectType: 'PRODUCT_ONLY',
        concept: `Studio concept ${idx + 1}`,
        title: `Ảnh quảng cáo ${idx + 1} — IMAGE MD Power-C`,
        description: `Bố cục ánh sáng tinh khiết làm nổi bật tinh chất dưỡng sáng.`,
        compiledPromptHash: sampleSha256,
        compiledPromptBytes: 420,
        referenceBindings: [],
        jobState: done ? 'REVIEW_REQUIRED' : isRunningItem ? 'RUNNING' : 'QUEUED',
        attemptCount: 1,
        latestAttemptId: `att_${idx + 1}`,
        workerRemoteId: `rem_${idx + 1}`,
        activeRetryJobId: null,
        outputAssetVersionId: done ? verId : null,
        selectedVersionId: done ? verId : null,
        candidateVersionId: null,
        reviewState: done ? 'PENDING' : null,
        artifact: done ? artifact : null,
        versions: done
          ? [
              {
                versionId: verId,
                version: 1,
                kind: 'ORIGINAL',
                refinementIntent: null,
                interventionMode: null,
                compilerVersion: 'design-image-compiler.v3-adaptive',
                promptHash: sampleSha256,
                originalPromptHash: sampleSha256,
                seed: 1001 + idx,
                originalSeed: 1001 + idx,
                sourceVersionId: null,
                userReportedIssue: null,
                reviewState: 'PENDING',
                isSelected: true,
                isCandidate: false,
                createdAt: NOW,
                artifact,
              },
            ]
          : [],
        error: null,
        lastRegenerationError: null,
        canRetry: false,
        canRefine: done,
        refinementOptions: [],
      };
    });

    return {
      schemaVersion: 'adaptive-execution-view.v1',
      campaignId: 'campaign',
      generationId: 'gen_one_click_1',
      jobId: 'job_one_click_1',
      planId: currentPlan?.planId ?? 'plan_1',
      planRevision: currentPlan?.planRevision ?? 1,
      planDigest: currentPlan?.planDigest ?? sampleSha256,
      productProfileVersionId: 'prof_1',
      compilerVersion: 'design-image-compiler.v3-adaptive',
      themeId,
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      workerProfileId: 'flux_lora_v3_profile',
      jobState: allDone ? 'SUCCEEDED' : 'RUNNING',
      outcome: allDone ? 'COMPLETED' : null,
      admittedAt: NOW,
      simulated: false,
      progress: {
        total: imageCount,
        completed: completedCount,
        failed: 0,
        cancelled: 0,
        pending: Math.max(0, imageCount - completedCount),
      },
      items,
    };
  };

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!path.startsWith('/api/')) return route.continue();

    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status });

    if (path === '/api/v1/me') {
      return json({
        id: 'tester',
        role: 'marketer',
        status: 'active',
        email: 'tester@example.invalid',
        fullName: 'Demo',
      });
    }
    if (path === '/api/v1/projects/project/product') {
      return json({
        id: 'prod_1',
        projectId: 'project',
        name: 'IMAGE MD Restoring Power-C Serum',
        brand: 'IMAGE MD',
        category: 'Skincare',
        description: 'Vitamin C facial serum 30 mL.',
        createdAt: NOW,
        updatedAt: NOW,
      });
    }
    if (path === '/api/v1/product-profiles/prof_1') {
      return json({
        id: 'prof_1',
        projectId: 'project',
        productId: 'prod_1',
        version: 1,
        status: 'approved',
        confirmedAt: NOW,
        createdAt: NOW,
        facts: {
          name: 'IMAGE MD Restoring Power-C Serum',
          brand: 'IMAGE MD',
          category: 'Skincare',
          summary: 'Vitamin C facial serum 30 mL.',
          benefits: ['Brightening', 'Radiance enhancement', 'Antioxidant care'],
          ingredients: [],
          claims: [],
          usps: [],
          useCases: [],
          evidence: [],
        },
        provenance: {
          provider: 'mock',
          modelVersion: 'v1',
          promptVersion: 'v1',
          configurationVersion: 'v1',
          inputDigest: sampleSha256,
          simulated: false,
          createdAt: NOW,
        },
      });
    }
    if (path === '/api/v1/projects/project/design-campaign') {
      return json(buildCampaign());
    }
    if (
      path.startsWith('/api/v1/product-media/')
      || (path.startsWith('/api/v1/design-artifacts/') && path.endsWith('/content'))
    ) {
      return route.fulfill({ contentType: 'image/png', body: sampleImageBytes });
    }
    if (path === '/api/v1/design-campaigns/campaign/profiles/vp_1/intelligence') {
      return json({ code: 'NOT_FOUND', message: 'No visual intel in test.' }, 404);
    }
    if (path === '/api/v1/design-campaigns/campaign/adaptive-configuration') {
      if (req.method() === 'PUT') {
        const body = req.postDataJSON() as Record<string, unknown>;
        state.saveCalls.push(body);
        revision += 1;
        themeId = (body.themeId as DesignAdaptiveConfigurationDto['themeId']) ?? themeId;
        imageCount = Number(body.imageCount ?? imageCount);
        creativeBrief = String(body.creativeBrief ?? '').trim();
        includeContent = Boolean(body.includeContent);
        persistedConfig = true;
      }
      const cfg: DesignAdaptiveConfigurationDto = {
        campaignId: 'campaign',
        draftRevision: revision,
        state: persistedConfig ? 'CONFIGURATION_READY' : 'CONFIGURING',
        configurationVersion: 'adaptive-studio.v1',
        themeId,
        imageCount,
        aspectRatio: '1:1',
        supportedAspectRatios: ['1:1'],
        pendingAspectRatios: ['4:5', '9:16'],
        humanPresence: 'AUTO',
        creativeBrief,
        includeContent,
        approvedProductProfileId: 'prof_1',
        profileBindingStatus: 'CURRENT',
        planningStatus: 'PENDING_S2_P02_PLANNER',
        persisted: persistedConfig,
        configuredAt: persistedConfig ? NOW : null,
      };
      return json(cfg);
    }
    if (path === '/api/v1/design-campaigns/campaign/plan') {
      if (req.method() === 'POST') {
        if (state.planDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, state.planDelayMs));
        }
        state.planCalls += 1;
        revision += 1;
        currentPlan = {
          campaignId: 'campaign',
          draftRevision: revision,
          status: 'PLAN_REVIEW',
          compatibilityStatus: 'CURRENT',
          staleReasons: [],
          planId: 'plan_1',
          planRevision: 1,
          planDigest: sampleSha256,
          trustedContextVersion: 'adaptive-planning-context.v1',
          plannerPromptVersion: 'adaptive_campaign_planner_v1',
          compilerVersion: 'design-image-compiler.v3-adaptive',
          configurationSnapshot: { themeId, imageCount },
          artDirection: {
            concept: 'Clinical Radiance Campaign',
            narrative: 'Focused skincare visual direction.',
            visualStrategy: 'Studio daylight glass aesthetics.',
            paletteInterpretation: 'Crisp clinical white and cobalt accents.',
            atmosphere: 'Clean and luminous',
            productStrategy: 'Preserve bottle fidelity.',
          },
          imagePlans: Array.from({ length: imageCount }, (_, idx) => ({
            id: `image-0${idx + 1}`,
            concept: `Ảnh quảng cáo ${idx + 1} — IMAGE MD Power-C`,
            creativeIntent: 'Làm nổi bật tinh chất dưỡng sáng.',
            subjectType: 'PRODUCT_ONLY',
            scene: `Studio scene ${idx + 1}`,
            productPlacement: 'Center hero',
            camera: 'Front three-quarter',
            composition: 'Clean symmetry',
            lighting: 'Crisp daylight',
            referenceIntent: 'Front label',
          })),
          compiledPrompts: Array.from({ length: imageCount }, (_, idx) => ({
            imageId: `image-0${idx + 1}`,
            prompt: `Compiled prompt ${idx + 1}`,
            promptBytes: 420,
            referenceBindings: [{ slot: 1, mediaId: 'ref_1', sha256: sampleSha256, role: 'FRONT' }],
          })),
          referenceRankings: [],
          validationTrace: { valid: true },
          telemetry: null,
          errorCode: null,
          errorMessage: null,
          createdAt: NOW,
          updatedAt: NOW,
          confirmedAt: null,
          historyCount: 0,
        };
        return json(currentPlan);
      }
      if (currentPlan) return json(currentPlan);
      return json({
        campaignId: 'campaign',
        draftRevision: revision,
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
      });
    }
    if (path === '/api/v1/design-campaigns/campaign/plan/confirm') {
      state.confirmCalls += 1;
      revision += 1;
      currentPlan = {
        ...currentPlan!,
        draftRevision: revision,
        status: 'PLAN_CONFIRMED',
        compatibilityStatus: 'CURRENT',
        confirmedAt: NOW,
        updatedAt: NOW,
      };
      return json(currentPlan);
    }
    if (path === '/api/v1/design-campaigns/campaign/plan/generate') {
      if (state.failGenerateOnce) {
        state.failGenerateOnce = false;
        return json(
          { code: 'WORKER_UNAVAILABLE', message: 'GPU worker temporarily unreachable.', retryable: true },
          503,
        );
      }
      state.generateCalls.push(req.postDataJSON() as Record<string, unknown>);
      executionStarted = true;
      return json(
        {
          campaignId: 'campaign',
          jobId: 'job_one_click_1',
          generationId: 'gen_one_click_1',
          simulated: false,
          statusUrl: '/api/v1/design-jobs/job_one_click_1',
        },
        202,
      );
    }
    if (path === '/api/v1/design-jobs/job_one_click_1') {
      const job: DesignJobDto = {
        id: 'job_one_click_1',
        campaignId: 'campaign',
        generationId: 'gen_one_click_1',
        operation: 'CAMPAIGN',
        state: state.settleExecution ? 'SUCCEEDED' : 'RUNNING',
        stage: state.settleExecution ? null : 'GENERATING',
        attempt: 1,
        revision: executionPollCount + 1,
        simulated: false,
        updatedAt: NOW,
        contentStatus: 'DISABLED',
        progress: {
          total: imageCount,
          ready: 0,
          reviewRequired: state.settleExecution ? imageCount : 1,
          pending: state.settleExecution ? 0 : Math.max(0, imageCount - 1),
          failed: 0,
          cancelled: 0,
        },
        assets: Array.from({ length: imageCount }, (_, i) => ({
          id: `work_${i + 1}`,
          slotId: `slot_${i + 1}`,
          attempt: 1,
          state: state.settleExecution || i === 0 ? 'REVIEW_REQUIRED' : 'QUEUED',
        })),
      };
      return json(job);
    }
    if (path === '/api/v1/design-campaigns/campaign/generations/gen_one_click_1/execution') {
      if (!executionStarted) return json({ code: 'NOT_FOUND', message: 'No execution yet.' }, 404);
      return json(buildExecution());
    }
    if (path === '/api/v1/design-campaigns/campaign/generations/gen_one_click_1/content/versions') {
      return json({
        campaignId: 'campaign',
        generationId: 'gen_one_click_1',
        contentStatus: 'DISABLED',
        activeJobId: null,
        latestVersion: 0,
        selectedVersionId: null,
        versions: [],
      });
    }

    errors.push(`Unhandled route: ${req.method()} ${path}`);
    return route.abort();
  });

  return { state, errors };
}

test('RECUT-DG-S2-S3-ONE-CLICK: single Step 2 click runs save -> plan -> confirm -> generate, monitors Step 3 without second CTA, and restores on reload', async ({ page }, info) => {
  const { state, errors } = await installOneClickRoutes(page, { planDelayMs: 250 });

  await page.goto('/app/design-generation/direction?projectId=project');
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();

  // Exactly ONE primary CTA in Step 2 sticky footer
  const ctaButtons = page.getByTestId('design-primary-action');
  await expect(ctaButtons).toHaveCount(1);
  await expect(ctaButtons).toHaveText(/Tạo 3 ảnh/);
  await expect(page.getByTestId('create-campaign-plan-button')).toHaveCount(0);

  // Edit latest creative configuration before clicking once
  await page.getByTestId('theme-option-clinical-science').click();
  await page.getByTestId('creative-brief-input').fill('Clean glass studio daylight.');

  // Single user click starts the complete pipeline and transitions directly to Step 3
  await ctaButtons.click();

  await expect(page.getByTestId('adaptive-step3-workspace')).toBeVisible();
  await expect(page.getByTestId('adaptive-step3-preparing-banner')).toBeVisible();
  await expect(page.getByTestId('adaptive-generate-button')).toHaveCount(0);

  // Real execution progress renders and settles to 3/3 completed images without any second confirmation button
  await expect(page.getByTestId('adaptive-execution-progress')).toContainText('Đã hoàn thành 3/3 ảnh', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('adaptive-generate-button')).toHaveCount(0);
  await expect(page.getByTestId('adaptive-output-image-image-01')).toBeVisible();
  await expect(page.getByTestId('adaptive-output-image-image-02')).toBeVisible();
  await expect(page.getByTestId('adaptive-output-image-image-03')).toBeVisible();

  // Verify exact single-shot submission counts and latest config persistence
  expect(state.saveCalls).toHaveLength(1);
  expect(state.saveCalls[0].themeId).toBe('clinical-science');
  expect(state.saveCalls[0].imageCount).toBe(3);
  expect(state.saveCalls[0].creativeBrief).toBe('Clean glass studio daylight.');
  expect(state.planCalls).toBe(1);
  expect(state.confirmCalls).toBe(1);
  expect(state.generateCalls).toHaveLength(1);

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath('step3-one-click-completed.png'), animations: 'disabled' });

  // Browser reload restores existing completed campaign WITHOUT resubmitting generation
  await page.reload();
  await expect(page.getByTestId('adaptive-step3-workspace')).toBeVisible();
  await expect(page.getByTestId('adaptive-execution-progress')).toContainText('Đã hoàn thành 3/3 ảnh');
  await expect(page.getByTestId('adaptive-generate-button')).toHaveCount(0);
  expect(state.saveCalls).toHaveLength(1);
  expect(state.planCalls).toBe(1);
  expect(state.confirmCalls).toBe(1);
  expect(state.generateCalls).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('RECUT-DG-S2-S3-ONE-CLICK: submission failure displays truthful error and explicit Thử lại retries ONLY POST /plan/generate', async ({ page }) => {
  const { state, errors } = await installOneClickRoutes(page, { failGenerateOnce: true });

  await page.goto('/app/design-generation/direction?projectId=project');
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await page.getByTestId('design-primary-action').click();

  // Step 3 surfaces accurate error and explicit retry, NEVER claims generation started
  await expect(page.getByTestId('adaptive-step3-error')).toContainText('Không thể bắt đầu tạo bộ ảnh quảng cáo.');
  await expect(page.getByTestId('adaptive-execution-status-bar')).toHaveCount(0);
  await expect(page.getByTestId('adaptive-generate-button')).toHaveCount(0);
  expect(state.saveCalls).toHaveLength(1);
  expect(state.planCalls).toBe(1);
  expect(state.confirmCalls).toBe(1);
  expect(state.generateCalls).toHaveLength(0);

  // Explicit Thử lại skips already-completed config/plan/confirm and succeeds on generation submission
  await page.getByTestId('adaptive-retry-submission-button').click();
  await expect(page.getByTestId('adaptive-execution-progress')).toContainText('Đã hoàn thành 3/3 ảnh', {
    timeout: 15_000,
  });
  expect(state.saveCalls).toHaveLength(1);
  expect(state.planCalls).toBe(1);
  expect(state.confirmCalls).toBe(1);
  expect(state.generateCalls).toHaveLength(1);
  expect(errors).toEqual([]);
});
