import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AdaptiveCampaignExecutionView } from '@/features/design-generation/ui/AdaptiveCampaignExecutionView';
import type {
  DesignAdaptiveCampaignPlanDto,
  DesignAdaptiveGenerationExecutionDto,
} from '@/api/design-generation';

const NOW = '2026-12-21T09:00:00.000Z';

function makePlan(): DesignAdaptiveCampaignPlanDto {
  return {
    campaignId: 'camp_1',
    draftRevision: 10,
    status: 'PLAN_CONFIRMED',
    compatibilityStatus: 'CURRENT',
    staleReasons: [],
    planId: 'plan_1',
    planRevision: 1,
    planDigest: 'a'.repeat(64),
    trustedContextVersion: 'adaptive-planning-context.v1',
    plannerPromptVersion: 'adaptive_campaign_planner_v3',
    compilerVersion: 'design-image-compiler.v3.1-bilingual',
    configurationSnapshot: {
      configurationVersion: 'adaptive-studio.v1',
      approvedProductProfileId: 'prof_1',
      approvedProfileVersion: 1,
      approvedVisualProfileId: 'vp_1',
      referenceMediaDigests: [{ mediaId: 'med_1', sha256: '1'.repeat(64) }],
      themeId: 'sculptural-luxury',
      imageCount: 3,
      aspectRatio: '1:1',
      humanPresence: 'INCLUDE_MODEL',
      creativeBrief: '',
      includeContent: false,
    },
    artDirection: {
      concept: 'Sculptural Luxury',
      narrative: 'Editorial luxury narrative',
      visualStrategy: 'Champagne silk & travertine',
      paletteInterpretation: 'Warm gold & sand',
      atmosphere: 'Calm elegance',
      productStrategy: 'Preserve bottle',
    },
    imagePlans: [
      {
        id: 'image-01',
        concept: 'Model editorial portrait',
        creativeIntent: 'Emotional luxury connection',
        subjectType: 'HUMAN_MODEL',
        scene: 'Champagne silk studio',
        productPlacement: 'Held beside cheek',
        camera: '85mm f/1.8',
        composition: 'Rule of thirds',
        lighting: 'Warm key light',
        referenceIntent: 'Front label',
      },
      {
        id: 'image-02',
        concept: 'Travertine pedestal still life',
        creativeIntent: 'Product detail showcase',
        subjectType: 'PRODUCT_ONLY',
        scene: 'Matte travertine slab',
        productPlacement: 'Centered hero',
        camera: '50mm macro',
        composition: 'Centered',
        lighting: 'Directional key',
        referenceIntent: 'Bottle geometry',
      },
      {
        id: 'image-03',
        concept: 'Hand ritual close-up',
        creativeIntent: 'Usage context',
        subjectType: 'HANDS',
        scene: 'Suede surface overhead',
        productPlacement: 'Dropper ready',
        camera: '100mm macro',
        composition: 'Overhead geometric',
        lighting: 'Side directional',
        referenceIntent: 'Cap detail',
      },
    ],
    compiledPrompts: [
      {
        imageId: 'image-01',
        prompt: 'EXACT_PROMPT_1_DO_NOT_DUMP_IN_CARD',
        promptBytes: 34,
        textDigest: '1'.repeat(64),
        compilerVersion: 'design-image-compiler.v3.1-bilingual',
        referenceBindings: [{ slot: 1, mediaId: 'med_1', sha256: '1'.repeat(64), role: 'FRONT', analyzed: true, rationale: 'Primary' }],
        presentation: {
          locale: 'vi-VN',
          title: 'Người mẫu cùng serum trong không gian lụa champagne',
          description: 'Khung hình chân dung sang trọng.',
          scene: 'Studio lụa champagne',
          composition: 'Quy tắc một phần ba',
          camera: '85mm f/1.8',
          lighting: 'Ánh sáng ấm định hướng',
          promptInterpretationKind: 'FULL_INTERPRETATION',
          promptInterpretation: 'Diễn giải đầy đủ ảnh 1',
        },
      },
      {
        imageId: 'image-02',
        prompt: 'EXACT_PROMPT_2_DO_NOT_DUMP_IN_CARD',
        promptBytes: 34,
        textDigest: '2'.repeat(64),
        compilerVersion: 'design-image-compiler.v3.1-bilingual',
        referenceBindings: [{ slot: 1, mediaId: 'med_1', sha256: '1'.repeat(64), role: 'FRONT', analyzed: true, rationale: 'Primary' }],
        presentation: {
          locale: 'vi-VN',
          title: 'Tĩnh vật serum trên khối đá travertine',
          description: 'Tôn vinh thiết kế chai thủy tinh.',
          scene: 'Đá travertine',
          composition: 'Trung tâm',
          camera: '50mm macro',
          lighting: 'Đèn studio chính',
          promptInterpretationKind: 'FULL_INTERPRETATION',
          promptInterpretation: 'Diễn giải đầy đủ ảnh 2',
        },
      },
      {
        imageId: 'image-03',
        prompt: 'EXACT_PROMPT_3_DO_NOT_DUMP_IN_CARD',
        promptBytes: 34,
        textDigest: '3'.repeat(64),
        compilerVersion: 'design-image-compiler.v3.1-bilingual',
        referenceBindings: [{ slot: 1, mediaId: 'med_1', sha256: '1'.repeat(64), role: 'FRONT', analyzed: true, rationale: 'Primary' }],
        presentation: {
          locale: 'vi-VN',
          title: 'Bàn tay thực hiện nghi thức chăm sóc da',
          description: 'Cận cảnh thao tác nhỏ giọt.',
          scene: 'Mặt nhung mềm',
          composition: 'Góc trên hình học',
          camera: '100mm macro',
          lighting: 'Ánh sáng bên dịu',
          promptInterpretationKind: 'FULL_INTERPRETATION',
          promptInterpretation: 'Diễn giải đầy đủ ảnh 3',
        },
      },
    ],
    referenceRankings: [],
    validationTrace: null,
    telemetry: null,
    errorCode: null,
    errorMessage: null,
    createdAt: NOW,
    updatedAt: NOW,
    confirmedAt: NOW,
    historyCount: 0,
  };
}

