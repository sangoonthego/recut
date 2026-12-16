import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { AiProviderId } from '../../../../ai-credentials';
import {
  DesignCapabilityError,
  type CampaignPlannerInput,
  type CampaignPlannerResult,
  type CompilerInput,
  type DesignAiAttachmentBinary,
  type DesignAiCallOptions,
  type DesignAiCapabilitiesPort,
  type MarketingContentInput,
  type MarketingContentResult,
  type ProductUnderstandingInput,
  type ProductUnderstandingResult,
  type QualityAssessmentInput,
  type QualityAssessmentResult,
} from '../../../application/ports/ai';
import { canonicalDigest } from '../../../domain/digests';
import type { DesignInvocationEvidence, ImageGenerationSpec } from '../../../domain/model';
import type { DesignAiServiceId } from './design-runtime-config';

const AI_SCHEMA_PREFIX = 'https://recut.invalid/contracts/schemas/design-generation-ai-v1.json#/$defs/';

const SERVICE_SCHEMAS: Record<DesignAiServiceId, string> = {
  'product-understanding': `${AI_SCHEMA_PREFIX}ProductUnderstandingResult`,
  'campaign-planner': `${AI_SCHEMA_PREFIX}CampaignPlannerResult`,
  'marketing-content': `${AI_SCHEMA_PREFIX}MarketingContentResult`,
  'creative-quality': `${AI_SCHEMA_PREFIX}QualityAssessmentResult`,
};

const DEFAULT_DEADLINES_MS: Record<DesignAiServiceId, number> = {
  'product-understanding': 45_000,
  'campaign-planner': 30_000,
  'marketing-content': 30_000,
  'creative-quality': 45_000,
};

export interface StructuredProviderImage {
  readonly id: string;
  readonly mime: 'image/jpeg' | 'image/png' | 'image/webp';
  readonly bytes: Uint8Array;
}

export interface StructuredProviderUsage {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly estimatedCostMinor?: number;
  readonly currency?: string;
}

export interface StructuredProviderRequest {
  readonly service: DesignAiServiceId;
  readonly inputDigest: string;
  readonly schemaId: string;
  readonly promptVersion: string;
  readonly input: unknown;
  readonly images: readonly StructuredProviderImage[];
  readonly deadlineMs: number;
  readonly signal: AbortSignal;
  readonly apiKey?: string;
  readonly observedFetch?: typeof globalThis.fetch;
  readonly modelId?: string;
  readonly modelRevision?: string;
}

export interface StructuredProviderResponse {
  readonly payload: unknown;
  readonly modelRevision: string;
  readonly providerRequestId?: string;
  readonly usage?: StructuredProviderUsage;
}

export interface StructuredProvider {
  invoke(request: StructuredProviderRequest): Promise<StructuredProviderResponse>;
}

export interface StructuredProviderExecutionDeps {
  readonly providerId?: AiProviderId;
  readonly apiKey?: string;
  readonly observedFetch?: typeof globalThis.fetch;
  readonly modelId?: string;
  readonly modelRevision?: string;
  readonly deadlineMs?: number;
}

export interface CreateStructuredDesignAiCapabilitiesOptions {
  readonly provider: StructuredProvider | ((deps: StructuredProviderExecutionDeps) => StructuredProvider);
  readonly compileImagePrompt?: (
    input: CompilerInput,
    options?: DesignAiCallOptions,
  ) => Promise<ImageGenerationSpec>;
  readonly providerName?: string;
  readonly modelName?: string;
  readonly adapterVersion?: string;
  readonly promptVersions?: Partial<Record<DesignAiServiceId, string>>;
  readonly configurationVersion?: string;
  readonly clock?: () => Date;
  readonly defaultDeadlineMs?: Partial<Record<DesignAiServiceId, number>>;
}

const executionContextStorage = new AsyncLocalStorage<StructuredProviderExecutionDeps>();

