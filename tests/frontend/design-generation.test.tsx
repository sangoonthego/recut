import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CREATIVE_THEME_REGISTRY,
  computeReferenceCoverage,
  deriveCampaignTitle,
  deriveGenerationProgress,
  getCreativeThemeById,
  normalizeProductionViewMode,
  planSemanticAssets,
  resolveMockAssetFixture,
  useDesignGenerationStore,
  validateProductStep,
} from '@/features/design-generation';
import {
  BOTANICAL_EXPERIMENT_ID,
  DEFAULT_CAMPAIGN_SPEC,
  DEMO_MARKETING_CONTENT,
  DEMO_PRODUCT_PROFILE,
  DEMO_PRODUCT_REFERENCES,
  MOCK_CAMPAIGN_ASSET_FIXTURES,
} from '@/features/design-generation/model/fixtures';
import {
  createCampaignInputSnapshot,
  validateReferenceFile,
} from '@/features/design-generation/model/planner';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

function resetDesignStore() {
  useDesignGenerationStore.getState().resetCampaign();
  useDesignGenerationStore.getState().setSimulationStepDelayMs(5);
  useDesignGenerationStore.persist.clearStorage();
}

function openRadixMenu(trigger: HTMLElement) {
  fireEvent.pointerDown(trigger, {
    button: 0,
    ctrlKey: false,
    pointerType: 'mouse',
  });
}

beforeEach(() => {
  resetDesignStore();
});

afterEach(() => {
  resetDesignStore();
  resetBaseline();
});