function makePartialExecution(): DesignAdaptiveGenerationExecutionDto {
  return {
    schemaVersion: 'adaptive-execution-view.v1',
    campaignId: 'camp_1',
    generationId: 'gen_1',
    jobId: 'job_1',
    jobState: 'FAILED_RETRYABLE',
    planId: 'plan_1',
    planRevision: 1,
    planDigest: 'a'.repeat(64),
    productProfileVersionId: 'prof_1',
    compilerVersion: 'design-image-compiler.v3.1-bilingual',
    themeId: 'sculptural-luxury',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    workerProfileId: 'mock_flux_profile_1',
    simulated: true,
    outcome: 'PARTIALLY_COMPLETED',
    admittedAt: NOW,
    progress: { total: 3, completed: 2, failed: 1, cancelled: 0, pending: 0 },
    items: [
      {
        imagePlanId: 'image-01',
        slotId: 'slot_1',
        slotRevision: 2,
        ordinal: 1,
        subjectType: 'HUMAN_MODEL',
        concept: 'Model editorial portrait',
        title: 'Người mẫu cùng serum trong không gian lụa champagne',
        description: 'Khung hình chân dung sang trọng.',
        compiledPromptHash: '1'.repeat(64),
        compiledPromptBytes: 34,
        referenceBindings: [],
        jobState: 'REVIEW_REQUIRED',
        attemptCount: 1,
        latestAttemptId: 'att_1',
        workerRemoteId: 'rem_1',
        activeRetryJobId: null,
        outputAssetVersionId: 'ver_1',
        reviewState: 'PENDING',
        artifact: { id: 'art_1', mime: 'image/png', sizeBytes: 1200, sha256: '1'.repeat(64), width: 1024, height: 1024 },
        error: null,
        canRetry: false,
      },
      {
        imagePlanId: 'image-02',
        slotId: 'slot_2',
        slotRevision: 2,
        ordinal: 2,
        subjectType: 'PRODUCT_ONLY',
        concept: 'Travertine pedestal still life',
        title: 'Tĩnh vật serum trên khối đá travertine',
        description: 'Tôn vinh thiết kế chai thủy tinh.',
        compiledPromptHash: '2'.repeat(64),
        compiledPromptBytes: 34,
        referenceBindings: [],
        jobState: 'FAILED_RETRYABLE',
        attemptCount: 1,
        latestAttemptId: 'att_2',
        workerRemoteId: 'rem_2',
        activeRetryJobId: null,
        outputAssetVersionId: null,
        reviewState: null,
        artifact: null,
        error: { code: 'DESIGN_WORKER_UNAVAILABLE', message: 'Không thể tạo ảnh này. Bạn có thể thử lại riêng ảnh này.', retryable: true },
        canRetry: true,
      },
      {
        imagePlanId: 'image-03',
        slotId: 'slot_3',
        slotRevision: 2,
        ordinal: 3,
        subjectType: 'HANDS',
        concept: 'Hand ritual close-up',
        title: 'Bàn tay thực hiện nghi thức chăm sóc da',
        description: 'Cận cảnh thao tác nhỏ giọt.',
        compiledPromptHash: '3'.repeat(64),
        compiledPromptBytes: 34,
        referenceBindings: [],
        jobState: 'REVIEW_REQUIRED',
        attemptCount: 1,
        latestAttemptId: 'att_3',
        workerRemoteId: 'rem_3',
        activeRetryJobId: null,
        outputAssetVersionId: 'ver_3',
        reviewState: 'PENDING',
        artifact: { id: 'art_3', mime: 'image/png', sizeBytes: 1200, sha256: '3'.repeat(64), width: 1024, height: 1024 },
        error: null,
        canRetry: false,
      },
    ],
  };
}

