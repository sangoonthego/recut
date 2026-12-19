import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { DesignCampaignDto, ProductProfileDto } from '@/api/design-generation';
import {
  deriveProductInfoWorkflowState,
  formatCategoryDisplay,
  mapPersistedProfileToProduct,
  resolveConfirmedProductPatch,
} from '@/features/design-generation/services/live/profile-sync';
import { ProductInformationCard } from '@/features/design-generation/ui/product/ProductInformationCard';
import { LiveFactReview } from '@/features/design-generation/ui/LiveFactReview';
import {
  clearPersistedLiveDesignIds,
  setDesignGenerationModeOverrideForTest,
  writePersistedLiveDesignIds,
} from '@/features/design-generation/services/live/mode-config';
import type { DesignProductProfile } from '@/features/design-generation/model/types';
import { mountApp, resetBaseline } from './baseline-harness';

const NOW = '2026-12-19T10:00:00.000Z';
const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;

function makeBaseProduct(overrides: Partial<DesignProductProfile> = {}): DesignProductProfile {
  return {
    name: 'Draft Serum',
    brand: 'Draft Brand',
    category: 'Serum',
    description: 'Initial user note',
    benefits: [],
    visualAttributes: [],
    colorPalette: [],
    confirmed: false,
    analysisSource: 'user-edited',
    ...overrides,
  };
}

function makeSampleAnalysis(): NonNullable<DesignCampaignDto['analysis']> {
  return {
    id: 'ana_sync_1',
    sourceDraftRevision: 2,
    identityDigest: 'a'.repeat(64),
    missingFields: ['materials'],
    facts: [
      {
        factId: 'f-brand',
        field: 'brand',
        value: 'Good Molecules',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Logo Good Molecules trên nhãn chai' }],
      },
      {
        factId: 'f-name',
        field: 'name',
        value: 'Discoloration Correcting Serum',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Tên sản phẩm in mặt trước nhãn' }],
      },
      {
        factId: 'f-category',
        field: 'category',
        value: 'Chăm sóc da (Serum)',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Từ SERUM trên nhãn sản phẩm' }],
      },
      {
        factId: 'f-type',
        field: 'productType',
        value: 'Serum',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Tinh chất dạng ống nhỏ giọt' }],
      },
      {
        factId: 'f-summary',
        field: 'summary',
        value: 'Tinh chất dưỡng da chai thủy tinh màu hổ phách 30 mL có ống nhỏ giọt nắp trắng.',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Chai thủy tinh nâu 30 mL' }],
      },
      {
        factId: 'f-benefit',
        field: 'benefits',
        value: 'Hỗ trợ cải thiện vùng da không đều màu',
        origin: 'OBSERVED',
        evidence: [{ mediaId: 'med_1', observation: 'Dòng chữ Improve appearance of discoloration' }],
      },
    ],
  };
}

