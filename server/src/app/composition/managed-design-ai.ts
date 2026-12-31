import sharp from 'sharp';
import {
  ConnectionError, DESIGN_ADAPTER_VERSION, invokeDesignModelWithMeta,
  type AiConnectionsService, type ConnectionTransport, type DesignCapability,
} from '../../modules/ai-connections';
import {
  ADAPTIVE_CAMPAIGN_PLANNER_METADATA,
  ADAPTIVE_CAMPAIGN_PLANNER_SYSTEM_PROMPT,
  ADAPTIVE_COMPILER_VERSION,
  ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
  assembleProductIntelligenceFromCelr,
  buildCompactPlannerProviderInput,
  buildMarketingCopyProviderInput,
  createStructuredDesignAiCapabilities,
  DesignCapabilityError,
  GuardedDesignAiCapabilities,
  isCelrCompactPayload,
  MARKETING_COPY_MAX_OUTPUT_TOKENS,
  MARKETING_COPY_V2_PROMPT_SHA256,
  MARKETING_COPY_V2_PROMPT_VERSION,
  MARKETING_COPY_V2_SYSTEM_PROMPT,
  MAX_SELECTED_ANALYSIS_REFERENCES,
  normalizeAndValidateProductIntelligenceV2,
  PRODUCT_INTELLIGENCE_V2_0_SYSTEM_PROMPT,
  PRODUCT_INTELLIGENCE_V2_1_METADATA,
  PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
  PRODUCT_INTELLIGENCE_V2_1_SYSTEM_PROMPT,
  PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
  sanitizeProviderMarketingCopyPayload,
  type AdaptiveCampaignPlannerInput,
  type AdaptiveCampaignPlannerResult,
  type DesignAiCapabilitiesPort,
  type DesignAiCallOptions,
  type DesignFailureClassification,
  type DesignProviderFailureMeta,
  type StructuredProviderRequest,
  type ProductUnderstandingInput,
  type CampaignPlannerInput,
  type MarketingContentInput,
  type DesignFactCandidate,
} from '../../modules/design-generation';
import {
  batchMediaAlias,
  normalizeSingleBatchUnderstanding,
} from './product-understanding-batching';

const MANAGED_VISION_TIMEOUT_MS = 60_000;
const MVP_UNDERSTANDING_MAX_TOKENS = 2800;
const MVP_UNDERSTANDING_VLM_MAX_SIDE = 768;

async function prepareRepresentativeVlmImages(
  images: readonly { readonly mime: string; readonly bytes: Uint8Array }[],
): Promise<readonly { readonly mime: string; readonly bytes: Uint8Array }[]> {
  if (images.length <= 1) return images;
  return Promise.all(
    images.map(async (image) => {
      try {
        const resized = await sharp(Buffer.from(image.bytes))
          .rotate()
          .resize({
            width: MVP_UNDERSTANDING_VLM_MAX_SIDE,
            height: MVP_UNDERSTANDING_VLM_MAX_SIDE,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: 84, mozjpeg: true })
          .toBuffer();
        if (resized.byteLength > 0) {
          return { mime: 'image/jpeg', bytes: new Uint8Array(resized) };
        }
      } catch {
        // Synthetic non-image test buffers fall back safely to original bytes.
      }
      return image;
    }),
  );
}

/** Preserved V2.0 export alias for backward compatibility with existing tests. */
export const PRODUCT_INTELLIGENCE_V2_SYSTEM_PROMPT = PRODUCT_INTELLIGENCE_V2_0_SYSTEM_PROMPT;
export {
  PRODUCT_INTELLIGENCE_V2_1_METADATA,
  PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
  PRODUCT_INTELLIGENCE_V2_1_SYSTEM_PROMPT,
};

const instructions: Record<DesignCapability, string> = {
  product_understanding: PRODUCT_INTELLIGENCE_V2_1_SYSTEM_PROMPT,
  campaign_planner: [
    'Plan a cohesive skincare campaign in the given theme. Preserve packaging, product identity and supplied facts.',
    'Return {plan:{concept,assets:[{slotId,requestedRole,effectiveRole,scene,framing,lighting,requiredObjects:[{name,count}],props:[],preferredReferences:[],requiredReferences:[]}]}}.',
    'Match every slot and both roles exactly in order. Require at least one object with a positive integer count.',
    'Reference arrays use only the provided coverage labels. Do not invent packaging, texture or text overlays.',
  ].join(' '),
  marketing_content: MARKETING_COPY_V2_SYSTEM_PROMPT,
};

