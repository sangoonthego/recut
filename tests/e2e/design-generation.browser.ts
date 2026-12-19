import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { DesignCampaignDto, DesignDeliveryDto, DesignJobDto } from '../../src/api/design-generation';

const bytes = readFileSync(new URL('../../public/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png', import.meta.url));
const sha256 = createHash('sha256').update(bytes).digest('hex');
const now = '2026-12-16T00:00:00Z';
const profile = { id: 'profile', version: 1, visualProfileId: 'vp', confirmedAt: now };
const media = { id: 'ref', role: 'hero', productId: 'p', projectId: 'project', mediaType: 'image/png',
  width: 1024, height: 1024, sizeBytes: bytes.length, originalFilename: 'serum.png', sha256, createdAt: now } as const;

test('DG-E01–04 review, recover a queued job, preview and export the approved version', async ({ page }, info) => {
  const draft: DesignCampaignDto['draft'] = {
    id: 'campaign', projectId: 'project', productId: 'p', referenceIds: [], primaryMediaId: null, title: 'Ảnh tinh chất',
    revision: 1, state: 'DRAFT', profile: null, settings: { themeId: 'clinical-science', requestedRoles: ['hero'],
      includeContent: false, locale: 'vi-VN', platform: 'instagram', objective: 'awareness' },
  };
  const campaign: DesignCampaignDto = { draft, generation: null, references: [], analysis: null, analysisJobId: null,
    activeJobIds: [], eligibility: { digest: sha256, assignments: [{ requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' }] } };
  let product = {};
  let settle = false;
  const job: DesignJobDto = { id: 'job', campaignId: draft.id, generationId: 'generation', operation: 'CAMPAIGN',
    state: 'QUEUED', stage: null, attempt: 0, revision: 1, simulated: true, updatedAt: now, contentStatus: 'DISABLED',
    progress: { total: 1, ready: 0, reviewRequired: 0, pending: 1, failed: 0, cancelled: 0 },
    assets: [{ id: 'work', slotId: 'slot', attempt: 0, state: 'QUEUED' }] };
  const slot: DesignDeliveryDto['assets'][number] = {
    id: 'slot', requestedRole: 'hero', effectiveRole: 'hero', revision: 1, jobState: 'QUEUED', current: null, candidate: null,
  };
  const errors: string[] = [];
  const writes: string[] = [];
  page.on('pageerror', event => errors.push(event.name));
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    if (req.method() !== 'GET') writes.push(path);
    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status });
    const accepted = (id: string, generationId: string | null) => json({ campaignId: draft.id, jobId: id, generationId,
      statusUrl: '/api/v1/design-jobs/' + id, simulated: true }, 202);
    switch (path) {
      case '/api/v1/me': return json({ id: 'tester', role: 'marketer', status: 'active', email: 'tester@example.invalid', fullName: 'Demo' });
      case '/api/v1/projects': return json({ id: 'project', name: 'Serum', createdAt: now }, 201);
      case '/api/v1/projects/project/product':
        if (req.method() === 'PUT') product = { ...req.postDataJSON(), id: 'p', projectId: 'project', createdAt: now, updatedAt: now };
        return json(product);
      case '/api/v1/product-profiles/profile':
        return json({
          id: 'profile', productId: 'p', version: 1, status: 'approved', confirmedAt: now, createdAt: now,
          facts: {
            name: 'Serum', brand: 'Good Molecules', category: 'Skincare',
            summary: 'Good Molecules Serum', benefits: [], ingredients: [], claims: [], usps: [], useCases: [], evidence: [],
          },
          provenance: { provider: 'mock', modelVersion: 'v1', promptVersion: 'v1', configurationVersion: 'v1', inputDigest: sha256, simulated: true, createdAt: now },
        });
      case '/api/v1/projects/project/product-media':
        expect(req.headers()['idempotency-key']).toBeTruthy();
        return json(media, 201);
      case '/api/v1/product-media/ref/content':
      case '/api/v1/design-artifacts/photo/content': return route.fulfill({ contentType: 'image/png', body: bytes });
      case '/api/v1/projects/project/design-campaign': return json(campaign);
      case '/api/v1/design-campaigns/campaign': {
        const { expectedRevision, ...patch } = req.postDataJSON();
        expect(expectedRevision).toBe(draft.revision);
        Object.assign(draft, patch, { revision: draft.revision + 1 });
        campaign.references = draft.referenceIds.length ? [media] : [];
        return json(draft);
      }
      case '/api/v1/design-campaigns/campaign/analyses':
        campaign.analysisJobId = 'analysisJob';
        campaign.analysis = { id: 'analysis', sourceDraftRevision: draft.revision, identityDigest: sha256, missingFields: [],
          facts: [{ factId: 'brand', field: 'brand', value: 'Good Molecules', origin: 'OBSERVED', evidence: [{ mediaId: 'ref', observation: 'Tên trên nhãn' }] }] };
        return accepted('analysisJob', null);
      case '/api/v1/design-jobs/analysisJob': return json({ id: 'analysisJob', campaignId: draft.id, generationId: null,
        operation: 'ANALYSIS', state: 'SUCCEEDED', stage: null, attempt: 1, revision: 2, simulated: true, analysisId: 'analysis', updatedAt: now });
      case '/api/v1/design-campaigns/campaign/confirm':
        expect(req.postDataJSON().decisions).toEqual([{ factId: 'brand', action: 'ACCEPT' }]);
        draft.state = 'READY'; draft.profile = profile; draft.revision++;
        return json({ draftRevision: draft.revision, profile });
      case '/api/v1/design-campaigns/campaign/generate':
        expect(req.postDataJSON()).toEqual({ expectedRevision: draft.revision, acceptedFallbackRoles: [], eligibilityDigest: sha256 });
        campaign.generation = { id: 'generation', jobId: 'job', revision: 1, title: draft.title, settings: draft.settings,
          content: null, contentStatus: 'DISABLED', assets: [slot], outcome: null };
        campaign.activeJobIds = ['job'];
        return accepted('job', 'generation');
      case '/api/v1/design-jobs/job':
        if (settle && job.state === 'QUEUED' && campaign.generation) {
          job.state = 'SUCCEEDED'; job.revision++; job.outcome = 'REVIEW_REQUIRED';
          job.progress!.pending = 0; job.progress!.reviewRequired = 1;
          job.assets![0].state = 'REVIEW_REQUIRED';
          campaign.activeJobIds = []; campaign.generation.revision++; campaign.generation.outcome = 'REVIEW_REQUIRED';
          slot.jobState = 'REVIEW_REQUIRED'; slot.revision++;
          slot.candidate = { id: 'version', version: 1, reviewState: 'PENDING', exportEligible: false, createdAt: now,
            artifact: { id: 'photo', kind: 'IMAGE', mime: 'image/png', width: 1024, height: 1024, sizeBytes: bytes.length, sha256 } };
        }
        return json(job);
      case '/api/v1/design-campaigns/campaign/generations/generation/assets/slot/review':
        expect(req.postDataJSON()).toEqual({ expectedSlotRevision: slot.revision, assetVersionId: 'version', decision: 'APPROVE' });
        slot.current = { ...slot.candidate!, reviewState: 'APPROVED', exportEligible: true };
        slot.candidate = null; slot.jobState = 'READY'; slot.revision++;
        campaign.generation!.outcome = 'COMPLETED'; campaign.generation!.revision++;
        return json(slot);
      case '/api/v1/design-campaigns/campaign/generations/generation/export':
        expect(req.postDataJSON()).toEqual({ assetVersionIds: ['version'], contentVersionId: null });
        expect(slot.current?.reviewState).toBe('APPROVED');
        return json({ version: 1, campaignId: draft.id, generationId: 'generation', generatedAt: now, copy: null,
          assets: [{ assetVersionId: 'version', artifactId: 'photo', requestedRole: 'hero', effectiveRole: 'hero', sha256, filename: 'hero.png' }] });
      default: errors.push(path); return route.abort();
    }
  });
  const capture = async (name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  };
  await page.goto('/app/design-generation/product');
  await page.getByTestId('design-product-name').fill('Serum');
  await page.getByTestId('design-product-brand').fill('Good Molecules');
  await page.getByTestId('design-product-category').selectOption('Skincare');
  await page.getByTestId('reference-file-input').setInputFiles({ name: 'serum.png', mimeType: 'image/png', buffer: bytes });
  await expect(page.getByTestId('reference-card-ref')).toBeVisible();
  const action = page.getByTestId('design-primary-action');
  await action.click();
  const review = page.getByTestId('design-fact-review');
  await review.scrollIntoViewIfNeeded();
  await expect(action).toBeDisabled();
  await capture('review');
  await review.getByRole('button', { name: 'Đúng' }).click();
  await action.click();
  await expect(page.getByTestId('step-direction-studio')).toBeVisible();
  await capture('direction');
  await action.click();
  await expect(page.getByTestId('generation-progress-text')).toContainText('0/1');
  await page.reload();
  await expect(page.getByTestId('step-campaign-studio')).toBeVisible();
  settle = true;
  await page.getByTestId('gallery-expand-hero').click();
  await expect(page.getByTestId('lightbox-download')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(action).toBeDisabled();
  await page.getByRole('button', { name: 'Duyệt ảnh', exact: true }).click();
  await expect(action).toBeEnabled();
  await capture('approved');
  await action.click();
  await page.getByText('Chuẩn bị tệp', { exact: true }).click();
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải hero.png' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('hero.png');
  expect(readFileSync(await download.path())).toEqual(bytes);
  expect(writes.filter(p => p.endsWith('/generate'))).toHaveLength(1);
  expect(errors).toEqual([]);
});
