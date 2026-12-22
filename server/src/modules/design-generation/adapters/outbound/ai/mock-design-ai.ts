import { randomUUID } from 'node:crypto';
import {
  DesignCapabilityError,
  type AdaptiveCampaignPlannerInput,
  type AdaptiveCampaignPlannerResult,
  type CampaignPlannerInput,
  type CampaignPlannerResult,
  type CompilerInput,
  type DesignAiCapabilitiesPort,
  type MarketingContentInput,
  type MarketingContentResult,
  type ProductUnderstandingInput,
  type ProductUnderstandingResult,
  type QualityAssessmentInput,
  type QualityAssessmentResult,
} from '../../../application/ports/ai';
import {
  ADAPTIVE_CAMPAIGN_PLANNER_METADATA,
  ADAPTIVE_COMPILER_VERSION,
  generateDeterministicBaselineAdaptivePlan,
} from '../../../domain/adaptive-planning';
import { canonicalDigest, specDigest, textDigest } from '../../../domain/digests';
import type {
  DesignAssetPlanSpec,
  DesignInvocationEvidence,
  ImageGenerationSpec,
  ReferenceClassification,
} from '../../../domain/model';

export interface MockDesignAiOptions {
  readonly referenceClassificationsByMediaId?: Readonly<Record<string, readonly ReferenceClassification[]>>;
  readonly failUnderstanding?: boolean;
  readonly failPlanner?: boolean;
  readonly failCopy?: boolean;
  readonly invalidAnalysisOutput?: boolean;
  readonly clock?: () => Date;
}

export interface MockDesignAiCallCounters {
  understandProduct: number;
  planCampaign: number;
  writeMarketingContent: number;
  assessQuality: number;
  compileImagePrompt: number;
}

const COMPILER_VERSION = 'mock_compiler_1';
const TEMPLATE_VERSION = 'mock_template_1';
const ADAPTER_VERSION = 'mock_adapter_1';
const MODEL_REVISION = 'mock_v1';
const CONFIGURATION_VERSION = 'mock_config_1';

function buildInvocationEvidence(
  inputDigest: string,
  outputDigest: string,
  model: string,
  now: Date,
): DesignInvocationEvidence {
  return {
    executionId: randomUUID(),
    provider: 'mock',
    model,
    modelRevision: MODEL_REVISION,
    adapterVersion: ADAPTER_VERSION,
    templateVersion: TEMPLATE_VERSION,
    inputDigest,
    outputDigest,
    startedAt: now.toISOString(),
    latencyMs: 0,
    simulated: true,
    configurationVersion: CONFIGURATION_VERSION,
  };
}

/**
 * Deterministic mock implementation of all 5 Design Generation stateless AI capabilities.
 */
export class MockDesignAiCapabilities implements DesignAiCapabilitiesPort {
  readonly callCounters: MockDesignAiCallCounters = {
    understandProduct: 0,
    planCampaign: 0,
    writeMarketingContent: 0,
    assessQuality: 0,
    compileImagePrompt: 0,
  };

  private readonly now: () => Date;

  constructor(private readonly options: MockDesignAiOptions = {}) {
    this.now = options.clock ?? (() => new Date());
  }

  async planAdaptiveCampaign(
    input: AdaptiveCampaignPlannerInput,
  ): Promise<AdaptiveCampaignPlannerResult> {
    this.callCounters.planCampaign += 1;
    if (this.options.failPlanner) {
      throw new DesignCapabilityError('UNAVAILABLE', true, 'Mock adaptive planner failure.');
    }
    return {
      rawOutput: generateDeterministicBaselineAdaptivePlan(input.context),
      telemetry: {
        provider: 'mock',
        model: 'mock-adaptive-planner-v1',
        promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
        promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
        outputSchemaVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
        compilerVersion: ADAPTIVE_COMPILER_VERSION,
        providerRequestId: null,
        httpStatus: 200,
        finishReason: 'stop',
        maxOutputTokens: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.maxOutputTokens,
        usage: null,
        inferenceLatencyMs: 0,
        failureClassification: null,
        simulated: true,
      },
    };
  }

