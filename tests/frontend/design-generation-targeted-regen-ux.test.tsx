// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import {
  AdaptiveCampaignExecutionView,
  resolveComparisonVersions,
} from '../../src/features/design-generation/ui/AdaptiveCampaignExecutionView';
import { buildAdaptiveRefineReplayKey } from '../../src/features/design-generation/hooks/use-design-live-controller';
import type {
  DesignAdaptiveAssetRefinePreviewDto,
  DesignAdaptiveGenerationExecutionDto,
} from '../../src/api/design-generation';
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
    expect(screen.queryByTestId('refine-proposed-change')).toBeNull();
    expect(screen.queryByText(/Giữ nguyên (?:100%\s+)?prompt/i)).toBeNull();

    fireEvent.click(screen.getByTestId('refine-option-PRODUCT_FIDELITY_REFINEMENT'));

    fireEvent.change(screen.getByLabelText('Vấn đề quan sát được (tùy chọn)'), {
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

  it('W8-REG01–REG04: preserves V1 left / V2 right mapping before selection, after selecting V2, after reload, and under reversed array ordering', async () => {
    const baseExec = makeExecution({ candidateVersionId: 'ver-2', selectedVersionId: 'ver-1' });
    const v1 = baseExec.items[0]!.versions![0]!;
    const v2 = baseExec.items[0]!.versions![1]!;

    // 1. Before selection: V1 (selected) on left, V2 (pending candidate) on right
    const beforeResolved = resolveComparisonVersions(baseExec.items[0]!);
    expect(beforeResolved.sourceVersion?.versionId).toBe('ver-1');
    expect(beforeResolved.refinedVersion?.versionId).toBe('ver-2');
    expect(beforeResolved.sourceIsSelected).toBe(true);
    expect(beforeResolved.refinedIsSelected).toBe(false);
    expect(beforeResolved.isPendingCandidate).toBe(true);

    // 2 & 3. After selecting V2 + fresh mount (reload) + reversed versions[] array order ([v2, v1])
    const postSelectVersions = [
      { ...v2, isSelected: true, isCandidate: false, reviewState: 'APPROVED' as const },
      { ...v1, isSelected: false, isCandidate: false, reviewState: 'PENDING' as const },
    ];
    const postSelectExec: DesignAdaptiveGenerationExecutionDto = {
      ...baseExec,
      items: [
        {
          ...baseExec.items[0]!,
          selectedVersionId: 'ver-2',
          candidateVersionId: null,
          outputAssetVersionId: 'ver-2',
          artifact: v2.artifact,
          versions: postSelectVersions,
        },
      ],
    };

    const onSelectVersion = vi.fn().mockResolvedValue(true);
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={postSelectExec}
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

    // Reloaded card displays selected V2 image
    expect((screen.getByTestId('adaptive-output-image-image-03') as HTMLImageElement).src).toContain('blob:refined-v2');

    // Reopening comparison MUST NOT swap V1 and V2
    fireEvent.click(screen.getByTestId('adaptive-history-button-image-03'));
    const leftPanel = screen.getByTestId('compare-original-panel');
    const rightPanel = screen.getByTestId('compare-candidate-panel');

    expect(leftPanel.getAttribute('data-version-id')).toBe('ver-1');
    expect(leftPanel.getAttribute('data-version-number')).toBe('1');
    expect(leftPanel.textContent).toContain('Ảnh gốc');
    expect(leftPanel.textContent).not.toMatch(/seed\s*\d+/i);
    expect(leftPanel.textContent).not.toMatch(/\bv\d+\b/i);
    expect((screen.getByTestId('compare-original-image') as HTMLImageElement).src).toContain('blob:original-v1');

    expect(rightPanel.getAttribute('data-version-id')).toBe('ver-2');
    expect(rightPanel.getAttribute('data-version-number')).toBe('2');
    expect(rightPanel.textContent).toContain('Phiên bản mới');
    expect(rightPanel.textContent).not.toMatch(/seed\s*\d+/i);
    expect(rightPanel.textContent).not.toMatch(/\bv\d+\b/i);
    expect(screen.getByTestId('compare-candidate-selected-badge').textContent).toContain('Đang sử dụng');
    expect((screen.getByTestId('compare-candidate-image') as HTMLImageElement).src).toContain('blob:refined-v2');

    // Already-selected V2 button is truthfully disabled and never submits V1
    expect((screen.getByTestId('compare-use-new-button') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('compare-use-new-button').textContent).toContain('Đang sử dụng phiên bản mới');

    // Explicit revert action targets V1
    fireEvent.click(screen.getByTestId('compare-revert-source-button'));
    await waitFor(() => {
      expect(onSelectVersion).toHaveBeenCalledWith('slot-3', 'ver-1', 'USE_VERSION');
    });
  });

  it('W8-REG05: compares actual source V2 against V3 for future V2 -> V3 refinements (before and after selecting V3)', async () => {
    const baseExec = makeExecution({ candidateVersionId: 'ver-2', selectedVersionId: 'ver-1' });
    const v1 = baseExec.items[0]!.versions![0]!;
    const v2 = {
      ...baseExec.items[0]!.versions![1]!,
      isSelected: true,
      isCandidate: false,
      reviewState: 'APPROVED' as const,
    };
    const v3 = {
      ...v2,
      versionId: 'ver-3',
      version: 3,
      kind: 'VARIATION' as const,
      refinementIntent: 'SAME_CONCEPT_VARIATION' as const,
      interventionMode: 'BASELINE_V3_1' as const,
      seed: 907,
      originalSeed: 103,
      sourceVersionId: 'ver-2',
      userReportedIssue: null,
      reviewState: 'PENDING' as const,
      isSelected: false,
      isCandidate: true,
      createdAt: '2026-12-22T12:00:00.000Z',
      artifact: { ...v2.artifact, id: 'art-v3', sha256: 'e'.repeat(64) },
    };

    const execV2ToV3Pending: DesignAdaptiveGenerationExecutionDto = {
      ...baseExec,
      items: [
        {
          ...baseExec.items[0]!,
          selectedVersionId: 'ver-2',
          candidateVersionId: 'ver-3',
          outputAssetVersionId: 'ver-2',
          artifact: v2.artifact,
          versions: [v1, v2, v3],
        },
      ],
    };

    // Pending V3: Left = V2 (sourceVersionId), Right = V3 (pending candidate)
    const pendingResolved = resolveComparisonVersions(execV2ToV3Pending.items[0]!);
    expect(pendingResolved.sourceVersion?.versionId).toBe('ver-2');
    expect(pendingResolved.refinedVersion?.versionId).toBe('ver-3');
    expect(pendingResolved.sourceIsSelected).toBe(true);
    expect(pendingResolved.refinedIsSelected).toBe(false);

    const onSelectVersion = vi.fn().mockResolvedValue(true);
    const { rerender } = render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={execV2ToV3Pending}
        artifactStates={{
          ...ARTIFACT_STATES,
          'art-v3': { status: 'ready', objectUrl: 'blob:variation-v3', error: null },
        }}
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
    expect(screen.getByTestId('compare-original-panel').getAttribute('data-version-id')).toBe('ver-2');
    expect(screen.getByTestId('compare-original-panel').textContent).toContain('Ảnh nguồn');
    expect(screen.getByTestId('compare-candidate-panel').getAttribute('data-version-id')).toBe('ver-3');

    fireEvent.click(screen.getByTestId('compare-use-new-button'));
    await waitFor(() => {
      expect(onSelectVersion).toHaveBeenCalledWith('slot-3', 'ver-3', 'USE_VERSION');
    });

    // After selecting V3: Left STILL = V2, Right STILL = V3 (marked Đang sử dụng)
    const execV3Selected: DesignAdaptiveGenerationExecutionDto = {
      ...execV2ToV3Pending,
      items: [
        {
          ...execV2ToV3Pending.items[0]!,
          selectedVersionId: 'ver-3',
          candidateVersionId: null,
          outputAssetVersionId: 'ver-3',
          artifact: v3.artifact,
          versions: [v1, { ...v2, isSelected: false }, { ...v3, isSelected: true, isCandidate: false, reviewState: 'APPROVED' }],
        },
      ],
    };
    const afterResolved = resolveComparisonVersions(execV3Selected.items[0]!);
    expect(afterResolved.sourceVersion?.versionId).toBe('ver-2');
    expect(afterResolved.refinedVersion?.versionId).toBe('ver-3');
    expect(afterResolved.refinedIsSelected).toBe(true);
    rerender(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={execV3Selected}
        artifactStates={{
          ...ARTIFACT_STATES,
          'art-v3': { status: 'ready', objectUrl: 'blob:variation-v3', error: null },
        }}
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
    fireEvent.click(screen.getByTestId('adaptive-history-button-image-03'));
    expect(screen.getByTestId('compare-original-panel').getAttribute('data-version-id')).toBe('ver-2');
    expect(screen.getByTestId('compare-candidate-panel').getAttribute('data-version-id')).toBe('ver-3');
    expect(screen.getByTestId('compare-candidate-selected-badge').textContent).toContain('Đang sử dụng');
  });

  it('REGEN-REC-FE01: shows "Thử lại" action on confirmed FAILED_FINAL regeneration (jobState READY) while preserving original image and version history', () => {
    const onRetryItem = vi.fn();
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({
          jobState: 'READY',
          canRetry: true,
          canRefine: true,
          lastRegenerationError: {
            code: 'DESIGN_WORKER_UNAVAILABLE',
            message: 'Không thể tạo phiên bản mới. Ảnh gốc vẫn được giữ nguyên và bạn có thể thử lại.',
            retryable: false,
          },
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

    expect((screen.getByTestId('adaptive-output-image-image-03') as HTMLImageElement).src).toContain('blob:original-v1');
    expect(screen.getByTestId('adaptive-regen-error-image-03').textContent).toContain('Ảnh gốc vẫn được giữ nguyên');
    const retryBtn = screen.getByTestId('adaptive-retry-item-image-03');
    expect(retryBtn.textContent).toContain('Thử lại');
    expect(screen.getByTestId('adaptive-refine-button-image-03')).toBeTruthy();

    fireEvent.click(retryBtn);
    expect(onRetryItem).toHaveBeenCalledWith('slot-3');
  });

  it('REGEN-REC-FE02: shows "Kiểm tra & thử lại" and hides new refine button on timed-out/unverified OUTCOME_UNKNOWN regeneration until reconciled', () => {
    const onRetryItem = vi.fn();
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({
          jobState: 'READY',
          canRetry: true,
          canRefine: false,
          lastRegenerationError: {
            code: 'DESIGN_WORKER_OUTCOME_UNKNOWN',
            message: 'Chưa xác minh được kết quả phiên bản mới từ worker. Ảnh gốc vẫn được giữ nguyên — bạn có thể kiểm tra và thử lại.',
            retryable: false,
          },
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

    expect((screen.getByTestId('adaptive-output-image-image-03') as HTMLImageElement).src).toContain('blob:original-v1');
    const retryBtn = screen.getByTestId('adaptive-retry-item-image-03');
    expect(retryBtn.textContent).toContain('Kiểm tra & thử lại');
    expect(screen.queryByTestId('adaptive-refine-button-image-03')).toBeNull();

    fireEvent.click(retryBtn);
    expect(onRetryItem).toHaveBeenCalledWith('slot-3');
  });

  it('REGEN-REC-FE03: hides retry/refine buttons and stale error while regeneration is RUNNING to prevent duplicate submissions', () => {
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({
          jobState: 'RUNNING',
          canRetry: false,
          canRefine: false,
          lastRegenerationError: {
            code: 'DESIGN_WORKER_UNAVAILABLE',
            message: 'Stale error must stay hidden while running',
            retryable: true,
          },
        })}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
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

    expect((screen.getByTestId('adaptive-output-image-image-03') as HTMLImageElement).src).toContain('blob:original-v1');
    expect(screen.getByTestId('adaptive-regenerating-badge-image-03')).toBeTruthy();
    expect(screen.queryByTestId('adaptive-retry-item-image-03')).toBeNull();
    expect(screen.queryByTestId('adaptive-refine-button-image-03')).toBeNull();
    expect(screen.queryByTestId('adaptive-regen-error-image-03')).toBeNull();
  });

  it('REGEN-REC-FE04: clears error/retry button and exposes comparison on successful regeneration', () => {
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch Serum"
        product={PRODUCT}
        plan={null}
        execution={makeExecution({
          jobState: 'READY',
          canRetry: false,
          canRefine: true,
          candidateVersionId: 'ver-2',
          selectedVersionId: 'ver-1',
          lastRegenerationError: null,
        })}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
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

    expect(screen.getByTestId('adaptive-compare-button-image-03')).toBeTruthy();
    expect(screen.queryByTestId('adaptive-retry-item-image-03')).toBeNull();
    expect(screen.queryByTestId('adaptive-regen-error-image-03')).toBeNull();
  });

  it('FGR-FE01–FE03: previews supported feedback before submission, blocks unsupported feedback, and hides feedback box for SAME_CONCEPT_VARIATION', async () => {
    const supportedPreview: DesignAdaptiveAssetRefinePreviewDto = {
      supported: true,
      rejectionCode: null,
      rejectionReason: null,
      defectCategory: 'EXTRA_OR_DUPLICATE_PART',
      defectCategoryLabelVi: 'Dư hoặc lặp bộ phận sản phẩm',
      interpretedSummaryVi:
        'Loại bỏ nắp / ống nhỏ giọt (dropper) bị dư: giữ đúng bố cục mở nắp/nhỏ giọt gốc với duy nhất một ống nhỏ giọt đang sử dụng.',
      packagingStatePreserved: 'OPEN_DISPENSING',
      seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
      effectiveSeed: 103,
      originalPromptHash: 'a'.repeat(64),
      compiledPromptHash: 'b'.repeat(64),
      promptBytes: 1850,
      maxPromptBytes: 2800,
      executionDisclosure:
        'Hệ thống sẽ tạo lại ảnh từ cùng seed và ảnh sản phẩm gốc với hướng dẫn prompt có kiểm soát (không phải chỉnh sửa trực tiếp từng điểm ảnh trên ảnh cũ).',
    };
    const unsupportedPreview: DesignAdaptiveAssetRefinePreviewDto = {
      supported: false,
      rejectionCode: 'MULTIPLE_INTERVENTIONS_REQUESTED',
      rejectionReason: 'Mỗi lần tạo lại chỉ áp dụng một điều chỉnh duy nhất để kiểm soát chất lượng.',
      defectCategory: null,
      defectCategoryLabelVi: null,
      interpretedSummaryVi: null,
      packagingStatePreserved: null,
      seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
      effectiveSeed: 103,
      originalPromptHash: 'a'.repeat(64),
      compiledPromptHash: null,
      promptBytes: null,
      maxPromptBytes: 2800,
      executionDisclosure: supportedPreview.executionDisclosure,
    };

    const onPreviewRefineItem = vi.fn().mockImplementation(async (_slotId, payload) => {
      if (payload.userReportedIssue.includes('và màu chai')) {
        return unsupportedPreview;
      }
      return supportedPreview;
    });
    const onRefineItem = vi.fn().mockResolvedValue(true);

    const exec = makeExecution();
    exec.items[0]!.refinementOptions = [
      {
        intent: 'FEEDBACK_GUIDED_CORRECTION',
        supported: true,
        applicabilityStatus: 'APPLICABLE',
        label: 'Khắc phục vấn đề cụ thể',
        proposedChangeSummary: 'Phân tích mô tả lỗi cụ thể thành điều chỉnh có kiểm soát.',
        reason: 'Supported.',
      },
      ...(exec.items[0]!.refinementOptions ?? []),
    ];

    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch IMAGE MD"
        product={PRODUCT}
        plan={null}
        execution={exec}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onPreviewRefineItem={onPreviewRefineItem}
        onRefineItem={onRefineItem}
        onSelectVersion={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByTestId('adaptive-refine-button-image-03'));
    // Submit starts disabled until a valid supported description is previewed
    expect((screen.getByTestId('refine-submit-button') as HTMLButtonElement).disabled).toBe(true);

    // 1. Multi-intervention / unsupported description is explicitly rejected and blocks submission
    fireEvent.change(screen.getByLabelText('Mô tả vấn đề cụ thể cần khắc phục'), {
      target: { value: 'Dư nắp dropper và màu chai bị sai' },
    });
    await waitFor(() => {
      expect(screen.getByTestId('refine-feedback-unsupported').textContent).toContain(
        'Mỗi lần tạo lại chỉ áp dụng một điều chỉnh duy nhất',
      );
    });
    expect((screen.getByTestId('refine-submit-button') as HTMLButtonElement).disabled).toBe(true);

    // 2. Supported duplicate-dropper feedback renders interpreted summary + non-pixel-editing disclosure and enables submit
    fireEvent.change(screen.getByLabelText('Mô tả vấn đề cụ thể cần khắc phục'), {
      target: { value: 'Ảnh hiện tại bị dư nắp serum (ống dropper).' },
    });
    await waitFor(() => {
      expect(screen.getByTestId('refine-feedback-preview').textContent).toContain(
        'Loại bỏ nắp / ống nhỏ giọt (dropper) bị dư',
      );
      expect(screen.getByTestId('refine-feedback-disclosure').textContent).toContain(
        'không phải chỉnh sửa trực tiếp từng điểm ảnh',
      );
    });
    expect((screen.getByTestId('refine-submit-button') as HTMLButtonElement).disabled).toBe(false);

    // 3. Switching to SAME_CONCEPT_VARIATION hides the feedback box and submits null userReportedIssue
    fireEvent.click(screen.getByTestId('refine-option-SAME_CONCEPT_VARIATION'));
    expect(screen.queryByLabelText('Mô tả vấn đề cụ thể cần khắc phục')).toBeNull();
    expect(screen.getByTestId('refine-variation-disclosure')).toBeTruthy();

    // Switch back to FEEDBACK_GUIDED_CORRECTION and submit supported correction
    fireEvent.click(screen.getByTestId('refine-option-FEEDBACK_GUIDED_CORRECTION'));
    await waitFor(() => {
      expect((screen.getByTestId('refine-submit-button') as HTMLButtonElement).disabled).toBe(false);
    });
    fireEvent.click(screen.getByTestId('refine-submit-button'));
    await waitFor(() => {
      expect(onRefineItem).toHaveBeenCalledWith('slot-3', {
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: 'ver-1',
        userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      });
    });
  });

  it('FGR-FE04: buildAdaptiveRefineReplayKey differentiates distinct feedback text and source versions while normalizing whitespace', () => {
    const keyA = JSON.stringify(
      buildAdaptiveRefineReplayKey({
        campaignId: 'camp-1',
        generationId: 'gen-1',
        slotId: 'slot-3',
        slotRevision: 2,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: 'ver-1',
        userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      }),
    );
    const keyANorm = JSON.stringify(
      buildAdaptiveRefineReplayKey({
        campaignId: 'camp-1',
        generationId: 'gen-1',
        slotId: 'slot-3',
        slotRevision: 2,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: 'ver-1',
        userReportedIssue: '  ẢNH HIỆN TẠI  bị dư nắp serum (ống dropper). ',
      }),
    );
    const keyB = JSON.stringify(
      buildAdaptiveRefineReplayKey({
        campaignId: 'camp-1',
        generationId: 'gen-1',
        slotId: 'slot-3',
        slotRevision: 2,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: 'ver-1',
        userReportedIssue: 'Ảnh bị dư 2 chai serum',
      }),
    );
    const keyV2 = JSON.stringify(
      buildAdaptiveRefineReplayKey({
        campaignId: 'camp-1',
        generationId: 'gen-1',
        slotId: 'slot-3',
        slotRevision: 2,
        refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
        sourceOutputAssetVersionId: 'ver-2',
        userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      }),
    );

    expect(keyA).toBe(keyANorm);
    expect(keyA).not.toBe(keyB);
    expect(keyA).not.toBe(keyV2);
  });

  it('FGR-FE05: displays applied feedback summary in side-by-side comparison modal', () => {
    const base = makeExecution({ candidateVersionId: 'ver-2', selectedVersionId: 'ver-1' });
    base.items[0]!.versions![1] = {
      ...base.items[0]!.versions![1]!,
      refinementIntent: 'FEEDBACK_GUIDED_CORRECTION',
      interventionMode: 'FEEDBACK_GUIDED_ONLY',
      seedPolicy: 'LOCKED_TO_SOURCE_VERSION',
      feedbackCategory: 'EXTRA_OR_DUPLICATE_PART',
      userReportedIssue: 'Ảnh hiện tại bị dư nắp serum (ống dropper).',
      appliedFeedbackSummary: 'Loại bỏ nắp / ống nhỏ giọt (dropper) bị dư, giữ nguyên trạng thái mở chai.',
    };

    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Chiến dịch IMAGE MD"
        product={PRODUCT}
        plan={null}
        execution={base}
        artifactStates={ARTIFACT_STATES}
        submitting={false}
        busy={false}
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

    fireEvent.click(screen.getByTestId('adaptive-compare-button-image-03'));
    expect(screen.getByTestId('compare-applied-feedback-summary').textContent).toContain(
      'Loại bỏ nắp / ống nhỏ giọt (dropper) bị dư',
    );
  });
});