const PRODUCT = {
  brand: 'Good Molecules',
  name: 'Discoloration Correcting Serum',
  category: 'Skincare',
  description: 'Serum dưỡng da.',
  benefits: [],
  confirmed: true,
};

describe('RECUT-DG-S3-P01 — Step 3 Adaptive Generation UI', () => {
  afterEach(() => {
    cleanup();
  });
  it('renders Step 3 as monitoring-only without a second generation CTA or auto-submitting on mount', () => {
    const onGenerate = vi.fn();
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={null}
        executionPending={true}
        artifactStates={{}}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={onGenerate}
        onRetryItem={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    // Must NOT auto-submit on mount and must NOT render a redundant second generation CTA in Step 3
    expect(onGenerate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('adaptive-generate-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('adaptive-step3-preparing-banner')).toHaveTextContent(
      'Đang kết nối tiến độ tạo ảnh từ kế hoạch đã xác nhận...',
    );

    // Displays Vietnamese concept titles without dumping full compiled prompt text inside cards
    expect(screen.getByText('Người mẫu cùng serum trong không gian lụa champagne')).toBeInTheDocument();
    expect(screen.getByText('Tĩnh vật serum trên khối đá travertine')).toBeInTheDocument();
    expect(screen.getByText('Bàn tay thực hiện nghi thức chăm sóc da')).toBeInTheDocument();
    expect(screen.queryByText(/EXACT_PROMPT_1_DO_NOT_DUMP_IN_CARD/)).not.toBeInTheDocument();
  });

  it('displays simulated badge, truthful completed count (2/3), preserves successful outputs, and retries ONLY the failed image', () => {
    const onRetryItem = vi.fn();
    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={makePartialExecution()}
        artifactStates={{
          art_1: { objectUrl: 'blob:mock-1' },
          art_3: { objectUrl: 'blob:mock-3' },
        }}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={onRetryItem}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    expect(screen.getByTestId('simulated-worker-badge')).toHaveTextContent('Chế độ kiểm thử — ảnh mô phỏng');
    expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 2/3 ảnh');
    expect(screen.getByTestId('adaptive-output-image-image-01')).toHaveAttribute('src', 'blob:mock-1');
    expect(screen.getByTestId('adaptive-output-image-image-03')).toHaveAttribute('src', 'blob:mock-3');

    // Only image-02 has retry action
    expect(screen.queryByTestId('adaptive-retry-item-image-01')).not.toBeInTheDocument();
    expect(screen.queryByTestId('adaptive-retry-item-image-03')).not.toBeInTheDocument();
    const retryBtn = screen.getByTestId('adaptive-retry-item-image-02');
    expect(retryBtn).toHaveTextContent('Thử lại ảnh này');
    fireEvent.click(retryBtn);
    expect(onRetryItem).toHaveBeenCalledTimes(1);
    expect(onRetryItem).toHaveBeenCalledWith('slot_2');
  });

  it('hides simulated badge and duplicate generate button once a real (simulated=false) execution completes for the confirmed plan', () => {
    const realExec: DesignAdaptiveGenerationExecutionDto = {
      ...makePartialExecution(),
      jobState: 'SUCCEEDED',
      workerProfileId: 'flux3-klein-int8-convrot-s2-4',
      simulated: false,
      outcome: 'COMPLETED',
      progress: { total: 3, completed: 3, failed: 0, cancelled: 0, pending: 0 },
      items: makePartialExecution().items.map((it) => ({
        ...it,
        jobState: 'REVIEW_REQUIRED',
        outputAssetVersionId: it.outputAssetVersionId ?? 'ver_2',
        artifact: it.artifact ?? { id: 'art_2', mime: 'image/png', sizeBytes: 1400, sha256: '2'.repeat(64), width: 1024, height: 1024 },
        error: null,
        canRetry: false,
      })),
    };

    render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={realExec}
        artifactStates={{
          art_1: { objectUrl: 'blob:real-1' },
          art_2: { objectUrl: 'blob:real-2' },
          art_3: { objectUrl: 'blob:real-3' },
        }}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('simulated-worker-badge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('adaptive-generate-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('adaptive-execution-progress')).toHaveTextContent('Đã hoàn thành 3/3 ảnh');
  });

  it('RECUT-DG-S2-PLAN-REVIEW-GATE-01: Step 3 shows monitoring restoration state and surfaces Step 3 errors without planning or duplicate generation CTAs', () => {
    const onGenerate = vi.fn();
    const { rerender } = render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={null}
        configuredImageCount={3}
        executionPending={true}
        artifactStates={{}}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={onGenerate}
        onRetryItem={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    expect(onGenerate).not.toHaveBeenCalled();
    expect(screen.queryByTestId('adaptive-generate-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('adaptive-step3-preparing-banner')).toHaveTextContent(
      'Đang kết nối tiến độ tạo ảnh từ kế hoạch đã xác nhận...',
    );
    expect(screen.getByTestId('adaptive-step3-count')).toHaveTextContent('3 ảnh');

    rerender(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={null}
        configuredImageCount={3}
        executionPending={false}
        artifactStates={{}}
        submitting={false}
        busy={false}
        cancelling={false}
        error="Không thể tải tiến độ tạo ảnh lúc này."
        onGenerate={onGenerate}
        onRetryItem={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
      />,
    );

    expect(screen.queryByTestId('adaptive-step3-preparing-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('adaptive-generate-button')).not.toBeInTheDocument();
    expect(screen.getByTestId('adaptive-step3-error')).toHaveTextContent(
      'Không thể tải tiến độ tạo ảnh lúc này.',
    );
  });

  it('RECUT-DG-S3-CREATIVE-LOADING renders distinct Creative Aurora placeholders for queued and generating states, never fabricates percentages, and transitions cleanly to completed output', () => {
    const base = makePartialExecution();
    const mixedExecution: DesignAdaptiveGenerationExecutionDto = {
      ...base,
      jobState: 'RUNNING',
      simulated: false,
      outcome: 'IN_PROGRESS',
      progress: { total: 3, completed: 0, failed: 1, cancelled: 0, pending: 2 },
      items: [
        {
          ...base.items[0]!,
          jobState: 'RUNNING',
          artifact: null,
          outputAssetVersionId: null,
          reviewState: null,
          error: null,
          canRetry: false,
        },
        {
          ...base.items[1]!,
          jobState: 'QUEUED',
          artifact: null,
          outputAssetVersionId: null,
          reviewState: null,
          error: null,
          canRetry: false,
        },
        {
          ...base.items[2]!,
          jobState: 'FAILED_RETRYABLE',
          artifact: null,
          outputAssetVersionId: null,
          reviewState: null,
          error: { code: 'DESIGN_WORKER_UNAVAILABLE', message: 'Worker tạm thời bận.', retryable: true },
          canRetry: true,
        },
      ],
    };

    const { rerender } = render(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={mixedExecution}
        artifactStates={{}}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
        onViewProductProfile={vi.fn()}
      />,
    );

    const card1 = screen.getByTestId('adaptive-execution-card-image-01');
    const card2 = screen.getByTestId('adaptive-execution-card-image-02');
    const card3 = screen.getByTestId('adaptive-execution-card-image-03');

    // Generating card shows Creative Aurora placeholder with required copy & signature, and no fabricated %
    const ph1 = card1.querySelector('[data-testid="creative-generation-placeholder"]');
    expect(ph1).toHaveAttribute('data-status', 'generating');
    expect(ph1).toHaveTextContent('Đang tạo tác phẩm của bạn');
    expect(ph1).toHaveTextContent('AI đang hiện thực hóa ý tưởng sáng tạo');
    expect(ph1).toHaveTextContent('RECUT CREATIVE AI');
    expect(ph1?.textContent).not.toMatch(/\d+\s*%/);

    // Queued card is differentiated cleanly from actively generating card
    const ph2 = card2.querySelector('[data-testid="creative-generation-placeholder"]');
    expect(ph2).toHaveAttribute('data-status', 'queued');
    expect(ph2).toHaveTextContent('Đang chờ đến lượt tạo ảnh');
    expect(ph2).toHaveTextContent('RECUT CREATIVE AI');

    // Failed card preserves distinct error state + retry control (never wrapped in aurora loading)
    expect(card3.querySelector('[data-testid="creative-generation-placeholder"]')).toBeNull();
    expect(card3).toHaveTextContent('Tạo ảnh thất bại');
    expect(card3).toHaveTextContent('Worker tạm thời bận.');
    expect(screen.getByTestId('adaptive-retry-item-image-03')).toBeInTheDocument();

    // Transition card 1 -> completed and card 2 queued -> generating
    const transitionedExecution: DesignAdaptiveGenerationExecutionDto = {
      ...mixedExecution,
      items: [
        {
          ...mixedExecution.items[0]!,
          jobState: 'REVIEW_REQUIRED',
          artifact: { id: 'art_1', mime: 'image/png', sizeBytes: 1200, sha256: '1'.repeat(64), width: 1024, height: 1024 },
          outputAssetVersionId: 'ver_1',
          reviewState: 'PENDING',
        },
        {
          ...mixedExecution.items[1]!,
          jobState: 'RUNNING',
        },
        mixedExecution.items[2]!,
      ],
      progress: { total: 3, completed: 1, failed: 1, cancelled: 0, pending: 1 },
    };

    rerender(
      <AdaptiveCampaignExecutionView
        campaignTitle="Good Molecules — Sang trọng nghệ thuật"
        product={PRODUCT}
        plan={makePlan()}
        execution={transitionedExecution}
        artifactStates={{ art_1: { objectUrl: 'blob:completed-1' } }}
        submitting={false}
        busy={false}
        cancelling={false}
        error={null}
        onGenerate={vi.fn()}
        onRetryItem={vi.fn()}
        onCancelJob={vi.fn()}
        onBackToDirection={vi.fn()}
        onViewProductProfile={vi.fn()}
      />,
    );

    expect(screen.getByTestId('adaptive-output-image-image-01')).toHaveAttribute('src', 'blob:completed-1');
    expect(card1.querySelector('[data-testid="creative-generation-placeholder"]')).toBeNull();
    expect(card2.querySelector('[data-testid="creative-generation-placeholder"]')).toHaveAttribute('data-status', 'generating');
    expect(card2).toHaveTextContent('Đang tạo tác phẩm của bạn');
  });
});
