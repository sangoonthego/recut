import {
  ConnectionError, DESIGN_ADAPTER_VERSION, invokeDesignModelWithMeta,
  type AiConnectionsService, type ConnectionTransport, type DesignCapability,
} from '../../modules/ai-connections';
import {
  createStructuredDesignAiCapabilities, DesignCapabilityError, GuardedDesignAiCapabilities,
  MAX_SELECTED_ANALYSIS_REFERENCES,
  type DesignAiCapabilitiesPort, type DesignAiCallOptions, type StructuredProviderRequest,
  type ProductUnderstandingInput, type CampaignPlannerInput, type MarketingContentInput,
} from '../../modules/design-generation';
import {
  batchMediaAlias,
  normalizeSingleBatchUnderstanding,
} from './product-understanding-batching';

const MANAGED_VISION_TIMEOUT_MS = 60_000;

const instructions: Record<DesignCapability, string> = {
  product_understanding: [
    'Inspect the supplied representative product photo(s) in order. Use concise Vietnamese values (except canonical category) and brief observations (under 15 words each). No invented claims, ingredients, or benefits.',
    'Return {facts:[{factId,field,value,origin,evidence:[{mediaId,observation}]}],references:[{mediaId,roles,identityMatch,quality,evidence:[{mediaId,observation}]}],missingFields:[]}.',
    'Origin OBSERVED or INFERRED. Allowed fields: name, brand, category, summary, productType, container, label, packaging, cap, materials, colors.',
    'If emitting category, use ONLY "Skincare" or "Cosmetics". Never overwrite user product identity with unsupported guesses.',
    'Return exactly one references entry per supplied mediaId in mediaIds. Use the exact supplied mediaId string (such as IMG_1, IMG_2) in every mediaId and evidence[].mediaId field—never filenames or invented IDs.',
    'Roles: FRONT, ALTERNATE, PACKAGING, HUMAN_SCALE, APPLICATOR, TEXTURE or UNCLASSIFIED. Use PACKAGING only when an outer retail box or carton is visibly shown, not for a standalone bottle.',
    'identityMatch: MATCH, MISMATCH or UNKNOWN. quality: USABLE, LIMITED or UNUSABLE. missingFields must use only allowed fields.',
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
    const aliases = references.map((_r, idx) => batchMediaAlias(idx));
    const primaryIdx = references.findIndex((r) => r.mediaId === primaryMediaId);
    return {
      name,
      brand,
      category,
      description,
      primaryMediaId: primaryIdx >= 0 ? aliases[primaryIdx]! : aliases[0] ?? null,
      mediaIds: aliases,
    };
  }
  const input = request.input as CampaignPlannerInput | MarketingContentInput;
  const { profile, approvedFacts, visualFacts, settings } = input.context;
  const common = { facts: profile.facts, approvedFacts, visualFacts, settings };
  if ('slots' in input) return { ...common, theme: input.theme, slots: input.slots, coverage: input.referenceCoverage };
  return { ...common, concept: input.plan.concept, brandVoice: input.brandVoice };
}

function projectNonUnderstandingResult(
  step: Exclude<DesignCapability, 'product_understanding'>,
  request: StructuredProviderRequest,
  result: Record<string, unknown>,
) {
  if (step === 'campaign_planner') {
    const { context, theme } = request.input as CampaignPlannerInput;
    return { ...result, plan: { ...(result.plan as object), generationId: context.generationId, theme } };
  }
  return result;
}

function mapConnectionError(error: unknown): never {
  if (error instanceof DesignCapabilityError) throw error;
  const code = error instanceof ConnectionError ? error.code : '';
  const detail = error instanceof ConnectionError && error.detail ? ` (${error.detail})` : '';
  if (code === 'AI_AUTH_REJECTED') {
    throw new DesignCapabilityError('AUTH', false, 'Design authorization failed.');
  }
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
    throw new DesignCapabilityError('UNAVAILABLE', true, `Design provider unavailable.${detail}`);
  }
  if (code === 'AI_UPSTREAM_INVALID') {
    throw new DesignCapabilityError('BAD_OUTPUT', false, `Design provider returned invalid structured JSON.${detail}`);
  }
  throw new DesignCapabilityError('BAD_OUTPUT', false, `Design provider request rejected.${detail}`);
}

/**
 * Choose each capability from the immutable job snapshot. No cross-provider retry.
 * MVP Product Understanding executes one single provider request with at most 2 selected references.
 */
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
            if (step === 'product_understanding') {
              const puInput = request.input as ProductUnderstandingInput;
              if (
                puInput.references.length < 1
                || puInput.references.length > MAX_SELECTED_ANALYSIS_REFERENCES
                || request.images.length !== puInput.references.length
              ) {
                throw new DesignCapabilityError(
                  'CAPABILITY',
                  false,
                  `Product understanding MVP accepts 1 to ${MAX_SELECTED_ANALYSIS_REFERENCES} selected reference images per provider request.`,
                );
              }

              const invocation = await invokeDesignModelWithMeta(transport, version, key, {
                capability: step,
                model: selection.modelId,
                system: instructions[step],
                input: projectInput(step, request),
                images: request.images,
                signal: request.signal,
              });
              const normalized = normalizeSingleBatchUnderstanding(
                puInput.references,
                invocation.payload,
              );
              return {
                payload: {
                  ...invocation.payload,
                  analysisId: puInput.analysisId,
                  facts: normalized.facts,
                  references: normalized.references,
                  missingFields: normalized.missingFields,
                },
                modelRevision: selection.modelId,
                ...(invocation.providerRequestId ? { providerRequestId: invocation.providerRequestId } : {}),
                ...(invocation.usage ? { usage: invocation.usage } : {}),
              };
            }

            const invocation = await invokeDesignModelWithMeta(transport, version, key, {
              capability: step,
              model: selection.modelId,
              system: instructions[step],
              input: projectInput(step, request),
              images: request.images,
              signal: request.signal,
            });
            return {
              payload: projectNonUnderstandingResult(step, request, invocation.payload),
              modelRevision: selection.modelId,
              ...(invocation.providerRequestId ? { providerRequestId: invocation.providerRequestId } : {}),
              ...(invocation.usage ? { usage: invocation.usage } : {}),
            };
          } catch (error) {
            mapConnectionError(error);
          }
        },
      },
    });
    return new GuardedDesignAiCapabilities(bridge, {
      mode: 'managed',
      ...(step === 'product_understanding'
        ? {
          services: {
            'product-understanding': {
              providerId: 'groq',
              modelId: selection.modelId,
              modelRevision: selection.modelId,
              timeoutMs: MANAGED_VISION_TIMEOUT_MS,
            },
          },
        }
        : {}),
    });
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
