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
import { resolveMarketingBriefContext } from '../../../domain/marketing-copy';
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
    const brief = resolveMarketingBriefContext({
      profileFacts: facts,
      objective: input.context.settings.objective,
      themeId: input.adaptiveSnapshot?.themeId ?? input.context.settings.themeId,
      creativeBrief: input.creativeBrief ?? input.context.settings.creativeBrief ?? null,
      brandVoice: input.brandVoice ?? null,
      preferredCta: input.preferredCta ?? null,
    });

    const fullName = brief.fullProductName;
    const brandTag = `#${brief.brand.replace(/[^a-zA-Z0-9\p{L}]/gu, '') || 'ReCut'}`;
    const productTag = `#${brief.productName.replace(/[^a-zA-Z0-9\p{L}]/gu, '').slice(0, 32) || 'Skincare'}`;
    const intent = input.rewriteIntent;

    const benefitPhrase = brief.approvedBenefits.length > 0
      ? brief.approvedBenefits.slice(0, 3).join(', ')
      : null;
    const groundedCta = brief.requiredCta
      ? `${brief.requiredCta} — khám phá ${fullName} cho chu trình chăm sóc da mỗi ngày.`
      : `Khám phá ${fullName} và lưu bài viết để tham khảo cho chu trình chăm sóc da hằng ngày.`;

    let headline = `${fullName} — Điểm nhấn tinh gọn cho chu trình chăm sóc da`;
    let caption = benefitPhrase
      ? `${fullName} từ ${brief.brand} tập trung vào các công dụng đã xác nhận gồm ${benefitPhrase}.\n\nMột bước chăm sóc da súc tích, rõ ràng về giá trị cốt lõi cho chu trình dưỡng da của bạn.`
      : `${fullName} từ ${brief.brand} là lựa chọn tinh gọn cho chu trình chăm sóc da hằng ngày.\n\n${brief.summary}`;
    let cta = groundedCta;
    let hashtags = [brandTag, productTag, '#ChamSocDa', '#SkincareRoutine'];

    if (intent === 'SHORTER') {
      headline = `${fullName} — Chăm sóc da tinh gọn mỗi ngày`;
      caption = benefitPhrase
        ? `${fullName} từ ${brief.brand} tập trung vào ${benefitPhrase}, mang lại bước chăm sóc da gọn gàng và đáng tin cậy cho chu trình hằng ngày.`
        : `${fullName} từ ${brief.brand} mang đến bước chăm sóc da tinh gọn, dễ duy trì và phù hợp với nhịp sống hằng ngày.`;
      cta = brief.requiredCta
        ? `${brief.requiredCta}.`
        : 'Lưu bài viết để tham khảo cho chu trình dưỡng da của bạn.';
      hashtags = [brandTag, productTag, '#ChamSocDa'];
    } else if (intent === 'MORE_PREMIUM') {
      headline = `Chuẩn mực tinh tế cùng ${fullName}`;
      caption = benefitPhrase
        ? `${fullName} từ ${brief.brand} khẳng định sự chỉn chu trong chu trình chăm sóc da với trọng tâm ${benefitPhrase}.\n\nMỗi bước chăm sóc được tinh giản để tôn vinh giá trị cốt lõi của sản phẩm, mang lại trải nghiệm dưỡng da thanh lịch và bền bỉ mỗi ngày.`
        : `${fullName} từ ${brief.brand} mang đến trải nghiệm chăm sóc da tinh giản và thanh lịch cho chu trình hằng ngày.\n\n${brief.summary} Sự chỉn chu trong từng bước dưỡng giúp bạn duy trì nhịp chăm sóc bản thân đầy cảm hứng.`;
      cta = brief.requiredCta
        ? `${brief.requiredCta} — trải nghiệm bước chăm sóc tinh tế cùng ${brief.brand}.`
        : `Khám phá trải nghiệm chăm sóc da tinh tế cùng ${fullName}.`;
      hashtags = [brandTag, productTag, '#ChamSocDa', '#Skincare'];
    } else if (intent === 'MORE_ENGAGING') {
      headline = `Bạn đã thêm ${fullName} vào chu trình chăm sóc da chưa?`;
      caption = benefitPhrase
        ? `${fullName} từ ${brief.brand} là lựa chọn đáng cân nhắc khi bạn ưu tiên ${benefitPhrase} trong chu trình dưỡng da mỗi ngày.\n\nMột bước chăm sóc rõ ràng, dễ kết hợp giúp việc chăm chút cho làn da trở nên nhẹ nhàng và thú vị hơn mỗi ngày.`
        : `${fullName} từ ${brief.brand} mang đến một gợi ý tinh gọn cho chu trình chăm sóc da mỗi ngày của bạn.\n\n${brief.summary} Chỉ một bước chăm sóc đều đặn cũng đủ làm mới cảm hứng dưỡng da hằng ngày.`;
      cta = brief.requiredCta
        ? `${brief.requiredCta} — chia sẻ cảm nhận của bạn ở phần bình luận nhé.`
        : 'Chia sẻ bước dưỡng da yêu thích của bạn ở phần bình luận nhé.';
      hashtags = [brandTag, productTag, '#ChamSocDa', '#SkincareVietnam'];
    } else if (intent === 'MORE_NATURAL') {
      headline = `Nhịp chăm sóc da nhẹ nhàng mỗi ngày cùng ${fullName}`;
      caption = benefitPhrase
        ? `${fullName} từ ${brief.brand} đồng hành thật tự nhiên trong thói quen dưỡng da với định hướng ${benefitPhrase}.\n\nKhông cần quá nhiều bước phức tạp, chỉ cần duy trì chăm sóc đều đặn để làn da luôn được nâng niu một cách nhẹ nhàng và bền bỉ.`
        : `${fullName} từ ${brief.brand} đồng hành nhẹ nhàng trong từng khoảnh khắc chăm sóc da thư thả hằng ngày.\n\n${brief.summary} Không cần cầu kỳ, sự đều đặn mỗi ngày luôn là nền tảng cho một chu trình dưỡng da dễ chịu.`;
      cta = brief.requiredCta
        ? `${brief.requiredCta} — lưu bài viết cho chu trình hằng ngày của bạn.`
        : 'Lưu bài viết để tham khảo cho chu trình chăm sóc da hằng ngày.';
      hashtags = [brandTag, productTag, '#ChamSocDaHangNgay', '#SkincareRoutine'];
    }

    const dedupedTags: string[] = [];
    const seen = new Set<string>();
    for (const tag of hashtags) {
      const key = tag.toLowerCase();
      if (tag.length > 1 && !seen.has(key)) {
        seen.add(key);
        dedupedTags.push(tag.slice(0, 40));
      }
    }

    const fields = {
      headline: headline.slice(0, 120),
      caption: caption.slice(0, 2200),
      cta: cta.slice(0, 160),
      hashtags: dedupedTags,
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