describe('Design Generation pure model, registry, planner & mock-fidelity invariants', () => {
  it('registers all six static theme assets from public/theme/ and never reuses them as campaign outputs', () => {
    expect(CREATIVE_THEME_REGISTRY).toHaveLength(6);
    const themeUrls = new Set(CREATIVE_THEME_REGISTRY.map((t) => t.thumbnailUrl));
    expect(themeUrls).toEqual(
      new Set([
        '/theme/botanical-editorial.jpg',
        '/theme/sculptural-luxury.jpg',
        '/theme/optical-art.jpg',
        '/theme/abstract-liquid.jpg',
        '/theme/clinical-science.jpg',
        '/theme/modern-bold.jpg',
      ]),
    );

    for (const fixture of Object.values(MOCK_CAMPAIGN_ASSET_FIXTURES)) {
      expect(fixture.imageUrl.startsWith('/theme/')).toBe(false);
    }

    // All 7 authentic Good Molecules references retain verified internal roles
    expect(DEMO_PRODUCT_REFERENCES).toHaveLength(7);
    expect(
      DEMO_PRODUCT_REFERENCES.every((ref) =>
        ref.imageUrl.startsWith(
          '/mock-media/design-generation/good-molecules/refs/serum03',
        ),
      ),
    ).toBe(true);
  });

  it('normalizes legacy focus view-mode values safely to gallery', () => {
    expect(normalizeProductionViewMode('gallery')).toBe('gallery');
    expect(normalizeProductionViewMode('post-preview')).toBe('post-preview');
    expect(normalizeProductionViewMode('focus')).toBe('gallery');
    expect(normalizeProductionViewMode(undefined)).toBe('gallery');

    useDesignGenerationStore
      .getState()
      .setProductionViewMode('focus' as unknown as 'gallery');
    expect(useDesignGenerationStore.getState().productionViewMode).toBe('gallery');
  });

  it('derives localized campaign titles cleanly, preserves English subtitles and technical metadata, and respects manual user titles', () => {
    const botanical = getCreativeThemeById('botanical-editorial');
    const optical = getCreativeThemeById('optical-art');

    expect(botanical.displayName).toBe('Cảm hứng thiên nhiên');
    expect(botanical.englishName).toBe('Botanical Editorial');
    expect(botanical.technicalStyleSpec?.materials.length).toBeGreaterThan(0);

    expect(optical.displayName).toBe('Nghệ thuật quang học');
    expect(optical.englishName).toBe('Optical Art');

    expect(deriveCampaignTitle(DEMO_PRODUCT_PROFILE, botanical, null)).toBe(
      'Good Molecules — Cảm hứng thiên nhiên',
    );
    expect(deriveCampaignTitle(DEMO_PRODUCT_PROFILE, optical, null)).toBe(
      'Good Molecules — Nghệ thuật quang học',
    );
    expect(
      deriveCampaignTitle(DEMO_PRODUCT_PROFILE, optical, 'Chiến dịch Ra mắt Mùa Xuân'),
    ).toBe('Chiến dịch Ra mắt Mùa Xuân');

    // Default demo marketing content is natural Vietnamese grounded in Good Molecules serum facts
    expect(DEMO_MARKETING_CONTENT.headline).toMatch(/sáng mịn|đều màu/i);
    expect(DEMO_MARKETING_CONTENT.caption).toContain('Good Molecules');
    expect(DEMO_MARKETING_CONTENT.caption).toContain('Discoloration Correcting Serum');
  });

  it('serves bundled 1024x1024 Good Molecules campaign images across themes while preserving honest fixture provenance', () => {
    const gmBotanicalSnap = createCampaignInputSnapshot({
      customCampaignTitle: null,
      product: DEMO_PRODUCT_PROFILE,
      references: DEMO_PRODUCT_REFERENCES,
      themeId: 'botanical-editorial',
      spec: DEFAULT_CAMPAIGN_SPEC,
      nowIso: '2026-12-15T10:00:00.000Z',
    });
    const gmBotanicalHero = resolveMockAssetFixture(gmBotanicalSnap, 'hero');
    expect(gmBotanicalHero.fixtureOrigin).toBe('experiment-botanical-editorial');
    expect(gmBotanicalHero.campaignExperimentId).toBe(BOTANICAL_EXPERIMENT_ID);
    expect(gmBotanicalHero.format).toBe('PNG');
    expect(gmBotanicalHero.imageUrl).toBe(
      '/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png',
    );

    const gmClinicalSnap = createCampaignInputSnapshot({
      customCampaignTitle: null,
      product: DEMO_PRODUCT_PROFILE,
      references: DEMO_PRODUCT_REFERENCES,
      themeId: 'clinical-science',
      spec: DEFAULT_CAMPAIGN_SPEC,
      nowIso: '2026-12-15T10:01:00.000Z',
    });
    const gmClinicalHero = resolveMockAssetFixture(gmClinicalSnap, 'hero');
    expect(gmClinicalHero.fixtureOrigin).toBe('theme-illustrative-placeholder');
    expect(gmClinicalHero.format).toBe('PNG');
    expect(gmClinicalHero.imageUrl).toBe(
      '/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png',
    );
    expect(gmClinicalHero.placeholderNote).toMatch(/Khoa học hiện đại/i);

    const customProductSnap = createCampaignInputSnapshot({
      customCampaignTitle: null,
      product: {
        ...DEMO_PRODUCT_PROFILE,
        brand: 'Botanica Studio',
        name: 'Custom Essence Mist',
      },
      references: DEMO_PRODUCT_REFERENCES,
      themeId: 'botanical-editorial',
      spec: DEFAULT_CAMPAIGN_SPEC,
      nowIso: '2026-12-15T10:02:00.000Z',
    });
    const customHero = resolveMockAssetFixture(customProductSnap, 'hero');
    expect(customHero.fixtureOrigin).toBe('custom-product-placeholder');
    expect(customHero.format).toBe('PNG');
    expect(customHero.imageUrl).toBe(
      '/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png',
    );
    expect(customHero.placeholderNote).toMatch(/Botanica Studio/i);
  });

  it('handles unclassified uploads honestly in coverage and campaign planning without assuming packaging', () => {
    const unclassifiedOnly = [
      {
        id: 'ref-upload-1',
        name: 'packaging box front',
        role: 'unclassified' as const,
        imageUrl: 'blob:mock-1',
        isPrimary: true,
        source: 'upload' as const,
        fileName: 'packaging-box-front.png',
        addedAt: '2026-12-15T10:00:00.000Z',
      },
    ];

    const coverage = computeReferenceCoverage(unclassifiedOnly);
    expect(coverage.every((item) => item.covered === false)).toBe(true);

    const plan = planSemanticAssets(DEFAULT_CAMPAIGN_SPEC, unclassifiedOnly);
    expect(plan.packagingFallbackApplied).toBe(true);
    expect(plan.plannedAssets).toHaveLength(5);
    expect(plan.plannedAssets[1].roleId).toBe('alternate-hero');
    expect(plan.plannedAssets[1].isFallback).toBe(true);

    // One valid unclassified photo still passes minimum Step 01 validation
    expect(validateProductStep(DEMO_PRODUCT_PROFILE, unclassifiedOnly).canContinue).toBe(
      true,
    );
  });

  it('derives progress percentage and campaign status strictly from actual asset states', () => {
    const baseAsset = {
      specId: 'spec-1',
      roleId: 'hero' as const,
      title: 'Product Hero',
      shortLabel: 'Hero',
      description: 'Desc',
      imageUrl:
        '/mock-media/design-generation/good-molecules/botanical-editorial/01_hero.png',
      fixtureOrigin: 'experiment-botanical-editorial' as const,
      placeholderNote: 'Demo',
      width: 1024,
      height: 1024,
      format: 'PNG' as const,
      includedInExport: true,
      generationCount: 1,
    };

    const progress = deriveGenerationProgress([
      { ...baseAsset, id: '1', status: 'completed' },
      { ...baseAsset, id: '2', status: 'completed' },
      { ...baseAsset, id: '3', status: 'completed' },
      { ...baseAsset, id: '4', status: 'generating' },
      { ...baseAsset, id: '5', status: 'queued' },
    ]);
    expect(progress.completed).toBe(3);
    expect(progress.total).toBe(5);
    expect(progress.percent).toBe(60);
    expect(progress.status).toBe('generating');

    const partial = deriveGenerationProgress([
      { ...baseAsset, id: '1', status: 'completed' },
      { ...baseAsset, id: '2', status: 'failed' },
    ]);
    expect(partial.percent).toBe(50);
    expect(partial.status).toBe('partial');
  });

  it('validates product minimum requirements and upload files (format, size, duplicates)', () => {
    const emptyRefs = validateProductStep(DEMO_PRODUCT_PROFILE, []);
    expect(emptyRefs.canContinue).toBe(false);
    expect(emptyRefs.errors.references).toBeTruthy();

    const blankBrand = validateProductStep(
      { ...DEMO_PRODUCT_PROFILE, brand: '   ' },
      DEMO_PRODUCT_REFERENCES,
    );
    expect(blankBrand.canContinue).toBe(false);
    expect(blankBrand.errors.brand).toBeTruthy();

    expect(
      validateReferenceFile(
        { name: 'bad.gif', type: 'image/gif', size: 1024 },
        DEMO_PRODUCT_REFERENCES,
      ).valid,
    ).toBe(false);

    expect(
      validateReferenceFile(
        { name: 'huge.png', type: 'image/png', size: 11 * 1024 * 1024 },
        DEMO_PRODUCT_REFERENCES,
      ).valid,
    ).toBe(false);

    expect(
      validateReferenceFile(
        {
          name: 'serum031.jpg',
          type: 'image/jpeg',
          size: 4000,
        },
        DEMO_PRODUCT_REFERENCES,
      ).valid,
    ).toBe(false);
  });
});