export function runWithStructuredProviderExecutionDeps<T>(
  deps: StructuredProviderExecutionDeps,
  fn: () => Promise<T>,
): Promise<T> {
  return executionContextStorage.run(deps, fn);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeUsage(
  usage: StructuredProviderUsage | undefined,
): { readonly inputTokens?: number; readonly outputTokens?: number } | undefined {
  if (!usage) return undefined;
  const normalized: { inputTokens?: number; outputTokens?: number } = {};
  if (typeof usage.inputTokens === 'number' && Number.isInteger(usage.inputTokens) && usage.inputTokens >= 0) {
    normalized.inputTokens = usage.inputTokens;
  }
  if (typeof usage.outputTokens === 'number' && Number.isInteger(usage.outputTokens) && usage.outputTokens >= 0) {
    normalized.outputTokens = usage.outputTokens;
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function attachProvenanceIfAbsent(
  payload: unknown,
  response: StructuredProviderResponse,
  meta: {
    readonly provider: string;
    readonly model: string;
    readonly adapterVersion: string;
    readonly templateVersion: string;
    readonly configurationVersion: string;
    readonly inputDigest: string;
    readonly startedAt: Date;
    readonly latencyMs: number;
  },
): unknown {
  if (!isPlainObject(payload)) return payload;
  if ('provenance' in payload && payload.provenance !== undefined) {
    return payload;
  }
  const usage = normalizeUsage(response.usage);
  const provenance: DesignInvocationEvidence = {
    executionId: response.providerRequestId?.trim() || randomUUID(),
    provider: meta.provider,
    model: meta.model,
    modelRevision: response.modelRevision,
    adapterVersion: meta.adapterVersion,
    templateVersion: meta.templateVersion,
    inputDigest: meta.inputDigest,
    outputDigest: canonicalDigest(payload),
    startedAt: meta.startedAt.toISOString(),
    latencyMs: meta.latencyMs,
    simulated: false,
    ...(usage ? { usage } : {}),
    configurationVersion: meta.configurationVersion,
  };
  return {
    ...payload,
    provenance,
  };
}

/**
 * Bridge connecting a stateless StructuredProvider (matching integration-spec §9)
 * into DesignAiCapabilitiesPort without changing Orchestrator, Service, or Routes.
 */
export function createStructuredDesignAiCapabilities(
  options: CreateStructuredDesignAiCapabilitiesOptions,
): DesignAiCapabilitiesPort {
  const clock = options.clock ?? (() => new Date());
  const adapterVersion = options.adapterVersion ?? 'structured_bridge_v1';
  const configurationVersion = options.configurationVersion ?? 'design_ai_v1';

  const invokeService = async <T>(
    service: DesignAiServiceId,
    inputDigest: string,
    input: unknown,
    images: readonly StructuredProviderImage[],
    callOptions?: DesignAiCallOptions,
  ): Promise<T> => {
    const deps = executionContextStorage.getStore() ?? {};
    const provider = typeof options.provider === 'function' ? options.provider(deps) : options.provider;
    const deadlineMs =
      deps.deadlineMs
      ?? options.defaultDeadlineMs?.[service]
      ?? DEFAULT_DEADLINES_MS[service];
    const promptVersion = options.promptVersions?.[service] ?? `${service}_v1`;
    const signal = callOptions?.signal ?? new AbortController().signal;

    const startedAt = clock();
    const startEpochMs = Date.now();
    const response = await provider.invoke({
      service,
      inputDigest,
      schemaId: SERVICE_SCHEMAS[service],
      promptVersion,
      input,
      images,
      deadlineMs,
      signal,
      ...(deps.apiKey !== undefined ? { apiKey: deps.apiKey } : {}),
      ...(deps.observedFetch !== undefined ? { observedFetch: deps.observedFetch } : {}),
      ...(deps.modelId !== undefined ? { modelId: deps.modelId } : {}),
      ...(deps.modelRevision !== undefined ? { modelRevision: deps.modelRevision } : {}),
    });
    const latencyMs = Math.max(0, Date.now() - startEpochMs);

    return attachProvenanceIfAbsent(response.payload, response, {
      provider: deps.providerId ?? options.providerName ?? 'external',
      model: deps.modelId ?? options.modelName ?? service,
      adapterVersion,
      templateVersion: promptVersion,
      configurationVersion,
      inputDigest,
      startedAt,
      latencyMs,
    }) as T;
  };

  return {
    async understandProduct(
      input: ProductUnderstandingInput,
      attachments: readonly DesignAiAttachmentBinary[],
      callOptions?: DesignAiCallOptions,
    ): Promise<ProductUnderstandingResult> {
      const images: StructuredProviderImage[] = attachments.map((att) => ({
        id: att.attachmentId,
        mime: att.mime,
        bytes: att.bytes,
      }));
      return invokeService<ProductUnderstandingResult>(
        'product-understanding',
        input.inputDigest,
        input,
        images,
        callOptions,
      );
    },

    async planCampaign(
      input: CampaignPlannerInput,
      callOptions?: DesignAiCallOptions,
    ): Promise<CampaignPlannerResult> {
      return invokeService<CampaignPlannerResult>(
        'campaign-planner',
        input.inputDigest,
        input,
        [],
        callOptions,
      );
    },

    async writeMarketingContent(
      input: MarketingContentInput,
      callOptions?: DesignAiCallOptions,
    ): Promise<MarketingContentResult> {
      return invokeService<MarketingContentResult>(
        'marketing-content',
        input.inputDigest,
        input,
        [],
        callOptions,
      );
    },

    async assessQuality(
      input: QualityAssessmentInput,
      attachments: readonly DesignAiAttachmentBinary[],
      callOptions?: DesignAiCallOptions,
    ): Promise<QualityAssessmentResult> {
      const images: StructuredProviderImage[] = attachments.map((att) => ({
        id: att.attachmentId,
        mime: att.mime,
        bytes: att.bytes,
      }));
      return invokeService<QualityAssessmentResult>(
        'creative-quality',
        input.inputDigest,
        input,
        images,
        callOptions,
      );
    },

    async compileImagePrompt(
      input: CompilerInput,
      callOptions?: DesignAiCallOptions,
    ): Promise<ImageGenerationSpec> {
      if (!options.compileImagePrompt) {
        throw new DesignCapabilityError(
          'CAPABILITY',
          false,
          'Structured provider bridge requires an explicit compileImagePrompt implementation.',
        );
      }
      return options.compileImagePrompt(input, callOptions);
    },
  };
}
