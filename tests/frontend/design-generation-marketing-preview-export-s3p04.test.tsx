// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AdaptiveCampaignExecutionView } from '@/features/design-generation/ui/AdaptiveCampaignExecutionView';
import type {
  DesignAdaptiveGenerationExecutionDto,
  DesignContentHistoryDto,
} from '@/api/design-generation';

afterEach(() => {
  cleanup();
});

const PRODUCT = {
  brand: 'Good Molecules',
  name: 'Discoloration Correcting Serum',
  category: 'Skincare' as const,
  productType: 'Serum',
  description: 'Tinh chất dưỡng da chai thủy tinh nâu 30 mL.',
  benefits: [],
};

function makeExecution(overrides?: Partial<DesignAdaptiveGenerationExecutionDto>): DesignAdaptiveGenerationExecutionDto {
  return {
    schemaVersion: 'adaptive-execution-view.v1',
    campaignId: 'camp-1',
    generationId: 'gen-1',
    jobId: 'job-1',
    jobState: 'SUCCEEDED',
    jobStage: null,
    simulated: false,
    planId: 'plan-1',
    planRevision: 1,
    planDigest: 'a'.repeat(64),
    themeId: 'sculptural-luxury',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    admittedAt: '2026-12-22T00:00:00.000Z',
    progress: {
      total: 3,
      completed: 3,
      failed: 0,
      cancelled: 0,
      pending: 0,
    },
    items: [
      {
        imagePlanId: 'image-01',
        slotId: 'slot-1',
        slotRevision: 2,
        ordinal: 1,
        title: 'Ảnh chủ đạo tối giản',
        concept: 'Product on stone plinth',
        creativeIntent: 'Hero focus',
        subjectType: 'PRODUCT_ONLY',
        jobState: 'REVIEW_REQUIRED',
        canRetry: false,
        canRefine: true,
        selectedVersionId: 'ver-1-v1',
        candidateVersionId: null,
        artifact: {
          id: 'art-1-v1',
          mime: 'image/png',
          sizeBytes: 1000,
          sha256: '1'.repeat(64),
          width: 1024,
          height: 1024,
        },
        versions: [
          {
            versionId: 'ver-1-v1',
            version: 1,
            kind: 'ORIGINAL',
            refinementIntent: null,
            interventionMode: 'BASELINE_V3_1',
            compilerVersion: 'design-image-compiler.v3.1-bilingual',
            promptHash: '1'.repeat(64),
            originalPromptHash: '1'.repeat(64),
            seed: 101,
            originalSeed: 101,
            sourceVersionId: null,
            userReportedIssue: null,
            reviewState: 'PENDING',
            isSelected: true,
            isCandidate: false,
            createdAt: '2026-12-22T00:01:00.000Z',
            artifact: {
              id: 'art-1-v1',
              mime: 'image/png',
              sizeBytes: 1000,
              sha256: '1'.repeat(64),
              width: 1024,
              height: 1024,
            },
          },
        ],
        refinementOptions: [],
        lastRegenerationError: null,
        error: null,
      },
      {
        imagePlanId: 'image-02',
        slotId: 'slot-2',
        slotRevision: 2,
        ordinal: 2,
        title: 'Ảnh cảm hứng kết cấu',
        concept: 'Editorial texture lighting',
        creativeIntent: 'Mood focus',
        subjectType: 'PRODUCT_ONLY',
        jobState: 'REVIEW_REQUIRED',
        canRetry: false,
        canRefine: true,
        selectedVersionId: 'ver-2-v1',
        candidateVersionId: null,
        artifact: {
          id: 'art-2-v1',
          mime: 'image/png',
          sizeBytes: 1000,
          sha256: '2'.repeat(64),
          width: 1024,
          height: 1024,
        },
        versions: [
          {
            versionId: 'ver-2-v1',
            version: 1,
            kind: 'ORIGINAL',
            refinementIntent: null,
            interventionMode: 'BASELINE_V3_1',
            compilerVersion: 'design-image-compiler.v3.1-bilingual',
            promptHash: '2'.repeat(64),
            originalPromptHash: '2'.repeat(64),
            seed: 102,
            originalSeed: 102,
            sourceVersionId: null,
            userReportedIssue: null,
            reviewState: 'PENDING',
            isSelected: true,
            isCandidate: false,
            createdAt: '2026-12-22T00:02:00.000Z',
            artifact: {
              id: 'art-2-v1',
              mime: 'image/png',
              sizeBytes: 1000,
              sha256: '2'.repeat(64),
              width: 1024,
              height: 1024,
            },
          },
        ],
        refinementOptions: [],
        lastRegenerationError: null,
        error: null,
      },
      {
        imagePlanId: 'image-03',
        slotId: 'slot-3',
        slotRevision: 4,
        ordinal: 3,
        title: 'Trải nghiệm nhỏ giọt tinh chất',
        concept: 'Two-hand dropper ritual',
        creativeIntent: 'Hands interaction',
        subjectType: 'HANDS',
        jobState: 'READY',
        canRetry: false,
        canRefine: true,
        selectedVersionId: 'ver-3-v2',
        candidateVersionId: null,
        artifact: {
          id: 'art-3-v2',
          mime: 'image/png',
          sizeBytes: 1000,
          sha256: '3'.repeat(64),
          width: 1024,
          height: 1024,
        },
        versions: [
          {
            versionId: 'ver-3-v1',
            version: 1,
            kind: 'ORIGINAL',
            refinementIntent: null,
            interventionMode: 'BASELINE_V3_1',
            compilerVersion: 'design-image-compiler.v3.1-bilingual',
            promptHash: '3'.repeat(64),
            originalPromptHash: '3'.repeat(64),
            seed: 103,
            originalSeed: 103,
            sourceVersionId: null,
            userReportedIssue: null,
            reviewState: 'PENDING',
            isSelected: false,
            isCandidate: false,
            createdAt: '2026-12-22T00:03:00.000Z',
            artifact: {
              id: 'art-3-v1',
              mime: 'image/png',
              sizeBytes: 1000,
              sha256: '9'.repeat(64),
              width: 1024,
              height: 1024,
            },
          },
          {
            versionId: 'ver-3-v2',
            version: 2,
            kind: 'REFINED',
            refinementIntent: 'ANATOMY_REFINEMENT',
            interventionMode: 'STRUCTURED_INTERACTION_ONLY',
            compilerVersion: 'design-image-compiler.v4-evidence-conditioned',
            promptHash: '4'.repeat(64),
            originalPromptHash: '3'.repeat(64),
            seed: 103,
            originalSeed: 103,
            sourceVersionId: 'ver-3-v1',
            userReportedIssue: 'Three hands in v1',
            reviewState: 'APPROVED',
            isSelected: true,
            isCandidate: false,
            createdAt: '2026-12-22T00:05:00.000Z',
            artifact: {
              id: 'art-3-v2',
              mime: 'image/png',
              sizeBytes: 1000,
              sha256: '3'.repeat(64),
              width: 1024,
              height: 1024,
            },
          },
        ],
        refinementOptions: [],
        lastRegenerationError: null,
        error: null,
      },
    ],
    ...overrides,
  };
}

