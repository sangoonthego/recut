import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CREATIVE_THEME_REGISTRY,
  computeReferenceCoverage,
  deriveGenerationProgress,
  planSemanticAssets,
  useDesignGenerationStore,
  validateProductStep,
} from '@/features/design-generation';
import {
  DEFAULT_CAMPAIGN_SPEC,
  DEMO_PRODUCT_PROFILE,
  DEMO_PRODUCT_REFERENCES,
  MOCK_CAMPAIGN_ASSET_FIXTURES,
} from '@/features/design-generation/model/fixtures';
import { validateReferenceFile } from '@/features/design-generation/model/planner';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

function resetDesignStore() {
  useDesignGenerationStore.getState().resetCampaign();
  useDesignGenerationStore.getState().setSimulationStepDelayMs(5);
  useDesignGenerationStore.persist.clearStorage();
}

beforeEach(() => {
  resetDesignStore();
});

afterEach(() => {
  resetDesignStore();
  resetBaseline();
});

describe('Design Generation pure model, registry, and planner invariants', () => {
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
  });

  it('derives reference coverage accurately and falls back cleanly when packaging reference is missing', () => {
    const withoutPackaging = DEMO_PRODUCT_REFERENCES.filter(
      (ref) => ref.role !== 'packaging',
    );
    const coverage = computeReferenceCoverage(withoutPackaging);
    const packagingItem = coverage.find((item) => item.key === 'packaging');
    expect(packagingItem?.covered).toBe(false);
    expect(packagingItem?.recommendation).toBe(
      'Add a packaging reference to enable packaging photography.',
    );

    const plan = planSemanticAssets(DEFAULT_CAMPAIGN_SPEC, withoutPackaging);
    expect(plan.packagingFallbackApplied).toBe(true);
    expect(plan.plannedAssets).toHaveLength(5);
    expect(plan.plannedAssets[1].roleId).toBe('alternate-hero');
    expect(plan.plannedAssets[1].isFallback).toBe(true);
  });

  it('derives progress percentage and campaign status strictly from actual asset states', () => {
    const baseAsset = {
      specId: 'spec-1',
      roleId: 'hero' as const,
      title: 'Product Hero',
      shortLabel: 'Hero',
      description: 'Desc',
      imageUrl: '/mock-media/auth/skincare-variants.jpg',
      placeholderNote: 'Demo',
      width: 1024,
      height: 1024,
      format: 'JPEG' as const,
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
          name: 'good-molecules-serum-front-demo.jpg',
          type: 'image/jpeg',
          size: 4000,
        },
        DEMO_PRODUCT_REFERENCES,
      ).valid,
    ).toBe(false);
  });
});

