import {
  ConnectionError, DESIGN_ADAPTER_VERSION, invokeDesignModel,
  type AiConnectionsService, type ConnectionTransport, type DesignCapability,
} from '../../modules/ai-connections';
import {
  createStructuredDesignAiCapabilities, DesignCapabilityError, GuardedDesignAiCapabilities,
  type DesignAiCapabilitiesPort, type DesignAiCallOptions, type StructuredProviderRequest,
  type ProductUnderstandingInput, type CampaignPlannerInput, type MarketingContentInput,
} from '../../modules/design-generation';

const instructions: Record<DesignCapability, string> = {
  product_understanding: [
    'Inspect the supplied product photos in order. Use Vietnamese values. No invented claims or benefits.',
    'Return {facts:[{factId,field,value,origin,evidence:[{mediaId,observation}]}],references:[{mediaId,roles,identityMatch,quality,evidence:[]}],missingFields:[]}.',
    'Origin OBSERVED or INFERRED. Fields: name, brand, category, summary, productType, container, label, packaging, cap, materials, colors.',
    'Return one reference per image. Roles: FRONT, ALTERNATE, PACKAGING, HUMAN_SCALE, APPLICATOR, TEXTURE or UNCLASSIFIED.',
    'identityMatch: MATCH, MISMATCH or UNKNOWN. quality: USABLE, LIMITED or UNUSABLE. Only use supplied mediaIds.',
  ].join(' '),
  campaign_planner: [
    'Plan a cohesive skincare campaign in the given theme. Preserve packaging, product identity and supplied facts.',
    'Return {plan:{concept,assets:[{slotId,requestedRole,effectiveRole,scene,framing,lighting,requiredObjects:[{name,count}],props:[],preferredReferences:[],requiredReferences:[]}]}}.',
    'Match every slot and both roles exactly in order. Require at least one object with a positive integer count.',
    'Reference arrays use only the provided coverage labels. Do not invent packaging, texture or text overlays.',
  ].join(' '),
  marketing_content: [
    'Write Vietnamese Instagram copy grounded only in approved facts. No invented offers, testimonials, efficacy or clinical assertions.',
    'Return {fields:{headline,caption,cta,hashtags:[]},factIds:[]}. Cite only approved fact IDs.',
    'Max lengths: headline 120, caption 2200, cta 160. Up to 15 unique hashtags starting with #.',
  ].join(' '),
};

function projectInput(step: DesignCapability, request: StructuredProviderRequest) {
  if (step === 'product_understanding') {
    const { product, primaryMediaId, references } = request.input as ProductUnderstandingInput;
    const { name, brand, category, description } = product;
    return { name, brand, category, description, primaryMediaId, mediaIds: references.map(r => r.mediaId) };
  }
  const input = request.input as CampaignPlannerInput | MarketingContentInput;
  const { profile, approvedFacts, visualFacts, settings } = input.context;
  const common = { facts: profile.facts, approvedFacts, visualFacts, settings };
  if ('slots' in input) return { ...common, theme: input.theme, slots: input.slots, coverage: input.referenceCoverage };
  return { ...common, concept: input.plan.concept, brandVoice: input.brandVoice };
}

function normalizeEvidenceEntries(
  evidence: unknown,
  unambiguousMediaId: string | null,
): unknown {
  if (!Array.isArray(evidence)) return evidence;
  return evidence.map((entry) => {
    if (typeof entry === 'string' && unambiguousMediaId) {
      return { mediaId: unambiguousMediaId, observation: entry };
    }
    return entry;
  });
}