  async understandProduct(
    input: ProductUnderstandingInput,
  ): Promise<ProductUnderstandingResult> {
    this.callCounters.understandProduct += 1;
    if (this.options.failUnderstanding) {
      throw new DesignCapabilityError('UNAVAILABLE', true, 'Mock understanding provider failure.');
    }
    if (this.options.invalidAnalysisOutput) {
      return {
        analysisId: 'invalid-mismatch',
        facts: [],
        references: [],
        missingFields: [],
        provenance: buildInvocationEvidence(input.inputDigest, canonicalDigest({}), 'mock-vlm', this.now()),
      };
    }

    const primaryMediaId = input.primaryMediaId;
    const references = input.references.map((ref) => {
      const roles = this.options.referenceClassificationsByMediaId?.[ref.mediaId] ?? ['FRONT'];
      return {
        mediaId: ref.mediaId,
        sha256: ref.sha256,
        roles: [...roles],
        identityMatch: 'MATCH' as const,
        quality: 'USABLE' as const,
        evidence: [
          {
            mediaId: ref.mediaId,
            observation: `Ảnh tham chiếu ${ref.mediaId} hiển thị rõ sản phẩm ${input.product.name}.`,
          },
        ],
      };
    });

    const hasPackaging = references.some((ref) => ref.roles.includes('PACKAGING'));
    const facts = [
      {
        factId: 'fact_container',
        field: 'container' as const,
        value: 'Chai serum thủy tinh màu hổ phách',
        origin: 'OBSERVED' as const,
        evidence: [
          {
            mediaId: primaryMediaId,
            observation: 'Thân chai hình trụ màu hổ phách trong ảnh chính.',
          },
        ],
      },
      {
        factId: 'fact_label',
        field: 'label' as const,
        value: 'Nhãn mặt trước tối giản chữ rõ nét',
        origin: 'INFERRED' as const,
        evidence: [
          {
            mediaId: primaryMediaId,
            observation: 'Nhãn giấy sáng màu nằm chính diện thân chai.',
          },
        ],
      },
      {
        factId: 'fact_materials',
        field: 'materials' as const,
        value: 'Thủy tinh và đầu nhỏ giọt trắng',
        origin: 'OBSERVED' as const,
        evidence: [
          {
            mediaId: primaryMediaId,
            observation: 'Bề mặt thủy tinh kết hợp nắp bóp nhỏ giọt.',
          },
        ],
      },
      {
        factId: 'fact_colors',
        field: 'colors' as const,
        value: 'Hổ phách ấm, trắng ngà',
        origin: 'OBSERVED' as const,
        evidence: [
          {
            mediaId: primaryMediaId,
            observation: 'Bảng màu trung tính ấm.',
          },
        ],
      },
    ];

    const missingFields = hasPackaging ? [] : (['packaging'] as const);
    const outputDigest = canonicalDigest({ analysisId: input.analysisId, facts, references, missingFields });

    return {
      analysisId: input.analysisId,
      facts,
      references,
      missingFields: [...missingFields],
      provenance: buildInvocationEvidence(input.inputDigest, outputDigest, 'mock-design-vlm', this.now()),
    };
  }

  async planCampaign(input: CampaignPlannerInput): Promise<CampaignPlannerResult> {
    this.callCounters.planCampaign += 1;
    if (this.options.failPlanner) {
      throw new DesignCapabilityError('UNAVAILABLE', true, 'Mock planner failure.');
    }

    const assets: DesignAssetPlanSpec[] = input.slots.map((slot) => ({
      slotId: slot.slotId,
      requestedRole: slot.requestedRole,
      effectiveRole: slot.effectiveRole,
      scene: `${input.context.profile.facts.name} arranged in ${input.theme.mood} for ${slot.effectiveRole}.`,
      framing: slot.effectiveRole === 'alternate-hero' ? 'Three-quarter product angle' : 'Centered eye-level framing',
      lighting: input.theme.lighting,
      requiredObjects: [{ name: input.context.profile.facts.name, count: 1 }],
      props: input.theme.materials.slice(0, 2),
      preferredReferences: ['FRONT'],
      requiredReferences: ['FRONT'],
    }));

    const plan = {
      generationId: input.context.generationId,
      concept: `${input.context.profile.facts.brand} ${input.context.profile.facts.name} — ${input.theme.themeId}`,
      theme: input.theme,
      assets,
    };

    const outputDigest = canonicalDigest(plan);
    return {
      plan,
      provenance: buildInvocationEvidence(input.inputDigest, outputDigest, 'mock-design-planner', this.now()),
    };
  }

