import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type {
  DesignCampaignDto,
  DesignProfileRevisionResultDto,
  ProductProfileDto,
} from '../../src/api/design-generation';

const heroBytes = readFileSync(
  new URL('../../public/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png', import.meta.url),
);
const sha256 = createHash('sha256').update(heroBytes).digest('hex');
const NOW = '2026-12-19T12:00:00Z';

const SCREENSHOT_DIR = process.env.RECUT_STEP1_SCREENSHOT_DIR || '';

test('STEP1-CLOSURE-02 E2E: Basic info -> Upload -> Analyze -> Scanner -> Review -> Confirm V1 -> Lightweight Revision V2 -> Reload -> Step 2 Entry', async ({ page }, info) => {
  if (SCREENSHOT_DIR) mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const capture = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const outPath = SCREENSHOT_DIR
      ? path.join(SCREENSHOT_DIR, `${name}.png`)
      : info.outputPath(`${name}.png`);
    await page.screenshot({ path: outPath, animations: 'disabled', fullPage: true });
  };

  let analysisCalls = 0;
  let guardedReanalysisDenials = 0;
  let approvedInputWriteAttempts = 0;
  let revisionCalls = 0;
  let releaseAnalysis = false;
  let productRecord: Record<string, unknown> = {};
  const profiles = new Map<string, ProductProfileDto>();

  const media = {
    id: 'ref_1',
    role: 'hero',
    productId: 'prod_1',
    projectId: 'proj_step1',
    mediaType: 'image/png',
    width: 1024,
    height: 1024,
    sizeBytes: heroBytes.length,
    originalFilename: 'serum-front.png',
    sha256,
    createdAt: NOW,
  } as const;

  const draft: DesignCampaignDto['draft'] = {
    id: 'camp_step1',
    projectId: 'proj_step1',
    productId: 'prod_1',
    referenceIds: [],
    primaryMediaId: null,
    title: 'Discoloration Corecting Serum',
    revision: 1,
    state: 'DRAFT',
    profile: null,
    settings: {
      themeId: 'botanical-editorial',
      requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
      includeContent: false,
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
    },
  };

  const campaign: DesignCampaignDto = {
    draft,
    generation: null,
    references: [],
    analysis: null,
    analysisJobId: null,
    activeJobIds: [],
    eligibility: {
      digest: sha256,
      assignments: [
        { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
        { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' },
        { requestedRole: 'lifestyle', effectiveRole: 'lifestyle', status: 'ELIGIBLE' },
        { requestedRole: 'artistic', effectiveRole: 'artistic', status: 'ELIGIBLE' },
        { requestedRole: 'texture', effectiveRole: null, status: 'INELIGIBLE', reason: 'MISSING_TEXTURE' },
      ],
    },
  };

  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!pathname.startsWith('/api/')) return route.continue();

    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status });

    if (pathname === '/api/v1/me') {
      return json({ id: 'tester', role: 'marketer', status: 'active', email: 'tester@example.invalid', fullName: 'Demo' });
    }
    if (pathname === '/api/v1/projects' && req.method() === 'POST') {
      return json({ id: 'proj_step1', name: 'Discoloration Corecting Serum', createdAt: NOW }, 201);
    }
    if (pathname === '/api/v1/projects/proj_step1/product') {
      if (req.method() === 'PUT') {
        if (draft.state === 'READY') {
          approvedInputWriteAttempts += 1;
          return json({ code: 'FORBIDDEN', message: 'Outside Step 1 acceptance scope.', details: {}, requestId: 'fixture', retryable: false }, 403);
        }
        productRecord = { ...req.postDataJSON(), id: 'prod_1', projectId: 'proj_step1', createdAt: NOW, updatedAt: NOW };
      }
      return json(productRecord);
    }
    if (pathname === '/api/v1/projects/proj_step1/product-media' && req.method() === 'POST') {
      return json(media, 201);
    }
    if (pathname === '/api/v1/product-media/ref_1/content') {
      return route.fulfill({ contentType: 'image/png', body: heroBytes });
    }
    if (pathname === '/api/v1/projects/proj_step1/design-campaign') {
      return json(campaign);
    }
    if (pathname === '/api/v1/design-campaigns/camp_step1' && req.method() === 'PATCH') {
      const { expectedRevision, ...patch } = req.postDataJSON();
      expect(expectedRevision).toBe(draft.revision);
      Object.assign(draft, patch, { revision: draft.revision + 1 });
      campaign.references = draft.referenceIds.length ? [media] : [];
      return json(draft);
    }
    if (pathname === '/api/v1/design-campaigns/camp_step1/analyses' && req.method() === 'POST') {
      if (draft.state === 'READY') {
        guardedReanalysisDenials += 1;
        expect(req.postDataJSON()).toEqual({ expectedRevision: draft.revision });
        return json({ code: 'FORBIDDEN', message: 'Outside Step 1 acceptance scope.', details: {}, requestId: 'fixture', retryable: false }, 403);
      }
      analysisCalls += 1;
      campaign.analysisJobId = 'job_an_1';
      campaign.activeJobIds = ['job_an_1'];
      return json(
        { campaignId: draft.id, jobId: 'job_an_1', generationId: null, statusUrl: '/api/v1/design-jobs/job_an_1', simulated: true },
        202,
      );
    }
    if (pathname === '/api/v1/design-jobs/job_an_1') {
      if (!releaseAnalysis) {
        return json({
          id: 'job_an_1', campaignId: draft.id, generationId: null, operation: 'ANALYSIS',
          state: 'RUNNING', stage: 'ANALYZING', attempt: 1, revision: 1, simulated: true, updatedAt: NOW,
        });
      }
      campaign.activeJobIds = [];
      campaign.analysis = {
        id: 'an_1',
        sourceDraftRevision: draft.revision,
        identityDigest: sha256,
        missingFields: ['ingredients'],
        facts: [
          {
            factId: 'f_brand',
            field: 'brand',
            value: 'Good Molecules',
            origin: 'OBSERVED',
            evidence: [{ mediaId: 'ref_1', observation: 'Logo GOOD MOLECULES in rõ nét trên mặt trước nhãn chai.' }],
          },
          {
            factId: 'f_container',
            field: 'container',
            value: 'Chai thủy tinh hổ phách nắp ống nhỏ giọt trắng',
            origin: 'OBSERVED',
            evidence: [{ mediaId: 'ref_1', observation: 'Thân chai trụ màu nâu hổ phách kèm nắp bóp trắng.' }],
          },
          {
            factId: 'f_colors',
            field: 'colors',
            value: 'Vàng, Nâu hổ phách, Trắng',
            origin: 'OBSERVED',
            evidence: [{ mediaId: 'ref_1', observation: 'Nhãn vàng nổi bật trên thân chai màu hổ phách.' }],
          },
        ],
      };
      return json({
        id: 'job_an_1', campaignId: draft.id, generationId: null, operation: 'ANALYSIS',
        state: 'SUCCEEDED', stage: null, attempt: 1, revision: 2, simulated: true, analysisId: 'an_1', updatedAt: NOW,
      });
    }
    if (pathname === '/api/v1/design-campaigns/camp_step1/confirm' && req.method() === 'POST') {
      draft.state = 'READY';
      draft.revision += 1;
      draft.profile = { id: 'prof_v1', version: 1, visualProfileId: 'vp_v1', confirmedAt: NOW };
      campaign.analysis = null;
      profiles.set('prof_v1', {
        id: 'prof_v1',
        projectId: 'proj_step1',
        productId: 'prod_1',
        version: 1,
        status: 'approved',
        confirmedAt: NOW,
        facts: {
          name: String(productRecord.name ?? 'Discoloration Corecting Serum'),
          brand: 'Good Molecules',
          category: 'Skincare',
          summary: String(productRecord.description ?? 'Tinh chất dưỡng da 30 mL.'),
          benefits: Array.isArray(productRecord.benefits) ? (productRecord.benefits as string[]) : [],
          ingredients: [],
          claims: [],
          usps: [],
          useCases: [],
          evidence: [],
          missingFields: [],
        },
        provenance: {
          provider: 'groq-managed', modelVersion: 'qwen/qwen3.8-27b', promptVersion: 'v1',
          configurationVersion: 'rev-1', inputDigest: sha256, simulated: true, createdAt: NOW,
        },
      });
      return json({ draftRevision: draft.revision, profile: draft.profile });
    }
    if (pathname === '/api/v1/design-campaigns/camp_step1/profile-revisions' && req.method() === 'POST') {
      revisionCalls += 1;
      const body = req.postDataJSON();
      expect(body.confirm).toBe(true);
      expect(body.baseProfileId).toBe('prof_v1');
      expect(body.baseProfileVersion).toBe(1);
      draft.revision += 1;
      draft.profile = { id: 'prof_v2', version: 2, visualProfileId: 'vp_v2', confirmedAt: NOW };
      const v2Facts = {
        name: body.changes.name ?? 'Discoloration Correcting Serum',
        brand: body.changes.brand ?? 'Good Molecules',
        category: (body.changes.category ?? 'Skincare') as 'Skincare' | 'Cosmetics',
        productType: null,
        summary: body.changes.summary ?? 'Tinh chất dưỡng da 30 mL không hương liệu.',
        benefits: body.changes.benefits ?? ['Hỗ trợ làm đều màu da'],
      };
      profiles.set('prof_v2', {
        ...profiles.get('prof_v1')!,
        id: 'prof_v2',
        version: 2,
        facts: { ...profiles.get('prof_v1')!.facts, ...v2Facts, productType: undefined },
      });
      const result: DesignProfileRevisionResultDto = {
        outcome: 'REVISED',
        classification: 'TEXTUAL_CORRECTION',
        reanalyzeRequired: false,
        changedFields: ['name', 'summary'],
        reason: null,
        profile: draft.profile,
        draftRevision: draft.revision,
        approvedFacts: v2Facts,
      };
      return json(result);
    }
    if (pathname.startsWith('/api/v1/product-profiles/')) {
      const id = pathname.split('/').pop() ?? '';
      const found = profiles.get(id);
      if (found) return json(found);
      return json({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    }
    errors.push(`UNEXPECTED_API:${req.method()} ${pathname}`);
    return route.abort();
  });

  // 1. Start new project — verify empty Basic Product Information card
  await page.goto('/app/design-generation/product');
  await expect(page.getByTestId('product-information-card')).toBeVisible();
  await expect(page.getByTestId('design-product-brand')).toHaveValue('');
  await expect(page.getByTestId('design-product-name')).toHaveValue('');
  await expect(page.getByTestId('design-product-category')).toHaveValue('');
  await expect(page.getByTestId('product-info-ai-footer')).toContainText('AI sẽ tự phân tích bao bì');
  await capture('01-empty-basic-info');

  // 2. Enter required basic info + optional benefits + optional additional info
  await page.getByTestId('design-product-brand').fill('Good Molecules');
  await page.getByTestId('design-product-category').selectOption('Skincare');
  await page.getByTestId('design-product-name').fill('Discoloration Corecting Serum');
  await page.getByTestId('open-add-benefit-button').click();
  await page.getByTestId('add-benefit-input').fill('Hỗ trợ làm đều màu da');
  await page.getByTestId('add-benefit-input').press('Enter');
  await expect(page.getByTestId('confirmed-benefit-chip-0')).toContainText('Hỗ trợ làm đều màu da');
  await page.getByTestId('design-product-description').fill('Tinh chất dưỡng da chai thủy tinh hổ phách 30 mL.');
  await capture('02-populated-basic-info-and-benefits');

  // 3. Upload reference image -> analysis eligibility satisfied
  await page.getByTestId('reference-file-input').setInputFiles({
    name: 'serum-front.png',
    mimeType: 'image/png',
    buffer: heroBytes,
  });
  await expect(page.getByTestId('reference-card-ref_1')).toBeVisible();
  await expect(page.getByTestId('analyze-product-button')).toBeEnabled();
  await capture('03-analysis-ready');

  // 4 & 5. Trigger analysis -> observe Visual Intelligence Scanner
  await page.getByTestId('analyze-product-button').click();
  await expect(page.getByTestId('visual-intelligence-scanner')).toBeVisible();
  await capture('04-visual-intelligence-scanner');

  // 6 & 7. Receive analysis -> Product Intelligence Review -> confirm V1
  releaseAnalysis = true;
  const review = page.getByTestId('design-fact-review');
  await expect(review).toBeVisible();
  await expect(page.getByTestId('fact-user-match-f_brand')).toContainText('Khớp thông tin đã nhập');
  await capture('05-product-intelligence-review');

  await page.getByTestId('fact-accept-f_brand').click();
  await page.getByTestId('fact-accept-f_container').click();
  await page.getByTestId('fact-accept-f_colors').click();

  const primaryAction = page.getByTestId('design-primary-action');
  await expect(primaryAction).toBeEnabled();
  await primaryAction.click();

  // Confirm navigates to Step 2; return to Step 1 to verify Confirmed ProductProfile V1
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await page.getByTestId('design-step-product').click();
  await expect(page.getByTestId('confirmed-product-summary')).toBeVisible();
  await expect(page.getByTestId('confirmed-profile-version')).toContainText('#1');
  await capture('06-confirmed-profile-v1');

  // STEP1-REENTRY-02: a refused explicit analysis must not overwrite the profile or follow navigation.
  await page.getByRole('button', { name: 'Phân tích lại' }).click();
  const reanalysisError = page.getByText(/Không thể phân tích lại sản phẩm.*không được phép/);
  await expect(reanalysisError).toBeVisible();
  expect(guardedReanalysisDenials).toBe(1);
  expect(approvedInputWriteAttempts).toBe(0);
  await expect(page.getByTestId('confirmed-profile-version')).toContainText('#1');
  await page.getByTestId('design-primary-action').click();
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await expect(reanalysisError).toHaveCount(0);
  await page.getByTestId('design-step-product').click();
  await expect(page.getByTestId('confirmed-profile-version')).toContainText('#1');
  await expect(reanalysisError).toHaveCount(0);

  // 9 & 10. Lightweight textual revision (spelling fix + description) -> V2 with 0 extra VLM calls
  await page.getByTestId('edit-confirmed-profile-button').click();
  await expect(page.getByTestId('save-confirmed-revision-button')).toBeVisible();
  await page.getByTestId('design-product-name').fill('Discoloration Correcting Serum');
  await page.getByTestId('design-product-description').fill('Tinh chất dưỡng da 30 mL không hương liệu.');
  await capture('07-lightweight-profile-editing');

  await page.getByTestId('save-confirmed-revision-button').click();
  await expect(page.getByTestId('profile-revision-success')).toContainText('Thông tin sản phẩm đã được cập nhật.');
  await expect(page.getByTestId('confirmed-profile-version')).toContainText('#2');
  await expect(page.getByTestId('confirmed-product-name')).toHaveText('Discoloration Correcting Serum');
  expect(analysisCalls).toBe(1);
  expect(revisionCalls).toBe(1);
  await capture('08-revised-profile-v2');

  // 11, 12, 13. Full page reload -> reopen persisted project -> verify V2 state with 0 extra VLM calls
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByTestId('confirmed-product-summary')).toBeVisible();
  await expect(page.getByTestId('confirmed-profile-version')).toContainText('#2');
  await expect(page.getByTestId('confirmed-product-name')).toHaveText('Discoloration Correcting Serum');
  expect(analysisCalls).toBe(1);

  // 14. Reach Step 2 eligibility boundary without invoking Campaign Planner or GPU
  await page.getByTestId('design-primary-action').click();
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await page.getByTestId('design-step-product').click();
  await expect(page.getByTestId('confirmed-profile-version')).toContainText('#2');
  await expect(reanalysisError).toHaveCount(0);
  expect(errors).toEqual([]);
});