describe('Design Generation 3-step studio workflow inside actual App', () => {
  it('opens Step 01 with Good Molecules demo without backend requests and guards invalid Step 03 direct URL', async () => {
    const { requests } = mockPublicTransport();
    mountApp('/app/design-generation/campaign');

    // Without a generated campaign snapshot, direct URL to Step 03 redirects to Step 02 (since Step 01 demo is valid)
    await screen.findByTestId('step-direction-studio');
    expect(window.location.pathname).toBe('/app/design-generation/direction');
    expect(requests).toEqual([]);

    fireEvent.click(screen.getByTestId('design-step-product'));
    await screen.findByTestId('step-product-studio');
    expect(screen.getByTestId('design-demo-badge')).toHaveTextContent('Demo Mode');
    expect(screen.getByTestId('design-product-brand')).toHaveValue('Good Molecules');
    expect(screen.getByTestId('design-product-name')).toHaveValue(
      'Discoloration Correcting Serum',
    );
    expect(requests).toEqual([]);
  });

  it('handles reference upload, primary switch, object URL revocation, coverage update, and mock analysis honesty', async () => {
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

      // Remove packaging reference -> coverage immediately updates to Missing with honest recommendation
      fireEvent.click(screen.getByTestId('remove-reference-ref-gm-packaging'));
      expect(screen.getByTestId('coverage-item-packaging')).toHaveAttribute(
        'data-covered',
        'false',
      );
      expect(screen.getByTestId('coverage-recommendation')).toHaveTextContent(
        'Add a packaging reference to enable packaging photography.',
      );

      // Upload a valid local PNG + reject an unsupported PDF file
      const fileInput = screen.getByTestId('reference-file-input');
      const validFile = new File(['mock-bytes'], 'serum-macro-shot.png', {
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

      // Change primary reference to alternate demo ref
      fireEvent.click(screen.getByTestId('set-primary-ref-gm-alternate'));
      expect(
        screen.getByTestId('reference-card-ref-gm-alternate'),
      ).toHaveAttribute('data-primary', 'true');

      // Remove uploaded reference -> revokes its object URL cleanly
      const uploadedRef = useDesignGenerationStore
        .getState()
        .references.find((ref) => ref.source === 'upload');
      expect(uploadedRef).toBeDefined();
      fireEvent.click(screen.getByTestId(`remove-reference-${uploadedRef!.id}`));
      expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-local-serum');

      // Custom unknown product -> Analyze Product preserves user input and honestly discloses mock limitation
      fireEvent.change(screen.getByTestId('design-product-brand'), {
        target: { value: 'Botanica Studio' },
      });
      fireEvent.change(screen.getByTestId('design-product-name'), {
        target: { value: 'Custom Essence Mist' },
      });
      fireEvent.click(screen.getByTestId('analyze-product-button'));
      await screen.findByTestId('product-analysis-notice');
      expect(screen.getByTestId('product-analysis-notice')).toHaveTextContent(
        /Mock Mode limitation/i,
      );
      expect(screen.getByTestId('design-product-name')).toHaveValue(
        'Custom Essence Mist',
      );
      expect(requests).toEqual([]);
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

  it('completes full 3-step campaign flow: 6 themes, packaging fallback, progressive generation, selective regen, marketing copy, export, and stale detection', async () => {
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

    // Style reference honesty disclaimer is visible
    expect(screen.getByTestId('style-reference-disclaimer')).toHaveTextContent(
      'Style reference only. Final visuals will adapt to your product.',
    );

    // Cycle through all 6 static themes and verify moodboard updates with zero API calls
    for (const theme of CREATIVE_THEME_REGISTRY) {
      fireEvent.click(screen.getByTestId(`theme-option-${theme.id}`));
      expect(screen.getByTestId('moodboard-theme-title')).toHaveTextContent(
        theme.displayName,
      );
      expect(screen.getByTestId('moodboard-hero-image')).toHaveAttribute(
        'src',
        theme.thumbnailUrl,
      );
    }
    // Return to Botanical Editorial
    fireEvent.click(screen.getByTestId('theme-option-botanical-editorial'));

    // Collection size switching (1 -> 3 -> 5)
    fireEvent.click(screen.getByTestId('collection-size-3'));
    expect(
      within(screen.getByTestId('planned-assets-list')).getAllByRole('listitem'),
    ).toHaveLength(3);

    fireEvent.click(screen.getByTestId('collection-size-5'));
    expect(
      within(screen.getByTestId('planned-assets-list')).getAllByRole('listitem'),
    ).toHaveLength(5);

    // Trigger Generate Campaign -> navigates to Step 03 and runs progressive mock generation
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('step-campaign-studio');
    expect(window.location.pathname).toBe('/app/design-generation/campaign');

    await waitFor(() => {
      expect(screen.getByTestId('generation-progress-text')).toHaveTextContent(
        '5 / 5 (100%)',
      );
    });

    // Filmstrip selection updates Focus View
    fireEvent.click(screen.getByTestId('filmstrip-item-texture'));
    expect(screen.getByTestId('focus-asset-title')).toHaveTextContent(
      'Product & Texture',
    );

    // Selective regeneration updates ONLY the selected asset (#1 -> #2) and preserves unrelated assets (#1)
    fireEvent.click(screen.getByTestId('regenerate-selected-asset'));
    await waitFor(() => {
      expect(screen.getByTestId('asset-generation-count')).toHaveTextContent('#2');
    });
    const currentAssets = useDesignGenerationStore.getState().assets;
    const heroAsset = currentAssets.find((a) => a.roleId === 'hero');
    const textureAsset = currentAssets.find((a) => a.roleId === 'texture');
    expect(textureAsset?.generationCount).toBe(2);
    expect(heroAsset?.generationCount).toBe(1);
    expect(screen.getByTestId('asset-simulation-note')).toHaveTextContent(
      /Simulated regeneration pass #2/i,
    );

    // Switch Focus View <-> Gallery View
    fireEvent.click(screen.getByTestId('view-mode-gallery'));
    expect(screen.getByTestId('campaign-gallery-grid')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('view-mode-focus'));
    expect(screen.getByTestId('focus-stage-frame')).toBeInTheDocument();

    // Edit, save, and copy Marketing Content
    fireEvent.click(screen.getByTestId('inspector-tab-marketing'));
    const headlineInput = screen.getByTestId('marketing-headline-input');
    fireEvent.change(headlineInput, {
      target: { value: 'Warm daylight clarity for everyday skin.' },
    });
    fireEvent.click(screen.getByTestId('marketing-save-button'));
    expect(useDesignGenerationStore.getState().marketingContent.headline).toBe(
      'Warm daylight clarity for everyday skin.',
    );

    fireEvent.click(screen.getByTestId('marketing-copy-button'));
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledTimes(1));
    expect(writeTextMock.mock.calls[0][0]).toContain(
      'Warm daylight clarity for everyday skin.',
    );

    // Open Export Campaign modal & verify honest deferred ZIP disclosure
    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('export-campaign-dialog');
    expect(screen.getByTestId('export-zip-deferred-notice')).toHaveTextContent(
      /Deferred/i,
    );
    expect(screen.getByTestId('export-caption-txt')).toBeEnabled();
    expect(screen.getByTestId('export-manifest-json')).toBeEnabled();

    // Navigate back to Step 02, change theme -> Step 03 flags stale campaign honestly
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByTestId('design-step-direction'));
    await screen.findByTestId('step-direction-studio');
    fireEvent.click(screen.getByTestId('theme-option-clinical-science'));
    fireEvent.click(screen.getByTestId('design-step-campaign'));
    await screen.findByTestId('stale-campaign-banner');

    expect(requests).toEqual([]);
  });

  it('supports deterministic single-asset failure testing and selective recovery without re-running completed assets', async () => {
    mockPublicTransport();
    await act(async () => {
      useDesignGenerationStore.getState().setSimulatedFailureRole('artistic');
    });

    mountApp('/app/design-generation/direction');
    await screen.findByTestId('step-direction-studio');

    fireEvent.click(screen.getByTestId('design-primary-action'));
    await screen.findByTestId('step-campaign-studio');

    await waitFor(() => {
      expect(screen.getByTestId('generation-progress-bar')).toHaveAttribute(
        'data-status',
        'partial',
      );
    });
    expect(screen.getByTestId('generation-progress-text')).toHaveTextContent(
      '4 / 5 (80%)',
    );

    // Select the failed Artistic Shot and recover only that asset
    fireEvent.click(screen.getByTestId('filmstrip-item-artistic'));
    await screen.findByTestId('focus-asset-failed-state');
    fireEvent.click(screen.getByTestId('focus-retry-asset-button'));

    await waitFor(() => {
      expect(screen.getByTestId('generation-progress-bar')).toHaveAttribute(
        'data-status',
        'completed',
      );
    });
    expect(screen.getByTestId('generation-progress-text')).toHaveTextContent(
      '5 / 5 (100%)',
    );

    // Hero was completed once and untouched during Artistic recovery
    const hero = useDesignGenerationStore
      .getState()
      .assets.find((a) => a.roleId === 'hero');
    expect(hero?.generationCount).toBe(1);
  });
});
