import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ProductReference } from '@/features/design-generation/model/types';
import {
  ANALYSIS_SCOPE_ITEMS,
  deriveScannerPresentation,
  type ScannerJobView,
} from '@/features/design-generation/ui/scanner/scanner-model';
import { VisualIntelligenceScanner } from '@/features/design-generation/ui/scanner/VisualIntelligenceScanner';
import { DedicatedAnalysisView } from '@/features/design-generation/ui/scanner/DedicatedAnalysisView';
import { ProductReferenceStep } from '@/features/design-generation/ui/ProductReferenceStep';
import { StudioContext } from '@/features/design-generation/store/studio-context';
import { createLiveStudio } from '@/features/design-generation/store/useDesignGenerationStore';

const NOW = '2026-12-19T09:00:00.000Z';

function makeRefs(count: number): ProductReference[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `ref-${idx + 1}`,
    name: `serum0${31 + idx}.jpg`,
    role: 'unclassified',
    imageUrl: `blob:http://localhost/ref-${idx + 1}`,
    isPrimary: idx === 0,
    source: 'upload',
    addedAt: NOW,
  }));
}

function makeJob(state: ScannerJobView['state'], overrides: Partial<ScannerJobView> = {}): ScannerJobView {
  return {
    id: 'job-analysis-1',
    state,
    simulated: false,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('RECUT-DG-UX-02 Visual Intelligence Scanner', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('deriveScannerPresentation lifecycle mapping', () => {
    it('maps PREPARING when no job object has arrived yet without active scanning or cancel', () => {
      const state = deriveScannerPresentation({ job: null, referenceCount: 3 });
      expect(state.mode).toBe('PREPARING');
      expect(state.animateScan).toBe(false);
      expect(state.canCancel).toBe(false);
      expect(state.statusBarText).toContain('3 ảnh tham chiếu');
    });

    it('maps QUEUED truthfully without claiming active inference', () => {
      const state = deriveScannerPresentation({ job: makeJob('QUEUED'), referenceCount: 2 });
      expect(state.mode).toBe('QUEUED');
      expect(state.animateScan).toBe(false);
      expect(state.canCancel).toBe(true);
      expect(state.statusTitle).toContain('chờ xử lý');
      expect(state.statusBarText).toContain('2 ảnh tham chiếu');
      expect(state.subNotice).toContain('đang chờ');
    });

    it('maps RUNNING with active scanning enabled, cancel enabled, and truthful representative-image copy', () => {
      const state = deriveScannerPresentation({ job: makeJob('RUNNING'), referenceCount: 3 });
      expect(state.mode).toBe('RUNNING');
      expect(state.animateScan).toBe(true);
      expect(state.canCancel).toBe(true);
      expect(state.statusTitle).toBe('Đang phân tích ảnh đại diện…');
      expect(state.statusBarText).toBe('Đang phân tích ảnh đại diện từ 3 ảnh tham chiếu…');
      expect(state.subNotice).toBeNull();
    });

    it('maps CANCEL_PENDING by stopping scan animation and hiding cancel action', () => {
      const state = deriveScannerPresentation({ job: makeJob('CANCEL_PENDING'), referenceCount: 3 });
      expect(state.mode).toBe('CANCEL_PENDING');
      expect(state.animateScan).toBe(false);
      expect(state.canCancel).toBe(false);
    });

    it('surfaces transient polling error notice without falsely claiming job failure', () => {
      const state = deriveScannerPresentation({
        job: makeJob('RUNNING'),
        referenceCount: 3,
        isPollingError: true,
      });
      expect(state.mode).toBe('RUNNING');
      expect(state.subNotice).toContain('Tạm mất kết nối');
      expect(state.subNotice).not.toContain('thất bại');
    });
  });

  describe('Truthful AI visualization and zero fabricated telemetry', () => {
    it('renders 3 uploaded product references in RUNNING state without fake sequential progress, percentages, or ETA', () => {
      const refs = makeRefs(3);
      render(
        <VisualIntelligenceScanner
          references={refs}
          job={makeJob('RUNNING')}
          onCancel={vi.fn()}
        />,
      );

      const scanner = screen.getByTestId('visual-intelligence-scanner');
      expect(scanner.getAttribute('data-scanner-mode')).toBe('RUNNING');

      // All 3 actual reference images rendered
      for (const ref of refs) {
        const card = screen.getByTestId(`scanner-ref-card-${ref.id}`);
        const img = card.querySelector('img');
        expect(img?.getAttribute('src')).toBe(ref.imageUrl);
        expect(img?.getAttribute('alt')).toBe(ref.name);
      }

      // Active scanning beams rendered in RUNNING state
      expect(screen.getAllByTestId(/^scanner-beam-/)).toHaveLength(3);

      // Canonical 5 scope items present without fake completion ticks
      const scopePanel = screen.getByTestId('scanner-scope-panel');
      for (const item of ANALYSIS_SCOPE_ITEMS) {
        expect(scopePanel.textContent).toContain(item.label);
      }

      // Mandatory anti-fabrication assertions (Section 9)
      const fullText = scanner.textContent ?? '';
      expect(fullText).toContain('Đang phân tích ảnh đại diện');
      expect(fullText).toContain('Đang phân tích ảnh đại diện từ 3 ảnh tham chiếu…');
      expect(fullText).not.toMatch(/\b1\/3\b|\b2\/3\b|\b3\/3\b/);
      expect(fullText).not.toMatch(/\d+%/);
      expect(fullText).not.toContain('Còn khoảng');
      expect(fullText).not.toContain('Đã nhận diện xong');

      // Read-only with respect to media: zero upload controls inside scanner
      expect(scanner.querySelector('input[type="file"]')).toBeNull();
    });

    it('adapts cleanly for 1, 2, and 4 reference images without hardcoded 3-card assumptions', () => {
      for (const count of [1, 2, 4]) {
        const { unmount } = render(
          <VisualIntelligenceScanner references={makeRefs(count)} job={makeJob('RUNNING')} />,
        );
        expect(screen.getByTestId('scanner-status-text').textContent).toBe(
          count > 2
            ? `Đang phân tích ảnh đại diện từ ${count} ảnh tham chiếu…`
            : `Đang phân tích ${count} ảnh tham chiếu…`,
        );
        expect(screen.getAllByTestId(/^scanner-beam-/)).toHaveLength(count);
        unmount();
      }
    });

    it('does not render active scanning beams when job is QUEUED or CANCEL_PENDING', () => {
      const { rerender } = render(
        <VisualIntelligenceScanner references={makeRefs(3)} job={makeJob('QUEUED')} onCancel={vi.fn()} />,
      );
      expect(screen.getByTestId('visual-intelligence-scanner').getAttribute('data-scanner-mode')).toBe('QUEUED');
      expect(screen.queryAllByTestId(/^scanner-beam-/)).toHaveLength(0);
      expect(screen.getByTestId('scanner-cancel-button')).toBeTruthy();

      rerender(
        <VisualIntelligenceScanner references={makeRefs(3)} job={makeJob('CANCEL_PENDING')} onCancel={vi.fn()} />,
      );
      expect(screen.getByTestId('visual-intelligence-scanner').getAttribute('data-scanner-mode')).toBe('CANCEL_PENDING');
      expect(screen.queryAllByTestId(/^scanner-beam-/)).toHaveLength(0);
      expect(screen.queryByTestId('scanner-cancel-button')).toBeNull();
    });

    it('discloses simulated mode truthfully when job.simulated is true', () => {
      render(
        <VisualIntelligenceScanner
          references={makeRefs(1)}
          job={makeJob('RUNNING', { simulated: true })}
        />,
      );
      expect(screen.getByTestId('scanner-scope-panel').textContent).toContain('Chế độ mô phỏng');
    });

    it('invokes onCancel when clicking Hủy phân tích and respects busy disabling', () => {
      const onCancel = vi.fn();
      const { rerender } = render(
        <VisualIntelligenceScanner
          references={makeRefs(2)}
          job={makeJob('RUNNING')}
          busy={false}
          onCancel={onCancel}
        />,
      );
      const cancelBtn = screen.getByTestId('scanner-cancel-button') as HTMLButtonElement;
      expect(cancelBtn.disabled).toBe(false);
      fireEvent.click(cancelBtn);
      expect(onCancel).toHaveBeenCalledTimes(1);

      rerender(
        <VisualIntelligenceScanner
          references={makeRefs(2)}
          job={makeJob('RUNNING')}
          busy={true}
          onCancel={onCancel}
        />,
      );
      expect((screen.getByTestId('scanner-cancel-button') as HTMLButtonElement).disabled).toBe(true);
    });

    it('tracks honest elapsed seconds and cleans up its interval on unmount without timer leaks', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(NOW));
      const clearSpy = vi.spyOn(window, 'clearInterval');

      const { unmount } = render(
        <VisualIntelligenceScanner references={makeRefs(2)} job={makeJob('RUNNING')} />,
      );
      expect(screen.getByTestId('scanner-elapsed-time').textContent).toBe('Đã chạy 0s');

      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.getByTestId('scanner-elapsed-time').textContent).toBe('Đã chạy 5s');

      unmount();
      expect(clearSpy).toHaveBeenCalled();
    });

    it('shows image fallback cleanly when an image URL is empty or fails to load', () => {
      const brokenRefs: ProductReference[] = [
        { ...makeRefs(1)[0], imageUrl: '' },
      ];
      render(<VisualIntelligenceScanner references={brokenRefs} job={makeJob('RUNNING')} />);
      expect(screen.getByTestId('scanner-ref-fallback-ref-1')).toBeTruthy();
      expect(screen.getByTestId('scanner-ref-card-ref-1').textContent).toContain('serum031.jpg');
    });
  });

  describe('ProductReferenceStep integration and lifecycle transitions', () => {
    it('replaces the static reference gallery in-place while scanning and restores it with review upon completion', () => {
      const store = createLiveStudio();
      const refs = makeRefs(3);
      store.getState().replaceServerReferences(refs);
      store.getState().updateProduct({
        brand: 'Good Molecules',
        name: 'Discoloration Correcting Serum',
        category: 'Skincare',
      });

      const onCancel = vi.fn();
      const baseLiveMode = {
        isBackendMode: true,
        busy: false,
        liveBanner: <div data-testid="live-banner" />,
        review: null as React.ReactNode,
        needsReview: false,
        reviewIncomplete: false,
        actionLabel: 'Phân tích sản phẩm',
        onAnalyze: vi.fn(),
        onEdit: vi.fn(),
        changeReference: vi.fn(),
        onUploadFiles: vi.fn(async () => ({ added: [], rejected: [] })),
      };

      const { rerender } = render(
        <MemoryRouter>
          <StudioContext.Provider value={store}>
            <ProductReferenceStep
              showValidationErrors={false}
              onContinueToDirection={vi.fn()}
              liveMode={baseLiveMode}
            />
          </StudioContext.Provider>
        </MemoryRouter>,
      );

      // 1. Before analysis: static gallery visible, scanner absent
      expect(screen.getByTestId('reference-gallery-grid')).toBeTruthy();
      expect(screen.getByTestId('reference-guidance-banner')).toBeTruthy();
      expect(screen.queryByTestId('visual-intelligence-scanner')).toBeNull();

      // 2. During analysis: scanner replaces static gallery (zero duplicate gallery!), cancel button clickable even while form is busy
      rerender(
        <MemoryRouter>
          <StudioContext.Provider value={store}>
            <ProductReferenceStep
              showValidationErrors={false}
              onContinueToDirection={vi.fn()}
              liveMode={{
                ...baseLiveMode,
                busy: true,
                scanner: (
                  <VisualIntelligenceScanner
                    references={refs}
                    job={makeJob('RUNNING')}
                    busy={false}
                    onCancel={onCancel}
                  />
                ),
              }}
            />
          </StudioContext.Provider>
        </MemoryRouter>,
      );

      expect(screen.getByTestId('visual-intelligence-scanner')).toBeTruthy();
      expect(screen.queryByTestId('reference-gallery-grid')).toBeNull();
      expect(screen.queryByTestId('reference-guidance-banner')).toBeNull();
      expect((screen.getByTestId('add-reference-button') as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByTestId('analyze-product-button').textContent).toContain('Đang phân tích…');

      // Cancel button inside scanner is outside the disabled fieldset and remains interactive
      const cancelBtn = screen.getByTestId('scanner-cancel-button') as HTMLButtonElement;
      expect(cancelBtn.disabled).toBe(false);
      fireEvent.click(cancelBtn);
      expect(onCancel).toHaveBeenCalledTimes(1);

      // 3. After analysis succeeds: scanner unmounts, static gallery restores, review appears with zero delay, form values preserved
      rerender(
        <MemoryRouter>
          <StudioContext.Provider value={store}>
            <ProductReferenceStep
              showValidationErrors={false}
              onContinueToDirection={vi.fn()}
              liveMode={{
                ...baseLiveMode,
                busy: false,
                needsReview: true,
                actionLabel: 'Xác nhận và tiếp tục',
                scanner: undefined,
                review: <div data-testid="design-fact-review">Kết quả nhận diện sản phẩm</div>,
              }}
            />
          </StudioContext.Provider>
        </MemoryRouter>,
      );

      expect(screen.queryByTestId('visual-intelligence-scanner')).toBeNull();
      expect(screen.getByTestId('reference-gallery-grid')).toBeTruthy();
      expect(screen.getByTestId('design-fact-review')).toBeTruthy();
      expect(screen.getByTestId('pending-draft-brand').textContent).toBe('Good Molecules');
    });
  });

  describe('RECUT-DG-STEP01-FINAL-CLOSURE-03 DedicatedAnalysisView', () => {
    it('UX01–UX08: renders dedicated active view for 10 refs with monotonic timer that never jumps backward on updatedAt change', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-20T10:00:00.000Z'));

      const { rerender } = render(
        <MemoryRouter>
          <DedicatedAnalysisView
            mode="active"
            productBrand="Good Molecules"
            productName="Discoloration Correcting Serum"
            references={makeRefs(10)}
            job={{
              id: 'job-dedicated-1',
              campaignId: 'c1',
              operation: 'ANALYSIS',
              generationId: null,
              state: 'QUEUED',
              stage: null,
              attempt: 0,
              revision: 1,
              simulated: false,
              updatedAt: '2026-12-20T09:50:00.000Z', // stale timestamp should NOT cause 600s jump
            }}
            showWorkspaceLink
            onCancel={vi.fn()}
          />
        </MemoryRouter>,
      );

      expect(screen.getByTestId('dedicated-analysis-heading').textContent).toBe('Đang khám phá sản phẩm của bạn');
      expect(screen.getByTestId('dedicated-analysis-view').textContent).toContain('10 ảnh tham chiếu');
      expect(screen.getByTestId('scanner-elapsed-time').textContent).toBe('Đã chạy 0s');

      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(screen.getByTestId('scanner-elapsed-time').textContent).toBe('Đã chạy 4s');

      // Transition QUEUED -> RUNNING with a newer updatedAt must NEVER jump timer backward
      rerender(
        <MemoryRouter>
          <DedicatedAnalysisView
            mode="active"
            productBrand="Good Molecules"
            productName="Discoloration Correcting Serum"
            references={makeRefs(10)}
            job={{
              id: 'job-dedicated-1',
              campaignId: 'c1',
              operation: 'ANALYSIS',
              generationId: null,
              state: 'RUNNING',
              stage: 'ANALYZING',
              attempt: 1,
              revision: 2,
              simulated: false,
              updatedAt: '2026-12-20T10:00:04.000Z',
            }}
            showWorkspaceLink
            onCancel={vi.fn()}
          />
        </MemoryRouter>,
      );
      expect(screen.getByTestId('scanner-elapsed-time').textContent).toBe('Đã chạy 4s');
    });

    it('UX11–UX13: renders contextual failure state inside the dedicated view with Retry, Edit Input, and Workspace links', () => {
      const onRetry = vi.fn();
      const onEditInput = vi.fn();
      render(
        <MemoryRouter>
          <DedicatedAnalysisView
            mode="failed"
            productBrand="Good Molecules"
            productName="Discoloration Correcting Serum"
            references={makeRefs(5)}
            job={{
              id: 'job-failed-1',
              campaignId: 'c1',
              operation: 'ANALYSIS',
              generationId: null,
              state: 'FAILED_RETRYABLE',
              stage: null,
              attempt: 1,
              revision: 2,
              simulated: false,
              updatedAt: NOW,
              error: { code: 'RATE_LIMITED', message: 'HTTP 429 internal detail', details: {}, requestId: 'r1', retryable: true },
            }}
            showWorkspaceLink
            onRetry={onRetry}
            onEditInput={onEditInput}
          />
        </MemoryRouter>,
      );

      const panel = screen.getByTestId('analysis-failure-panel');
      expect(panel.textContent).toContain('Chưa thể hoàn tất phân tích');
      expect(panel.textContent).toContain('Thông tin sản phẩm và ảnh tham chiếu của bạn vẫn được lưu');
      expect(panel.textContent).not.toContain('HTTP 429');
      fireEvent.click(screen.getByTestId('design-primary-action'));
      expect(onRetry).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByTestId('analysis-edit-input-button'));
      expect(onEditInput).toHaveBeenCalledTimes(1);
    });
  });
});