function projectResult(step: DesignCapability, request: StructuredProviderRequest, result: Record<string, unknown>) {
  if (step === 'product_understanding') {
    const { analysisId, references } = request.input as ProductUnderstandingInput;
    const hashes = new Map(references.map(r => [r.mediaId, r.sha256]));
    if (!Array.isArray(result.references)) throw new DesignCapabilityError('BAD_OUTPUT', false, 'Missing image observations.');
    // Only a single-reference analysis has a deterministic unambiguous mediaId for plain-string fact evidence.
    // With multiple references, never fabricate or arbitrarily assign the first image.
    const singleFactMediaId = references.length === 1 ? references[0].mediaId : null;
    const normalizedFacts = Array.isArray(result.facts)
      ? result.facts.map((fact) =>
          fact && typeof fact === 'object'
            ? {
                ...(fact as Record<string, unknown>),
                evidence: normalizeEvidenceEntries((fact as Record<string, unknown>).evidence, singleFactMediaId),
              }
            : fact,
        )
      : result.facts;
    return {
      ...result,
      analysisId,
      facts: normalizedFacts,
      references: result.references.map((r) => {
        const refMediaId = typeof r?.mediaId === 'string' && hashes.has(r.mediaId) ? r.mediaId : null;
        return {
          ...r,
          evidence: normalizeEvidenceEntries(r?.evidence, refMediaId),
          sha256: hashes.get(r?.mediaId),
        };
      }),
    };
  }
  if (step === 'campaign_planner') {
    const { context, theme } = request.input as CampaignPlannerInput;
    return { ...result, plan: { ...(result.plan as object), generationId: context.generationId, theme } };
  }
  return result;
}

/** Choose each capability from the immutable job snapshot. No cross-provider retry. */
export function withManagedDesign(
  base: DesignAiCapabilitiesPort, service: Pick<AiConnectionsService, 'designExecution'>, transport: ConnectionTransport,
): DesignAiCapabilitiesPort {
  async function resolve(step: DesignCapability, options?: DesignAiCallOptions) {
    if (!options?.jobId || !options.ownerScope) throw new DesignCapabilityError('CONFIG', false, 'Missing Design job scope.');
    const binding = await service.designExecution(options.jobId, options.ownerScope, step);
    if (!binding) return base;
    const { version, key, selection, configId } = binding;
    const bridge = createStructuredDesignAiCapabilities({
      providerName: 'managed:' + version.connectionId,
      modelName: selection.modelId,
      adapterVersion: DESIGN_ADAPTER_VERSION,
      configurationVersion: configId + ':' + version.id,
      provider: {
        async invoke(request) {
          try {
            const result = await invokeDesignModel(transport, version, key, {
              capability: step, model: selection.modelId, system: instructions[step],
              input: projectInput(step, request), images: request.images, signal: request.signal,
            });
            return { payload: projectResult(step, request, result), modelRevision: selection.modelId };
          } catch (error) {
            const code = error instanceof ConnectionError ? error.code : '';
            if (code === 'AI_AUTH_REJECTED') throw new DesignCapabilityError('AUTH', false, 'Design authorization failed.');
            if (error instanceof ConnectionError && code === 'AI_LOCAL_BUDGET_EXHAUSTED') {
              throw new DesignCapabilityError('RATE_LIMIT', true, 'Local Design request budget exhausted.', undefined, 'local_budget');
            }
            if (error instanceof ConnectionError && code === 'AI_UPSTREAM_THROTTLED') {
              const throttle = error.throttle ?? { status: 429, category: 'provider_http_429' as const };
              const summary = throttle.category === 'provider_quota' ? 'Design provider reported quota exhaustion.'
                : throttle.category === 'provider_rate_limit' ? 'Design provider reported rate limiting.'
                  : 'Design provider returned HTTP 429 without a confirmed cause.';
              throw new DesignCapabilityError('RATE_LIMIT', true, `${summary} ${JSON.stringify(throttle)}`,
                error.throttle?.retryAfterMs, throttle.category);
            }
            if (code === 'AI_TIMEOUT' || code === 'AI_UPSTREAM_UNAVAILABLE') {
              throw new DesignCapabilityError('UNAVAILABLE', true, 'Design provider unavailable.');
            }
            throw new DesignCapabilityError('BAD_OUTPUT', false, 'Design provider request rejected.');
          }
        },
      },
    });
    return new GuardedDesignAiCapabilities(bridge, { mode: 'managed' });
  }
  return {
    async understandProduct(input, images, options) {
      return (await resolve('product_understanding', options)).understandProduct(input, images, options);
    },
    async planCampaign(input, options) {
      return (await resolve('campaign_planner', options)).planCampaign(input, options);
    },
    async writeMarketingContent(input, options) {
      return (await resolve('marketing_content', options)).writeMarketingContent(input, options);
    },
    compileImagePrompt: (input, options) => base.compileImagePrompt(input, options),
    assessQuality: (input, images, options) => base.assessQuality(input, images, options),
  };
}
