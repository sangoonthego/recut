import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type {
  DesignCampaignDto,
  DesignProfileRevisionResultDto,
  ProductDto,
  ProductProfileDto,
} from '@/api/design-generation';
import {
  clearPersistedLiveDesignIds,
  setDesignGenerationModeOverrideForTest,
  writePersistedLiveDesignIds,
} from '@/features/design-generation/services/live/mode-config';
import {
  detectIdentityDiscrepancy,
  mapRevisionResultToProduct,
} from '@/features/design-generation/services/live/profile-sync';
import { useDesignGenerationStore } from '@/features/design-generation/store/useDesignGenerationStore';
import { ProductInformationCard } from '@/features/design-generation/ui/product/ProductInformationCard';
import { LiveFactReview } from '@/features/design-generation/ui/LiveFactReview';
import { AppProviders } from '@/app/providers/AppProviders';
import App from '@/App';

const NOW = '2026-12-19T12:00:00.000Z';

function makeCampaign(overrides: Partial<DesignCampaignDto> = {}): DesignCampaignDto {
  return {
    draft: {
      id: 'dc_c02_1',
      projectId: 'proj_c02_1',
      productId: 'prod_c02_1',
      revision: 3,
      state: 'READY',
      title: 'Discoloration Corecting Serum',
      referenceIds: ['med_1'],
      primaryMediaId: 'med_1',
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
        includeContent: true,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
      profile: {
        id: 'prof_v1',
        version: 1,
        visualProfileId: 'vp_v1',
        confirmedAt: NOW,
      },
    },
    references: [
      {
        id: 'med_1',
        projectId: 'proj_c02_1',
        productId: 'prod_c02_1',
        role: 'hero',
        mediaType: 'image/jpeg',
        sizeBytes: 42000,
        sha256: 'a'.repeat(64),
        originalFilename: 'serum-front.jpg',
        createdAt: NOW,
      },
    ],
    analysis: null,
    eligibility: {
      digest: 'e'.repeat(64),
      assignments: [
        { requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' },
        { requestedRole: 'packaging', effectiveRole: 'alternate-hero', status: 'FALLBACK', reason: 'MISSING_PACKAGING' },
        { requestedRole: 'lifestyle', effectiveRole: 'lifestyle', status: 'ELIGIBLE' },
        { requestedRole: 'artistic', effectiveRole: 'artistic', status: 'ELIGIBLE' },
        { requestedRole: 'texture', effectiveRole: null, status: 'INELIGIBLE', reason: 'MISSING_TEXTURE' },
      ],
    },
    activeJobIds: [],
    generation: null,
    ...overrides,
  };
}

describe('RECUT-DG-STEP1-CLOSURE-02 — Human-Guided Product Understanding & Lightweight Profile Revision', () => {
  beforeEach(() => {
    useDesignGenerationStore.getState().resetCampaign();
    useDesignGenerationStore.persist.clearStorage();
    clearPersistedLiveDesignIds();
    URL.createObjectURL = vi.fn(() => 'blob:mock-step1');
    URL.revokeObjectURL = vi.fn();
    window.scrollTo = vi.fn();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    setDesignGenerationModeOverrideForTest(null);
    vi.restoreAllMocks();
  });

  it('STEP1-RETRY-01 restores a retryable job and retries that job from the primary action', async () => {
    setDesignGenerationModeOverrideForTest('backend');
    const fixture = makeCampaign();
    const campaign = {
      ...fixture,
      draft: { ...fixture.draft, state: 'DRAFT', profile: null },
      analysisJobId: 'job_saved',
    };
    let state = 'FAILED_RETRYABLE';
    let revision = 3;
    const writes: string[] = [];
    const jobPath = '/api/v1/design-jobs/job_saved';
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
      status, headers: { 'content-type': 'application/json' },
    });
    const error = { code: 'RATE_LIMITED', message: 'Provider rate limit.', details: {}, requestId: 'fixture', retryable: true };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const path = new URL(String(input), 'http://localhost').pathname;
      const method = init?.method ?? 'GET';
      if (method !== 'GET') writes.push(method + ' ' + path);
      if (path === '/api/v1/me') return json({ id: 'demo', role: 'marketer', status: 'active', email: 'demo@example.invalid' });
      if (path.endsWith('/design-campaign')) return json({ ...campaign, activeJobIds: state === 'QUEUED' || state === 'RUNNING' ? ['job_saved'] : [] });
      if (path.endsWith('/product')) return json({
        id: 'prod_c02_1', projectId: 'proj_c02_1', name: 'Serum', brand: 'Good Molecules',
        category: 'Skincare', description: 'Original product info', benefits: [], createdAt: NOW, updatedAt: NOW,
      });
      if (path.endsWith('/content')) return new Response(new Blob(['photo'], { type: 'image/jpeg' }));
      if (path === jobPath) return json({
        id: 'job_saved', campaignId: 'dc_c02_1', operation: 'ANALYSIS', generationId: null,
        state, revision, attempt: state === 'RUNNING' ? 2 : 1, simulated: false, updatedAt: NOW,
        stage: state === 'RUNNING' ? 'ANALYZING' : null,
        ...(state === 'FAILED_RETRYABLE' && { error }),
        ...(state === 'FAILED_FINAL' && { error: { ...error, retryable: false } }),
      });
      if (path === jobPath + '/retry') {
        if (writes.length === 1) return json({ ...error, code: 'SERVICE_UNAVAILABLE' }, 503);
        state = 'QUEUED';
        revision++;
        return json({ campaignId: 'dc_c02_1', jobId: 'job_saved', generationId: null, statusUrl: jobPath, simulated: false }, 202);
      }
      return json({ ...error, code: 'FORBIDDEN' }, 403);
    });

    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_c02_1');
    render(<AppProviders><App /></AppProviders>);
    const retryAction = () => waitFor(() => {
      const button = screen.getByTestId('design-primary-action');
      expect(button).toHaveTextContent('Thử lại phân tích');
      expect(button).toBeEnabled();
      return button;
    }, { timeout: 6000 });
    fireEvent.click(await retryAction());
    expect(screen.getByTestId('dedicated-analysis-view')).toHaveAttribute('data-analysis-view-mode', 'failed');
    await screen.findByRole('button', { name: 'Tải lại' });
    const retry = await retryAction();
    fireEvent.click(retry);
    fireEvent.click(retry);
    await screen.findByText('Đang chờ xử lý…');
    expect(screen.queryByRole('button', { name: 'Tải lại' })).toBeNull();
    expect(writes).toEqual(Array(2).fill('POST ' + jobPath + '/retry'));

    state = 'RUNNING';
    revision++;
    await waitFor(() => expect(screen.getByTestId('visual-intelligence-scanner')).toHaveTextContent('Đang phân tích ảnh đại diện…'), { timeout: 3500 });
    state = 'FAILED_FINAL';
    revision++;
    await screen.findByText(/Hãy kiểm tra thông tin và ảnh trước khi phân tích lại/, {}, { timeout: 3500 });
    expect(screen.getByTestId('design-primary-action')).toHaveTextContent('Phân tích sản phẩm');
    // Chỉnh sửa thông tin returns cleanly to the preserved input form with a single canonical analysis action
    fireEvent.click(screen.getByTestId('analysis-edit-input-button'));
    expect(await screen.findByTestId('design-primary-action')).toHaveTextContent('Phân tích sản phẩm');
    expect(screen.queryByTestId('analyze-product-button')).toBeNull();
    expect(writes).toHaveLength(2);
  }, 15_000);

  it('renders Basic Product Information card matching CLOSURE-02 hierarchy with zero hardcoded values, optional benefits chips, and truthful AI footer', () => {
    const onUpdateProduct = vi.fn();
    const onAddBenefit = vi.fn();
    const onRemoveBenefit = vi.fn();
    render(
      <ProductInformationCard
        product={{
          name: '',
          brand: '',
          category: '',
          description: '',
          benefits: [],
          visualAttributes: [],
          colorPalette: [],
          confirmed: false,
        }}
        validation={{ canContinue: false, errors: {} }}
        showValidationErrors={false}
        isBackendMode={true}
        isAnalyzing={false}
        busy={false}
        needsReview={false}
        confirmed={false}
        confirmedProfileMeta={null}
        hasError={false}
        editedSinceConfirm={false}
        analysisNotice={null}
        reviewSlot={null}
        onAnalyze={vi.fn()}
        onDismissAnalysisNotice={vi.fn()}
        onUpdateProduct={onUpdateProduct}
        onAddBenefit={onAddBenefit}
        onRemoveBenefit={onRemoveBenefit}
        onUpdateBenefit={vi.fn()}
        onAddVisualAttribute={vi.fn()}
        onRemoveVisualAttribute={vi.fn()}
      />,
    );

    expect(screen.getByText('Thông tin cơ bản')).toBeTruthy();
    expect(screen.getByTestId('product-info-subtitle').textContent).toBe(
      'Giúp AI hiểu chính xác sản phẩm của bạn.',
    );
    expect((screen.getByTestId('design-product-brand') as HTMLInputElement).value).toBe('');
    expect((screen.getByTestId('design-product-name') as HTMLInputElement).value).toBe('');
    expect((screen.getByTestId('design-product-category') as HTMLSelectElement).value).toBe('');
    expect(screen.getByTestId('product-info-ai-footer').textContent).toContain(
      'AI sẽ tự phân tích bao bì, màu sắc, hình dáng và các đặc trưng thị giác từ ảnh tham chiếu.',
    );
    expect(
      (screen.getByTestId('design-product-description') as HTMLTextAreaElement).placeholder,
    ).toBe('Thành phần nổi bật hoặc thông tin chính thức khác về sản phẩm...');

    // Add optional benefit using + Thêm công dụng button and Enter key
    fireEvent.click(screen.getByTestId('open-add-benefit-button'));
    const benefitInput = screen.getByTestId('add-benefit-input');
    fireEvent.change(benefitInput, { target: { value: 'Hỗ trợ làm đều màu da' } });
    fireEvent.keyDown(benefitInput, { key: 'Enter' });
    expect(onAddBenefit).toHaveBeenCalledWith('Hỗ trợ làm đều màu da');

    // Canonical category selection maps cleanly to Skincare / Cosmetics
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Cosmetics' } });
    expect(onUpdateProduct).toHaveBeenCalledWith({ category: 'Cosmetics' });
  });

  it('detects identity matches and explicit conflicts in LiveFactReview without silently overwriting user input', () => {
    expect(
      detectIdentityDiscrepancy(
        { field: 'brand', value: 'GOOD MOLECULES' },
        { brand: 'Good Molecules', name: 'Serum', category: 'Skincare' },
      ),
    ).toEqual({ status: 'match', userValue: 'Good Molecules' });

    expect(
      detectIdentityDiscrepancy(
        { field: 'brand', value: 'The Ordinary' },
        { brand: 'Good Molecules', name: 'Serum', category: 'Skincare' },
      ),
    ).toEqual({ status: 'conflict', userValue: 'Good Molecules' });

    const onChange = vi.fn();
    render(
      <MemoryRouter>
        <LiveFactReview
          analysis={{
            id: 'an_conflict_1',
            sourceDraftRevision: 2,
            identityDigest: 'f'.repeat(64),
            facts: [
              {
                factId: 'f_brand_conflict',
                field: 'brand',
                value: 'The Ordinary',
                origin: 'OBSERVED',
                evidence: [{ mediaId: 'med_1', observation: 'Nhãn bị mờ một phần ở góc chụp' }],
              },
              {
                factId: 'f_name_match',
                field: 'name',
                value: 'Discoloration Correcting Serum',
                origin: 'OBSERVED',
                evidence: [{ mediaId: 'med_1', observation: 'Tên sản phẩm in trên nhãn chính' }],
              },
            ],
            missingFields: ['ingredients'],
          }}
          references={[]}
          decisions={[]}
          change={onChange}
          busy={false}
          userProduct={{
            brand: 'Good Molecules',
            name: 'Discoloration Correcting Serum',
            category: 'Skincare',
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('fact-user-match-f_name_match').textContent).toContain('Khớp thông tin đã nhập');
    const conflictBox = screen.getByTestId('fact-user-conflict-f_brand_conflict');
    expect(conflictBox.textContent).toContain(
      'Thông tin trên ảnh khác với thông tin bạn đã nhập. Vui lòng kiểm tra lại.',
    );
    expect(conflictBox.textContent).toContain('Good Molecules');

    // Clicking "Giữ thông tin đã nhập" triggers REJECT on the conflicting AI observation so user input is preserved
    fireEvent.click(within(conflictBox).getByTestId('fact-keep-user-f_brand_conflict'));
    expect(onChange).toHaveBeenCalledWith([{ factId: 'f_brand_conflict', action: 'REJECT' }]);
  });

  it('executes lightweight profile revision V1 -> V2 with zero VLM calls, handles REANALYSIS_REQUIRED safely, and recovers on failure', async () => {
    setDesignGenerationModeOverrideForTest('backend');
    writePersistedLiveDesignIds(
      { projectId: 'proj_c02_1', campaignId: 'dc_c02_1', activeJobId: null, activeGenerationId: null },
      'demo',
    );

    let analysisCalls = 0;
    let revisionCalls = 0;
    let mode: 'revise' | 'reanalyze' | 'fail' = 'fail';

    let activeCampaign = makeCampaign();
    const productV1: ProductDto = {
      id: 'prod_c02_1',
      projectId: 'proj_c02_1',
      name: 'Discoloration Corecting Serum',
      brand: 'GOOD MOLECULES',
      category: 'Skincare',
      productType: 'Serum',
      description: 'Tinh chất dưỡng da 30 mL.',
      benefits: ['Hỗ trợ làm đều màu da'],
      ingredients: [],
      claims: [],
      createdAt: NOW,
      updatedAt: NOW,
    };
    const profiles = new Map<string, ProductProfileDto>([
      [
        'prof_v1',
        {
          id: 'prof_v1',
          projectId: 'proj_c02_1',
          productId: 'prod_c02_1',
          version: 1,
          status: 'approved',
          confirmedAt: NOW,
          facts: {
            name: 'Discoloration Corecting Serum',
            brand: 'GOOD MOLECULES',
            category: 'Skincare',
            productType: 'Serum',
            summary: 'Tinh chất dưỡng da 30 mL.',
            benefits: ['Hỗ trợ làm đều màu da'],
            ingredients: [],
            claims: [],
            usps: [],
            useCases: [],
            evidence: [],
          },
          provenance: {
            provider: 'groq-managed',
            modelVersion: 'qwen/qwen3.8-27b',
            promptVersion: 'v1',
            configurationVersion: 'rev-1',
            inputDigest: 'b'.repeat(64),
            simulated: false,
            createdAt: NOW,
          },
          createdAt: NOW,
        },
      ],
    ]);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v1/me')) {
        return new Response(
          JSON.stringify({ id: 'demo', role: 'marketer', status: 'active', email: 'demo@example.invalid', fullName: 'Demo' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }

      if (url.includes('/api/v1/projects/proj_c02_1/design-campaign')) {
        return new Response(JSON.stringify(activeCampaign), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/v1/projects/proj_c02_1/product') && method === 'GET') {
        return new Response(JSON.stringify(productV1), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/v1/product-profiles/')) {
        const id = url.split('/api/v1/product-profiles/')[1]?.split('?')[0] ?? '';
        return new Response(JSON.stringify(profiles.get(id)), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/v1/product-media/')) {
        return new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { 'content-type': 'image/png' },
        });
      }
      if (url.includes('/analyses') && method === 'POST') {
        analysisCalls += 1;
        return new Response(JSON.stringify({ jobId: 'job_an_2', campaignId: 'dc_c02_1', statusUrl: '/api/v1/design-jobs/job_an_2', state: 'QUEUED' }), {
          status: 202,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/profile-revisions') && method === 'POST') {
        revisionCalls += 1;
        if (mode === 'fail') {
          return new Response(
            JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Temporary database error', retryable: true } }),
            { status: 500, headers: { 'content-type': 'application/json' } },
          );
        }
        if (mode === 'reanalyze') {
          const result: DesignProfileRevisionResultDto = {
            outcome: 'REANALYSIS_REQUIRED',
            classification: 'MATERIAL_IDENTITY_CHANGE',
            reanalyzeRequired: true,
            changedFields: ['category'],
            reason: 'Thay đổi danh mục chuẩn (Skincare / Cosmetics) làm thay đổi danh tính sản phẩm.',
            profile: activeCampaign.draft.profile!,
            draftRevision: activeCampaign.draft.revision,
            approvedFacts: {
              name: 'Discoloration Corecting Serum',
              brand: 'GOOD MOLECULES',
              category: 'Skincare',
              productType: 'Serum',
              summary: 'Tinh chất dưỡng da 30 mL.',
              benefits: ['Hỗ trợ làm đều màu da'],
            },
          };
          return new Response(JSON.stringify(result), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        const v2Ref = { id: 'prof_v2', version: 2, visualProfileId: 'vp_v2', confirmedAt: NOW };
        const result: DesignProfileRevisionResultDto = {
          outcome: 'REVISED',
          classification: 'TEXTUAL_CORRECTION',
          reanalyzeRequired: false,
          changedFields: ['brand', 'name', 'summary'],
          reason: null,
          profile: v2Ref,
          draftRevision: 4,
          approvedFacts: {
            name: 'Discoloration Correcting Serum',
            brand: 'Good Molecules',
            category: 'Skincare',
            productType: 'Serum',
            summary: 'Tinh chất dưỡng da 30 mL không hương liệu.',
            benefits: ['Hỗ trợ làm đều màu da'],
          },
        };
        activeCampaign = {
          ...activeCampaign,
          draft: { ...activeCampaign.draft, revision: 4, profile: v2Ref },
        };
        profiles.set('prof_v2', {
          ...profiles.get('prof_v1')!,
          id: 'prof_v2',
          version: 2,
          facts: {
            ...profiles.get('prof_v1')!.facts,
            ...result.approvedFacts,
            productType: result.approvedFacts.productType ?? undefined,
          },
        });
        return new Response(JSON.stringify(result), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_c02_1');
    render(
      <AppProviders>
        <App />
      </AppProviders>,
    );

    await waitFor(
      () => {
        expect(screen.getByTestId('confirmed-product-brand').textContent).toBe('GOOD MOLECULES');
        expect(screen.getByTestId('confirmed-profile-version').textContent).toContain('#1');
      },
      { timeout: 4000 },
    );

    // 1. Failed revision recovers safely without false success
    fireEvent.click(screen.getByTestId('edit-confirmed-profile-button'));
    fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'Good Molecules' } });
    fireEvent.change(screen.getByTestId('design-product-name'), {
      target: { value: 'Discoloration Correcting Serum' },
    });
    fireEvent.click(screen.getByTestId('save-confirmed-revision-button'));
    await waitFor(() => expect(revisionCalls).toBe(1));
    expect(screen.queryByTestId('profile-revision-success')).toBeNull();
    expect(screen.getByTestId('save-confirmed-revision-button')).toBeTruthy();

    // 2. Material identity change -> REANALYSIS_REQUIRED preserves V1 intact
    mode = 'reanalyze';
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Cosmetics' } });
    fireEvent.click(screen.getByTestId('save-confirmed-revision-button'));
    await waitFor(() => {
      expect(screen.getByTestId('revision-reanalysis-required').textContent).toContain(
        'Thay đổi này ảnh hưởng đến thông tin nhận diện sản phẩm. Cần phân tích lại ảnh để tiếp tục.',
      );
    });
    expect(analysisCalls).toBe(0);

    // 3. Eligible textual correction -> REVISED V2 with zero VLM calls and Step 2 remaining accessible
    mode = 'revise';
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
    fireEvent.change(screen.getByTestId('design-product-description'), {
      target: { value: 'Tinh chất dưỡng da 30 mL không hương liệu.' },
    });
    fireEvent.click(screen.getByTestId('save-confirmed-revision-button'));

    await waitFor(() => {
      expect(screen.getByTestId('confirmed-product-brand').textContent).toBe('Good Molecules');
    });
    expect(screen.getByTestId('confirmed-product-name').textContent).toBe('Discoloration Correcting Serum');
    expect(screen.getByTestId('confirmed-profile-version').textContent).toContain('#2');
    expect(screen.getByTestId('profile-revision-success').textContent).toContain(
      'Thông tin sản phẩm đã được cập nhật.',
    );
    expect(analysisCalls).toBe(0);

    // Verify mapRevisionResultToProduct pure parity
    const mapped = mapRevisionResultToProduct({
      outcome: 'REVISED',
      classification: 'TEXTUAL_CORRECTION',
      reanalyzeRequired: false,
      changedFields: ['brand'],
      reason: null,
      profile: { id: 'prof_v2', version: 2, visualProfileId: 'vp_v2', confirmedAt: NOW },
      draftRevision: 4,
      approvedFacts: {
        name: 'Discoloration Correcting Serum',
        brand: 'Good Molecules',
        category: 'Skincare',
        productType: 'Serum',
        summary: 'Tinh chất dưỡng da 30 mL không hương liệu.',
        benefits: ['Hỗ trợ làm đều màu da'],
      },
    });
    expect(mapped.canonicalCategory).toBe('Skincare');
    expect(mapped.productType).toBe('Serum');
    expect(mapped.productPatch.confirmed).toBe(true);

    // Navigating to Step 2 succeeds immediately without re-running VLM
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
    });
    expect(analysisCalls).toBe(0);
  });

  it('hydrates canonical ProductProfile V2 (not stale ProductInput V1) when reloading directly on Step 2', async () => {
    setDesignGenerationModeOverrideForTest('backend');
    writePersistedLiveDesignIds(
      { projectId: 'proj_c02_1', campaignId: 'dc_c02_1', activeJobId: null, activeGenerationId: null },
      'demo',
    );

    writePersistedLiveDesignIds({ projectId: 'proj_c02_1', campaignId: 'dc_c02_1', activeJobId: 'job_old', activeGenerationId: null }, 'demo');
    const v2Campaign = makeCampaign({
      draft: {
        ...makeCampaign().draft,
        revision: 4,
        title: 'Discoloration Correcting Serum',
        profile: { id: 'prof_v2', version: 2, visualProfileId: 'vp_v2', confirmedAt: NOW },
      },
    });
    const staleProduct: ProductDto = {
      id: 'prod_c02_1',
      projectId: 'proj_c02_1',
      name: 'Discoloration Corecting Serum',
      brand: 'GOOD MOLECULES',
      category: 'Skincare',
      productType: 'Serum',
      description: 'Old draft description',
      benefits: [],
      ingredients: [],
      claims: [],
      createdAt: NOW,
      updatedAt: NOW,
    };
    const profileV2: ProductProfileDto = {
      id: 'prof_v2',
      projectId: 'proj_c02_1',
      productId: 'prod_c02_1',
      version: 2,
      status: 'approved',
      confirmedAt: NOW,
      facts: {
        name: 'Discoloration Correcting Serum',
        brand: 'Good Molecules',
        category: 'Skincare',
        productType: 'Serum',
        summary: 'Tinh chất dưỡng da 30 mL đã hiệu đính.',
        benefits: ['Hỗ trợ làm đều màu da'],
        ingredients: [],
        claims: [],
        usps: [],
        useCases: [],
        evidence: [],
        missingFields: [],
      },
      provenance: {
        provider: 'groq-managed',
        modelVersion: 'qwen/qwen3.8-27b',
        promptVersion: 'v1',
        configurationVersion: 'rev-1',
        inputDigest: 'b'.repeat(64),
        simulated: false,
        createdAt: NOW,
      },
    };

    const writes: string[] = [];
    let profileUnavailable = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const path = new URL(url, 'http://localhost').pathname;
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        writes.push(method + ' ' + path);
        return new Response(JSON.stringify({ code: 'FORBIDDEN', message: 'Outside Step 1 acceptance scope.', details: {}, requestId: 'fixture', retryable: false }), {
          status: 403, headers: { 'content-type': 'application/json' },
        });
      }
      if (path.endsWith('/design-jobs/job_old')) {
        return new Response(JSON.stringify({
          id: 'job_old', campaignId: 'dc_c02_1', operation: 'ANALYSIS', generationId: null,
          state: 'FAILED_FINAL', revision: 3, attempt: 1, simulated: false, stage: null,
          updatedAt: '2026-12-19T11:59:00.000Z',
          error: { code: 'DESIGN_CAPABILITY_INVALID_OUTPUT', message: 'Old analysis failure', details: {}, requestId: 'previous', retryable: false },
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v1/me')) {
        return new Response(
          JSON.stringify({ id: 'demo', role: 'marketer', status: 'active', email: 'demo@example.invalid', fullName: 'Demo' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/projects/proj_c02_1/design-campaign')) {
        return new Response(JSON.stringify(v2Campaign), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v1/projects/proj_c02_1/product')) {
        return new Response(JSON.stringify(staleProduct), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v1/product-profiles/prof_v2')) {
        if (profileUnavailable) return new Response(JSON.stringify({ code: 'SERVICE_UNAVAILABLE' }), {
          status: 503, headers: { 'content-type': 'application/json' },
        });
        return new Response(JSON.stringify(profileV2), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v1/product-media/')) {
        return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'content-type': 'image/png' } });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    window.history.pushState({}, '', '/app/design-generation/direction?projectId=proj_c02_1');
    render(
      <AppProviders>
        <App />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      expect(screen.getByTestId('step-direction-studio').textContent).toContain('Discoloration Correcting Serum');
    });
    expect(screen.getByTestId('step-direction-studio').textContent).not.toContain('Discoloration Corecting Serum');

    // STEP1-REENTRY-01: ordinary re-entry uses the pin and leaves the historical failure in history.
    fireEvent.click(screen.getByTestId('design-step-product'));
    const profileVersion = await screen.findByTestId('confirmed-profile-version');
    expect(profileVersion).toHaveTextContent('#2');
    expect(screen.queryByText(/Phân tích không hoàn tất và tác vụ này đã kết thúc/)).toBeNull();
    expect(writes).toEqual([]);

    const analyze = screen.getByRole('button', { name: 'Phân tích lại' });
    fireEvent.click(analyze);
    fireEvent.click(analyze);
    expect(await screen.findByText(/Không thể phân tích lại sản phẩm.*không được phép/)).toBeVisible();
    expect(writes).toEqual(['POST /api/v1/design-campaigns/dc_c02_1/analyses']);
    expect(screen.getByTestId('confirmed-profile-version')).toHaveTextContent('#2');

    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('step-direction-studio');
    expect(screen.queryByText(/Không thể phân tích lại sản phẩm/)).toBeNull();
    fireEvent.click(screen.getByTestId('design-step-product'));
    expect(await screen.findByTestId('confirmed-profile-version')).toHaveTextContent('#2');
    expect(screen.queryByText(/Không thể phân tích lại sản phẩm/)).toBeNull();
    expect(screen.getByText('Tinh chất dưỡng da 30 mL đã hiệu đính.')).toBeVisible();
    expect(writes).toHaveLength(1);

    cleanup();
    profileUnavailable = true;
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_c02_1');
    render(<AppProviders><App /></AppProviders>);
    expect(await screen.findByText('Không thể tải hồ sơ đã xác nhận.')).toBeVisible();
    expect(screen.queryByText('Old draft description')).toBeNull();
    expect(screen.queryByTestId('confirmed-product-summary')).toBeNull();
    profileUnavailable = false;
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại' }));
    expect(await screen.findByTestId('confirmed-profile-version')).toHaveTextContent('#2');
    expect(screen.getByText('Tinh chất dưỡng da 30 mL đã hiệu đính.')).toBeVisible();
    expect(writes).toHaveLength(1);
  });

  it('queues multiple selected files before basic info with local previews and auto-uploads all of them on Analyze', async () => {
    setDesignGenerationModeOverrideForTest('backend');
    let uploadedFilesCount = 0;
    let analysisRequests = 0;
    let draftRevision = 1;
    const refs: DesignCampaignDto['references'] = [];
    let releaseUploads!: () => void;
    const uploadsReady = new Promise<void>((resolve) => { releaseUploads = resolve; });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('/api/v1/me')) {
        return new Response(
          JSON.stringify({ id: 'demo', role: 'marketer', status: 'active', email: 'demo@example.invalid', fullName: 'Demo' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/projects') && method === 'POST') {
        return new Response(JSON.stringify({ id: 'proj_multi', name: 'Serum', createdAt: NOW }), {
          status: 201, headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/v1/projects/proj_multi/product') && !url.includes('product-media')) {
        return new Response(
          JSON.stringify({ id: 'prod_multi', projectId: 'proj_multi', name: 'Serum', brand: 'Good Molecules', category: 'Skincare', description: 'Good Molecules Serum', benefits: [], ingredients: [], claims: [], createdAt: NOW, updatedAt: NOW }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/projects/proj_multi/product-media') && method === 'POST') {
        uploadedFilesCount += 1;
        await uploadsReady;
        const item = {
          id: `med_${uploadedFilesCount}`,
          projectId: 'proj_multi',
          productId: 'prod_multi',
          role: uploadedFilesCount === 1 ? 'hero' as const : 'gallery' as const,
          mediaType: 'image/png' as const,
          sizeBytes: 128,
          sha256: 'a'.repeat(64),
          originalFilename: `photo-${uploadedFilesCount}.png`,
          createdAt: NOW,
        };
        refs.push(item);
        return new Response(JSON.stringify(item), { status: 201, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v1/product-media/')) {
        return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'content-type': 'image/png' } });
      }
      if (url.includes('/api/v1/projects/proj_multi/design-campaign')) {
        return new Response(
          JSON.stringify({
            ...makeCampaign(),
            draft: {
              ...makeCampaign().draft,
              id: 'dc_multi',
              projectId: 'proj_multi',
              productId: 'prod_multi',
              revision: draftRevision,
              state: 'DRAFT',
              profile: null,
              referenceIds: refs.map((r) => r.id),
              primaryMediaId: refs[0]?.id ?? null,
            },
            references: [...refs],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/design-campaigns/dc_multi') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        draftRevision += 1;
        return new Response(
          JSON.stringify({
            ...makeCampaign().draft,
            id: 'dc_multi',
            projectId: 'proj_multi',
            productId: 'prod_multi',
            revision: draftRevision,
            state: 'DRAFT',
            profile: null,
            referenceIds: body.referenceIds ?? refs.map((r) => r.id),
            primaryMediaId: body.primaryMediaId ?? refs[0]?.id ?? null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/design-campaigns/dc_multi/analyses') && method === 'POST') {
        expect(refs).toHaveLength(2);
        analysisRequests += 1;
        return new Response(
          JSON.stringify({ campaignId: 'dc_multi', jobId: 'job_multi_1', generationId: null, statusUrl: '/api/v1/design-jobs/job_multi_1', simulated: false }),
          { status: 202, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/design-jobs/job_multi_1')) {
        return new Response(
          JSON.stringify({ id: 'job_multi_1', campaignId: 'dc_multi', generationId: null, operation: 'ANALYSIS', state: 'RUNNING', stage: 'ANALYZING', attempt: 1, revision: 1, simulated: false, updatedAt: NOW }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    window.history.pushState({}, '', '/app/design-generation/product');
    render(
      <AppProviders>
        <App />
      </AppProviders>,
    );

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 });
    const file1 = new File([new Uint8Array([137, 80, 78, 71])], 'serum031.png', { type: 'image/png' });
    const file2 = new File([new Uint8Array([137, 80, 78, 71])], 'serum035.png', { type: 'image/png' });

    // Select 1st file, then 2nd file BEFORE filling brand/name/category -> both remain queued with previews!
    fireEvent.change(fileInput, { target: { files: [file1] } });
    fireEvent.change(fileInput, { target: { files: [file2] } });
    await waitFor(() => {
      for (const name of ['serum031.png', 'serum035.png']) {
        const card = within(screen.getByTestId(`pending-upload-card-${name}`));
        expect(card.getByRole('img', { name })).toHaveAttribute('src', 'blob:mock-step1');
        expect(card.getByText('Chờ tải lên')).toBeVisible();
      }
    });
    expect(uploadedFilesCount).toBe(0);

    // Fill required basic info and click Analyze -> auto-uploads BOTH pending files then calls /analyses!
    fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'Good Molecules' } });
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
    fireEvent.change(screen.getByTestId('design-product-name'), { target: { value: 'Discoloration Correcting Serum' } });

    await waitFor(() => expect(screen.getByTestId('design-primary-action')).toBeEnabled());
    const analyze = screen.getByTestId('design-primary-action');
    fireEvent.click(analyze);
    await waitFor(() => expect(uploadedFilesCount).toBe(1));
    expect(screen.getByText('Đang tải lên 2 ảnh sản phẩm…')).toBeVisible();
    fireEvent.click(analyze);
    expect(uploadedFilesCount).toBe(1);
    expect(analysisRequests).toBe(0);
    releaseUploads();

    await waitFor(() => expect(analysisRequests).toBe(1));
    expect(uploadedFilesCount).toBe(2);
  });

  it('supports simultaneous multi-file selection, removing a pending file, max-10 limit, partial upload failure preservation, and safe recovery', async () => {
    setDesignGenerationModeOverrideForTest('backend');
    let failSecond = true;
    let uploadAttempt = 0;
    let analysisCalls = 0;
    let draftRevision = 1;
    const refs: DesignCampaignDto['references'] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? 'GET').toUpperCase();
      if (url.includes('/api/v1/me')) {
        return new Response(
          JSON.stringify({ id: 'demo', role: 'marketer', status: 'active', email: 'demo@example.invalid', fullName: 'Demo' }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/projects') && method === 'POST') {
        return new Response(JSON.stringify({ id: 'proj_part', name: 'Serum', createdAt: NOW }), {
          status: 201, headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/v1/projects/proj_part/product') && !url.includes('product-media')) {
        return new Response(
          JSON.stringify({ id: 'prod_part', projectId: 'proj_part', name: 'Serum', brand: 'Good Molecules', category: 'Skincare', description: 'Good Molecules Serum', benefits: [], ingredients: [], claims: [], createdAt: NOW, updatedAt: NOW }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/projects/proj_part/product-media') && method === 'POST') {
        uploadAttempt += 1;
        if (uploadAttempt === 2 && failSecond) {
          return new Response(
            JSON.stringify({ error: { code: 'STORAGE_UNAVAILABLE', message: 'Temporary Cloudinary error', retryable: true } }),
            { status: 503, headers: { 'content-type': 'application/json' } },
          );
        }
        const id = `med_p_${refs.length + 1}`;
        const item = {
          id,
          projectId: 'proj_part',
          productId: 'prod_part',
          role: refs.length === 0 ? 'hero' as const : 'gallery' as const,
          mediaType: 'image/png' as const,
          sizeBytes: 128,
          sha256: 'b'.repeat(64),
          originalFilename: `uploaded-${refs.length + 1}.png`,
          createdAt: NOW,
        };
        refs.push(item);
        return new Response(JSON.stringify(item), { status: 201, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/api/v1/product-media/')) {
        return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'content-type': 'image/png' } });
      }
      if (url.includes('/api/v1/projects/proj_part/design-campaign')) {
        return new Response(
          JSON.stringify({
            ...makeCampaign(),
            draft: {
              ...makeCampaign().draft,
              id: 'dc_part',
              projectId: 'proj_part',
              productId: 'prod_part',
              revision: draftRevision,
              state: 'DRAFT',
              profile: null,
              referenceIds: refs.map((r) => r.id),
              primaryMediaId: refs[0]?.id ?? null,
            },
            references: [...refs],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/design-campaigns/dc_part') && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}'));
        draftRevision += 1;
        return new Response(
          JSON.stringify({
            ...makeCampaign().draft,
            id: 'dc_part',
            projectId: 'proj_part',
            productId: 'prod_part',
            revision: draftRevision,
            state: 'DRAFT',
            profile: null,
            referenceIds: body.referenceIds ?? refs.map((r) => r.id),
            primaryMediaId: body.primaryMediaId ?? refs[0]?.id ?? null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/v1/design-campaigns/dc_part/analyses') && method === 'POST') {
        analysisCalls += 1;
        return new Response(
          JSON.stringify({ campaignId: 'dc_part', jobId: 'job_p_1', generationId: null, statusUrl: '/api/v1/design-jobs/job_p_1', simulated: false }),
          { status: 202, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/v1/design-jobs/job_p_1')) {
        return new Response(
          JSON.stringify({ id: 'job_p_1', campaignId: 'dc_part', generationId: null, operation: 'ANALYSIS', state: 'RUNNING', stage: 'ANALYZING', attempt: 1, revision: 1, simulated: false, updatedAt: NOW }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    window.history.pushState({}, '', '/app/design-generation/product');
    render(
      <AppProviders>
        <App />
      </AppProviders>,
    );

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 });
    const pngBytes = new Uint8Array([137, 80, 78, 71]);
    const files3 = [
      new File([pngBytes], 'a.png', { type: 'image/png', lastModified: 1 }),
      new File([pngBytes], 'b.png', { type: 'image/png', lastModified: 2 }),
      new File([pngBytes], 'c.png', { type: 'image/png', lastModified: 3 }),
    ];

    // Simultaneous multi-file selection before basic info -> all 3 previews shown
    fireEvent.change(fileInput, { target: { files: files3 } });
    await waitFor(() => {
      expect(screen.getByTestId('pending-upload-card-a.png')).toBeTruthy();
      expect(screen.getByTestId('pending-upload-card-b.png')).toBeTruthy();
      expect(screen.getByTestId('pending-upload-card-c.png')).toBeTruthy();
    });

    // Remove individual pending file (c.png)
    fireEvent.click(screen.getByLabelText('Gỡ ảnh chờ tải lên c.png'));
    expect(screen.queryByTestId('pending-upload-card-c.png')).toBeNull();

    // Enforce max-10 limit (selecting 9 more when 2 already pending rejects the 11th)
    const extra9 = Array.from({ length: 9 }, (_, i) =>
      new File([pngBytes], `extra-${i}.png`, { type: 'image/png', lastModified: 100 + i }),
    );
    fireEvent.change(fileInput, { target: { files: extra9 } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-upload-errors').textContent).toContain('tối đa 10 ảnh');
    });
    // Remove extra pending files so we test partial failure cleanly with a.png and b.png
    for (let i = 0; i < 8; i += 1) {
      const btn = screen.queryByLabelText(`Gỡ ảnh chờ tải lên extra-${i}.png`);
      if (btn) fireEvent.click(btn);
    }

    // Fill basic info and click Analyze -> a.png succeeds, b.png fails (503) -> a.png preserved, analysis blocked!
    fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'Good Molecules' } });
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
    fireEvent.change(screen.getByTestId('design-product-name'), { target: { value: 'Discoloration Correcting Serum' } });
    fireEvent.click(screen.getByTestId('design-primary-action'));

    await waitFor(() => {
      expect(screen.getByTestId('reference-card-med_p_1')).toBeTruthy();
      expect(screen.getByTestId('pending-upload-card-b.png')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Thử tải lại b.png' })).toBeTruthy();
      expect(screen.getByTestId('design-primary-action')).toBeDisabled();
    }, { timeout: 5000 });
    expect(analysisCalls).toBe(0);

    // Recover from partial failure via explicit Retry on failed card -> b.png succeeds -> analysis re-enables & starts cleanly without re-uploading a.png
    failSecond = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại b.png' }));
    await waitFor(() => {
      expect(screen.queryByTestId('pending-upload-card-b.png')).toBeNull();
      expect(screen.getByTestId('design-primary-action')).toBeEnabled();
    });
    expect(refs).toHaveLength(2);
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await waitFor(() => expect(analysisCalls).toBe(1));
  });
});
