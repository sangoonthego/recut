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
const NOW = '2026-12-30T20:00:00Z';

interface MockPlanReviewBackend {
  saveCalls: Array<Record<string, unknown>>;
  planCalls: number;
  confirmCalls: Array<Record<string, unknown>>;
  generateCalls: Array<Record<string, unknown>>;
  settleExecution: boolean;
}

async function installPlanReviewRoutes(page: import('@playwright/test').Page) {
  const state: MockPlanReviewBackend = {
    saveCalls: [],
    planCalls: 0,
    confirmCalls: [],
    generateCalls: [],
    settleExecution: false,
  };

  let revision = 3;
  let themeId: DesignAdaptiveConfigurationDto['themeId'] = 'botanical-editorial';
  let imageCount = 3;
  let humanPresence: NonNullable<DesignAdaptiveConfigurationDto['humanPresence']> = 'AUTO';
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
          id: 'gen_review_gate_1',
          jobId: 'job_review_gate_1',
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
    activeJobIds: executionStarted && !state.settleExecution ? ['job_review_gate_1'] : [],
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
    if (completedCount >= imageCount) {
      state.settleExecution = true;
    }

    const items: DesignAdaptiveGenerationExecutionDto['items'] = Array.from({ length: imageCount }, (_, idx) => {
      const done = idx < completedCount;
      const isRunningItem = !done && idx === completedCount;
      const artId = `art_img_${idx + 1}`;
      const verId = `ver_img_${idx + 1}`;
      const compiledPrompt = currentPlan?.compiledPrompts?.[idx] as
        | { textDigest?: string; promptBytes?: number }
        | undefined;
      const resolvedPromptHash =
        typeof compiledPrompt?.textDigest === 'string' ? compiledPrompt.textDigest : sampleSha256;
      const resolvedPromptBytes =
        typeof compiledPrompt?.promptBytes === 'number' ? compiledPrompt.promptBytes : 420;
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
        description: 'Bố cục ánh sáng tinh khiết làm nổi bật tinh chất dưỡng sáng.',
        compiledPromptHash: resolvedPromptHash,
        compiledPromptBytes: resolvedPromptBytes,
        referenceBindings: [],
        jobState: done ? 'REVIEW_REQUIRED' : isRunningItem ? 'RUNNING' : 'QUEUED',
        attemptCount: 1,
        latestAttemptId: `att_${idx + 1}`,
        workerRemoteId: `rem_${idx + 1}`,
        activeRetryJobId: null,
        outputAssetVersionId: done ? verId : null,
        reviewState: done ? 'PENDING' : null,
        artifact: done ? artifact : null,
        error: null,
        canRetry: false,
        canRefine: done,
        selectedVersionId: done ? verId : null,
        candidateVersionId: null,
        lastRegenerationError: null,
        versions: done
          ? [
              {
                versionId: verId,
                version: 1,
                kind: 'ORIGINAL',
                refinementIntent: null,
                interventionMode: null,
                compilerVersion: 'design-image-compiler.v3.1-bilingual',
                promptHash: resolvedPromptHash,
                originalPromptHash: resolvedPromptHash,
                seed: 101 + idx,
                originalSeed: 101 + idx,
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
        refinementOptions: [],
      };
    });

    return {
      schemaVersion: 'adaptive-execution-view.v1',
      campaignId: 'campaign',
      generationId: 'gen_review_gate_1',
      jobId: 'job_review_gate_1',
      jobState: state.settleExecution ? 'SUCCEEDED' : 'RUNNING',
      planId: currentPlan?.planId ?? 'plan_1',
      planRevision: currentPlan?.planRevision ?? 1,
      planDigest: currentPlan?.planDigest ?? sampleSha256,
      productProfileVersionId: 'prof_1',
      compilerVersion: 'design-image-compiler.v3.1-bilingual',
      themeId,
      aspectRatio: '1:1',
      width: 1024,
      height: 1024,
      workerProfileId: 'flux3-klein-base-bf16-lora-v3-s4',
      simulated: false,
      outcome: state.settleExecution ? 'COMPLETED' : null,
      admittedAt: NOW,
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

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method().toUpperCase();

    if (path === '/api/v1/auth/session') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: { id: 'user_1', email: 'qa@recut.vn', name: 'QA Reviewer', role: 'user' },
          subject: 'user_1',
        }),
      });
    }

    if (path === '/api/v1/projects/project/product') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'prod_1',
          projectId: 'project',
          name: 'IMAGE MD Restoring Power-C Serum',
          brand: 'IMAGE Skincare',
          category: 'Skincare',
          description: 'Vitamin C facial serum in amber dropper bottle.',
        }),
      });
    }

    if (path === '/api/v1/product-profiles/prof_1') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'prof_1',
          projectId: 'project',
          productId: 'prod_1',
          version: 1,
          status: 'approved',
          confirmedAt: NOW,
          facts: {
            name: 'IMAGE MD Restoring Power-C Serum',
            brand: 'IMAGE Skincare',
            category: 'Skincare',
            summary: 'Vitamin C serum in amber bottle.',
            benefits: ['Hỗ trợ dưỡng sáng da'],
          },
        }),
      });
    }

    if (path === '/api/v1/projects/project/design-campaign') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildCampaign()),
      });
    }

    if (path === '/api/v1/design-campaigns/campaign/adaptive-configuration') {
      if (method === 'PUT') {
        const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
        state.saveCalls.push(body);
        revision += 1;
        themeId = (body.themeId as DesignAdaptiveConfigurationDto['themeId']) ?? themeId;
        imageCount = Number(body.imageCount ?? imageCount);
        humanPresence = (body.humanPresence as typeof humanPresence) ?? humanPresence;
        creativeBrief = String(body.creativeBrief ?? '');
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
        humanPresence,
        creativeBrief,
        includeContent,
        approvedProductProfileId: 'prof_1',
        profileBindingStatus: 'CURRENT',
        planningStatus: 'PENDING_S2_P02_PLANNER',
        persisted: persistedConfig,
        configuredAt: persistedConfig ? NOW : null,
      };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cfg) });
    }

    if (path === '/api/v1/design-campaigns/campaign/plan') {
      if (method === 'POST') {
        state.planCalls += 1;
        revision += 2;
        const rev = state.planCalls;
        const digestChar = String(rev).slice(-1);
        currentPlan = {
          campaignId: 'campaign',
          draftRevision: revision,
          status: 'PLAN_REVIEW',
          compatibilityStatus: 'CURRENT',
          staleReasons: [],
          planId: `plan_e2e_${rev}`,
          planRevision: rev,
          planDigest: digestChar.repeat(64),
          trustedContextVersion: 'adaptive-planning-context.v1',
          plannerPromptVersion: 'adaptive_campaign_planner_v3',
          compilerVersion: 'design-image-compiler.v3.1-bilingual',
          configurationSnapshot: {
            configurationVersion: 'adaptive-studio.v1',
            approvedProductProfileId: 'prof_1',
            approvedProfileVersion: 1,
            approvedVisualProfileId: 'vp_1',
            referenceMediaDigests: [{ mediaId: 'ref_1', sha256: sampleSha256 }],
            themeId,
            imageCount,
            aspectRatio: '1:1',
            humanPresence,
            creativeBrief,
            includeContent,
          },
          artDirection: {
            concept: `Editorial ${themeId}`,
            narrative: 'Cohesive commercial skincare photography.',
            visualStrategy: 'Controlled studio light.',
            paletteInterpretation: 'Warm ivory and amber.',
            atmosphere: 'Clean clinical luxury',
            productStrategy: 'Preserve original amber serum bottle and IMAGE MD front label.',
          },
          imagePlans: Array.from({ length: imageCount }, (_, i) => ({
            id: `image-0${i + 1}`,
            concept: `Concept ${i + 1} (${themeId})`,
            creativeIntent: `Mô tả ý tưởng ảnh ${i + 1} theo phong cách ${themeId}.`,
            subjectType: i === 1 ? 'HANDS' : 'PRODUCT_ONLY',
            scene: `Bối cảnh studio số ${i + 1}`,
            productPlacement: 'Trung tâm khung hình',
            camera: '50mm macro f/2.8',
            composition: 'Cân đối hiện đại',
            lighting: 'Ánh sáng định hướng mềm',
            referenceIntent: 'Mặt trước sản phẩm',
          })),
          compiledPrompts: Array.from({ length: imageCount }, (_, i) => {
            const promptText = `E2E_VERIFIED_PROMPT_REV${rev}_IMG${i + 1}_${themeId}. Preserve exact IMAGE MD amber dropper bottle and front label.`;
            return {
              imageId: `image-0${i + 1}`,
              prompt: promptText,
              promptBytes: Buffer.byteLength(promptText, 'utf8'),
              textDigest: createHash('sha256').update(promptText).digest('hex'),
              compilerVersion: 'design-image-compiler.v3.1-bilingual',
              referenceBindings: [
                { slot: 1, mediaId: 'ref_1', sha256: sampleSha256, role: 'FRONT', analyzed: true, rationale: 'Front anchor' },
              ],
              presentation: {
                locale: 'vi-VN',
                title: `Ảnh ${i + 1} — ${themeId} (rev ${rev})`,
                description: `Diễn giải tiếng Việt cho ảnh ${i + 1}.`,
                scene: `Bối cảnh studio số ${i + 1}`,
                composition: 'Cân đối hiện đại',
                camera: '50mm macro f/2.8',
                lighting: 'Ánh sáng định hướng mềm',
                promptInterpretationKind: 'FULL_INTERPRETATION',
                promptInterpretation: `Sản phẩm chủ đạo: Ảnh quảng cáo chăm sóc da phong cách ${themeId} giới thiệu IMAGE MD Restoring Power-C Serum (rev ${rev}, ảnh ${i + 1}).\n\nBảo toàn nhận diện & bao bì gốc: Giữ nguyên kiểu dáng chai hổ phách, ống nhỏ giọt trắng và nhãn chính diện IMAGE MD.\n\nQuy tắc an toàn & ràng buộc phủ định: Chỉ bao bì gốc chứa chữ in, không thêm văn bản quảng cáo hay watermark.`,
                sourcePromptDigest: createHash('sha256').update(promptText).digest('hex'),
              },
            };
          }),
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
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(currentPlan) });
      }
      const emptyPlan: DesignAdaptiveCampaignPlanDto = {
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
      };
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(currentPlan ?? emptyPlan),
      });
    }

    if (path === '/api/v1/design-campaigns/campaign/plan/confirm' && method === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      state.confirmCalls.push(body);
      revision += 1;
      if (currentPlan) {
        currentPlan = {
          ...currentPlan,
          draftRevision: revision,
          status: 'PLAN_CONFIRMED',
          confirmedAt: NOW,
        };
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(currentPlan) });
    }

    if (path === '/api/v1/design-campaigns/campaign/plan/generate' && method === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      state.generateCalls.push(body);
      executionStarted = true;
      return route.fulfill({
        status: 202,
        contentType: 'application/json',
        body: JSON.stringify({
          campaignId: 'campaign',
          jobId: 'job_review_gate_1',
          generationId: 'gen_review_gate_1',
          simulated: false,
          statusUrl: '/api/v1/design-jobs/job_review_gate_1',
        }),
      });
    }

    if (path === '/api/v1/design-campaigns/campaign/generations/gen_review_gate_1/execution') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(buildExecution()),
      });
    }

    if (path === '/api/v1/design-jobs/job_review_gate_1') {
      const job: DesignJobDto = {
        id: 'job_review_gate_1',
        campaignId: 'campaign',
        generationId: 'gen_review_gate_1',
        operation: 'CAMPAIGN',
        state: state.settleExecution ? 'SUCCEEDED' : 'RUNNING',
        stage: state.settleExecution ? null : 'GENERATING',
        attempt: 1,
        revision: 2,
        simulated: false,
        updatedAt: NOW,
      };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(job) });
    }

    if (path.includes('/content') && (path.includes('/product-media/') || path.includes('/design-artifacts/'))) {
      return route.fulfill({ status: 200, contentType: 'image/png', body: sampleImageBytes });
    }

    if (path.endsWith('/content/versions')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          generationId: 'gen_review_gate_1',
          contentStatus: 'DISABLED',
          latestVersion: 0,
          activeJobId: null,
          versions: [],
        }),
      });
    }

    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  return state;
}

