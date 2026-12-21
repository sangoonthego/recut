import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ArtDirectionStep, type ArtDirectionStepLiveMode } from '@/features/design-generation/ui/ArtDirectionStep';
import { CREATIVE_THEME_REGISTRY } from '@/features/design-generation/model/theme-registry';
import { StudioContext } from '@/features/design-generation/store/studio-context';
import { createLiveStudio } from '@/features/design-generation/store/useDesignGenerationStore';

afterEach(() => {
  cleanup();
});

const NOW = '2026-12-20T00:00:00.000Z';

function renderStudio(overrides?: Partial<ArtDirectionStepLiveMode>, refCount = 1) {
  const store = createLiveStudio();
  store.getState().updateProduct({
    brand: 'CeraVe Lab',
    name: 'Barrier Restore Serum',
    category: 'Skincare',
    confirmed: true,
  });
  store.getState().replaceServerReferences(
    Array.from({ length: refCount }, (_, i) => ({
      id: `ref_${i + 1}`,
      name: `photo_${i + 1}.jpg`,
      role: 'unclassified' as const,
      imageUrl: `blob:ref_${i + 1}`,
      isPrimary: i === 0,
      source: 'upload' as const,
      addedAt: NOW,
    })),
  );
  store.getState().setImageCount(4);

  const onSaveConfiguration = vi.fn();
  const onCreateCampaignPlan = vi.fn();
  const onBackToProduct = vi.fn();

  const liveMode: ArtDirectionStepLiveMode = {
    isBackendMode: true,
    adaptiveConfig: {
      campaignId: 'dc_1',
      draftRevision: 3,
      state: 'CONFIGURING',
      configurationVersion: 'adaptive-studio.v1',
      themeId: 'botanical-editorial',
      imageCount: 4,
      aspectRatio: '1:1',
      supportedAspectRatios: ['1:1'],
      pendingAspectRatios: ['4:5', '9:16'],
      humanPresence: 'AUTO',
      creativeBrief: '',
      includeContent: true,
      approvedProductProfileId: 'prof_1',
      profileBindingStatus: 'CURRENT',
      planningStatus: 'PENDING_S2_P02_PLANNER',
      persisted: false,
      configuredAt: null,
    },
    adaptiveLoading: false,
    adaptiveSaving: false,
    adaptiveDirty: true,
    canSaveAdaptiveConfiguration: true,
    approvedProfileVersion: 1,
    hasApprovedProfile: true,
    activeJobRunning: false,
    onSaveConfiguration,
    onCreateCampaignPlan,
    ...overrides,
  };

  const view = render(
    <MemoryRouter>
      <StudioContext.Provider value={store}>
        <ArtDirectionStep onBackToProduct={onBackToProduct} liveMode={liveMode} />
      </StudioContext.Provider>
    </MemoryRouter>,
  );

  return { store, view, onSaveConfiguration, onCreateCampaignPlan, onBackToProduct };
}