describe('Design Generation simplified 3-step studio workflow inside actual App', () => {
  it('renders simplified Step 01 without role dropdowns or coverage UI, places guidance above gallery, and guards Step 03 direct URL', async () => {
    const { requests } = mockPublicTransport();
    mountApp('/app/design-generation/campaign');

    await screen.findByTestId('step-direction-studio');
    expect(window.location.pathname).toBe('/app/design-generation/direction');
    expect(requests.map(({ method, path }) => [method, path])).toEqual([['GET', '/api/v1/me']]);

    fireEvent.click(screen.getByTestId('design-step-product'));
    await screen.findByTestId('step-product-studio');
    expect(screen.queryByTestId('design-demo-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('design-reset-trigger')).not.toBeInTheDocument();
    expect(screen.queryByTestId('edit-campaign-title-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('workspace-active-theme-badge')).not.toBeInTheDocument();

    // No right-hand inspector, no manual role dropdowns, no reference coverage section
    expect(
      screen.queryByRole('complementary', { name: /Product Inspector|Chi tiết sản phẩm/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('reference-coverage-strip')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: /Photo role for|Vai trò ảnh/i }),
    ).not.toBeInTheDocument();

    // Lightweight Vietnamese upload guidance is rendered above the gallery
    const guidance = screen.getByTestId('reference-guidance-banner');
    const gallery = screen.getByTestId('reference-gallery-grid');
    expect(guidance).toHaveTextContent('Nhiều góc chụp, hình ảnh chất lượng hơn.');
    expect(
      Boolean(
        guidance.compareDocumentPosition(gallery) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    expect(screen.getByTestId('product-information-card')).toBeInTheDocument();
    expect(screen.getByTestId('step-product-action-bar')).toBeInTheDocument();
    expect(screen.getAllByTestId('design-primary-action')).toHaveLength(1);
    expect(screen.getByTestId('reference-count-badge')).toHaveTextContent(
      'Đã tải lên 7 ảnh',
    );
    expect(requests.map(({ method, path }) => [method, path])).toEqual([['GET', '/api/v1/me']]);
  });

  it('assigns unclassified role to new uploads, supports preview/primary/remove & URL revocation, and preserves mock analysis honesty', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const createUrlSpy = vi.fn().mockReturnValue('blob:mock-local-serum');
    const revokeUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeUrlSpy,
    });

    try {
      const { requests } = mockPublicTransport();
      mountApp('/app/design-generation/product');
      await screen.findByTestId('step-product-studio');

      // Remove a photo via contextual dropdown
      openRadixMenu(screen.getByTestId('reference-menu-ref-gm-packaging'));
      fireEvent.click(await screen.findByTestId('remove-reference-ref-gm-packaging'));
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent(
        'Đã tải lên 6 ảnh',
      );

      // Upload a PNG whose filename says "packaging-front" -> must stay 'unclassified', never guessed!
      const fileInput = screen.getByTestId('reference-file-input');
      const validFile = new File(['mock-bytes'], 'packaging-front-shot.png', {
        type: 'image/png',
      });
      const invalidFile = new File(['bad'], 'notes.pdf', {
        type: 'application/pdf',
      });
      fireEvent.change(fileInput, { target: { files: [validFile, invalidFile] } });

      expect(createUrlSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('reference-upload-errors')).toHaveTextContent(
        'notes.pdf',
      );

      const uploadedRef = useDesignGenerationStore
        .getState()
        .references.find((ref) => ref.source === 'upload');
      expect(uploadedRef).toBeDefined();
      expect(uploadedRef?.role).toBe('unclassified');

      // Preview image works via dropdown
      openRadixMenu(screen.getByTestId('reference-menu-ref-gm-front'));
      fireEvent.click(await screen.findByTestId('preview-reference-ref-gm-front'));
      const previewDialog = await screen.findByRole('dialog');
      expect(previewDialog).toHaveTextContent('Chai sản phẩm mặt trước');
      fireEvent.click(within(previewDialog).getByRole('button', { name: 'Close' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      // Set alternate photo as main photo
      openRadixMenu(screen.getByTestId('reference-menu-ref-gm-alternate'));
      fireEvent.click(await screen.findByTestId('set-primary-ref-gm-alternate'));
      expect(
        screen.getByTestId('reference-card-ref-gm-alternate'),
      ).toHaveAttribute('data-primary', 'true');

      // Remove uploaded photo -> revokes its object URL cleanly
      openRadixMenu(screen.getByTestId(`reference-menu-${uploadedRef!.id}`));
      fireEvent.click(
        await screen.findByTestId(`remove-reference-${uploadedRef!.id}`),
      );
      expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-local-serum');

      // Custom unknown product -> Analyze Product preserves user input and discloses mock limitation
      fireEvent.change(screen.getByTestId('design-product-brand'), {
        target: { value: 'Botanica Studio' },
      });
      fireEvent.change(screen.getByTestId('design-product-name'), {
        target: { value: 'Custom Essence Mist' },
      });
      fireEvent.click(screen.getByTestId('analyze-product-button'));
      await screen.findByTestId('product-analysis-notice');
      expect(screen.getByTestId('product-analysis-notice')).toHaveTextContent(
        /Giới hạn Chế độ Demo/i,
      );
      expect(screen.getByTestId('design-product-name')).toHaveValue(
        'Custom Essence Mist',
      );
      expect(requests.map(({ method, path }) => [method, path])).toEqual([['GET', '/api/v1/me']]);
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: origCreate,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: origRevoke,
      });
    }
  });

  it('preserves Step 02, removes Focus View/Filmstrip in Step 03, and provides Gallery + centered Image Lightbox + synced Post Preview', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    const { requests } = mockPublicTransport();
    mountApp('/app/design-generation/product');
    await screen.findByTestId('step-product-studio');

    // Continue to Step 02
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('step-direction-studio');
    expect(window.location.pathname).toBe('/app/design-generation/direction');
    expect(screen.getByTestId('style-reference-disclaimer')).toHaveTextContent(
      'Hình ảnh chỉ mang tính tham khảo phong cách. AI sẽ điều chỉnh thiết kế để phù hợp với sản phẩm của bạn.',
    );
    expect(screen.queryByTestId('dev-simulation-controls')).not.toBeInTheDocument();

    // All 6 static themes synchronize Moodboard & header title cleanly and keep English subtitles
    for (const theme of CREATIVE_THEME_REGISTRY) {
      const themeOption = screen.getByTestId(`theme-option-${theme.id}`);
      expect(themeOption).toHaveTextContent(theme.displayName);
      expect(themeOption).toHaveTextContent(theme.englishName);
      fireEvent.click(themeOption);
      expect(screen.getByTestId('moodboard-theme-title')).toHaveTextContent(
        theme.displayName,
      );
      expect(screen.getByTestId('moodboard-hero-image')).toHaveAttribute(
        'src',
        theme.thumbnailUrl,
      );
      expect(screen.getByTestId('workspace-campaign-title')).toHaveTextContent(
        `Good Molecules — ${theme.displayName}`,
      );
    }

    // Return to Botanical Editorial and generate 5-image campaign
    fireEvent.click(screen.getByTestId('theme-option-botanical-editorial'));
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('step-campaign-studio');

    await waitFor(() => {
      expect(screen.getByTestId('generation-progress-text')).toHaveTextContent(
        '5/5 ảnh (100%)',
      );
    });

    // Only Gallery and Post Preview modes exist; Focus tab & Filmstrip are completely removed
    expect(screen.getByTestId('view-mode-gallery')).toHaveTextContent('Bộ ảnh');
    expect(screen.getByTestId('view-mode-post-preview')).toHaveTextContent(
      'Xem trước bài đăng',
    );
    expect(screen.queryByTestId('view-mode-focus')).not.toBeInTheDocument();
    expect(screen.queryByTestId('campaign-filmstrip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('focus-stage-frame')).not.toBeInTheDocument();
    expect(screen.getByTestId('campaign-gallery-grid')).toBeInTheDocument();

    // Gallery cards have no Focus text button, and expose an accessible top-right expand button
    expect(
      within(screen.getByTestId('gallery-card-hero')).queryByRole('button', {
        name: /^Focus$/i,
      }),
    ).not.toBeInTheDocument();

    // Expand Packaging card -> Lightbox opens directly on Packaging (02 / 05), not Hero
    const exportCountBefore = useDesignGenerationStore
      .getState()
      .assets.filter((a) => a.includedInExport).length;

    fireEvent.click(screen.getByTestId('gallery-expand-packaging'));
    await screen.findByTestId('campaign-image-lightbox');
    expect(screen.getByTestId('lightbox-asset-title')).toHaveTextContent(
      'Sản phẩm và bao bì',
    );
    expect(screen.getByTestId('lightbox-position')).toHaveTextContent('02 / 05');

    // Lightbox zoom in -> Vừa màn hình becomes 150%; navigating next resets zoom & shows Lifestyle (03 / 05)
    fireEvent.click(screen.getByTestId('lightbox-zoom-in'));
    expect(screen.getByTestId('lightbox-zoom-reset')).toHaveTextContent('150%');
    fireEvent.click(screen.getByTestId('lightbox-next'));
    expect(screen.getByTestId('lightbox-asset-title')).toHaveTextContent('Lifestyle');
    expect(screen.getByTestId('lightbox-position')).toHaveTextContent('03 / 05');
    expect(screen.getByTestId('lightbox-zoom-reset')).toHaveTextContent('Vừa màn hình');

    // Keyboard ArrowLeft moves back to Packaging (02 / 05)
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(screen.getByTestId('lightbox-asset-title')).toHaveTextContent(
      'Sản phẩm và bao bì',
    );
    expect(screen.getByTestId('lightbox-position')).toHaveTextContent('02 / 05');

    // Close lightbox via Close button -> gallery state & export selections unchanged
    fireEvent.click(
      within(screen.getByTestId('campaign-image-lightbox')).getByRole('button', {
        name: 'Close',
      }),
    );
    await waitFor(() => {
      expect(screen.queryByTestId('campaign-image-lightbox')).not.toBeInTheDocument();
    });
    expect(
      useDesignGenerationStore
        .getState()
        .assets.filter((a) => a.includedInExport).length,
    ).toBe(exportCountBefore);

    // Select Texture via card title & selectively regenerate ONLY Texture from its Gallery card (#1 -> #2)
    fireEvent.click(screen.getByTestId('gallery-inspect-texture'));
    expect(screen.getByTestId('inspector-asset-title')).toHaveTextContent(
      'Sản phẩm và kết cấu',
    );
    expect(
      screen.queryByTestId('inspector-view-full-image'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('regenerate-selected-asset'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('download-selected-asset'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('gallery-regenerate-texture'));
    await waitFor(() => {
      expect(screen.getByTestId('asset-generation-count')).toHaveTextContent('#2');
    });
    const currentAssets = useDesignGenerationStore.getState().assets;
    expect(currentAssets.find((a) => a.roleId === 'texture')?.generationCount).toBe(2);
    expect(currentAssets.find((a) => a.roleId === 'hero')?.generationCount).toBe(1);

    // Editorial Marketing Copy edit -> save -> copy -> synced in Post Preview (user-authored text preserved verbatim)
    fireEvent.click(screen.getByTestId('inspector-tab-marketing'));
    fireEvent.click(screen.getByTestId('marketing-edit-button'));
    fireEvent.change(screen.getByTestId('marketing-headline-input'), {
      target: { value: 'Làn da rạng rỡ tự nhiên dưới ánh nắng dịu nhẹ.' },
    });
    fireEvent.click(screen.getByTestId('marketing-save-button'));
    fireEvent.click(screen.getByTestId('marketing-copy-button'));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('view-mode-post-preview'));
    expect(screen.getByTestId('post-preview-headline')).toHaveTextContent(
      'Làn da rạng rỡ tự nhiên dưới ánh nắng dịu nhẹ.',
    );
    expect(screen.getByTestId('post-preview-slide-counter')).toHaveTextContent('1 / 5');
    fireEvent.click(screen.getByTestId('post-preview-next'));
    expect(screen.getByTestId('post-preview-slide-counter')).toHaveTextContent('2 / 5');

    // Export Campaign dialog
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('export-campaign-dialog');
    expect(screen.getByTestId('export-zip-deferred-notice')).toHaveTextContent(
      /Chưa hỗ trợ/i,
    );
    expect(requests.map(({ method, path }) => [method, path])).toEqual([['GET', '/api/v1/me']]);
  });

  it('prevents broken lightbox previews on failed assets, skips failed assets in Lightbox navigation, and recovers cleanly', async () => {
    mockPublicTransport();
    mountApp('/app/design-generation/direction?simDebug=1');
    await screen.findByTestId('step-direction-studio');
    expect(screen.getByTestId('dev-simulation-controls')).toBeInTheDocument();

    await act(async () => {
      useDesignGenerationStore.getState().setSimulatedFailureRole('artistic');
    });

    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('step-campaign-studio');

    await waitFor(() => {
      expect(screen.getByTestId('generation-progress-bar')).toHaveAttribute(
        'data-status',
        'partial',
      );
    });
    expect(screen.getByTestId('generation-progress-text')).toHaveTextContent(
      '4/5 ảnh (80%)',
    );

    // Failed Artistic card has NO expand button and clicking it must NOT open a broken lightbox
    expect(screen.queryByTestId('gallery-expand-artistic')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('gallery-select-artistic'));
    expect(screen.queryByTestId('campaign-image-lightbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('inspector-asset-failed-state')).toBeInTheDocument();

    // Lightbox navigation skips the failed asset (4 previewable slides: 01/04 .. 04/04)
    fireEvent.click(screen.getByTestId('gallery-expand-lifestyle'));
    await screen.findByTestId('campaign-image-lightbox');
    expect(screen.getByTestId('lightbox-position')).toHaveTextContent('03 / 04');
    fireEvent.click(screen.getByTestId('lightbox-next'));
    expect(screen.getByTestId('lightbox-asset-title')).toHaveTextContent(
      'Sản phẩm và kết cấu',
    );
    expect(screen.getByTestId('lightbox-position')).toHaveTextContent('04 / 04');
    fireEvent.click(
      within(screen.getByTestId('campaign-image-lightbox')).getByRole('button', {
        name: 'Close',
      }),
    );

    // Retry ONLY failed Artistic card directly from Gallery -> 5/5 ảnh (100%), Hero untouched (#1)
    fireEvent.click(screen.getByTestId('gallery-regenerate-artistic'));
    await waitFor(() => {
      expect(screen.getByTestId('generation-progress-bar')).toHaveAttribute(
        'data-status',
        'completed',
      );
    });
    expect(screen.getByTestId('generation-progress-text')).toHaveTextContent(
      '5/5 ảnh (100%)',
    );
    expect(screen.getByTestId('gallery-expand-artistic')).toBeInTheDocument();
    expect(
      useDesignGenerationStore
        .getState()
        .assets.find((a) => a.roleId === 'hero')?.generationCount,
    ).toBe(1);
  });
});