test('RECUT-DG-S2-PLAN-REVIEW-GATE-01: real-browser Step 2 preparation -> prompt review -> invalidation -> refresh restore -> explicit approval -> Step 3 monitoring', async ({ page }) => {
  const backend = await installPlanReviewRoutes(page);

  await page.goto('/app/design-generation/direction?projectId=project');
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();

  // 1. Initial Step 2 CTA is "Xây dựng kế hoạch sáng tạo" (0 GPU submissions)
  const primaryCta = page.getByTestId('design-primary-action');
  await expect(primaryCta).toHaveText(/Xây dựng kế hoạch sáng tạo/);
  await primaryCta.click();

  // 2. Stays in Step 2, renders compact review cards for all 3 images, exposes actual compiled prompt, 0 GPU calls
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await expect(page.getByTestId('plan-review-card-image-01')).toBeVisible();
  await expect(page.getByTestId('plan-review-card-image-02')).toBeVisible();
  await expect(page.getByTestId('plan-review-card-image-03')).toBeVisible();
  await expect(primaryCta).toHaveText(/Xác nhận và tạo 3 ảnh/);
  expect(backend.planCalls).toBe(1);
  expect(backend.confirmCalls).toHaveLength(0);
  expect(backend.generateCalls).toHaveLength(0);

  // Expand card 1: Tiếng Việt is default with explanatory note; English (gốc) displays verbatim English prompt
  await page.getByTestId('plan-review-expand-image-01').click();
  await expect(page.getByTestId('plan-review-tab-vi-image-01')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('plan-review-bilingual-note-image-01')).toHaveText(
    'Bản tiếng Việt giúp bạn kiểm tra ý tưởng. Hệ thống sử dụng prompt tiếng Anh gốc để tạo ảnh.',
  );
  await expect(page.getByTestId('plan-review-prompt-text-image-01')).toContainText(
    'IMAGE MD Restoring Power-C Serum (rev 1, ảnh 1)',
  );
  if (process.env.CAPTURE_BILINGUAL_SCREENSHOTS === '1') {
    await page.getByTestId('plan-review-card-image-01').scrollIntoViewIfNeeded();
    await page.screenshot({
      path: 'C:/Users/TUAN NGOC/.gemini/antigravity/brain/c33dfe14-70c6-425e-bed1-9df4edb67604/bilingual_review_vi.png',
      fullPage: false,
    });
  }
  await page.getByTestId('plan-review-tab-en-image-01').click();
  await expect(page.getByTestId('plan-review-prompt-text-image-01')).toContainText(
    'E2E_VERIFIED_PROMPT_REV1_IMG1_botanical-editorial',
  );
  if (process.env.CAPTURE_BILINGUAL_SCREENSHOTS === '1') {
    await page.screenshot({
      path: 'C:/Users/TUAN NGOC/.gemini/antigravity/brain/c33dfe14-70c6-425e-bed1-9df4edb67604/bilingual_review_en.png',
      fullPage: false,
    });
  }

  // 3. Reload restores prepared plan in Step 2 without re-running planner or submitting GPU generation
  await page.reload();
  await expect(page.getByTestId('plan-review-card-image-03')).toBeVisible();
  await expect(page.getByTestId('design-primary-action')).toHaveText(/Xác nhận và tạo 3 ảnh/);
  expect(backend.planCalls).toBe(1);
  expect(backend.generateCalls).toHaveLength(0);

  // 4. Changing creative style invalidates plan & locks generation until re-prepared
  await page.getByTestId('theme-option-sculptural-luxury').click();
  await expect(page.getByTestId('plan-stale-invalidation-alert')).toBeVisible();
  await expect(page.getByTestId('design-primary-action')).toHaveText(/Xây dựng kế hoạch sáng tạo/);

  // Re-prepare for sculptural-luxury
  await page.getByTestId('design-primary-action').click();
  await expect(page.getByTestId('plan-stale-invalidation-alert')).toBeHidden();
  await expect(page.getByTestId('design-primary-action')).toHaveText(/Xác nhận và tạo 3 ảnh/);
  expect(backend.planCalls).toBe(2);
  expect(backend.generateCalls).toHaveLength(0);

  // Verify updated Vietnamese AND English (gốc) compiled prompt before approval (old rev 1 translation invalidated)
  await page.getByTestId('plan-review-expand-image-01').click();
  await expect(page.getByTestId('plan-review-prompt-text-image-01')).toContainText('sculptural-luxury');
  await expect(page.getByTestId('plan-review-prompt-text-image-01')).toContainText('(rev 2, ảnh 1)');
  await page.getByTestId('plan-review-tab-en-image-01').click();
  await expect(page.getByTestId('plan-review-prompt-text-image-01')).toContainText(
    'E2E_VERIFIED_PROMPT_REV2_IMG1_sculptural-luxury',
  );

  // 5. Explicit approval submits exact reviewed planDigest ('2'.repeat(64)) and enters Step 3 monitoring without second CTA
  await page.getByTestId('design-primary-action').click();
  await expect(page.getByTestId('adaptive-step3-workspace')).toBeVisible();
  await expect(page.getByTestId('adaptive-generate-button')).toHaveCount(0);
  await expect(page.getByTestId('adaptive-execution-progress')).toContainText('Đã hoàn thành 3/3 ảnh', {
    timeout: 10_000,
  });

  expect(backend.confirmCalls).toHaveLength(1);
  expect(backend.generateCalls).toHaveLength(1);
  expect(backend.generateCalls[0]?.planId).toBe('plan_e2e_2');
  expect(backend.generateCalls[0]?.expectedPlanRevision).toBe(2);
  expect(backend.generateCalls[0]?.expectedPlanDigest).toBe('2'.repeat(64));

  // 6. Reloading Step 3 restores completed outputs without triggering new plan/generation calls
  await page.reload();
  await expect(page.getByTestId('adaptive-execution-progress')).toContainText('Đã hoàn thành 3/3 ảnh');
  expect(backend.planCalls).toBe(2);
  expect(backend.generateCalls).toHaveLength(1);
});
