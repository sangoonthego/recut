// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { AdaptiveCampaignExecutionView } from '../../src/features/design-generation/ui/AdaptiveCampaignExecutionView';
import type { DesignAdaptiveGenerationExecutionDto } from '../../src/api/design-generation';
import type { DesignProductProfile } from '../../src/features/design-generation/model/types';

afterEach(() => {
  cleanup();
});

const PRODUCT: DesignProductProfile = {
  id: 'prod-1',
  brand: 'Good Molecules',
  name: 'Discoloration Correcting Serum',
  category: 'Serum',
  description: 'Amber glass dropper bottle.',
  confirmedBenefits: ['Improves uneven skin tone'],
  confirmed: true,
};

function makeExecution(overrides?: {
  jobState?: DesignAdaptiveGenerationExecutionDto['items'][number]['jobState'];
  candidateVersionId?: string | null;
  selectedVersionId?: string | null;
  lastRegenerationError?: DesignAdaptiveGenerationExecutionDto['items'][number]['lastRegenerationError'];
  canRetry?: boolean;
  canRefine?: boolean;
  versions?: DesignAdaptiveGenerationExecutionDto['items'][number]['versions'];
}): DesignAdaptiveGenerationExecutionDto {
  const v1 = {
    versionId: 'ver-1',
    version: 1,
    kind: 'ORIGINAL' as const,
    refinementIntent: null,
    interventionMode: null,
    compilerVersion: 'design-image-compiler.v3.1-bilingual',
    promptHash: 'a'.repeat(64),
    originalPromptHash: 'a'.repeat(64),
    seed: 103,
    originalSeed: 103,
    sourceVersionId: null,
    userReportedIssue: null,
    reviewState: 'APPROVED' as const,
    isSelected: (overrides?.selectedVersionId ?? 'ver-1') === 'ver-1',
    isCandidate: false,
    createdAt: '2026-12-21T10:00:00.000Z',
    artifact: {
      id: 'art-1',
      mime: 'image/png' as const,
      sizeBytes: 1024,
      sha256: '1'.repeat(64),
      width: 1024,
      height: 1024,
    },
  };
  const v2 = {
    versionId: 'ver-2',
    version: 2,
    kind: 'REFINED' as const,
    refinementIntent: 'ANATOMY_REFINEMENT' as const,
    interventionMode: 'STRUCTURED_INTERACTION_ONLY' as const,
    compilerVersion: 'design-image-compiler.v4-evidence-conditioned',
    promptHash: 'b'.repeat(64),
    originalPromptHash: 'a'.repeat(64),
    seed: 103,
    originalSeed: 103,
    sourceVersionId: 'ver-1',
    userReportedIssue: 'Bàn tay cầm ống nhỏ giọt bị lệch',
    reviewState: 'PENDING' as const,
    isSelected: overrides?.selectedVersionId === 'ver-2',
    isCandidate: overrides?.candidateVersionId === 'ver-2',
    createdAt: '2026-12-21T10:05:00.000Z',
    artifact: {
      id: 'art-2',
      mime: 'image/png' as const,
      sizeBytes: 1024,
      sha256: '2'.repeat(64),
      width: 1024,
      height: 1024,
    },
  };

  const versions = overrides?.versions ?? (overrides?.candidateVersionId ? [v1, v2] : [v1]);
  const selectedVer = versions.find((v) => v.versionId === (overrides?.selectedVersionId ?? 'ver-1')) ?? v1;

  return {
    schemaVersion: 'adaptive-execution-view.v1',
    campaignId: 'camp-1',
    generationId: 'gen-1',
    jobId: 'job-1',
    jobState: overrides?.jobState === 'RUNNING' ? 'RUNNING' : 'SUCCEEDED',
    planId: 'plan-1',
    planRevision: 1,
    planDigest: 'c'.repeat(64),
    productProfileVersionId: 'prof-1',
    compilerVersion: 'design-image-compiler.v3.1-bilingual',
    themeId: 'sculptural-luxury',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    workerProfileId: 'mock',
    simulated: true,
    outcome: 'COMPLETED',
    admittedAt: '2026-12-21T10:00:00.000Z',
    progress: { total: 1, completed: 1, failed: 0, cancelled: 0, pending: 0 },
    items: [
      {
        imagePlanId: 'image-03',
        slotId: 'slot-3',
        slotRevision: 2,
        ordinal: 3,
        subjectType: 'HANDS',
        concept: 'Hands dispensing serum',
        title: 'Nghi thức nhỏ giọt tinh chất',
        description: 'Hai tay nhỏ giọt tinh chất phía trên chai.',
        compiledPromptHash: 'a'.repeat(64),
        compiledPromptBytes: 1934,
        referenceBindings: [],
        jobState: overrides?.jobState ?? 'READY',
        attemptCount: versions.length,
        latestAttemptId: 'att-1',
        workerRemoteId: 'rem-1',
        activeRetryJobId: overrides?.jobState === 'RUNNING' ? 'job-regen-1' : null,
        outputAssetVersionId: selectedVer.versionId,
        reviewState: selectedVer.reviewState,
        artifact: selectedVer.artifact,
        error: null,
        canRetry: overrides?.canRetry ?? false,
        canRefine: overrides?.canRefine ?? (overrides?.jobState !== 'RUNNING'),
        selectedVersionId: selectedVer.versionId,
        candidateVersionId: overrides?.candidateVersionId ?? null,
        lastRegenerationError: overrides?.lastRegenerationError ?? null,
        versions,
        refinementOptions: [
          {
            intent: 'ANATOMY_REFINEMENT',
            supported: true,
            applicabilityStatus: 'APPLICABLE',
            label: 'Bàn tay hoặc tương tác chưa tự nhiên',
            proposedChangeSummary: 'Chuẩn hóa mô tả tương tác hai tay và giữ nguyên seed gốc.',
            reason: 'Confirmed HANDS dispensing interaction.',
          },
          {
            intent: 'PRODUCT_FIDELITY_REFINEMENT',
            supported: true,
            applicabilityStatus: 'APPLICABLE',
            label: 'Hình dáng hoặc màu sắc sản phẩm bị sai',
            proposedChangeSummary: 'Neo sớm đặc điểm sản phẩm đã xác minh vào phần mở đầu prompt.',
            reason: 'Verified product attributes present.',
          },
          {
            intent: 'SAME_CONCEPT_VARIATION',
            supported: true,
            applicabilityStatus: 'APPLICABLE',
            label: 'Thử phiên bản khác của cùng ý tưởng',
            proposedChangeSummary: 'Giữ nguyên prompt và tạo phiên bản mới với seed khác.',
            reason: 'Always available.',
          },
        ],
      },
    ],
  };
}