describe('RECUT-DG-UX-03 AI-Assisted Product Information & Profile Synchronization', () => {
  beforeEach(() => {
    resetBaseline();
    clearPersistedLiveDesignIds('demo');
    setDesignGenerationModeOverrideForTest(null);
    let urlCounter = 0;
    URL.createObjectURL = vi.fn(() => `blob:test-sync-${++urlCounter}`);
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    cleanup();
    setDesignGenerationModeOverrideForTest(null);
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    vi.restoreAllMocks();
  });

  describe('Pure canonical synchronization resolver', () => {
    it('synchronizes accepted brand, name, canonical category, description, and confirmed benefits accurately', () => {
      const analysis = makeSampleAnalysis();
      const resolved = resolveConfirmedProductPatch({
        baseProduct: makeBaseProduct(),
        analysis,
        decisions: [
          { factId: 'f-brand', action: 'ACCEPT' },
          { factId: 'f-name', action: 'ACCEPT' },
          { factId: 'f-category', action: 'CORRECT', value: 'Skincare' },
          { factId: 'f-type', action: 'ACCEPT' },
          { factId: 'f-summary', action: 'ACCEPT' },
          { factId: 'f-benefit', action: 'ACCEPT' },
        ],
        confirmedAt: NOW,
      });

      expect(resolved.canonicalCategory).toBe('Skincare');
      expect(resolved.productType).toBe('Serum');
      expect(resolved.productPatch).toEqual({
        name: 'Discoloration Correcting Serum',
        brand: 'Good Molecules',
        category: 'Serum',
        description: 'Tinh chất dưỡng da chai thủy tinh màu hổ phách 30 mL có ống nhỏ giọt nắp trắng.',
        benefits: ['Hỗ trợ cải thiện vùng da không đều màu'],
        confirmed: true,
        confirmedAt: NOW,
      });
    });

    it('preserves user correction over AI proposal and never silently copies rejected/skipped facts', () => {
      const analysis = makeSampleAnalysis();
      const resolved = resolveConfirmedProductPatch({
        baseProduct: makeBaseProduct({
          brand: 'My Manual Brand',
          description: 'My verified manual note',
          benefits: ['Đã kiểm chứng thủ công'],
        }),
        analysis,
        decisions: [
          { factId: 'f-brand', action: 'REJECT' }, // skipped/rejected -> must NOT overwrite base brand
          { factId: 'f-name', action: 'CORRECT', value: 'Custom Corrected Serum Name' },
          { factId: 'f-category', action: 'CORRECT', value: 'Cosmetics' },
          { factId: 'f-type', action: 'REJECT' },
          { factId: 'f-summary', action: 'REJECT' }, // rejected -> keep user's manual description
          { factId: 'f-benefit', action: 'REJECT' }, // rejected -> do NOT add AI benefit
        ],
        confirmedAt: NOW,
      });

      expect(resolved.canonicalCategory).toBe('Cosmetics');
      expect(resolved.productType).toBeNull();
      expect(resolved.productPatch.brand).toBe('My Manual Brand');
      expect(resolved.productPatch.name).toBe('Custom Corrected Serum Name');
      expect(resolved.productPatch.category).toBe('Cosmetics');
      expect(resolved.productPatch.description).toBe('My verified manual note');
      expect(resolved.productPatch.benefits).toEqual(['Đã kiểm chứng thủ công']);
    });

    it('preserves empty confirmed benefits when neither user nor accepted AI observations provide any', () => {
      const analysis = makeSampleAnalysis();
      const resolved = resolveConfirmedProductPatch({
        baseProduct: makeBaseProduct({ benefits: [] }),
        analysis,
        decisions: [
          { factId: 'f-brand', action: 'ACCEPT' },
          { factId: 'f-name', action: 'ACCEPT' },
          { factId: 'f-category', action: 'CORRECT', value: 'Skincare' },
          { factId: 'f-type', action: 'ACCEPT' },
          { factId: 'f-summary', action: 'ACCEPT' },
          { factId: 'f-benefit', action: 'REJECT' },
        ],
        confirmedAt: NOW,
      });

      expect(resolved.productPatch.benefits).toEqual([]);
    });

    it('maps persisted ProductProfile DTO accurately with canonical category separated from localized display', () => {
      const persisted: ProductProfileDto = {
        id: 'prof_persisted_1',
        projectId: 'proj_1',
        productId: 'prod_1',
        version: 2,
        status: 'approved',
        confirmedAt: NOW,
        provenance: {
          provider: 'groq',
          modelVersion: 'qwen',
          promptVersion: 'v1',
          configurationVersion: '1',
          inputDigest: 'd'.repeat(64),
          simulated: false,
          createdAt: NOW,
        },
        facts: {
          name: 'Discoloration Correcting Serum',
          brand: 'Good Molecules',
          category: 'Skincare',
          summary: 'Chai thủy tinh hổ phách 30 mL.',
          productType: 'Serum',
          benefits: ['Làm đều màu da'],
          usps: [],
          ingredients: [],
          claims: [],
          useCases: [],
          evidence: [],
          missingFields: [],
        },
      };

      const mapped = mapPersistedProfileToProduct(persisted);
      expect(mapped.canonicalCategory).toBe('Skincare');
      expect(mapped.productType).toBe('Serum');
      expect(mapped.productPatch.brand).toBe('Good Molecules');
      expect(mapped.productPatch.benefits).toEqual(['Làm đều màu da']);
      expect(mapped.productPatch.confirmed).toBe(true);

      const display = formatCategoryDisplay(mapped.canonicalCategory, mapped.productType);
      expect(display.canonical).toBe('Skincare');
      expect(display.localizedLabel).toBe('Chăm sóc da');
      expect(display.productTypeLabel).toBe('Serum');
    });

    it('derives all 6 UX workflow states deterministically', () => {
      expect(deriveProductInfoWorkflowState({ isAnalyzing: false, needsReview: false, confirmed: false, isEditingConfirmed: false, hasError: false })).toBe('before-analysis');
      expect(deriveProductInfoWorkflowState({ isAnalyzing: true, needsReview: false, confirmed: false, isEditingConfirmed: false, hasError: false })).toBe('analyzing');
      expect(deriveProductInfoWorkflowState({ isAnalyzing: false, needsReview: true, confirmed: false, isEditingConfirmed: false, hasError: false })).toBe('review-pending');
      expect(deriveProductInfoWorkflowState({ isAnalyzing: false, needsReview: false, confirmed: true, isEditingConfirmed: false, hasError: false })).toBe('confirmed');
      expect(deriveProductInfoWorkflowState({ isAnalyzing: false, needsReview: false, confirmed: true, isEditingConfirmed: true, hasError: false })).toBe('editing-confirmed');
      expect(deriveProductInfoWorkflowState({ isAnalyzing: false, needsReview: false, confirmed: false, isEditingConfirmed: false, hasError: true })).toBe('error');
    });
  });

  describe('ProductInformationCard presentation states & UX-01 category quick-fix', () => {
    const validValidation = { canContinue: true, errors: {} };

    it('renders clean empty before-analysis state with empty benefits guidance and manual input support', () => {
      const onUpdateProduct = vi.fn();
      const onAnalyze = vi.fn();
      render(
        <ProductInformationCard
          product={makeBaseProduct({ name: '', brand: '', category: '', description: '', benefits: [] })}
          validation={{ canContinue: false, errors: { brand: 'Thiếu thương hiệu' } }}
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
          onAnalyze={onAnalyze}
          onDismissAnalysisNotice={vi.fn()}
          onUpdateProduct={onUpdateProduct}
          onAddBenefit={vi.fn()}
          onRemoveBenefit={vi.fn()}
          onUpdateBenefit={vi.fn()}
          onAddVisualAttribute={vi.fn()}
          onRemoveVisualAttribute={vi.fn()}
        />,
      );

      expect(screen.getByTestId('product-information-card').getAttribute('data-product-state')).toBe('before-analysis');
      expect(screen.getByTestId('product-info-subtitle').textContent).toContain('Giúp AI hiểu chính xác sản phẩm của bạn.');
      expect(screen.getByTestId('confirmed-benefits-empty').textContent).toContain('Chưa có công dụng được xác nhận.');

      // Manual edit updates product without triggering VLM analysis
      fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'Good Molecules' } });
      expect(onUpdateProduct).toHaveBeenCalledWith({ brand: 'Good Molecules' });
      expect(onAnalyze).not.toHaveBeenCalled();

      // Canonical category selector
      fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
      expect(onUpdateProduct).toHaveBeenCalledWith({ category: 'Skincare' });
    });

    it('hides duplicate editable form during review-pending state while allowing explicit base-draft override', () => {
      render(
        <ProductInformationCard
          product={makeBaseProduct({ brand: 'Good Molecules', name: 'Serum', category: 'Serum' })}
          validation={validValidation}
          showValidationErrors={false}
          isBackendMode={true}
          isAnalyzing={false}
          busy={false}
          needsReview={true}
          confirmed={false}
          confirmedProfileMeta={null}
          hasError={false}
          editedSinceConfirm={false}
          analysisNotice={null}
          reviewSlot={<div data-testid="design-fact-review">Review Area</div>}
          onAnalyze={vi.fn()}
          onDismissAnalysisNotice={vi.fn()}
          onUpdateProduct={vi.fn()}
          onAddBenefit={vi.fn()}
          onRemoveBenefit={vi.fn()}
          onUpdateBenefit={vi.fn()}
          onAddVisualAttribute={vi.fn()}
          onRemoveVisualAttribute={vi.fn()}
        />,
      );

      expect(screen.getByTestId('product-information-card').getAttribute('data-product-state')).toBe('review-pending');
      expect(screen.getByTestId('pending-review-draft-summary')).toBeTruthy();
      expect(screen.queryByTestId('design-product-brand')).toBeNull();
      expect(screen.getByTestId('design-fact-review')).toBeTruthy();

      // Clicking explicit edit toggle opens the base draft form with clear warning
      fireEvent.click(screen.getByTestId('toggle-edit-base-draft-button'));
      expect(screen.getByTestId('design-product-brand')).toBeTruthy();
    });

    it('renders confirmed synchronized profile without redundant per-field confirm buttons and allows switching to manual edit', () => {
      const onAnalyze = vi.fn();
      render(
        <ProductInformationCard
          product={makeBaseProduct({
            brand: 'Good Molecules',
            name: 'Discoloration Correcting Serum',
            category: 'Serum',
            description: 'Chai thủy tinh hổ phách 30 mL.',
            benefits: ['Làm đều màu da'],
            confirmed: true,
            confirmedAt: NOW,
          })}
          validation={validValidation}
          showValidationErrors={false}
          isBackendMode={true}
          isAnalyzing={false}
          busy={false}
          needsReview={false}
          confirmed={true}
          confirmedProfileMeta={{
            profileId: 'prof_1',
            version: 1,
            confirmedAt: NOW,
            canonicalCategory: 'Skincare',
            productType: 'Serum',
          }}
          hasError={false}
          editedSinceConfirm={false}
          analysisNotice={null}
          reviewSlot={null}
          onAnalyze={onAnalyze}
          onDismissAnalysisNotice={vi.fn()}
          onUpdateProduct={vi.fn()}
          onAddBenefit={vi.fn()}
          onRemoveBenefit={vi.fn()}
          onUpdateBenefit={vi.fn()}
          onAddVisualAttribute={vi.fn()}
          onRemoveVisualAttribute={vi.fn()}
        />,
      );

      expect(screen.getByTestId('product-information-card').getAttribute('data-product-state')).toBe('confirmed');
      expect(screen.getByTestId('confirmed-product-brand').textContent).toBe('Good Molecules');
      expect(screen.getByTestId('confirmed-product-name').textContent).toBe('Discoloration Correcting Serum');
      expect(screen.getByTestId('confirmed-product-canonical-category').textContent).toBe('Skincare');
      expect(screen.getByTestId('confirmed-product-type').textContent).toBe('Serum');
      expect(screen.getByTestId('confirmed-benefit-chip-0').textContent).toContain('Làm đều màu da');

      // Entering manual edit does not fire VLM analysis
      fireEvent.click(screen.getByTestId('edit-confirmed-profile-button'));
      expect(screen.getByTestId('product-information-card').getAttribute('data-product-state')).toBe('editing-confirmed');
      expect((screen.getByTestId('design-product-brand') as HTMLInputElement).value).toBe('Good Molecules');
      expect(onAnalyze).not.toHaveBeenCalled();

      // Closing edit without changes returns cleanly to confirmed state
      fireEvent.click(screen.getByTestId('cancel-edit-confirmed-button'));
      expect(screen.getByTestId('product-information-card').getAttribute('data-product-state')).toBe('confirmed');
    });

    it('offers one-click canonical Skincare/Cosmetics normalization in LiveFactReview when VLM outputs localized category', () => {
      const analysis = makeSampleAnalysis();
      const onChange = vi.fn();
      render(
        <MemoryRouter>
          <LiveFactReview
            analysis={{ ...analysis, facts: [analysis.facts[2]] }}
            references={[]}
            decisions={[{ factId: 'f-category', action: 'ACCEPT' }]}
            change={onChange}
            busy={false}
          />
        </MemoryRouter>,
      );

      const quickBtn = screen.getByTestId('fact-category-normalize-skincare-f-category');
      fireEvent.click(quickBtn);
      expect(onChange).toHaveBeenCalledWith([{ factId: 'f-category', action: 'CORRECT', value: 'Skincare' }]);
    });
  });

  describe('End-to-end backend-mode synchronization, reload hydration, navigation & failure safety', () => {
    it('hydrates confirmed ProductProfile on reload without re-running VLM and preserves edits against stale refetches', async () => {
      setDesignGenerationModeOverrideForTest('backend');
      writePersistedLiveDesignIds(
        { projectId: 'proj_sync_1', campaignId: 'dc_sync_1', activeJobId: null, activeGenerationId: null },
        'demo',
      );

      let analysisCalls = 0;
      let profileCalls = 0;
      const persistedProfile: ProductProfileDto = {
        id: 'prof_sync_2',
        projectId: 'proj_sync_1',
        productId: 'prod_sync_1',
        version: 2,
        status: 'approved',
        confirmedAt: NOW,
        provenance: {
          provider: 'groq',
          modelVersion: 'qwen',
          promptVersion: 'v1',
          configurationVersion: '1',
          inputDigest: 'b'.repeat(64),
          simulated: false,
          createdAt: NOW,
        },
        facts: {
          name: 'Discoloration Correcting Serum',
          brand: 'Good Molecules',
          category: 'Skincare',
          summary: 'Chai thủy tinh nâu hổ phách 30 mL đã xác nhận từ VLM.',
          productType: 'Serum',
          benefits: ['Làm đều màu da'],
          usps: [],
          ingredients: [],
          claims: [],
          useCases: [],
          evidence: [],
          missingFields: [],
        },
      };

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = new URL(String(input), 'http://localhost');
        const method = (init?.method ?? 'GET').toUpperCase();
        const p = url.pathname;
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

        if (p === '/api/v1/projects/proj_sync_1/product') {
          // Intentionally returns OLDER pre-confirm draft row to prove ProductProfile wins!
          return json({
            id: 'prod_sync_1',
            projectId: 'proj_sync_1',
            name: 'Old Draft Name',
            brand: 'Old Draft Brand',
            category: 'Skincare',
            description: 'Old draft description',
            benefits: [],
            ingredients: [],
            claims: [],
            createdAt: NOW,
            updatedAt: NOW,
          });
        }
        if (p === '/api/v1/projects/proj_sync_1/design-campaign') {
          return json({
            draft: {
              id: 'dc_sync_1',
              projectId: 'proj_sync_1',
              productId: 'prod_sync_1',
              revision: 4,
              state: 'READY',
              title: 'Good Molecules — Botanical Editorial',
              referenceIds: ['med_1'],
              primaryMediaId: 'med_1',
              settings: {
                themeId: 'botanical-editorial',
                requestedRoles: ['hero'],
                includeContent: false,
                locale: 'vi-VN',
                platform: 'instagram',
                objective: 'awareness',
              },
              profile: { id: 'prof_sync_2', version: 2, visualProfileId: 'vp_2', confirmedAt: NOW },
            },
            analysis: null,
            analysisJobId: null,
            references: [
              {
                id: 'med_1',
                role: 'hero',
                productId: 'prod_sync_1',
                projectId: 'proj_sync_1',
                mediaType: 'image/png',
                width: 512,
                height: 512,
                sizeBytes: 1024,
                originalFilename: 'serum031.jpg',
                sha256: 'c'.repeat(64),
                createdAt: NOW,
              },
            ],
            eligibility: {
              digest: 'e'.repeat(64),
              assignments: [{ requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' }],
            },
            activeJobIds: [],
            generation: null,
          });
        }
        if (p === '/api/v1/product-profiles/prof_sync_2') {
          profileCalls += 1;
          return json(persistedProfile);
        }
        if (p === '/api/v1/product-media/med_1/content') {
          return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {
            status: 200,
            headers: { 'content-type': 'image/png' },
          });
        }
        if (method === 'POST' && p.endsWith('/analyses')) {
          analysisCalls += 1;
          return json({}, 202);
        }
        return json({ code: 'NOT_FOUND', message: 'Not found', details: {}, requestId: 'r1' }, 404);
      });

      mountApp('/app/design-generation/product?projectId=proj_sync_1');

      // Confirmed profile hydrates directly from canonical GET /api/v1/product-profiles/prof_sync_2
      await waitFor(() => {
        expect(screen.getByTestId('confirmed-product-brand').textContent).toBe('Good Molecules');
      });
      expect(screen.getByTestId('confirmed-product-name').textContent).toBe('Discoloration Correcting Serum');
      expect(screen.getByTestId('confirmed-product-description').textContent).toContain('Chai thủy tinh nâu hổ phách');
      expect(screen.getByTestId('confirmed-benefit-chip-0').textContent).toContain('Làm đều màu da');
      expect(profileCalls).toBe(1);
      expect(analysisCalls).toBe(0);

      // Navigate to Art Direction and back -> confirmed profile preserved with zero VLM calls
      fireEvent.click(screen.getByTestId('design-primary-action'));
      await waitFor(() => {
        expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId('design-step-product'));
      await waitFor(() => {
        expect(screen.getByTestId('confirmed-product-brand').textContent).toBe('Good Molecules');
      });
      expect(analysisCalls).toBe(0);

      // Manual edit after confirmation enters isolated revision draft without triggering VLM
      fireEvent.click(screen.getByTestId('edit-confirmed-profile-button'));
      fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'Edited Brand' } });
      expect((screen.getByTestId('design-product-brand') as HTMLInputElement).value).toBe('Edited Brand');
      expect(screen.getByTestId('save-confirmed-revision-button')).toBeTruthy();
      expect(analysisCalls).toBe(0);
    });

    it('synchronizes confirmed AI facts immediately upon confirm and never displays false success when confirm fails', async () => {
      setDesignGenerationModeOverrideForTest('backend');
      writePersistedLiveDesignIds(
        { projectId: 'proj_confirm_1', campaignId: 'dc_confirm_1', activeJobId: null, activeGenerationId: null },
        'demo',
      );

      let failConfirm = true;
      let confirmed = false;
      const analysis = makeSampleAnalysis();

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = new URL(String(input), 'http://localhost');
        const method = (init?.method ?? 'GET').toUpperCase();
        const p = url.pathname;
        const json = (body: unknown, status = 200) =>
          new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

        if (p === '/api/v1/projects/proj_confirm_1/product') {
          return json({
            id: 'prod_c1',
            projectId: 'proj_confirm_1',
            name: 'Raw Draft Name',
            brand: 'Raw Brand',
            category: 'Skincare',
            description: '',
            benefits: [],
            ingredients: [],
            claims: [],
            createdAt: NOW,
            updatedAt: NOW,
          });
        }
        if (p === '/api/v1/projects/proj_confirm_1/design-campaign') {
          return json({
            draft: {
              id: 'dc_confirm_1',
              projectId: 'proj_confirm_1',
              productId: 'prod_c1',
              revision: confirmed ? 3 : 2,
              state: confirmed ? 'READY' : 'DRAFT',
              title: 'Draft',
              referenceIds: ['med_1'],
              primaryMediaId: 'med_1',
              settings: {
                themeId: 'botanical-editorial',
                requestedRoles: ['hero'],
                includeContent: false,
                locale: 'vi-VN',
                platform: 'instagram',
                objective: 'awareness',
              },
              profile: confirmed ? { id: 'prof_c1', version: 1, visualProfileId: 'vp_c1', confirmedAt: NOW } : null,
            },
            analysis: confirmed ? null : analysis,
            analysisJobId: 'job_c1',
            references: [
              {
                id: 'med_1',
                role: 'hero',
                productId: 'prod_c1',
                projectId: 'proj_confirm_1',
                mediaType: 'image/png',
                width: 512,
                height: 512,
                sizeBytes: 1024,
                originalFilename: 'serum031.jpg',
                sha256: 'c'.repeat(64),
                createdAt: NOW,
              },
            ],
            eligibility: {
              digest: 'e'.repeat(64),
              assignments: [{ requestedRole: 'hero', effectiveRole: 'hero', status: 'ELIGIBLE' }],
            },
            activeJobIds: [],
            generation: null,
          });
        }
        if (p === '/api/v1/design-jobs/job_c1') {
          return json({
            id: 'job_c1',
            campaignId: 'dc_confirm_1',
            generationId: null,
            operation: 'ANALYSIS',
            state: 'SUCCEEDED',
            stage: null,
            attempt: 1,
            revision: 2,
            simulated: false,
            analysisId: analysis.id,
            updatedAt: NOW,
          });
        }
        if (method === 'POST' && p === '/api/v1/design-campaigns/dc_confirm_1/confirm') {
          if (failConfirm) {
            return json(
              { code: 'SERVICE_UNAVAILABLE', message: 'DB timeout', details: {}, requestId: 'req-fail', retryable: true },
              503,
            );
          }
          confirmed = true;
          return json({
            draftRevision: 3,
            profile: { id: 'prof_c1', version: 1, visualProfileId: 'vp_c1', confirmedAt: NOW },
          });
        }
        if (p === '/api/v1/product-media/med_1/content') {
          return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {
            status: 200,
            headers: { 'content-type': 'image/png' },
          });
        }
        return json({ code: 'NOT_FOUND', message: 'Not found', details: {}, requestId: 'r2' }, 404);
      });

      mountApp('/app/design-generation/product?projectId=proj_confirm_1');

      // Wait for pending review state
      await waitFor(() => {
        expect(screen.getByTestId('design-fact-review')).toBeTruthy();
      });

      // Review all 6 facts: accept brand/name/type/summary/benefit, normalize category to Skincare
      fireEvent.click(screen.getByTestId('fact-accept-f-brand'));
      fireEvent.click(screen.getByTestId('fact-accept-f-name'));
      fireEvent.click(screen.getByTestId('fact-accept-f-category'));
      fireEvent.click(screen.getByTestId('fact-category-normalize-skincare-f-category'));
      fireEvent.click(screen.getByTestId('fact-accept-f-type'));
      fireEvent.click(screen.getByTestId('fact-accept-f-summary'));
      fireEvent.click(screen.getByTestId('fact-accept-f-benefit'));

      // 1. Persistence failure -> must NOT show confirmed state or navigate
      fireEvent.click(screen.getByTestId('design-primary-action'));
      await waitFor(() => {
        expect(screen.getByRole('alert')).toBeTruthy();
      });
      expect(screen.queryByTestId('confirmed-product-summary')).toBeNull();

      // 2. Retry confirm succeeds -> navigates to Art Direction, returning to Step 1 shows synchronized confirmed facts!
      failConfirm = false;
      fireEvent.click(screen.getByTestId('design-primary-action'));
      await waitFor(() => {
        expect(screen.getByTestId('step-direction-studio')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('design-step-product'));
      await waitFor(() => {
        expect(screen.getByTestId('confirmed-product-brand').textContent).toBe('Good Molecules');
      });
      expect(screen.getByTestId('confirmed-product-name').textContent).toBe('Discoloration Correcting Serum');
      expect(screen.getByTestId('confirmed-product-canonical-category').textContent).toBe('Skincare');
      expect(screen.getByTestId('confirmed-product-type').textContent).toBe('Serum');
      expect(screen.getByTestId('confirmed-benefit-chip-0').textContent).toContain('Hỗ trợ cải thiện vùng da không đều màu');
    });
  });
});