  async writeMarketingContent(input: MarketingContentInput): Promise<MarketingContentResult> {
    this.callCounters.writeMarketingContent += 1;
    if (this.options.failCopy) {
      throw new DesignCapabilityError('BAD_OUTPUT', false, 'Mock copy generation failure.');
    }

    const facts = input.context.profile.facts;
    const brandTag = `#${facts.brand.replace(/[^a-zA-Z0-9\p{L}]/gu, '') || 'ReCut'}`;
    const intent = input.rewriteIntent;
    let headline = `${facts.name} — Chu trình chăm sóc da dịu nhẹ`;
    let caption = `Khám phá ${facts.name} từ ${facts.brand}. ${facts.summary}`;
    let cta = 'Tìm hiểu thêm';
    let hashtags = [brandTag, '#ChamSocDa', '#SkincareRoutine'];

    if (intent === 'SHORTER') {
      headline = `${facts.name} — Tối giản cho làn da mỗi ngày`;
      caption = `${facts.name} từ ${facts.brand}, điểm nhấn tinh gọn trong chu trình dưỡng da hằng ngày.`;
      cta = 'Lưu lại cho chu trình dưỡng da của bạn.';
      hashtags = [brandTag, '#ChamSocDa', '#MinimalSkincare'];
    } else if (intent === 'MORE_PREMIUM') {
      headline = `Nghệ thuật tối giản cùng ${facts.name}`;
      caption = `${facts.name} từ ${facts.brand} mang đến dấu ấn thẩm mỹ tinh tế cho không gian chăm sóc da chuẩn editorial.\n\n${facts.summary}`;
      cta = 'Khám phá trọn bộ cảm hứng chiến dịch.';
      hashtags = [brandTag, '#BeautyEditorial', '#ChamSocDa', '#Skincare'];
    } else if (intent === 'MORE_ENGAGING') {
      headline = `Bạn đã thử thêm ${facts.name} vào chu trình tối nay chưa?`;
      caption = `Một góc nhìn mới đầy cảm hứng cùng ${facts.name} từ ${facts.brand}.\n\n${facts.summary}`;
      cta = 'Chia sẻ bước dưỡng da yêu thích của bạn ở phần bình luận nhé.';
      hashtags = [brandTag, '#SkincareVietnam', '#ChamSocDa', '#DailyRoutine'];
    } else if (intent === 'MORE_NATURAL') {
      headline = `Nhịp dưỡng da nhẹ nhàng mỗi ngày cùng ${facts.name}`;
      caption = `Không cần cầu kỳ, chỉ cần ${facts.name} từ ${facts.brand} đồng hành trong khoảnh khắc chăm sóc da thư thả.\n\n${facts.summary}`;
      cta = 'Lưu bài viết để tham khảo cho chu trình của bạn.';
      hashtags = [brandTag, '#ChamSocDaHangNgay', '#SkincareRoutine'];
    }

    const fields = {
      headline: headline.slice(0, 120),
      caption: caption.slice(0, 2200),
      cta: cta.slice(0, 160),
      hashtags,
    };
    const factIds = input.context.approvedFacts.slice(0, 3).map((item) => item.factId);
    const outputDigest = canonicalDigest({ fields, factIds });

    return {
      fields,
      factIds,
      provenance: buildInvocationEvidence(input.inputDigest, outputDigest, 'mock-design-copy', this.now()),
    };
  }

  async assessQuality(input: QualityAssessmentInput): Promise<QualityAssessmentResult> {
    this.callCounters.assessQuality += 1;
    const result = {
      assetVersionId: input.assetVersionId,
      recommendation: 'REVIEW_REQUIRED' as const,
      observations: [],
    };
    return {
      ...result,
      provenance: buildInvocationEvidence(
        input.inputDigest,
        canonicalDigest(result),
        'mock-design-quality',
        this.now(),
      ),
    };
  }

  async compileImagePrompt(input: CompilerInput): Promise<ImageGenerationSpec> {
    this.callCounters.compileImagePrompt += 1;
    const assetPlan = input.plan.assets.find((item) => item.slotId === input.slotId);
    if (!assetPlan) {
      throw new DesignCapabilityError('BAD_OUTPUT', false, `Missing asset plan for slot ${input.slotId}.`);
    }

    const visualSummary = input.context.visualFacts
      .map((fact) => `${fact.field}: ${fact.value}`)
      .slice(0, 4)
      .join('; ');
    const refSummary = input.bindings
      .map((binding) => `Image ${binding.slot} (${binding.role})`)
      .join(', ');

    const rawText = [
      `${assetPlan.scene}`,
      `Framing: ${assetPlan.framing}. Lighting: ${assetPlan.lighting}.`,
      visualSummary ? `Identity: ${visualSummary}.` : `Product: ${input.context.profile.facts.name}.`,
      `References: ${refSummary}.`,
      'No added typography or duplicate products.',
    ].join(' ');

    const text = rawText.slice(0, input.limits.maxPromptBytes);
    const prompt = {
      text,
      compilerVersion: COMPILER_VERSION,
      templateVersion: TEMPLATE_VERSION,
      constraintsVersion: input.limits.constraintsVersion,
      inputDigest: input.inputDigest,
      textDigest: textDigest(text),
    };

    const withoutSpecDigest = {
      generationId: input.context.generationId,
      slotId: input.slotId,
      requestedRole: assetPlan.requestedRole,
      effectiveRole: assetPlan.effectiveRole,
      modelProfileId: input.modelProfileId,
      workflowDigest: input.workflowDigest,
      modelDigest: input.modelDigest,
      bindings: input.bindings,
      prompt,
      inference: input.inference,
    };

    return {
      ...withoutSpecDigest,
      specDigest: specDigest(withoutSpecDigest),
    };
  }
}