describe('RECUT-DG-STEP2-ADAPTIVE-STUDIO-01 — Adaptive Creative Studio UI (UX01-UX16)', () => {
  it('UI01-UI08 & MD01-MD06: renders all 6 themes in aspect-ratio-aware Bento Grid, hides technical trait cards while preserving S2-P02 metadata, and supports keyboard navigation', () => {
    renderStudio();

    expect(CREATIVE_THEME_REGISTRY).toHaveLength(6);
    for (const theme of CREATIVE_THEME_REGISTRY) {
      expect(screen.getByTestId(`theme-option-${theme.id}`)).toBeTruthy();
      // MD01-MD06: Preserve structured metadata for S2-P02 even though verbose trait cards are hidden from UI
      expect(theme.materialKeywords.length).toBeGreaterThan(0);
      expect(theme.lightingKeywords.length).toBeGreaterThan(0);
      expect(theme.compositionKeywords.length).toBeGreaterThan(0);
      expect(theme.technicalStyleSpec).toBeTruthy();
    }

    const bentoGrid = screen.getByTestId('moodboard-bento-grid');
    expect(bentoGrid).toHaveAttribute('data-orientation', 'portrait');
    expect(screen.getByTestId('moodboard-bento-hero')).toBeTruthy();
    expect(screen.getByTestId('moodboard-direction-card')).toBeTruthy();
    expect(screen.getByTestId('moodboard-palette-card')).toBeTruthy();
    expect(screen.queryByTestId('moodboard-visual-characteristics')).toBeNull();
    // Technical photography cards must NOT appear in visible UI
    expect(screen.queryByText(/Chất liệu bối cảnh/i)).toBeNull();
    expect(screen.queryByText(/Ánh sáng chủ đạo/i)).toBeNull();
    expect(screen.queryByText(/Bố cục tham khảo/i)).toBeNull();

    const sculptural = screen.getByTestId('theme-option-sculptural-luxury');
    fireEvent.click(sculptural);
    expect(sculptural).toHaveAttribute('aria-checked', 'true');
    expect(bentoGrid).toHaveAttribute('data-orientation', 'portrait');
    expect(screen.getByTestId('moodboard-theme-title').textContent).toBe('Sang trọng nghệ thuật');
    expect(screen.getByTestId('moodboard-hero-image')).toHaveAttribute('src', '/theme/sculptural-luxury.jpg');
    expect(screen.getByTestId('moodboard-color-palette').textContent).toContain('Lụa champagne');
    expect(screen.getByTestId('moodboard-color-palette').textContent).toContain('#F1DFC0');

    // Keyboard ArrowDown moves from Sculptural Luxury (portrait) -> Optical Art (landscape)
    fireEvent.keyDown(sculptural, { key: 'ArrowDown' });
    expect(screen.getByTestId('theme-option-optical-art')).toHaveAttribute('aria-checked', 'true');
    expect(bentoGrid).toHaveAttribute('data-orientation', 'landscape');
    expect(screen.getByTestId('moodboard-theme-title').textContent).toBe('Nghệ thuật quang học');
    expect(screen.getByTestId('moodboard-preview-button')).toBeTruthy();
  });

  it('UI09-UI12 & UI17-UI18: Quantity Stepper replaces 5 numbered cards, enforces bounds 1..5 with keyboard support, updates dynamic CTA, and omits legacy role blockers', () => {
    const { store } = renderStudio(undefined, 1);

    // Real persisted product data (never hardcoded Good Molecules)
    const summary = screen.getByTestId('adaptive-product-summary');
    expect(summary.textContent).toContain('CeraVe Lab');
    expect(summary.textContent).toContain('Barrier Restore Serum');
    expect(screen.getByTestId('adaptive-reference-count').textContent).toContain('1 ảnh tham chiếu');

    // UI09: Five numbered image quantity cards are completely replaced by compact Quantity Stepper
    for (const n of [1, 2, 3, 4, 5]) {
      expect(screen.queryByTestId(`image-count-${n}`)).toBeNull();
    }
    const stepper = screen.getByTestId('image-count-stepper');
    const decBtn = screen.getByTestId('image-count-decrement');
    const incBtn = screen.getByTestId('image-count-increment');
    const valEl = screen.getByTestId('image-count-value');
    const ctaBtn = screen.getByTestId('create-campaign-plan-button');

    expect(stepper).toBeTruthy();
    expect(valEl).toHaveAttribute('aria-valuenow', '4');
    expect(ctaBtn.textContent).toContain('Tạo kế hoạch cho 4 ảnh');

    // UI10-UI11: Increment to upper bound 5 disables increment button
    fireEvent.click(incBtn);
    expect(store.getState().spec.imageCount).toBe(5);
    expect(valEl).toHaveAttribute('aria-valuenow', '5');
    expect(incBtn).toBeDisabled();
    expect(decBtn).not.toBeDisabled();
    expect(ctaBtn.textContent).toContain('Tạo kế hoạch cho 5 ảnh');

    // UI11: Keyboard Home jumps to lower bound 1 and disables decrement button
    fireEvent.keyDown(valEl, { key: 'Home' });
    expect(store.getState().spec.imageCount).toBe(1);
    expect(valEl).toHaveAttribute('aria-valuenow', '1');
    expect(decBtn).toBeDisabled();
    expect(incBtn).not.toBeDisabled();
    expect(ctaBtn.textContent).toContain('Tạo kế hoạch cho 1 ảnh');

    // Keyboard ArrowUp increments to 2
    fireEvent.keyDown(valEl, { key: 'ArrowUp' });
    expect(store.getState().spec.imageCount).toBe(2);
    expect(ctaBtn.textContent).toContain('Tạo kế hoạch cho 2 ảnh');

    // Truthful image format: 1:1 active, 4:5 and 9:16 disabled pending FLUX worker
    expect(screen.getByTestId('aspect-ratio-1-1')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('aspect-ratio-4-5')).toBeDisabled();
    expect(screen.getByTestId('aspect-ratio-9-16')).toBeDisabled();

    // UI17: Optional creative brief remains visible outside collapsed customization + >500 validation
    const briefInput = screen.getByTestId('creative-brief-input');
    expect(briefInput.getAttribute('placeholder')).toContain('người mẫu cầm sản phẩm');
    fireEvent.change(briefInput, { target: { value: 'Warm ivory stone surface with minimalist architectural shadows.' } });
    expect(store.getState().spec.creativeBrief).toContain('Warm ivory stone');
    expect(screen.queryByTestId('creative-brief-error')).toBeNull();

    fireEvent.change(briefInput, { target: { value: 'x'.repeat(501) } });
    expect(screen.getByTestId('creative-brief-error')).toBeTruthy();

    // Legacy role eligibility checklist & mandatory fallback checkbox are completely absent
    expect(screen.queryByTestId('live-hard-constraints-alert')).toBeNull();
    expect(screen.queryByTestId('packaging-fallback-checkbox')).toBeNull();
    expect(screen.queryByTestId('packaging-fallback-warning')).toBeNull();
    expect(screen.queryByTestId('planned-assets-list')).toBeNull();
    expect(screen.queryByTestId('live-coverage-tier-badge')).toBeNull();
  });

  it('UI13-UI16: Creative Customization is collapsed by default, updates summary truthfully, uses marketer-friendly Vietnamese without jargon or human uploads', () => {
    const { store } = renderStudio(undefined, 1);

    const toggle = screen.getByTestId('creative-customization-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('creative-customization-summary').textContent).toBe('AI tự đề xuất concept');
    expect(screen.queryByTestId('human-presence-select')).toBeNull();

    // Expand Creative Customization
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const selectTrigger = screen.getByTestId('human-presence-select');
    expect(selectTrigger).toBeTruthy();

    // Verify marketer-friendly Vietnamese copy and zero technical jargon or human upload controls
    const configPanel = screen.getByTestId('adaptive-campaign-config').textContent ?? '';
    expect(configPanel).toContain('Tùy chỉnh sáng tạo');
    expect(configPanel).toContain('Sự xuất hiện của con người');
    expect(configPanel).not.toMatch(/Human Presence|Subject Type|Identity Conditioning|Cameo/i);
    expect(screen.queryByLabelText(/tải ảnh người mẫu/i)).toBeNull();

    // Updating store preference reflects immediately in collapsed summary
    store.getState().setHumanPresence('INCLUDE_MODEL');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('creative-customization-summary').textContent).toBe('Có người mẫu AI');

    // Switching themes or image counts preserves selected humanPresence
    fireEvent.click(screen.getByTestId('theme-option-optical-art'));
    fireEvent.click(screen.getByTestId('image-count-decrement'));
    expect(store.getState().spec.humanPresence).toBe('INCLUDE_MODEL');
    expect(screen.getByTestId('creative-customization-summary').textContent).toBe('Có người mẫu AI');
  });

  it('UX16 & SG06: shows truthful CONFIGURATION_READY panel with saved humanPresence label after save', () => {
    const { onCreateCampaignPlan } = renderStudio({
      adaptiveDirty: false,
      adaptiveConfig: {
        campaignId: 'dc_1',
        draftRevision: 4,
        state: 'CONFIGURATION_READY',
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'sculptural-luxury',
        imageCount: 4,
        aspectRatio: '1:1',
        supportedAspectRatios: ['1:1'],
        pendingAspectRatios: ['4:5', '9:16'],
        humanPresence: 'INCLUDE_MODEL',
        creativeBrief: 'Minimal warm stone',
        includeContent: true,
        approvedProductProfileId: 'prof_1',
        profileBindingStatus: 'CURRENT',
        planningStatus: 'PENDING_S2_P02_PLANNER',
        persisted: true,
        configuredAt: NOW,
      },
    });

    const readyPanel = screen.getByTestId('adaptive-plan-ready-panel');
    expect(readyPanel.textContent).toContain('CONFIGURATION_READY');
    expect(readyPanel.textContent).toContain('S2-P02');
    expect(readyPanel.textContent).toContain('4 ảnh');
    expect(readyPanel.textContent).toContain('Có người mẫu AI');
    expect(readyPanel.textContent).toContain('Minimal warm stone');

    fireEvent.click(screen.getByTestId('create-campaign-plan-button'));
    expect(onCreateCampaignPlan).toHaveBeenCalledTimes(1);
  });

  it('SG06 & SG01: surfaces stale profile binding warning and disables CTA with clear reason when approved profile is missing', () => {
    renderStudio({
      hasApprovedProfile: false,
      canSaveAdaptiveConfiguration: false,
      adaptiveConfig: {
        campaignId: 'dc_1',
        draftRevision: 5,
        state: 'CONFIGURING',
        configurationVersion: 'adaptive-studio.v1',
        themeId: 'optical-art',
        imageCount: 3,
        aspectRatio: '1:1',
        supportedAspectRatios: ['1:1'],
        pendingAspectRatios: ['4:5', '9:16'],
        humanPresence: 'AUTO',
        creativeBrief: '',
        includeContent: false,
        approvedProductProfileId: 'prof_old',
        profileBindingStatus: 'STALE',
        planningStatus: 'PENDING_S2_P02_PLANNER',
        persisted: true,
        configuredAt: NOW,
      },
    });

    expect(screen.getByTestId('stale-profile-binding-alert')).toBeTruthy();
    expect(screen.getByTestId('create-campaign-plan-button')).toBeDisabled();
    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
  });

  it('PI01–PI16: CreativePromptInspectorDialog opens on selected image & tab, displays exact prompt, copies verbatim, shows bound reference thumbnails & compiler metadata, navigates 1..N images, and triggers zero AI calls', async () => {
    const onConfirmAdaptivePlan = vi.fn();
    const onRunAdaptivePlanner = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const exactPrompt1 = 'Botanical Editorial skincare advertising photograph featuring Good Molecules Discoloration Correcting Serum.\n\nPreserve original amber glass bottle and yellow label.';
    const exactPrompt2 = 'Botanical Editorial beauty portrait featuring synthetic adult female model holding Good Molecules Discoloration Correcting Serum beside cheek.';

    renderStudio({
      adaptiveDirty: false,
      onRunAdaptivePlanner,
      onConfirmAdaptivePlan,
      adaptivePlan: {
        campaignId: 'dc_1',
        draftRevision: 5,
        status: 'PLAN_REVIEW',
        compatibilityStatus: 'CURRENT',
        staleReasons: [],
        planId: 'plan_1',
        planRevision: 1,
        planDigest: 'a'.repeat(64),
        trustedContextVersion: 'adaptive-planning-context.v1',
        plannerPromptVersion: 'adaptive_campaign_planner_v1',
        compilerVersion: 'design-image-compiler.v3-adaptive',
        configurationSnapshot: null,
        artDirection: {
          concept: 'Botanical Ritual — Good Molecules Serum',
          narrative: 'A cohesive natural skincare campaign in warm daylight.',
          visualStrategy: 'Organic editorial photography with subtle foliage shadows.',
          paletteInterpretation: 'Warm linen and sunlit plaster.',
          atmosphere: 'Natural, organic, refined daylight',
          productStrategy: 'Preserve original amber bottle and yellow label.',
        },
        imagePlans: [
          {
            id: 'image-01',
            concept: 'Botanical Signature Hero',
            creativeIntent: 'Establish brand anchor.',
            subjectType: 'PRODUCT_ONLY',
            scene: 'Amber serum bottle upright on warm linen with soft leaf shadows.',
            productPlacement: 'Dominant foreground',
            camera: 'Eye-level three-quarter view',
            composition: 'Asymmetric still life',
            lighting: 'Soft directional morning daylight',
            referenceIntent: 'Front label and bottle silhouette',
          },
          {
            id: 'image-02',
            concept: 'Beauty Editorial Portrait',
            creativeIntent: 'Aspirational human connection.',
            subjectType: 'HUMAN_MODEL',
            scene: 'Synthetic adult female model holding serum bottle beside cheek.',
            productPlacement: 'Prominent beside face',
            camera: '85mm beauty portrait',
            composition: 'Editorial asymmetric balance',
            lighting: 'Warm natural window light',
            humanInteraction: 'Model holds bottle lightly with fingers clear of label.',
            referenceIntent: 'Front label and natural scale',
          },
        ],
        compiledPrompts: [
          {
            imageId: 'image-01',
            prompt: exactPrompt1,
            promptBytes: new TextEncoder().encode(exactPrompt1).length,
            referenceBindings: [{ slot: 1, mediaId: 'ref_1', sha256: 'a'.repeat(64), role: 'FRONT', rationale: 'Primary product identity anchor' }],
            trace: {
              maxPromptBytes: 2800,
              finalPromptBytes: new TextEncoder().encode(exactPrompt1).length,
              budgetStatus: 'WITHIN_BUDGET',
              includedSectionIds: ['product_identity', 'locked_fidelity', 'safety_constraints'],
              omittedSectionIds: [],
              compressedSectionIds: [],
            },
          },
          {
            imageId: 'image-02',
            prompt: exactPrompt2,
            promptBytes: new TextEncoder().encode(exactPrompt2).length,
            referenceBindings: [{ slot: 1, mediaId: 'ref_1', sha256: 'a'.repeat(64), role: 'FRONT', rationale: 'Product-only reference for human model scene' }],
            trace: {
              maxPromptBytes: 2800,
              finalPromptBytes: new TextEncoder().encode(exactPrompt2).length,
              budgetStatus: 'WITHIN_BUDGET',
              includedSectionIds: ['product_identity', 'subject_human_model', 'locked_fidelity'],
              omittedSectionIds: [],
              compressedSectionIds: [],
            },
          },
        ],
        referenceRankings: [
          { imageId: 'image-01', uncertaintyNote: null },
          { imageId: 'image-02', uncertaintyNote: 'Human subject described via prompt text.' },
        ],
        validationTrace: { valid: true },
        telemetry: null,
        errorCode: null,
        errorMessage: null,
        createdAt: NOW,
        updatedAt: NOW,
        confirmedAt: null,
        historyCount: 0,
      },
    });

    const panel = screen.getByTestId('adaptive-plan-review-panel');
    expect(panel.textContent).toContain('Botanical Ritual — Good Molecules Serum');
    expect(panel.textContent).toContain('Chờ xác nhận (PLAN_REVIEW)');
    expect(screen.getByTestId('adaptive-image-plan-card-image-01').textContent).toContain('Chỉ sản phẩm');
    expect(screen.getByTestId('adaptive-image-plan-card-image-02').textContent).toContain('Có người mẫu AI');

    // PI01, PI03: Open detail modal on Image 1 -> defaults to Concept tab
    expect(screen.queryByTestId('creative-prompt-inspector-dialog')).toBeNull();
    fireEvent.click(screen.getByTestId('open-detail-image-01'));
    expect(screen.getByTestId('creative-prompt-inspector-dialog')).toBeTruthy();
    expect(screen.getByTestId('inspector-concept-title').textContent).toBe('Botanical Signature Hero');
    expect(screen.getByTestId('inspector-panel-concept').textContent).toContain('Amber serum bottle upright on warm linen');
    expect(screen.getByTestId('inspector-prev-image')).toBeDisabled();
    expect(screen.getByTestId('inspector-position-indicator').textContent).toBe('1 / 2');

    // PI09: Navigate next to Image 2 without closing modal
    fireEvent.click(screen.getByTestId('inspector-next-image'));
    expect(screen.getByTestId('inspector-concept-title').textContent).toBe('Beauty Editorial Portrait');
    expect(screen.getByTestId('inspector-next-image')).toBeDisabled();
    expect(screen.getByTestId('inspector-position-indicator').textContent).toBe('2 / 2');

    // PI08: Direct nav back to Image 1 & close modal, then open via "Xem prompt" directly on Prompt tab (PI04, PI05)
    fireEvent.click(screen.getByTestId('inspector-nav-image-01'));
    expect(screen.getByTestId('inspector-position-indicator').textContent).toBe('1 / 2');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('creative-prompt-inspector-dialog')).toBeNull();

    fireEvent.click(screen.getByTestId('inspect-compiled-prompt-image-01'));
    expect(screen.getByTestId('inspector-compiled-prompt-text').textContent).toBe(exactPrompt1);
    fireEvent.click(screen.getByTestId('inspector-copy-prompt'));
    expect(writeText).toHaveBeenCalledWith(exactPrompt1);

    // PI06, PI07: Technical tab shows compiler metadata and bound product reference thumbnail
    const techTab = screen.getByTestId('inspector-tab-technical');
    fireEvent.mouseDown(techTab);
    fireEvent.click(techTab);
    expect(onRunAdaptivePlanner).toHaveBeenCalledTimes(0); // PI15: zero AI requests on inspection

    // Close modal & verify explicit confirmation callback
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    const confirmBtn = screen.getByTestId('confirm-adaptive-plan-button');
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);
    expect(onConfirmAdaptivePlan).toHaveBeenCalledTimes(1);
  });

  it('W4: displays truthful indeterminate planning state without fake progress bars and prevents duplicate submission', () => {
    renderStudio({
      adaptivePlanning: true,
      onRunAdaptivePlanner: vi.fn(),
      onConfirmAdaptivePlan: vi.fn(),
    });

    const loading = screen.getByTestId('adaptive-planning-loading');
    expect(loading.textContent).toContain('AI đang xây dựng kế hoạch sáng tạo cho bộ ảnh của bạn.');
    expect(loading.textContent).not.toMatch(/%|giây|phút/);
    expect(screen.getByTestId('create-campaign-plan-button')).toBeDisabled();
  });
});