const ARTIFACT_STATES = {
  'art-1': { loading: false, objectUrl: 'blob:original-v1' },
  'art-2': { loading: false, objectUrl: 'blob:refined-v2' },
};

describe('RECUT-DG-S3-P03C — Stage C: Targeted Regeneration & Comparison UX (UX01–UX10)', () => {
  it('UX01–UX03: opens refinement dialog for selected image, shows proposed change, and submits single-intent refinement', async () => {
    const onRefineItem = vi.fn().mockResolvedValue(true);
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution()}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onRefineItem={onRefineItem}
        onSelectVersion={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('adaptive-refine-button-image-03'));
    expect(screen.getByTestId('adaptive-refine-dialog')).toBeTruthy();
    expect(screen.getByText('Bàn tay hoặc tương tác chưa tự nhiên')).toBeTruthy();
    expect(screen.getByText('Hình dáng hoặc màu sắc sản phẩm bị sai')).toBeTruthy();
    expect(screen.getByText('Thử phiên bản khác của cùng ý tưởng')).toBeTruthy();

    fireEvent.click(screen.getByTestId('refine-option-PRODUCT_FIDELITY_REFINEMENT'));
    expect(screen.getByTestId('refine-proposed-change').textContent).toContain('Neo sớm đặc điểm sản phẩm');

    fireEvent.change(screen.getByLabelText(/Ghi chú vấn đề bạn quan sát thấy/i), {
      target: { value: 'Nắp bị ngả màu ánh kim' },
    });
    fireEvent.click(screen.getByTestId('refine-submit-button'));

    await waitFor(() => {
      expect(onRefineItem).toHaveBeenCalledWith('slot-3', {
        refinementIntent: 'PRODUCT_FIDELITY_REFINEMENT',
        sourceOutputAssetVersionId: 'ver-1',
        userReportedIssue: 'Nắp bị ngả màu ánh kim',
      });
    });
  });

  it('UX04: existing original image remains visible with truthful running badge while regeneration executes', () => {
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({ jobState: 'RUNNING' })}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={true}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onRefineItem={vi.fn()}
        onSelectVersion={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    const img = screen.getByTestId('adaptive-output-image-image-03') as HTMLImageElement;
    expect(img.src).toContain('blob:original-v1');
    expect(screen.getByTestId('adaptive-regenerating-badge-image-03').textContent).toContain('Đang tạo phiên bản mới');
  });

  it('UX05–UX07: renders side-by-side Original vs Refined comparison and wires Keep Current & Use New Version', async () => {
    const onSelectVersion = vi.fn().mockResolvedValue(true);
    const { rerender } = render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({ candidateVersionId: 'ver-2', selectedVersionId: 'ver-1' })}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onRefineItem={vi.fn()}
        onSelectVersion={onSelectVersion}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('adaptive-compare-button-image-03'));
    expect(screen.getByTestId('adaptive-compare-dialog')).toBeTruthy();
    expect(screen.getByTestId('compare-original-panel').textContent).toContain('Ảnh gốc');
    expect(screen.getByTestId('compare-candidate-panel').textContent).toContain('Phiên bản mới');
    expect(screen.getByTestId('compare-candidate-panel').textContent).toContain('Người dùng báo cáo: Bàn tay cầm ống nhỏ giọt bị lệch');

    // UX06: Keep current
    fireEvent.click(screen.getByTestId('compare-keep-current-button'));
    await waitFor(() => {
      expect(onSelectVersion).toHaveBeenCalledWith('slot-3', 'ver-2', 'KEEP_CURRENT');
    });

    // UX07: Re-open and choose Use New Version
    rerender(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({ candidateVersionId: 'ver-2', selectedVersionId: 'ver-1' })}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onRefineItem={vi.fn()}
        onSelectVersion={onSelectVersion}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('adaptive-compare-button-image-03'));
    fireEvent.click(screen.getByTestId('compare-use-new-button'));
    await waitFor(() => {
      expect(onSelectVersion).toHaveBeenCalledWith('slot-3', 'ver-2', 'USE_VERSION');
    });
  });

  it('UX08–UX10: preserves original image on failed regeneration with retry CTA, restores multi-version history after reload, and renders responsive theme-token markup', () => {
    const onRetryItem = vi.fn();
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({
          jobState: 'FAILED_RETRYABLE',
          canRetry: true,
          lastRegenerationError: {
            code: 'WORKER_BUSY',
            message: 'Không thể tạo phiên bản mới. Ảnh gốc vẫn được giữ nguyên và bạn có thể thử lại.',
            retryable: true,
          },
          versions: [
            makeExecution().items[0]!.versions![0]!,
            {
              ...makeExecution({ candidateVersionId: 'ver-2' }).items[0]!.versions![1]!,
              isCandidate: false,
            },
          ],
        })}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={onRetryItem}
        onRefineItem={vi.fn()}
        onSelectVersion={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    // Original image stays visible despite failed regeneration
    const img = screen.getByTestId('adaptive-output-image-image-03') as HTMLImageElement;
    expect(img.src).toContain('blob:original-v1');
    expect(screen.getByTestId('adaptive-regen-error-image-03')).toBeTruthy();

    fireEvent.click(screen.getByTestId('adaptive-retry-item-image-03'));
    expect(onRetryItem).toHaveBeenCalledWith('slot-3');

    // UX09: Multi-version history remains accessible after reload
    expect(screen.getByTestId('adaptive-history-button-image-03')).toBeTruthy();
    // UX10: Responsive grid classes present without fixed horizontal overflow
    expect(screen.getByTestId('adaptive-step3-workspace').className).toContain('max-w-6xl');
  });
});