function buildAdjacentImageLabels(
  references: ProductUnderstandingInput['references'],
  primaryMediaId: string,
): readonly string[] {
  return references.map((ref, idx) => {
    const alias = batchMediaAlias(idx);
    const isPrimary = ref.mediaId === primaryMediaId;
    return isPrimary
      ? `Reference image ${alias} (primary product photo):`
      : `Reference image ${alias}:`;
  });
}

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
  return buildMarketingCopyProviderInput({
    context: input.context,
    concept: input.plan.concept,
    adaptiveSnapshot: input.adaptiveSnapshot ?? null,
    creativeBrief: input.creativeBrief ?? input.context.settings.creativeBrief ?? null,
    brandVoice: input.brandVoice ?? null,
    preferredCta: input.preferredCta ?? null,
    validationFeedback: input.validationFeedback ?? null,
    rewriteIntent: input.rewriteIntent,
    instruction: input.instruction ?? null,
    previousCopy: input.previousCopy ?? null,
  });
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
  const marketingInput = request.input as MarketingContentInput;
  return sanitizeProviderMarketingCopyPayload(result, marketingInput.context.approvedFacts);
}

function mapConnectionError(error: unknown, fallbackMeta?: DesignProviderFailureMeta): never {
  if (error instanceof DesignCapabilityError) throw error;
  const code = error instanceof ConnectionError ? error.code : '';
  const detail = error instanceof ConnectionError && error.detail ? ` (${error.detail})` : '';
  const connMeta = error instanceof ConnectionError ? error.providerMeta : undefined;
  const mergedMeta: DesignProviderFailureMeta | undefined =
    connMeta || fallbackMeta
      ? {
          ...fallbackMeta,
          ...(connMeta?.httpStatus !== undefined ? { httpStatus: connMeta.httpStatus } : {}),
          ...(connMeta?.finishReason !== undefined ? { finishReason: connMeta.finishReason } : {}),
          ...(connMeta?.usage ? { usage: connMeta.usage } : {}),
          ...(connMeta?.providerRequestId ? { providerRequestId: connMeta.providerRequestId } : {}),
          ...(connMeta?.model ? { model: connMeta.model } : {}),
          ...(connMeta?.maxTokens !== undefined ? { maxOutputTokens: connMeta.maxTokens } : {}),
          ...(connMeta?.failureClassification
            ? { failureClassification: connMeta.failureClassification as DesignFailureClassification }
            : {}),
        }
      : undefined;

  if (code === 'AI_AUTH_REJECTED') {
    throw new DesignCapabilityError(
      'AUTH',
      false,
      'Design authorization failed.',
      undefined,
      undefined,
      { ...mergedMeta, failureClassification: 'auth_rejected' },
    );
  }
  if (error instanceof ConnectionError && code === 'AI_LOCAL_BUDGET_EXHAUSTED') {
    throw new DesignCapabilityError(
      'RATE_LIMIT',
      true,
      'Local Design request budget exhausted.',
      undefined,
      'local_budget',
      { ...mergedMeta, failureClassification: 'local_budget' },
    );
  }
  if (error instanceof ConnectionError && code === 'AI_UPSTREAM_THROTTLED') {
    const throttle = error.throttle ?? { status: 429, category: 'provider_http_429' as const };
    const summary = throttle.category === 'provider_quota' ? 'Design provider reported quota exhaustion.'
      : throttle.category === 'provider_rate_limit' ? 'Design provider reported rate limiting.'
        : 'Design provider returned HTTP 429 without a confirmed cause.';
    throw new DesignCapabilityError(
      'RATE_LIMIT',
      true,
      `${summary} ${JSON.stringify(throttle)}`,
      error.throttle?.retryAfterMs,
      throttle.category,
      { ...mergedMeta, httpStatus: 429, failureClassification: throttle.category },
    );
  }
  if (code === 'AI_TIMEOUT' || code === 'AI_UPSTREAM_UNAVAILABLE') {
    throw new DesignCapabilityError(
      'UNAVAILABLE',
      true,
      `Design provider unavailable.${detail}`,
      undefined,
      undefined,
      { ...mergedMeta, failureClassification: mergedMeta?.failureClassification ?? 'upstream_unavailable' },
    );
  }
  if (code === 'AI_UPSTREAM_INVALID') {
    throw new DesignCapabilityError(
      'BAD_OUTPUT',
      false,
      `Design provider returned invalid structured JSON.${detail}`,
      undefined,
      undefined,
      { ...mergedMeta, failureClassification: mergedMeta?.failureClassification ?? 'invalid_structured_contract' },
    );
  }
  throw new DesignCapabilityError(
    'BAD_OUTPUT',
    false,
    `Design provider request rejected.${detail}`,
    undefined,
    undefined,
    { ...mergedMeta, failureClassification: mergedMeta?.failureClassification ?? 'invalid_structured_contract' },
  );
}