const ARTIFACT_STATES = {
  'art-1-v1': { loading: false, objectUrl: 'blob:img-01-v1', error: null },
  'art-2-v1': { loading: false, objectUrl: 'blob:img-02-v1', error: null },
  'art-3-v1': { loading: false, objectUrl: 'blob:img-03-v1-defective', error: null },
  'art-3-v2': { loading: false, objectUrl: 'blob:img-03-v2-refined', error: null },
};

const CONTENT_HISTORY_V2: DesignContentHistoryDto = {
  generationId: 'gen-1',
  contentStatus: 'READY',
  latestVersion: 2,
  activeJobId: null,
  versions: [
    {
      id: 'cv-1',
      version: 1,
      source: 'MODEL',
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
      fields: {
        headline: 'Tinh giản chu trình dưỡng da cùng Good Molecules',
        caption: 'Chai thủy tinh nâu hổ phách 30 mL kèm ống nhỏ giọt trắng.',
        cta: 'Lưu bài viết để tham khảo.',
        hashtags: ['#GoodMolecules', '#ChamSocDa'],
      },
      factIds: ['fact_brand', 'fact_name'],
      rewriteIntent: null,
      restoredFromVersion: null,
      provider: 'managed:groq',
      model: 'openai/gpt-oss-20b',
      promptVersion: 'marketing-copy.v2',
      simulated: false,
      usage: { inputTokens: 820, outputTokens: 240 },
      latencyMs: 1200,
      createdAt: '2026-12-22T00:10:00.000Z',
    },
    {
      id: 'cv-2',
      version: 2,
      source: 'USER',
      locale: 'vi-VN',
      platform: 'instagram',
      objective: 'awareness',
      fields: {
        headline: 'Chạm vào sự tinh giản cùng Good Molecules',
        caption: 'Phiên bản caption đã được biên tập bởi marketer.',
        cta: 'Chia sẻ chu trình dưỡng da của bạn.',
        hashtags: ['#GoodMolecules', '#SkincareRoutine', '#ChamSocDa'],
      },
      factIds: ['fact_brand', 'fact_name'],
      rewriteIntent: null,
      restoredFromVersion: null,
      provider: null,
      model: null,
      promptVersion: null,
      simulated: false,
      usage: null,
      latencyMs: null,
      createdAt: '2026-12-22T00:12:00.000Z',
    },
  ],
};

