import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ArtDirectionStep, type ArtDirectionStepLiveMode } from '@/features/design-generation/ui/ArtDirectionStep';
import {
  BILINGUAL_PROMPT_EXPLANATORY_NOTE,
  resolveBilingualPromptReview,
} from '@/features/design-generation/model/bilingual-prompt-review';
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
    const ctaBtn = screen.getByTestId('design-primary-action');
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();

    expect(stepper).toBeTruthy();
    expect(valEl).toHaveAttribute('aria-valuenow', '4');
    // Before a plan is prepared and reviewed, the single primary CTA prepares the creative plan (never directly generates!)
    expect(ctaBtn.textContent).toContain('Xây dựng kế hoạch sáng tạo');

    // UI10-UI11: Increment to upper bound 5 disables increment button
    fireEvent.click(incBtn);
    expect(store.getState().spec.imageCount).toBe(5);
    expect(valEl).toHaveAttribute('aria-valuenow', '5');
    expect(incBtn).toBeDisabled();
    expect(decBtn).not.toBeDisabled();
    expect(ctaBtn.textContent).toContain('Xây dựng kế hoạch sáng tạo');

    // UI11: Keyboard Home jumps to lower bound 1 and disables decrement button
    fireEvent.keyDown(valEl, { key: 'Home' });
    expect(store.getState().spec.imageCount).toBe(1);
    expect(valEl).toHaveAttribute('aria-valuenow', '1');
    expect(decBtn).toBeDisabled();
    expect(incBtn).not.toBeDisabled();

    // Keyboard ArrowUp increments to 2
    fireEvent.keyDown(valEl, { key: 'ArrowUp' });
    expect(store.getState().spec.imageCount).toBe(2);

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

  it('UX16 & UI03: omits redundant CONFIGURATION_READY/S2-P02 technical banner on main page and keeps Create Plan CTA functional when no plan exists', () => {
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

    // Redundant CONFIGURATION_READY / S2-P02 / technical metadata banner removed (UI03)
    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
    expect(screen.queryByText(/CONFIGURATION_READY|S2-P02|adaptive-studio\.v1/i)).toBeNull();

    const cta = screen.getByTestId('design-primary-action');
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();
    expect(cta.textContent).toContain('Xây dựng kế hoạch sáng tạo');
    fireEvent.click(cta);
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
    expect(screen.getByTestId('design-primary-action')).toBeDisabled();
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();
    expect(screen.queryByTestId('adaptive-plan-ready-panel')).toBeNull();
  });

  it('UI01–UI15, PI01–PI06 & RG01: replaces inline plan cards with compact summary, opens unified 2-tab Master-Detail dialog, hides technical metadata, preserves exact prompt copy, and supports explicit confirmation', async () => {
    const onConfirmAdaptivePlan = vi.fn();
    const onRunAdaptivePlanner = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    const exactPrompt1 = 'Botanical Editorial skincare advertising photograph featuring Good Molecules Discoloration Correcting Serum.\n\nPreserve original amber glass bottle and yellow label.';
    const exactPrompt2 = 'Botanical Editorial beauty portrait featuring synthetic adult female model holding Good Molecules Discoloration Correcting Serum beside cheek.';
    const originalPlanDigest = 'a'.repeat(64);
    const planPayload = {
      campaignId: 'dc_1',
      draftRevision: 5,
      status: 'PLAN_REVIEW' as const,
      compatibilityStatus: 'CURRENT' as const,
      staleReasons: [],
      planId: 'plan_1',
      planRevision: 1,
      planDigest: originalPlanDigest,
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
          subjectType: 'PRODUCT_ONLY' as const,
          scene: 'Amber serum bottle upright on warm linen with soft leaf shadows.',
          productPlacement: 'Dominant foreground.',
          camera: 'Eye-level three-quarter view',
          composition: 'Asymmetric still life',
          lighting: 'Soft directional morning daylight',
          referenceIntent: 'Front label and bottle silhouette',
        },
        {
          id: 'image-02',
          concept: 'Beauty Editorial Portrait',
          creativeIntent: 'Aspirational human connection.',
          subjectType: 'HUMAN_MODEL' as const,
          scene: 'Synthetic adult female model holding serum bottle beside cheek.',
          productPlacement: 'Prominent beside face.',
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
    };

    renderStudio({
      adaptiveDirty: false,
      onRunAdaptivePlanner,
      onConfirmAdaptivePlan,
      onApproveAndGenerate: vi.fn(),
      planReadyForApproval: true,
      planIsStale: false,
      adaptivePlan: planPayload,
    });

    // S2-PLAN-REVIEW-GATE: Compact expandable review cards expose every image's concept, role, refs, fidelity constraints, and actual compiled prompt
    const summaryCard = screen.getByTestId('adaptive-plan-summary-card');
    expect(summaryCard.textContent).toContain('Kế hoạch sáng tạo');
    expect(summaryCard.textContent).toContain('Cảm hứng thiên nhiên · 2 ý tưởng');
    expect(screen.getByTestId('adaptive-plan-status-badge').textContent).toBe('Chờ xác nhận');
    expect(screen.getByTestId('plan-review-card-image-01')).toBeTruthy();
    expect(screen.getByTestId('plan-review-card-image-02')).toBeTruthy();
    expect(screen.getByTestId('plan-review-title-image-01').textContent).toContain('Botanical Signature Hero');
    expect(screen.getByTestId('plan-review-role-image-02').textContent).toContain('Người mẫu AI');
    expect(screen.getByTestId('plan-review-refs-image-01')).toBeTruthy();
    expect(screen.getByTestId('plan-review-fidelity-image-01').textContent).toContain('Giữ nguyên gốc');
    // Expand card 1: defaults to Tiếng Việt tab with explanatory note, switching to English (gốc) reveals verbatim English prompt
    fireEvent.click(screen.getByTestId('plan-review-expand-image-01'));
    expect(screen.getByTestId('plan-review-tab-vi-image-01')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('plan-review-bilingual-note-image-01').textContent).toBe(
      BILINGUAL_PROMPT_EXPLANATORY_NOTE,
    );
    expect(screen.getByTestId('plan-review-prompt-text-image-01').textContent).toContain(
      'Good Molecules Discoloration Correcting Serum',
    );
    fireEvent.click(screen.getByTestId('plan-review-tab-en-image-01'));
    expect(screen.getByTestId('plan-review-prompt-text-image-01').textContent).toBe(exactPrompt1);
    // Single explicit approval CTA in sticky footer reflects reviewed image count
    expect(screen.getByTestId('design-primary-action').textContent).toContain('Xác nhận và tạo 2 ảnh');

    // UI06-UI08: Single action opens centered Master-Detail Campaign Plan Dialog
    expect(screen.queryByTestId('creative-prompt-inspector-dialog')).toBeNull();
    fireEvent.click(screen.getByTestId('open-campaign-plan-dialog'));
    const dialog = screen.getByTestId('creative-prompt-inspector-dialog');
    expect(dialog).toBeTruthy();

    // W4: Left nav contains only number, concept title, and subject label (no camera/bytes/IDs)
    const nav1 = screen.getByTestId('inspector-nav-image-01');
    const nav2 = screen.getByTestId('inspector-nav-image-02');
    expect(nav1.textContent).toContain('01');
    expect(nav1.textContent).toContain('Botanical Signature Hero');
    expect(nav1.textContent).toContain('Chỉ sản phẩm');
    expect(nav1.textContent).not.toMatch(/image-01|bytes|Eye-level/i);

    // UI09-UI10: Exactly 2 tabs (Ý tưởng | Prompt); Technical tab & technical metadata absent
    expect(screen.getByTestId('inspector-tab-concept').textContent).toBe('Ý tưởng');
    expect(screen.getByTestId('inspector-tab-prompt').textContent).toBe('Prompt');
    expect(screen.queryByTestId('inspector-tab-technical')).toBeNull();
    expect(screen.queryByText(/Kỹ thuật|design-image-compiler|flux3|bytes UTF-8|WITHIN_BUDGET/i)).toBeNull();

    // W6: Default Concept tab renders 4 grouped creative attributes
    const conceptPanel = screen.getByTestId('inspector-panel-concept');
    expect(screen.getByTestId('inspector-concept-title').textContent).toBe('Botanical Signature Hero');
    expect(conceptPanel.textContent).toContain('Bối cảnh');
    expect(conceptPanel.textContent).toContain('Bố cục');
    expect(conceptPanel.textContent).toContain('Góc máy');
    expect(conceptPanel.textContent).toContain('Ánh sáng');
    expect(conceptPanel.textContent).toContain('Amber serum bottle upright on warm linen');

    // UI07: Selecting image 2 updates detail panel in place without closing dialog
    fireEvent.click(nav2);
    expect(screen.getByTestId('inspector-concept-title').textContent).toBe('Beauty Editorial Portrait');
    expect(screen.getByTestId('inspector-subject-label').textContent).toContain('Người mẫu AI');
    expect(screen.getByTestId('inspector-panel-concept').textContent).toContain('Model holds bottle lightly');

    // W7 & PI01-PI06: Prompt tab defaults to Tiếng Việt, switching to English (gốc) displays exact verbatim persisted prompt and copies selected language
    const promptTab = screen.getByTestId('inspector-tab-prompt');
    fireEvent.mouseDown(promptTab);
    fireEvent.click(promptTab);
    expect(screen.getByTestId('prompt-lang-vi')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('inspector-bilingual-note').textContent).toBe(
      BILINGUAL_PROMPT_EXPLANATORY_NOTE,
    );
    fireEvent.click(screen.getByTestId('prompt-lang-original'));
    expect(screen.getByTestId('inspector-compiled-prompt-text').textContent).toBe(exactPrompt2);
    expect(screen.queryByTestId('inspector-prompt-bytes')).toBeNull();
    fireEvent.click(screen.getByTestId('inspector-copy-prompt'));
    expect(writeText).toHaveBeenCalledWith(exactPrompt2);

    // Switch back to image 1 on English (gốc) tab and verify exact prompt 1
    fireEvent.click(nav1);
    expect(screen.getByTestId('inspector-compiled-prompt-text').textContent).toBe(exactPrompt1);
    expect(onRunAdaptivePlanner).toHaveBeenCalledTimes(0);
    expect(planPayload.planDigest).toBe(originalPlanDigest);
    expect(planPayload.planRevision).toBe(1);

    // RG01: Explicit confirmation works inside dialog
    const confirmBtn = screen.getByTestId('confirm-adaptive-plan-button');
    expect(confirmBtn).not.toBeDisabled();
    fireEvent.click(confirmBtn);
    expect(onConfirmAdaptivePlan).toHaveBeenCalledTimes(1);

    // Close dialog via Đóng button
    fireEvent.click(screen.getByTestId('close-campaign-plan-dialog'));
    expect(screen.queryByTestId('creative-prompt-inspector-dialog')).toBeNull();
  });

  it('UI05, RG02 & W9: reflects PLAN_CONFIRMED and STALE states truthfully without redundant Create Plan CTAs', () => {
    const basePlan = {
      campaignId: 'dc_1',
      draftRevision: 6,
      status: 'PLAN_CONFIRMED' as const,
      compatibilityStatus: 'CURRENT' as const,
      staleReasons: [],
      planId: 'plan_2',
      planRevision: 1,
      planDigest: 'b'.repeat(64),
      trustedContextVersion: 'adaptive-planning-context.v1',
      plannerPromptVersion: 'adaptive_campaign_planner_v1',
      compilerVersion: 'design-image-compiler.v3-adaptive',
      configurationSnapshot: null,
      artDirection: null,
      imagePlans: [
        {
          id: 'image-01',
          concept: 'Champagne Silk Portrait',
          creativeIntent: 'Hero luxury shot.',
          subjectType: 'HUMAN_MODEL' as const,
          scene: 'Champagne silk backdrop.',
          productPlacement: 'Center.',
          camera: '50mm prime',
          composition: 'Hero center',
          lighting: 'Warm directional key',
          referenceIntent: 'Front label',
        },
      ],
      compiledPrompts: [{ imageId: 'image-01', prompt: 'Full prompt text', promptBytes: 16 }],
      referenceRankings: [],
      validationTrace: { valid: true },
      telemetry: null,
      errorCode: null,
      errorMessage: null,
      createdAt: NOW,
      updatedAt: NOW,
      confirmedAt: NOW,
      historyCount: 0,
    };

    renderStudio({
      adaptiveDirty: false,
      adaptivePlan: basePlan,
      onRunAdaptivePlanner: vi.fn(),
      onConfirmAdaptivePlan: vi.fn(),
    });

    // Confirmed plan shows single human-readable status and hides Create Plan CTA
    expect(screen.getByTestId('adaptive-plan-status-badge').textContent).toBe('Đã xác nhận');
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();

    // Open dialog: confirmed plan shows Đã xác nhận, hides Confirm CTA, keeps Thử ý tưởng khác secondary with inline confirmation
    fireEvent.click(screen.getByTestId('open-campaign-plan-dialog'));
    expect(screen.getByTestId('dialog-plan-status').textContent).toBe('Đã xác nhận');
    expect(screen.queryByTestId('confirm-adaptive-plan-button')).toBeNull();
    const tryOtherBtn = screen.getByTestId('try-another-idea-button');
    expect(tryOtherBtn.textContent).toContain('Thử ý tưởng khác');
    fireEvent.click(tryOtherBtn);
    expect(screen.getByTestId('try-another-idea-confirm-bar').textContent).toContain(
      'AI sẽ đề xuất bộ ý tưởng mới dựa trên cấu hình hiện tại.',
    );

    cleanup();

    // Stale plan shows Cần cập nhật, surfaces stale guidance, switches CTA back to Xây dựng kế hoạch sáng tạo, and blocks confirmation inside dialog
    renderStudio({
      adaptiveDirty: false,
      planIsStale: true,
      planReadyForApproval: false,
      adaptivePlan: { ...basePlan, status: 'PLAN_REVIEW', compatibilityStatus: 'STALE', confirmedAt: null },
      onRunAdaptivePlanner: vi.fn(),
      onConfirmAdaptivePlan: vi.fn(),
    });

    expect(screen.getByTestId('adaptive-plan-status-badge').textContent).toBe('Cần cập nhật');
    expect(screen.getByTestId('stale-plan-guidance').textContent).toContain(
      'Bạn đã thay đổi cấu hình. Hãy tạo lại kế hoạch để cập nhật ý tưởng cho bộ ảnh.',
    );
    expect(screen.getByTestId('design-primary-action').textContent).toContain('Xây dựng kế hoạch sáng tạo');
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();
    fireEvent.click(screen.getByTestId('open-campaign-plan-dialog'));
    expect(screen.getByTestId('inspector-stale-notice')).toBeTruthy();
    expect(screen.queryByTestId('confirm-adaptive-plan-button')).toBeNull();
    expect(screen.getByTestId('rerun-adaptive-planner-button').textContent).toContain('Tạo lại kế hoạch');
  });

  it('PL01–PL03 & LC01–LC04 & PI01–PI04: decouples palette card from image height, renders Vietnamese bilingual presentation & prompt switcher, copies exact original prompt, and preserves historical fallback', () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onRunAdaptivePlanner = vi.fn();

    const exactOriginalPrompt =
      'Sculptural Luxury skincare advertising photograph featuring Good Molecules Discoloration Correcting Serum.';
    const viInterpretation =
      'Sản phẩm chủ đạo: Ảnh quảng cáo phong cách Sang trọng nghệ thuật cho Good Molecules Discoloration Correcting Serum.\n\nBảo toàn nhận diện & bao bì gốc: Giữ nguyên nhãn vàng và ống nhỏ giọt trắng.';

    renderStudio({
      adaptiveDirty: false,
      onRunAdaptivePlanner,
      onConfirmAdaptivePlan: vi.fn(),
      adaptivePlan: {
        campaignId: 'dc_1',
        draftRevision: 7,
        status: 'PLAN_REVIEW',
        compatibilityStatus: 'CURRENT',
        staleReasons: [],
        planId: 'plan_bi_1',
        planRevision: 1,
        planDigest: 'c'.repeat(64),
        trustedContextVersion: 'adaptive-planning-context.v1',
        plannerPromptVersion: 'adaptive_campaign_planner_v2',
        compilerVersion: 'design-image-compiler.v3.1-bilingual',
        configurationSnapshot: null,
        artDirection: null,
        imagePlans: [
          {
            id: 'image-01',
            concept: 'Champagne Silk Portrait',
            creativeIntent: 'Elevate product in human luxury context.',
            subjectType: 'HUMAN_MODEL',
            scene: 'Flowing champagne silk satin folds.',
            productPlacement: 'Held beside cheek.',
            camera: '50mm prime, f/2.8',
            composition: 'Editorial portrait',
            lighting: 'Soft directional key light',
            humanInteraction: 'Fingertips lightly hold lower bottle.',
            referenceIntent: 'Front label clarity',
          },
        ],
        compiledPrompts: [
          {
            imageId: 'image-01',
            prompt: exactOriginalPrompt,
            promptBytes: exactOriginalPrompt.length,
            promptLanguage: 'en',
            presentation: {
              locale: 'vi-VN',
              title: 'Serum giữa nếp lụa champagne',
              description: 'Người mẫu nâng niu chai serum trong không gian sang trọng.',
              scene: 'Lụa champagne với các nếp gấp mềm mại.',
              composition: 'Chân dung người mẫu, sản phẩm nổi bật ở tiền cảnh.',
              camera: 'Ống kính 50mm, f/2.8, góc hơi thấp.',
              lighting: 'Ánh sáng định hướng dịu nhẹ.',
              humanInteraction: 'Đầu ngón tay chạm nhẹ thân chai, không che chữ nhãn.',
              promptInterpretationKind: 'FULL_INTERPRETATION',
              promptInterpretation: viInterpretation,
            },
          },
        ],
        referenceRankings: [],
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

    // PL01-PL03: Palette card decoupled from hero image height (no flex-1 / justify-between / items-stretch)
    const grid = screen.getByTestId('moodboard-bento-grid');
    const paletteCard = screen.getByTestId('moodboard-palette-card');
    expect(grid.className).toContain('md:items-start');
    expect(grid.className).not.toContain('md:items-stretch');
    expect(paletteCard.className).toContain('self-start');
    expect(paletteCard.className).toContain('h-auto');
    expect(paletteCard.className).not.toContain('flex-1');
    expect(paletteCard.className).not.toContain('justify-between');
    const swatches = screen.getAllByTestId('palette-swatch');
    expect(swatches.length).toBeGreaterThan(0);
    for (const sw of swatches) {
      expect(sw.className).toContain('h-6');
      expect(sw.className).toContain('w-6');
      expect(sw.className).toContain('shrink-0');
    }

    // Open dialog -> Vietnamese presentation displayed by default on Concept tab
    fireEvent.click(screen.getByTestId('open-campaign-plan-dialog'));
    expect(screen.getByTestId('inspector-nav-image-01').textContent).toContain('Serum giữa nếp lụa champagne');
    expect(screen.getByTestId('inspector-concept-title').textContent).toBe('Serum giữa nếp lụa champagne');
    expect(screen.getByTestId('inspector-panel-concept').textContent).toContain('Lụa champagne với các nếp gấp mềm mại.');

    // Prompt tab defaults to Tiếng Việt; Copy button copies the currently selected language (Vietnamese on VI tab, English on English (gốc) tab)
    const promptTab = screen.getByTestId('inspector-tab-prompt');
    fireEvent.mouseDown(promptTab);
    fireEvent.click(promptTab);
    expect(screen.getByTestId('prompt-view-label').textContent).toBe('Bản tiếng Việt đầy đủ');
    expect(screen.getByTestId('inspector-bilingual-note').textContent).toBe(
      BILINGUAL_PROMPT_EXPLANATORY_NOTE,
    );
    expect(screen.getByTestId('inspector-vietnamese-prompt-text').textContent).toBe(viInterpretation);
    expect(screen.getByTestId('inspector-copy-prompt').textContent).toContain('Sao chép bản tiếng Việt');
    fireEvent.click(screen.getByTestId('inspector-copy-prompt'));
    expect(writeText).toHaveBeenCalledWith(viInterpretation);

    // Switch to English (gốc) -> exact original English prompt shown and copied, zero AI calls triggered
    fireEvent.click(screen.getByTestId('prompt-lang-original'));
    expect(screen.getByTestId('prompt-view-label').textContent).toBe('Prompt tiếng Anh gốc');
    expect(screen.getByTestId('inspector-compiled-prompt-text').textContent).toBe(exactOriginalPrompt);
    expect(screen.getByTestId('inspector-copy-prompt').textContent).toContain('Sao chép prompt tiếng Anh');
    fireEvent.click(screen.getByTestId('inspector-copy-prompt'));
    expect(writeText).toHaveBeenCalledWith(exactOriginalPrompt);
    expect(onRunAdaptivePlanner).toHaveBeenCalledTimes(0);
  });

  it('RECUT-DG-S2-BILINGUAL-PROMPT-REVIEW-01: invalidates stale Vietnamese translation when English prompt digest changes and translates deterministically without extra API calls', () => {
    const updatedEnglish =
      'Sculptural Luxury skincare advertising photograph featuring IMAGE MD Restoring Power-C Serum. The exact IMAGE MD Restoring Power-C Serum shown in <ref_image_0> is the hero product.\n\nSubject restriction: product-only still life composition with zero people, models, faces, or visible hands.\n\nOnly the original product packaging contains printed lettering; keep all surrounding surfaces free of added headlines, slogans, extra logos, or watermarks.';

    const resolved = resolveBilingualPromptReview({
      compiledPrompt: {
        imageId: 'image-01',
        prompt: updatedEnglish,
        textDigest: '2'.repeat(64),
        presentation: {
          locale: 'vi-VN',
          promptInterpretation: 'OLD_STALE_VIETNAMESE_TRANSLATION_FROM_REV_1',
          sourcePromptDigest: '1'.repeat(64),
        },
      },
    });

    expect(resolved.invalidatedStaleTranslation).toBe(true);
    expect(resolved.source).toBe('deterministic_template');
    expect(resolved.englishPrompt).toBe(updatedEnglish);
    expect(resolved.vietnamesePrompt).not.toContain('OLD_STALE_VIETNAMESE_TRANSLATION_FROM_REV_1');
    expect(resolved.vietnamesePrompt).toContain('IMAGE MD Restoring Power-C Serum');
    expect(resolved.vietnamesePrompt).toContain('Giới hạn chủ thể:');
    expect(resolved.vietnamesePrompt).toContain('Chỉ bao bì gốc của sản phẩm chứa chữ in');
    expect(resolved.partialTranslationNotice).toContain('hết hiệu lực');
  });

  it('W4: displays truthful indeterminate planning state without fake progress bars and prevents duplicate submission', () => {
    renderStudio({
      adaptivePlanning: true,
      onRunAdaptivePlanner: vi.fn(),
      onConfirmAdaptivePlan: vi.fn(),
    });

    const loading = screen.getByTestId('adaptive-planning-loading');
    expect(loading.textContent).toContain('AI đang xây dựng kế hoạch sáng tạo');
    expect(loading.textContent).not.toMatch(/%|giây|phút/);
    expect(screen.getByTestId('design-primary-action')).toBeDisabled();
    expect(screen.queryByTestId('create-campaign-plan-button')).toBeNull();
  });
});