/**
 * Choose each capability from the immutable job snapshot. No cross-provider retry.
 * MVP Product Understanding executes one single provider request with at most 2 selected references.
 */
export function withManagedDesign(
  base: DesignAiCapabilitiesPort,
  service: Pick<AiConnectionsService, 'designExecution'> & Partial<Pick<AiConnectionsService, 'designProjectExecution'>>,
  transport: ConnectionTransport,
): DesignAiCapabilitiesPort {
  async function resolve(step: DesignCapability, options?: DesignAiCallOptions) {
    if (!options?.jobId || !options.ownerScope) throw new DesignCapabilityError('CONFIG', false, 'Missing Design job scope.');
    const binding = await service.designExecution(options.jobId, options.ownerScope, step);
    if (!binding) return base;
    const { version, key, selection, configId } = binding;
    const providerName = 'managed:' + version.connectionId;
    const bridge = createStructuredDesignAiCapabilities({
      providerName,
      modelName: selection.modelId,
      adapterVersion: DESIGN_ADAPTER_VERSION,
      configurationVersion: configId + ':' + version.id,
      promptVersions: {
        'product-understanding': PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
        'marketing-content': MARKETING_COPY_V2_PROMPT_VERSION,
      },
      provider: {
        async invoke(request) {
          const baseUnderstandingFailureMeta: DesignProviderFailureMeta | undefined =
            step === 'product_understanding'
              ? {
                  provider: providerName,
                  model: selection.modelId,
                  promptVersion: PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
                  promptSha256: PRODUCT_INTELLIGENCE_V2_1_METADATA.systemPromptSha256,
                  schemaVersion: PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
                  maxOutputTokens: MVP_UNDERSTANDING_MAX_TOKENS,
                }
              : undefined;
          let transmittedImageCount = 0;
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
                  undefined,
                  undefined,
                  { ...baseUnderstandingFailureMeta, failureClassification: 'invalid_structured_contract' },
                );
              }

              const preparedImages = await prepareRepresentativeVlmImages(request.images);
              transmittedImageCount = preparedImages.length;
              const imageLabels = buildAdjacentImageLabels(puInput.references, puInput.primaryMediaId);
              const invocation = await invokeDesignModelWithMeta(transport, version, key, {
                capability: step,
                model: selection.modelId,
                system: instructions[step],
                input: projectInput(step, request),
                images: preparedImages,
                imageLabels,
                signal: request.signal,
                maxTokens: MVP_UNDERSTANDING_MAX_TOKENS,
              });

              const rawPayload = invocation.payload as Record<string, unknown>;
              const invocationFailureMeta: DesignProviderFailureMeta = {
                ...baseUnderstandingFailureMeta,
                httpStatus: invocation.httpStatus,
                finishReason: invocation.finishReason,
                ...(invocation.usage ? { usage: invocation.usage } : {}),
                ...(invocation.providerRequestId ? { providerRequestId: invocation.providerRequestId } : {}),
              };

              let assembledFacts: readonly DesignFactCandidate[];
              let assembledReferences: unknown;
              let assembledMissingFields: readonly string[];
              let intelligence: ReturnType<typeof normalizeAndValidateProductIntelligenceV2> | undefined;

              try {
                if (isCelrCompactPayload(rawPayload)) {
                  const assembled = assembleProductIntelligenceFromCelr({
                    raw: rawPayload,
                    references: puInput.references.map((r) => ({
                      mediaId: r.mediaId,
                      sha256: r.sha256,
                    })),
                    userProduct: {
                      brand: puInput.product.brand,
                      name: puInput.product.name,
                      category: puInput.product.category,
                      description: puInput.product.description,
                    },
                  });
                  assembledFacts = assembled.facts;
                  assembledReferences = assembled.references;
                  assembledMissingFields = assembled.missingFields;
                  intelligence = assembled.intelligence;
                } else {
                  const normalized = normalizeSingleBatchUnderstanding(
                    puInput.references,
                    rawPayload,
                  );
                  assembledFacts = normalized.facts as unknown as readonly DesignFactCandidate[];
                  assembledReferences = normalized.references;
                  assembledMissingFields = normalized.missingFields;
                  const rawIntelligence =
                    rawPayload.intelligence
                    ?? rawPayload.intelligenceV2
                    ?? (rawPayload.productIdentity || rawPayload.visualDna || rawPayload.visualDNA || rawPayload.fidelityConstraints || rawPayload.photographyIntelligence
                      ? {
                          schemaVersion: rawPayload.schemaVersion ?? PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
                          productIdentity: rawPayload.productIdentity,
                          visualDna: rawPayload.visualDna ?? rawPayload.visualDNA,
                          fidelityConstraints: rawPayload.fidelityConstraints,
                          ...(Array.isArray(rawPayload.flexible) ? { flexible: rawPayload.flexible } : {}),
                          photographyIntelligence: rawPayload.photographyIntelligence,
                        }
                      : undefined);
                  if (rawIntelligence !== undefined) {
                    const aliasMap = new Map<string, string>();
                    puInput.references.forEach((ref, idx) => {
                      aliasMap.set(batchMediaAlias(idx).toLowerCase(), ref.mediaId);
                      aliasMap.set(ref.mediaId.trim().toLowerCase(), ref.mediaId);
                    });
                    const canonicalFacts = normalized.facts.filter(
                      (f): f is DesignFactCandidate =>
                        Boolean(f && typeof f === 'object' && typeof (f as Record<string, unknown>).factId === 'string'),
                    );
                    const hasTextureOrApplicator = normalized.references.some(
                      (r) =>
                        Array.isArray(r.roles)
                        && (r.roles.includes('TEXTURE') || r.roles.includes('APPLICATOR')),
                    );
                    intelligence = normalizeAndValidateProductIntelligenceV2({
                      raw: rawIntelligence,
                      allowedMediaIds: puInput.references.map((r) => r.mediaId),
                      aliasMap,
                      canonicalFacts,
                      userProduct: {
                        brand: puInput.product.brand,
                        name: puInput.product.name,
                        category: puInput.product.category,
                      },
                      hasVisibleTextureOrApplicatorEvidence: hasTextureOrApplicator,
                    });
                  }
                }
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Invalid Product Intelligence V2.1 output.';
                const isEvidenceError = /mediaId|reference identifier|unknown or excluded/i.test(msg);
                const classification: DesignFailureClassification = isEvidenceError
                  ? 'invalid_evidence_dependency'
                  : 'invalid_structured_contract';
                throw new DesignCapabilityError(
                  'BAD_OUTPUT',
                  false,
                  msg,
                  undefined,
                  undefined,
                  { ...invocationFailureMeta, failureClassification: classification },
                );
              }

              process.stdout.write(`${JSON.stringify({
                level: 'info',
                event: 'design_vlm_transport',
                jobId: options.jobId,
                analysisVersion: intelligence?.diagnostics?.representationVersion ?? PRODUCT_INTELLIGENCE_V2_1_METADATA.representationVersion,
                promptVersion: PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
                promptSha256: PRODUCT_INTELLIGENCE_V2_1_METADATA.systemPromptSha256,
                schemaVersion: intelligence?.schemaVersion ?? PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
                provider: providerName,
                model: selection.modelId,
                transmittedImageCount,
                httpStatus: invocation.httpStatus,
                finishReason: invocation.finishReason,
                providerRequestId: invocation.providerRequestId ?? null,
                usage: invocation.usage ?? null,
                maxOutputTokens: MVP_UNDERSTANDING_MAX_TOKENS,
                normalizationResult: intelligence?.diagnostics?.fidelityNormalizationMode ?? 'none',
                omittedDerivedCount: intelligence?.diagnostics?.omittedDerivedCount ?? 0,
                outcome: 'SUCCEEDED',
                failureClassification: null,
              })}\n`);

              return {
                payload: {
                  analysisId: puInput.analysisId,
                  facts: assembledFacts,
                  references: assembledReferences,
                  missingFields: assembledMissingFields,
                  ...(intelligence ? { intelligence } : {}),
                },
                modelRevision: selection.modelId,
                ...(invocation.providerRequestId ? { providerRequestId: invocation.providerRequestId } : {}),
                ...(invocation.usage ? { usage: invocation.usage } : {}),
              };
            }

            const isMarketingCopy = step === 'marketing_content';
            const startedMs = Date.now();
            const invocation = await invokeDesignModelWithMeta(transport, version, key, {
              capability: step,
              model: selection.modelId,
              system: instructions[step],
              input: projectInput(step, request),
              images: request.images,
              signal: request.signal,
              ...(isMarketingCopy ? { maxTokens: MARKETING_COPY_MAX_OUTPUT_TOKENS } : {}),
            });
            if (isMarketingCopy) {
              process.stdout.write(`${JSON.stringify({
                level: 'info',
                event: 'design_marketing_copy_transport',
                jobId: options.jobId,
                promptVersion: MARKETING_COPY_V2_PROMPT_VERSION,
                promptSha256: MARKETING_COPY_V2_PROMPT_SHA256,
                provider: providerName,
                model: selection.modelId,
                httpStatus: invocation.httpStatus,
                finishReason: invocation.finishReason,
                providerRequestId: invocation.providerRequestId ?? null,
                usage: invocation.usage ?? null,
                maxOutputTokens: MARKETING_COPY_MAX_OUTPUT_TOKENS,
                inferenceLatencyMs: Math.max(0, Date.now() - startedMs),
                outcome: 'SUCCEEDED',
              })}\n`);
            }
            return {
              payload: projectNonUnderstandingResult(step, request, invocation.payload),
              modelRevision: selection.modelId,
              ...(invocation.providerRequestId ? { providerRequestId: invocation.providerRequestId } : {}),
              ...(invocation.usage ? { usage: invocation.usage } : {}),
            };
          } catch (error) {
            try {
              mapConnectionError(error, baseUnderstandingFailureMeta);
            } catch (mappedError) {
              if (step === 'product_understanding' && mappedError instanceof DesignCapabilityError) {
                const meta = mappedError.providerMeta;
                process.stdout.write(`${JSON.stringify({
                  level: 'warn',
                  event: 'design_vlm_transport',
                  jobId: options.jobId,
                  analysisVersion: PRODUCT_INTELLIGENCE_V2_1_METADATA.representationVersion,
                  promptVersion: meta?.promptVersion ?? PRODUCT_INTELLIGENCE_V2_1_PROMPT_VERSION,
                  promptSha256: meta?.promptSha256 ?? PRODUCT_INTELLIGENCE_V2_1_METADATA.systemPromptSha256,
                  schemaVersion: meta?.schemaVersion ?? PRODUCT_INTELLIGENCE_V2_SCHEMA_VERSION,
                  provider: meta?.provider ?? providerName,
                  model: meta?.model ?? selection.modelId,
                  transmittedImageCount,
                  httpStatus: meta?.httpStatus ?? null,
                  finishReason: meta?.finishReason ?? null,
                  providerRequestId: meta?.providerRequestId ?? null,
                  usage: meta?.usage ?? null,
                  maxOutputTokens: meta?.maxOutputTokens ?? MVP_UNDERSTANDING_MAX_TOKENS,
                  normalizationResult: 'failed',
                  omittedDerivedCount: meta?.omittedDerivedCount ?? null,
                  outcome: 'FAILED',
                  failureClassification: meta?.failureClassification ?? 'invalid_structured_contract',
                })}\n`);
              }
              throw mappedError;
            }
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
        : step === 'marketing_content'
          ? {
            services: {
              'marketing-content': {
                providerId: 'groq',
                modelId: selection.modelId,
                modelRevision: selection.modelId,
                timeoutMs: 45_000,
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
    async planAdaptiveCampaign(
      input: AdaptiveCampaignPlannerInput,
      options?: DesignAiCallOptions,
    ): Promise<AdaptiveCampaignPlannerResult> {
      const binding = service.designProjectExecution
        ? await service.designProjectExecution(input.projectId, 'campaign_planner')
        : null;
      if (!binding) {
        if (!base.planAdaptiveCampaign) {
          throw new DesignCapabilityError(
            'CAPABILITY',
            false,
            'Adaptive campaign planner is not available.',
          );
        }
        return base.planAdaptiveCampaign(input, options);
      }
      const { version, key, selection } = binding;
      const providerName = 'managed:' + version.connectionId;
      const baseFailureMeta: DesignProviderFailureMeta = {
        provider: providerName,
        model: selection.modelId,
        promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
        promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
        schemaVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
        maxOutputTokens: ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
      };
      const startedMs = Date.now();
      try {
        const invocation = await invokeDesignModelWithMeta(transport, version, key, {
          capability: 'campaign_planner',
          model: selection.modelId,
          system: ADAPTIVE_CAMPAIGN_PLANNER_SYSTEM_PROMPT,
          input: buildCompactPlannerProviderInput(input.context),
          images: [],
          signal: options?.signal ?? AbortSignal.timeout(45_000),
          maxTokens: ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
        });
        const inferenceLatencyMs = Math.max(0, Date.now() - startedMs);
        process.stdout.write(`${JSON.stringify({
          level: 'info',
          event: 'design_adaptive_planner_transport',
          campaignId: input.campaignId,
          promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
          promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
          outputSchemaVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
          compilerVersion: ADAPTIVE_COMPILER_VERSION,
          provider: providerName,
          model: selection.modelId,
          httpStatus: invocation.httpStatus,
          finishReason: invocation.finishReason,
          providerRequestId: invocation.providerRequestId ?? null,
          usage: invocation.usage ?? null,
          maxOutputTokens: ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
          inferenceLatencyMs,
          outcome: 'SUCCEEDED',
          failureClassification: null,
        })}\n`);

        return {
          rawOutput: invocation.payload,
          telemetry: {
            provider: providerName,
            model: selection.modelId,
            promptVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
            promptSha256: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
            outputSchemaVersion: ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
            compilerVersion: ADAPTIVE_COMPILER_VERSION,
            providerRequestId: invocation.providerRequestId ?? null,
            httpStatus: invocation.httpStatus,
            finishReason: invocation.finishReason,
            maxOutputTokens: ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
            usage: invocation.usage ?? null,
            inferenceLatencyMs,
            failureClassification: null,
            simulated: false,
          },
        };
      } catch (error) {
        const inferenceLatencyMs = Math.max(0, Date.now() - startedMs);
        try {
          mapConnectionError(error, baseFailureMeta);
        } catch (mappedError) {
          if (mappedError instanceof DesignCapabilityError) {
            const meta = mappedError.providerMeta;
            process.stdout.write(`${JSON.stringify({
              level: 'warn',
              event: 'design_adaptive_planner_transport',
              campaignId: input.campaignId,
              promptVersion: meta?.promptVersion ?? ADAPTIVE_CAMPAIGN_PLANNER_METADATA.promptVersion,
              promptSha256: meta?.promptSha256 ?? ADAPTIVE_CAMPAIGN_PLANNER_METADATA.systemPromptSha256,
              outputSchemaVersion: meta?.schemaVersion ?? ADAPTIVE_CAMPAIGN_PLANNER_METADATA.outputSchemaVersion,
              compilerVersion: ADAPTIVE_COMPILER_VERSION,
              provider: meta?.provider ?? providerName,
              model: meta?.model ?? selection.modelId,
              httpStatus: meta?.httpStatus ?? null,
              finishReason: meta?.finishReason ?? null,
              providerRequestId: meta?.providerRequestId ?? null,
              usage: meta?.usage ?? null,
              maxOutputTokens: meta?.maxOutputTokens ?? ADAPTIVE_PLANNER_MAX_OUTPUT_TOKENS,
              inferenceLatencyMs,
              outcome: 'FAILED',
              failureClassification: meta?.failureClassification ?? 'invalid_structured_contract',
            })}\n`);
          }
          throw mappedError;
        }
      }
    },
    async writeMarketingContent(input, options) {
      return (await resolve('marketing_content', options)).writeMarketingContent(input, options);
    },
    compileImagePrompt: (input, options) => base.compileImagePrompt(input, options),
    assessQuality: (input, images, options) => base.assessQuality(input, images, options),
  };
}