describe('RECUT-DG-S3-P04 Step 3 Marketing Content, Instagram Preview & Export UI', () => {
  it('MC01 & IP01-IP05: renders empty copy CTA initially, and Instagram Preview carousel strictly uses selected image-03 V2 (never V1)', () => {
    const onGenerateContent = vi.fn();
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="E2E-04 10-Image Serum"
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
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
        contentHistory={{ generationId: 'gen-1', contentStatus: 'DISABLED', latestVersion: 0, activeJobId: null, versions: [] }}
        onGenerateContent={onGenerateContent}
        onSaveContent={vi.fn()}
        onSelectContentVersion={vi.fn()}
        onApproveImage={vi.fn()}
        onExportImage={vi.fn()}
        onExportAllApprovedImages={vi.fn()}
        onExportContentTxt={vi.fn()}
      />,
    );

    const genBtn = screen.getByTestId('adaptive-generate-content-button');
    fireEvent.click(genBtn);
    expect(onGenerateContent).toHaveBeenCalledWith('REGENERATE');

    // Carousel starts on slide 1 / 3 (image-01 v1)
    expect(screen.getByTestId('post-preview-slide-counter').textContent).toBe('1 / 3');
    expect(screen.getByTestId('post-preview-image').getAttribute('src')).toBe('blob:img-01-v1');

    // Advance to slide 2 -> slide 3 (must be refined image-03 V2, NEVER V1)
    fireEvent.click(screen.getByTestId('post-preview-next'));
    expect(screen.getByTestId('post-preview-slide-counter').textContent).toBe('2 / 3');
    fireEvent.click(screen.getByTestId('post-preview-next'));
    expect(screen.getByTestId('post-preview-slide-counter').textContent).toBe('3 / 3');
    expect(screen.getByTestId('post-preview-image').getAttribute('src')).toBe('blob:img-03-v2-refined');
    expect(screen.getByTestId('post-preview-image').getAttribute('src')).not.toBe('blob:img-03-v1-defective');

    // Truthful preview boundary: zero fake engagement counts
    const preview = screen.getByTestId('social-post-preview');
    expect(preview.textContent).not.toMatch(/\b\d+\s*(lượt thích|likes|bình luận|comments)\b/i);
  });

  it('IP06 & MC06-MC08: live-syncs manual edits to Instagram Preview with 0 LLM calls, supports save, rewrite intent, and version restore', () => {
    const onGenerateContent = vi.fn();
    const onSaveContent = vi.fn();
    const onSelectContentVersion = vi.fn();

    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="E2E-04 10-Image Serum"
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
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
        contentHistory={CONTENT_HISTORY_V2}
        onGenerateContent={onGenerateContent}
        onSaveContent={onSaveContent}
        onSelectContentVersion={onSelectContentVersion}
        onApproveImage={vi.fn()}
        onExportImage={vi.fn()}
        onExportAllApprovedImages={vi.fn()}
        onExportContentTxt={vi.fn()}
      />,
    );

    // Live edit caption -> Instagram preview updates immediately without calling AI
    const captionInput = screen.getByTestId('adaptive-copy-caption-input');
    fireEvent.change(captionInput, { target: { value: 'Caption trực tiếp mới trên bước 3.' } });
    expect(screen.getByTestId('post-preview-caption').textContent).toBe('Caption trực tiếp mới trên bước 3.');
    expect(onGenerateContent).not.toHaveBeenCalled();

    // Save edited copy (0 LLM calls)
    fireEvent.click(screen.getByTestId('adaptive-save-content-button'));
    expect(onSaveContent).toHaveBeenCalledWith({
      headline: 'Chạm vào sự tinh giản cùng Good Molecules',
      caption: 'Caption trực tiếp mới trên bước 3.',
      cta: 'Chia sẻ chu trình dưỡng da của bạn.',
      hashtags: ['#GoodMolecules', '#SkincareRoutine', '#ChamSocDa'],
    });
    expect(onGenerateContent).not.toHaveBeenCalled();

    // Select rewrite intent MORE_PREMIUM and trigger AI rewrite
    fireEvent.change(screen.getByTestId('adaptive-rewrite-select'), { target: { value: 'MORE_PREMIUM' } });
    fireEvent.click(screen.getByTestId('adaptive-rewrite-content-button'));
    expect(onGenerateContent).toHaveBeenCalledWith('MORE_PREMIUM');

    // Restore historical version v1
    fireEvent.click(screen.getByTestId('adaptive-content-version-v1'));
    expect(onSelectContentVersion).toHaveBeenCalledWith('cv-1');
  });

  it('EX01-EX07 & MC10: enforces explicit approval before image download, exports image-03 V2 and .txt, and preserves prior content on error', () => {
    const onApproveImage = vi.fn();
    const onExportImage = vi.fn();
    const onExportAllApprovedImages = vi.fn();
    const onExportContentTxt = vi.fn();

    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="E2E-04 10-Image Serum"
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
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
        contentHistory={CONTENT_HISTORY_V2}
        contentError="Nhà cung cấp tạm thời bận — nội dung cũ được giữ nguyên."
        onGenerateContent={vi.fn()}
        onSaveContent={vi.fn()}
        onSelectContentVersion={vi.fn()}
        onApproveImage={onApproveImage}
        onExportImage={onExportImage}
        onExportAllApprovedImages={onExportAllApprovedImages}
        onExportContentTxt={onExportContentTxt}
      />,
    );

    // MC10: Error banner shown while existing images and prior copy remain intact
    expect(screen.getByTestId('adaptive-content-error').textContent).toContain('giữ nguyên');
    expect(screen.getByTestId('post-preview-headline').textContent).toContain('Good Molecules');

    // Pending image-01 shows explicit Approve button and NO download button
    const row1 = screen.getByTestId('adaptive-export-row-image-01');
    expect(within(row1).queryByTestId('adaptive-export-image-image-01')).toBeNull();
    fireEvent.click(within(row1).getByTestId('adaptive-approve-image-image-01'));
    expect(onApproveImage).toHaveBeenCalledWith('slot-1', 'ver-1-v1');

    // Approved image-03 V2 shows Download (v2) button and downloads V2 artifact
    const row3 = screen.getByTestId('adaptive-export-row-image-03');
    const dl3 = within(row3).getByTestId('adaptive-export-image-image-03');
    expect(dl3.textContent).toContain('v2');
    fireEvent.click(dl3);
    expect(onExportImage).toHaveBeenCalledWith(
      'ver-3-v2',
      expect.objectContaining({ id: 'art-3-v2', sha256: '3'.repeat(64) }),
    );

    // Batch download only includes the 1 approved image (image-03 V2)
    const batchBtn = screen.getByTestId('adaptive-export-all-images-button');
    expect(batchBtn.textContent).toContain('(1)');
    fireEvent.click(batchBtn);
    expect(onExportAllApprovedImages).toHaveBeenCalledWith([
      expect.objectContaining({ assetVersionId: 'ver-3-v2' }),
    ]);

    // Export UTF-8 .txt calls backend export with active content version ID
    fireEvent.click(screen.getByTestId('adaptive-export-txt-button'));
    expect(onExportContentTxt).toHaveBeenCalledWith('cv-2');
  });
});
