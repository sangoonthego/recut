import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesignCampaignDto, DesignJobDto, DesignManifestDto } from '@/api/design-generation';
import { verifyManifest } from '@/features/design-generation/services/live/asset-access';
import {
  clearPersistedLiveDesignIds, setDesignGenerationModeOverrideForTest, readPersistedLiveDesignIds,
  writePersistedLiveDesignIds,
} from '@/features/design-generation/services/live/mode-config';
import { mountApp, mockPublicTransport, resetBaseline } from './baseline-harness';
import { jsonResponse } from './baseline-fixtures';

const now = '2026-12-16T00:00:00Z';
const settings = {
  themeId: 'clinical-science', requestedRoles: ['hero'], includeContent: true,
  locale: 'vi-VN', platform: 'instagram', objective: 'consideration',
} satisfies DesignCampaignDto['draft']['settings'];
const artifact = { id: 'photo', kind: 'IMAGE', mime: 'image/png', sizeBytes: 4, width: 1024, height: 1024,
  sha256: 'a'.repeat(64) } as const;

function fixture(): DesignCampaignDto {
  return {
    draft: { id: 'c1', projectId: 'p1', productId: 'serum', revision: 9, state: 'DRAFT',
      referenceIds: [], primaryMediaId: null, title: 'Bản nháp khác',
      settings: { ...settings, includeContent: false }, profile: null },
    references: [], analysis: null, analysisJobId: null, activeJobIds: [],
    eligibility: { digest: 'b'.repeat(64), assignments: [{ requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' }] },
    generation: { id: 'g1', jobId: 'j1', title: 'Bộ ảnh đã tạo', revision: 3, outcome: 'REVIEW_REQUIRED', settings,
      assets: [{ id: 'slot', requestedRole: 'hero', effectiveRole: 'hero', revision: 6, jobState: 'REVIEW_REQUIRED',
        current: { id: 'v1', version: 1, reviewState: 'APPROVED', exportEligible: true, createdAt: now, artifact },
        candidate: { id: 'v2', version: 2, reviewState: 'PENDING', exportEligible: false, createdAt: now,
          artifact: { ...artifact, id: 'replacement' } } }],
      contentStatus: 'READY', content: { id: 'copy2', generationId: 'g1', version: 2, source: 'MODEL', locale: 'vi-VN',
        platform: 'instagram', objective: 'consideration', headline: 'Bộ ảnh mới', caption: 'Sản phẩm thật',
        hashtags: ['#Serum'], cta: 'Xem thêm', factIds: [], createdAt: now },
    },
  };
}

const manifest: DesignManifestDto = {
  version: 1, campaignId: 'c1', generationId: 'g1', generatedAt: now,
  assets: [{ assetVersionId: 'v1', artifactId: 'photo', filename: 'hero.png', sha256: artifact.sha256,
    requestedRole: 'hero', effectiveRole: 'hero' }],
  copy: { contentVersionId: 'copy2', filename: 'post.txt', text: 'Bộ ảnh mới' },
};

function start(retry = false, options: { hold?: boolean; copyConflict?: boolean; deliveryFailed?: boolean } = {}) {
  const campaign = fixture();
  const generation = campaign.generation!;
  const slot = generation.assets[0];
  if (options.deliveryFailed) {
    generation.outcome = 'PARTIALLY_COMPLETED';
    slot.jobState = 'FAILED_FINAL';
    slot.current = null;
    slot.candidate = null;
  }
  const job: DesignJobDto = {
    id: 'j1', campaignId: 'c1', generationId: 'g1', operation: 'CAMPAIGN',
    state: retry ? 'FAILED_RETRYABLE' : 'SUCCEEDED', stage: null, simulated: true, revision: 4,
    attempt: 1, updatedAt: now, progress: { total: 1, reviewRequired: 1, ready: 0, failed: 0, pending: 0, cancelled: 0 },
    assets: [{ id: 'work', slotId: 'slot', state: 'REVIEW_REQUIRED', attempt: 1 }],
    contentStatus: 'READY', outcome: 'REVIEW_REQUIRED',
  };
  if (options.hold) job.error = { code: 'DESIGN_WORKER_OUTCOME_UNKNOWN', message: 'Private upstream detail', retryable: true };
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/design-campaign')) return jsonResponse(campaign);
    if (r.path.endsWith('/product')) return jsonResponse({ id: 'serum', projectId: 'p1', name: 'Serum', brand: 'Local brand', category: 'Skincare', description: 'Serum' });
    if (r.path.startsWith('/api/v1/design-artifacts/')) return new Response('abcd', { headers: { 'content-type': 'image/png' } });
    if (r.path === '/api/v1/design-jobs/j1') return jsonResponse(job);
    if (r.path.endsWith('/review')) {
      if ((r.body as { decision: string }).decision === 'APPROVE') {
        slot.current = { ...slot.candidate!, reviewState: 'APPROVED', exportEligible: true };
      }
      slot.candidate = null;
      slot.revision++;
      slot.jobState = 'READY';
      generation.revision++;
      return jsonResponse(slot);
    }
    if (r.path.endsWith('/export')) return jsonResponse(options.deliveryFailed ? { ...manifest, assets: [] } : manifest);
    if (r.method === 'PATCH' && r.path.endsWith('/content')) {
      if (options.copyConflict) {
        generation.content = { ...generation.content!, id: 'new', version: 4, headline: 'Sửa từ tab khác' };
        generation.revision++;
        return jsonResponse({ code: 'DESIGN_REVISION_CONFLICT', message: 'Conflict', details: {}, requestId: 'fixture-copy-conflict', retryable: false }, 409);
      }
      const { fields } = r.body as { fields: Pick<NonNullable<typeof generation.content>, 'headline'|'caption'|'cta'|'hashtags'> };
      generation.content = { ...generation.content!, ...fields, id: 'copy3', version: 3, source: 'USER' };
      generation.revision++;
      return jsonResponse(generation.content);
    }
    if (r.path.endsWith('/regenerate') || r.path.endsWith('/retry')) {
      job.revision++;
      job.state = 'RUNNING';
      return jsonResponse({ campaignId: 'c1', jobId: 'j1', generationId: 'g1', statusUrl: '/api/v1/design-jobs/j1', simulated: true },202);
    }
  });
  mountApp('/app/design-generation/campaign?projectId=p1&generationId=g1');
  return requests;
}

const originalCreate = URL.createObjectURL;
const originalRevoke = URL.revokeObjectURL;
beforeEach(() => {
  setDesignGenerationModeOverrideForTest('backend');
  URL.createObjectURL = vi.fn(() => 'blob:design-' + Math.random());
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  resetBaseline();
  setDesignGenerationModeOverrideForTest(null);
  clearPersistedLiveDesignIds();
  URL.createObjectURL = originalCreate;
  URL.revokeObjectURL = originalRevoke;
});

describe('DG-E03–04 · reviewed delivery', () => {
  it.each(['APPROVE', 'REJECT'] as const)('targets the exact pending replacement for %s and preserves its sibling version', async decision => {
    const requests = start();
    const candidate = await screen.findByAltText('Ảnh chờ duyệt');
    const current = screen.getByTestId('gallery-card-hero').querySelector('img');
    expect(current?.src).not.toEqual(candidate.getAttribute('src'));
    const action = screen.getByRole('button', { name: decision === 'APPROVE' ? 'Duyệt ảnh' : 'Từ chối' });
    fireEvent.click(action);
    await waitFor(() => expect(screen.queryByAltText('Ảnh chờ duyệt')).toBeNull());
    const writes = requests.filter(r => r.method !== 'GET');
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe('/api/v1/design-campaigns/c1/generations/g1/assets/slot/review');
    expect(writes[0].body).toEqual({ expectedSlotRevision: 6, assetVersionId: 'v2', decision });
    expect(writes[0].headers.get('Idempotency-Key')).toBeTruthy();
    expect(screen.getByText('Đã duyệt phiên bản ' + (decision === 'APPROVE' ? '2' : '1'))).toBeInTheDocument();
  });
  it('exports the approved image and saved copy, excluding a pending replacement and any demo value', async () => {
    const requests = start();
    await screen.findByAltText('Ảnh chờ duyệt');
    fireEvent.click(screen.getByTestId('design-primary-action'));
    const modal = within(await screen.findByRole('dialog'));
    fireEvent.click(modal.getByText('Chuẩn bị tệp'));
    await modal.findByText(/hero.png/);
    expect(requests.find(r => r.path.endsWith('/export'))?.body).toEqual({ assetVersionIds: ['v1'], contentVersionId: 'copy2' });
    expect(requests.find(r => r.path.endsWith('/design-campaign'))?.url).toContain('generationId=g1');
  });
  it('rejects mismatched manifests, stale hashes and unapproved images, but allows content-only export', () => {
    const generation = fixture().generation!;
    const pick = { assetVersionIds: ['v1'], contentVersionId: 'copy2' };
    expect(() => verifyManifest({ ...manifest, generationId: 'other' }, 'c1', generation, pick)).toThrow();
    expect(() => verifyManifest({ ...manifest, assets: [{ ...manifest.assets[0], sha256: '0'.repeat(64) }] }, 'c1', generation, pick)).toThrow();
    expect(() => verifyManifest(manifest, 'c1', generation, { ...pick, assetVersionIds: ['v2'] })).toThrow();
    expect(() => verifyManifest({ ...manifest, assets: [] }, 'c1', generation, { ...pick, assetVersionIds: [] })).not.toThrow();
  });
  it('edits the frozen delivery copy and regenerates only content at its new version', async () => {
    const requests = start();
    fireEvent.click(await screen.findByTestId('inspector-tab-marketing'));
    fireEvent.click(screen.getByTestId('marketing-edit-button'));
    fireEvent.change(screen.getByTestId('marketing-headline-input'), { target: { value: 'Tên mới' } });
    fireEvent.click(screen.getByTestId('marketing-save-button'));
    await screen.findByText('Tên mới');
    fireEvent.click(screen.getByTestId('marketing-regenerate-button'));
    await waitFor(() => expect(requests.filter(r => r.method !== 'GET')).toHaveLength(2));
    const writes = requests.filter(r => r.method !== 'GET');
    expect(writes[0].method).toBe('PATCH');
    expect(writes[0].body).toMatchObject({ expectedContentVersion: 2, fields: { headline: 'Tên mới' } });
    expect(writes[1].path).toBe('/api/v1/design-campaigns/c1/generations/g1/content/regenerate');
    expect(writes[1].body).toEqual({ expectedContentVersion: 3 });
  });
  it('regenerates a single slot with its expected revision', async () => {
    const requests = start();
    const button = await screen.findByTestId('gallery-regenerate-hero');
    fireEvent.click(button);
    await waitFor(() => expect(requests.find(r => r.path.endsWith('/slot/regenerate'))?.body).toEqual({ expectedSlotRevision: 6 }));
    expect(requests.filter(r => r.method !== 'GET')).toHaveLength(1);
  });
  it('retries the same job explicitly and never creates a second generation', async () => {
    const requests = start(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Thử lại tác vụ' }));
    await waitFor(() => expect(requests.filter(r => r.method === 'POST').map(r => r.path)).toEqual(['/api/v1/design-jobs/j1/retry']));
  });
  it('blocks automatic replacement and job retry for an unknown worker outcome', async () => {
    const requests = start(true, { hold: true });
    await screen.findByText(/Chưa xác minh được kết quả/);
    expect(screen.queryByText('Thử lại tác vụ')).toBeNull();
    expect(screen.getByTestId('gallery-regenerate-hero')).toBeDisabled();
    expect(screen.queryByText(/Private upstream detail/)).toBeNull();
    expect(requests.every(r => r.method === 'GET')).toBe(true);
  });
  it('keeps the unsaved copy visible after a revision conflict and never replays it against the new version', async () => {
    const requests = start(false, { copyConflict: true });
    fireEvent.click(await screen.findByTestId('inspector-tab-marketing'));
    fireEvent.click(screen.getByTestId('marketing-edit-button'));
    fireEvent.change(screen.getByTestId('marketing-headline-input'), { target: { value: 'Bản đang sửa' } });
    fireEvent.click(screen.getByTestId('marketing-save-button'));
    await screen.findByText(/Bản sửa của bạn vẫn còn/);
    expect(screen.getByTestId('marketing-headline-input')).toHaveValue('Bản đang sửa');
    expect(screen.getByTestId('marketing-save-button')).toBeDisabled();
    expect(requests.filter(r => r.method === 'PATCH')).toHaveLength(1);
  });
  it('prepares only text for partial delivery with a failed image', async () => {
    const requests = start(false, { deliveryFailed: true });
    await screen.findByTestId('gallery-failed-state-hero');
    fireEvent.click(screen.getByTestId('design-primary-action'));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.click(dialog.getByText('Chuẩn bị tệp'));
    await dialog.findByText('Tải nội dung TXT');
    expect(requests.find(r => r.path.endsWith('/export'))?.body).toEqual({ assetVersionIds: [], contentVersionId: 'copy2' });
    expect(requests.some(r => r.path.includes('design-artifacts'))).toBe(false);
  });
  it('isolates ID persistence across actors', () => {
    writePersistedLiveDesignIds({ projectId: 'p1', campaignId: 'c1', activeJobId: 'j1', activeGenerationId: 'g1' }, 'alice');
    expect(readPersistedLiveDesignIds('bob').projectId).toBeNull();
    expect(readPersistedLiveDesignIds('alice').campaignId).toBe('c1');
  });
});
