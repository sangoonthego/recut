import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import foundationSchema from '../../../../../../../contracts/schemas/foundation.json';
import productMediaSchema from '../../../../../../../contracts/schemas/product-media-v1.json';
import designGenerationSchema from '../../../../../../../contracts/schemas/design-generation-v1.json';
import designGenerationAiSchema from '../../../../../../../contracts/schemas/design-generation-ai-v1.json';
import {
  CredentialDecryptError,
  createObservedFetch,
  isAiProviderId,
  type AiProviderId,
  type ProviderHealthRecorder,
  type ProviderKeyResolver,
} from '../../../../ai-credentials';
import {
  DesignCapabilityError,
  type AdaptiveCampaignPlannerInput,
  type AdaptiveCampaignPlannerResult,
  type CampaignPlannerInput,
  type CampaignPlannerResult,
  type CompilerInput,
  type DesignAiAttachmentBinary,
  type DesignAiCallOptions,
  type DesignAiCapabilitiesPort,
  type DesignCapabilityErrorCategory,
  type MarketingContentInput,
  type MarketingContentResult,
  type ProductUnderstandingInput,
  type ProductUnderstandingResult,
  type QualityAssessmentInput,
  type QualityAssessmentResult,
} from '../../../application/ports/ai';
import { canonicalDigest, canonicalJson, sha256Hex } from '../../../domain/digests';
import type { ImageGenerationSpec } from '../../../domain/model';
import { normalizeAndValidateProductIntelligenceV2 } from '../../../domain/product-intelligence';
import type {
  DesignAiMode,
  DesignAiServiceConfig,
  DesignAiServiceId,
  DesignAiServicesConfig,
} from './design-runtime-config';
import { runWithStructuredProviderExecutionDeps } from './structured-provider-bridge';

const DEFAULT_CACHE_TTL_MS = 86_400_000;
const VISION_TIMEOUT_MS = 45_000;
const TEXT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_INVOCATIONS = 2;
const DEFAULT_MAX_RETRY_AFTER_MS = 60_000;
const DEFAULT_RETRY_BASE_DELAY_MS = 100;
const MAX_UNDERSTANDING_ATTACHMENTS = 10;
const MAX_ATTACHMENT_BYTES = 2_097_152;
const MAX_AGGREGATE_UNDERSTANDING_BYTES = 12_582_912;

const RETRYABLE_CATEGORIES: ReadonlySet<DesignCapabilityErrorCategory> = new Set([
  'TIMEOUT',
  'RATE_LIMIT',
  'UNAVAILABLE',
]);

const FOUNDATION_ID = 'https://recut.invalid/contracts/schemas/foundation.json';
const PRODUCT_MEDIA_ID = 'https://recut.invalid/contracts/schemas/product-media-v1.json';
const DESIGN_GEN_ID = 'https://recut.invalid/contracts/schemas/design-generation-v1.json';
const DESIGN_AI_ID = 'https://recut.invalid/contracts/schemas/design-generation-ai-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(foundationSchema, FOUNDATION_ID);
ajv.addSchema(productMediaSchema, PRODUCT_MEDIA_ID);
ajv.addSchema(designGenerationSchema, DESIGN_GEN_ID);
ajv.addSchema(designGenerationAiSchema, DESIGN_AI_ID);

function compileAiDef(name: string): ValidateFunction {
  const validator = ajv.getSchema(`${DESIGN_AI_ID}#/$defs/${name}`);
  if (!validator) {
    throw new Error(`Missing Design AI schema definition: ${name}`);
  }
  return validator;
}

const aiValidators = {
  ProductUnderstandingResult: compileAiDef('ProductUnderstandingResult'),
  CampaignPlannerResult: compileAiDef('CampaignPlannerResult'),
  MarketingContentResult: compileAiDef('MarketingContentResult'),
  QualityAssessmentResult: compileAiDef('QualityAssessmentResult'),
  ImageGenerationSpec: compileAiDef('ImageGenerationSpec'),
} as const;

export interface DesignAiDigestCacheKeyInput {
  readonly mode: DesignAiMode | 'managed';
  readonly ownerScope?: string;
  readonly capability: DesignAiServiceId;
  readonly inputDigest: string;
  readonly modelRevision: string;
  readonly configDigest: string;
}

export interface DesignAiDigestCacheOptions {
  readonly ttlMs?: number;
  readonly clock?: () => number;
}

interface CacheEntry {
  readonly ownerScope: string;
  readonly expiresAt: number;
  readonly value: unknown;
}

/**
 * 24-hour scoped digest cache partitioning fake/live and per-owner entries.
 * Never caches failed or unvalidated responses.
 */
export class DesignAiDigestCache {
  private readonly defaultTtlMs: number;
  private readonly clock: () => number;
  private readonly entries = new Map<string, CacheEntry>();

  constructor(options: DesignAiDigestCacheOptions = {}) {
    this.defaultTtlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
    this.clock = options.clock ?? Date.now;
  }

  get size(): number {
    return this.entries.size;
  }

  computeKey(input: DesignAiDigestCacheKeyInput): string {
    return sha256Hex(
      canonicalJson({
        capability: input.capability,
        configDigest: input.configDigest,
        inputDigest: input.inputDigest,
        mode: input.mode,
        modelRevision: input.modelRevision,
        ownerScope: input.ownerScope ?? 'anonymous',
      }),
    );
  }

  get<T>(input: DesignAiDigestCacheKeyInput): T | undefined {
    const key = this.computeKey(input);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.clock() >= entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }
    return structuredClone(entry.value) as T;
  }

  set<T>(input: DesignAiDigestCacheKeyInput, value: T, ttlMsOverride?: number): void {
    const ttl = ttlMsOverride ?? this.defaultTtlMs;
    if (ttl <= 0) return;
    const ownerScope = input.ownerScope ?? 'anonymous';
    const key = this.computeKey(input);
    this.entries.set(key, {
      ownerScope,
      expiresAt: this.clock() + ttl,
      value: structuredClone(value),
    });
  }

  invalidateOwner(ownerScope: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (entry.ownerScope === ownerScope) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.entries.clear();
  }
}

export interface ResolvedProviderExecutionContext {
  readonly providerId: AiProviderId;
  readonly apiKey: string | undefined;
  readonly keySource: 'db' | 'env' | undefined;
  readonly observedFetch: typeof globalThis.fetch;
}

const resolvedContextKeys = new WeakMap<object, string>();

export async function resolveProviderExecutionContext(
  providerId: AiProviderId,
  deps: {
    readonly keyResolver?: Pick<ProviderKeyResolver, 'resolve'>;
    readonly healthRecorder?: ProviderHealthRecorder;
    readonly fetchImpl?: typeof globalThis.fetch;
    readonly clock?: () => Date;
  } = {},
): Promise<ResolvedProviderExecutionContext> {
  if (!isAiProviderId(providerId)) {
    throw new DesignCapabilityError('CONFIG', false, `Unsupported AI provider ID: ${String(providerId)}.`);
  }
  const clock = deps.clock ?? (() => new Date());
  const observedFetch = deps.healthRecorder
    ? createObservedFetch(providerId, deps.healthRecorder, deps.fetchImpl, clock)
    : (deps.fetchImpl ?? globalThis.fetch);

  let apiKey: string | undefined;
  let keySource: 'db' | 'env' | undefined;

  if (deps.keyResolver) {
    try {
      const resolved = await deps.keyResolver.resolve(providerId);
      if (resolved?.apiKey) {
        apiKey = resolved.apiKey;
        keySource = resolved.source;
      } else if (deps.healthRecorder) {
        await deps.healthRecorder.record(providerId, 'not_configured', clock()).catch(() => undefined);
      }
    } catch (error) {
      if (error instanceof CredentialDecryptError) {
        if (deps.healthRecorder) {
          await deps.healthRecorder.record(providerId, 'not_configured', clock()).catch(() => undefined);
        }
        throw new DesignCapabilityError('AUTH', false, `Credential decryption failed for ${providerId}.`);
      }
      throw error;
    }
  }

  const contextObj = {
    providerId,
    get apiKey(): string | undefined {
      return resolvedContextKeys.get(this);
    },
    keySource,
    observedFetch,
    toJSON() {
      return {
        providerId,
        keySource,
        hasApiKey: resolvedContextKeys.has(this),
      };
    },
    [Symbol.for('nodejs.util.inspect.custom')]() {
      return `ResolvedProviderExecutionContext { providerId: ${providerId}, keySource: ${String(keySource)}, hasApiKey: ${resolvedContextKeys.has(this)} }`;
    },
  };
  if (apiKey !== undefined) {
    resolvedContextKeys.set(contextObj, apiKey);
  }
  return contextObj;
}

function scrubSecrets(message: string, secrets: readonly string[]): string {
  let cleaned = message.replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]');
  for (const secret of secrets) {
    if (secret.length > 0 && cleaned.includes(secret)) {
      cleaned = cleaned.split(secret).join('[REDACTED]');
    }
  }
  return cleaned;
}

function normalizeCapabilityError(
  error: unknown,
  callerSignal: AbortSignal | undefined,
  timedOut: boolean,
  secrets: readonly string[],
): DesignCapabilityError {
  if (callerSignal?.aborted) {
    return new DesignCapabilityError('CANCELLED', false, 'AI capability invocation was cancelled.');
  }
  if (timedOut) {
    return new DesignCapabilityError('TIMEOUT', true, 'AI capability invocation timed out.');
  }
  if (error instanceof DesignCapabilityError) {
    return new DesignCapabilityError(
      error.category,
      error.retryable,
      scrubSecrets(error.message, secrets),
      error.retryAfterMs,
      error.throttleKind,
      error.providerMeta,
    );
  }
  if (error && typeof error === 'object') {
    const rec = error as Record<string, unknown>;
    if (rec.name === 'AbortError' || rec.name === 'TimeoutError') {
      return new DesignCapabilityError('TIMEOUT', true, 'AI capability request aborted on timeout.');
    }
  }
  const msg = error instanceof Error ? error.message : 'AI capability invocation failed.';
  return new DesignCapabilityError('UNAVAILABLE', true, scrubSecrets(msg, secrets));
}

function defaultTimeoutForService(service: DesignAiServiceId): number {
  return service === 'product-understanding' || service === 'creative-quality'
    ? VISION_TIMEOUT_MS
    : TEXT_TIMEOUT_MS;
}

function validateUnderstandingAttachments(
  input: ProductUnderstandingInput,
  attachments: readonly DesignAiAttachmentBinary[],
): void {
  if (input.references.length < 1 || input.references.length > MAX_UNDERSTANDING_ATTACHMENTS) {
    throw new DesignCapabilityError(
      'CAPABILITY',
      false,
      `Product understanding accepts 1 to ${MAX_UNDERSTANDING_ATTACHMENTS} reference attachments.`,
    );
  }
  if (attachments.length !== input.references.length) {
    throw new DesignCapabilityError(
      'INTEGRITY',
      false,
      'Attachment binary count does not match input.references.',
    );
  }
  if (attachments.length > MAX_UNDERSTANDING_ATTACHMENTS) {
    throw new DesignCapabilityError(
      'CAPABILITY',
      false,
      `Attachment count exceeds ${MAX_UNDERSTANDING_ATTACHMENTS}.`,
    );
  }

  let aggregateBytes = 0;
  for (let i = 0; i < attachments.length; i += 1) {
    const meta = input.references[i]!;
    const bin = attachments[i]!;
    if (bin.attachmentId !== meta.attachmentId || bin.mime !== meta.mime) {
      throw new DesignCapabilityError(
        'INTEGRITY',
        false,
        `Attachment order or metadata mismatch at index ${i}.`,
      );
    }
    if (bin.bytes.byteLength < 1 || bin.bytes.byteLength > MAX_ATTACHMENT_BYTES) {
      throw new DesignCapabilityError(
        'CAPABILITY',
        false,
        `Attachment ${bin.attachmentId} exceeds 2 MiB size limit.`,
      );
    }
    if (bin.bytes.byteLength !== meta.sizeBytes || bin.sha256 !== meta.sha256) {
      throw new DesignCapabilityError(
        'INTEGRITY',
        false,
        `Attachment ${bin.attachmentId} size or digest metadata mismatch.`,
      );
    }
    if (sha256Hex(bin.bytes) !== bin.sha256) {
      throw new DesignCapabilityError(
        'INTEGRITY',
        false,
        `Attachment ${bin.attachmentId} SHA-256 verification failed.`,
      );
    }
    aggregateBytes += bin.bytes.byteLength;
    if (aggregateBytes > MAX_AGGREGATE_UNDERSTANDING_BYTES) {
      throw new DesignCapabilityError(
        'CAPABILITY',
        false,
        'Aggregate understanding attachment bytes exceed 12 MiB limit.',
      );
    }
  }
}

function validateQualityAttachments(
  input: QualityAssessmentInput,
  attachments: readonly DesignAiAttachmentBinary[],
): void {
  for (const bin of attachments) {
    if (bin.bytes.byteLength < 1 || bin.bytes.byteLength > MAX_OUTPUT_BYTES_FOR_QUALITY) {
      throw new DesignCapabilityError('CAPABILITY', false, 'Quality attachment size out of bounds.');
    }
    if (sha256Hex(bin.bytes) !== bin.sha256) {
      throw new DesignCapabilityError('INTEGRITY', false, 'Quality attachment SHA-256 mismatch.');
    }
  }
  void input;
}

const MAX_OUTPUT_BYTES_FOR_QUALITY = 16_777_216;

export interface GuardedDesignAiCapabilitiesOptions {
  readonly mode: DesignAiMode | 'managed';
  readonly services?: Readonly<DesignAiServicesConfig>;
  readonly keyResolver?: Pick<ProviderKeyResolver, 'resolve'>;
  readonly healthRecorder?: ProviderHealthRecorder;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly cache?: DesignAiDigestCache;
  readonly clock?: () => Date;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly retryBaseDelayMs?: number;
  readonly maxRetryAfterMs?: number;
}

interface GuardedDeps {
  readonly inner: DesignAiCapabilitiesPort;
  readonly mode: DesignAiMode | 'managed';
  readonly services: Readonly<DesignAiServicesConfig>;
  readonly keyResolver?: Pick<ProviderKeyResolver, 'resolve'>;
  readonly healthRecorder?: ProviderHealthRecorder;
  readonly fetchImpl?: typeof globalThis.fetch;
  readonly cache?: DesignAiDigestCache;
  readonly clock: () => Date;
  readonly sleep: (ms: number) => Promise<void>;
  readonly retryBaseDelayMs: number;
  readonly maxRetryAfterMs: number;
}

const guardedDepsMap = new WeakMap<GuardedDesignAiCapabilities, GuardedDeps>();

/**
 * Guardrail decorator enforcing live credentials, stage deadlines, bounded retries,
 * attachment caps, Ajv 2020 schema validation, 24h scoped digest caching, and secret redaction.
 */
export class GuardedDesignAiCapabilities implements DesignAiCapabilitiesPort {
  constructor(
    inner: DesignAiCapabilitiesPort,
    options: GuardedDesignAiCapabilitiesOptions,
  ) {
    guardedDepsMap.set(this, {
      inner,
      mode: options.mode,
      services: options.services ?? {},
      keyResolver: options.keyResolver,
      healthRecorder: options.healthRecorder,
      fetchImpl: options.fetchImpl,
      cache: options.cache,
      clock: options.clock ?? (() => new Date()),
      sleep: options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
      retryBaseDelayMs: options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS,
      maxRetryAfterMs: options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS,
    });
  }

  private deps(): GuardedDeps {
    return guardedDepsMap.get(this)!;
  }

  toJSON(): Record<string, never> {
    return {};
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return 'GuardedDesignAiCapabilities {}';
  }

  async resolveProviderExecutionContext(providerId: AiProviderId): Promise<ResolvedProviderExecutionContext> {
    const deps = this.deps();
    return resolveProviderExecutionContext(providerId, {
      keyResolver: deps.keyResolver,
      healthRecorder: deps.healthRecorder,
      fetchImpl: deps.fetchImpl,
      clock: deps.clock,
    });
  }

  private async runGuardedStage<T>(params: {
    readonly service: DesignAiServiceId;
    readonly inputDigest: string;
    readonly validator: ValidateFunction;
    readonly options?: DesignAiCallOptions;
    readonly preValidate?: () => void;
    readonly invoke: (callOptions: DesignAiCallOptions) => Promise<T>;
  }): Promise<T> {
    const deps = this.deps();
    const serviceConfig: DesignAiServiceConfig | undefined = deps.services[params.service];
    const secretsToRedact: string[] = [];

    if (params.options?.signal?.aborted) {
      throw new DesignCapabilityError('CANCELLED', false, 'AI capability request was already aborted.');
    }

    params.preValidate?.();

    let resolvedContext: ResolvedProviderExecutionContext | undefined;
    if (deps.mode === 'live') {
      if (!serviceConfig) {
        throw new DesignCapabilityError(
          'CONFIG',
          false,
          `Live AI service '${params.service}' is not configured.`,
        );
      }
      if (!deps.keyResolver) {
        throw new DesignCapabilityError(
          'AUTH',
          false,
          `ProviderKeyResolver is required in live mode for '${serviceConfig.providerId}'.`,
        );
      }
      resolvedContext = await this.resolveProviderExecutionContext(serviceConfig.providerId);
      if (!resolvedContext.apiKey) {
        throw new DesignCapabilityError(
          'AUTH',
          false,
          `Missing API key for provider '${serviceConfig.providerId}'.`,
        );
      }
      secretsToRedact.push(resolvedContext.apiKey);
    } else if (serviceConfig) {
      resolvedContext = await this.resolveProviderExecutionContext(serviceConfig.providerId);
      if (resolvedContext.apiKey) {
        secretsToRedact.push(resolvedContext.apiKey);
      }
    }

    const modelRevision = serviceConfig?.modelRevision ?? 'default';
    const configDigest = canonicalDigest(
      serviceConfig
        ? {
          maxInvocations: serviceConfig.maxInvocations ?? DEFAULT_MAX_INVOCATIONS,
          mode: deps.mode,
          modelId: serviceConfig.modelId,
          modelRevision: serviceConfig.modelRevision,
          providerId: serviceConfig.providerId,
          service: params.service,
          timeoutMs: serviceConfig.timeoutMs ?? defaultTimeoutForService(params.service),
        }
        : { mode: deps.mode, service: params.service },
    );

    const cacheKeyInput = {
      mode: deps.mode,
      ownerScope: params.options?.ownerScope,
      capability: params.service,
      inputDigest: params.inputDigest,
      modelRevision,
      configDigest,
    };

    if (deps.cache && !params.options?.bypassCache) {
      const cached = deps.cache.get<T>(cacheKeyInput);
      if (cached !== undefined) {
        return cached;
      }
    }

    const maxInvocations = deps.mode === 'managed' ? 1 : Math.min(
      DEFAULT_MAX_INVOCATIONS,
      Math.max(1, serviceConfig?.maxInvocations ?? DEFAULT_MAX_INVOCATIONS),
    );
    const timeoutMs = serviceConfig?.timeoutMs ?? defaultTimeoutForService(params.service);

    let lastError: DesignCapabilityError | undefined;
    for (let attempt = 1; attempt <= maxInvocations; attempt += 1) {
      const attemptController = new AbortController();
      let timedOut = false;

      const onCallerAbort = () => {
        attemptController.abort(params.options?.signal?.reason);
      };
      params.options?.signal?.addEventListener('abort', onCallerAbort, { once: true });

      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          const timeoutErr = new DesignCapabilityError(
            'TIMEOUT',
            true,
            `${params.service} exceeded ${timeoutMs}ms budget.`,
          );
          attemptController.abort(timeoutErr);
          reject(timeoutErr);
        }, timeoutMs);
        timer.unref?.();
      });

      try {
        const execDeps = {
          ...(serviceConfig ? { providerId: serviceConfig.providerId, modelId: serviceConfig.modelId, modelRevision: serviceConfig.modelRevision } : {}),
          ...(resolvedContext?.apiKey !== undefined ? { apiKey: resolvedContext.apiKey } : {}),
          ...(resolvedContext?.observedFetch !== undefined ? { observedFetch: resolvedContext.observedFetch } : {}),
          deadlineMs: timeoutMs,
        };

        const rawResult = await Promise.race([
          runWithStructuredProviderExecutionDeps(execDeps, () =>
            params.invoke({
              ...params.options,
              signal: attemptController.signal,
            }),
          ),
          timeoutPromise,
        ]);

        if (!params.validator(rawResult)) {
          const issues = (params.validator.errors ?? []).slice(0, 6).map((err) => ({
            instancePath: err.instancePath,
            keyword: err.keyword,
            message: err.message,
          }));
          process.stderr.write(`${JSON.stringify({
            level: 'warn',
            event: 'design_ai_capability_schema_rejected',
            service: params.service,
            jobId: params.options?.jobId ?? null,
            issues,
          })}\n`);
          throw new DesignCapabilityError(
            'BAD_OUTPUT',
            false,
            `AI capability '${params.service}' output failed schema validation.`,
          );
        }

        if (deps.cache) {
          deps.cache.set(cacheKeyInput, rawResult, serviceConfig?.cacheTtlMs);
        }
        return rawResult;
      } catch (rawErr) {
        const normalized = normalizeCapabilityError(
          rawErr,
          params.options?.signal,
          timedOut,
          secretsToRedact,
        );
        lastError = normalized;

        const canRetry =
          attempt < maxInvocations
          && normalized.retryable
          && RETRYABLE_CATEGORIES.has(normalized.category);
        if (!canRetry) {
          throw normalized;
        }

        const rawDelay = normalized.retryAfterMs ?? deps.retryBaseDelayMs;
        const cappedDelay = Math.max(0, Math.min(rawDelay, deps.maxRetryAfterMs));
        await deps.sleep(cappedDelay);
      } finally {
        if (timer !== undefined) {
          clearTimeout(timer);
        }
        params.options?.signal?.removeEventListener('abort', onCallerAbort);
      }
    }

    throw lastError ?? new DesignCapabilityError('UNAVAILABLE', false, 'AI capability invocation failed.');
  }

  async understandProduct(
    input: ProductUnderstandingInput,
    attachments: readonly DesignAiAttachmentBinary[],
    options?: DesignAiCallOptions,
  ): Promise<ProductUnderstandingResult> {
    const { inner } = this.deps();
    let capturedIntelligence: ProductUnderstandingResult['intelligence'];
    const baseResult = await this.runGuardedStage<ProductUnderstandingResult>({
      service: 'product-understanding',
      inputDigest: input.inputDigest,
      validator: aiValidators.ProductUnderstandingResult,
      options,
      preValidate: () => validateUnderstandingAttachments(input, attachments),
      invoke: async (callOptions) => {
        const res = await inner.understandProduct(input, attachments, callOptions);
        const { intelligence, ...wireResult } = res;
        if (intelligence !== undefined) {
          try {
            capturedIntelligence = normalizeAndValidateProductIntelligenceV2({
              raw: intelligence,
              allowedMediaIds: input.references.map((r) => r.mediaId),
              canonicalFacts: wireResult.facts,
              userProduct: {
                brand: input.product.brand,
                name: input.product.name,
                category: input.product.category,
              },
            });
          } catch (error) {
            throw new DesignCapabilityError(
              'BAD_OUTPUT',
              false,
              error instanceof Error ? error.message : 'Product Intelligence V2 validation failed.',
            );
          }
        } else {
          capturedIntelligence = undefined;
        }
        return wireResult;
      },
    });
    return capturedIntelligence ? { ...baseResult, intelligence: capturedIntelligence } : baseResult;
  }

  async planCampaign(
    input: CampaignPlannerInput,
    options?: DesignAiCallOptions,
  ): Promise<CampaignPlannerResult> {
    const { inner } = this.deps();
    return this.runGuardedStage<CampaignPlannerResult>({
      service: 'campaign-planner',
      inputDigest: input.inputDigest,
      validator: aiValidators.CampaignPlannerResult,
      options,
      invoke: (callOptions) => inner.planCampaign(input, callOptions),
    });
  }

  async planAdaptiveCampaign(
    input: AdaptiveCampaignPlannerInput,
    options?: DesignAiCallOptions,
  ): Promise<AdaptiveCampaignPlannerResult> {
    const { inner } = this.deps();
    if (!inner.planAdaptiveCampaign) {
      throw new DesignCapabilityError(
        'CAPABILITY',
        false,
        'Adaptive campaign planner capability is not configured on the underlying AI adapter.',
      );
    }
    return inner.planAdaptiveCampaign(input, options);
  }

  async writeMarketingContent(
    input: MarketingContentInput,
    options?: DesignAiCallOptions,
  ): Promise<MarketingContentResult> {
    const { inner } = this.deps();
    return this.runGuardedStage<MarketingContentResult>({
      service: 'marketing-content',
      inputDigest: input.inputDigest,
      validator: aiValidators.MarketingContentResult,
      options,
      invoke: (callOptions) => inner.writeMarketingContent(input, callOptions),
    });
  }

  async assessQuality(
    input: QualityAssessmentInput,
    attachments: readonly DesignAiAttachmentBinary[],
    options?: DesignAiCallOptions,
  ): Promise<QualityAssessmentResult> {
    const { inner } = this.deps();
    return this.runGuardedStage<QualityAssessmentResult>({
      service: 'creative-quality',
      inputDigest: input.inputDigest,
      validator: aiValidators.QualityAssessmentResult,
      options,
      preValidate: () => validateQualityAttachments(input, attachments),
      invoke: (callOptions) => inner.assessQuality(input, attachments, callOptions),
    });
  }

  async compileImagePrompt(
    input: CompilerInput,
    options?: DesignAiCallOptions,
  ): Promise<ImageGenerationSpec> {
    const { inner } = this.deps();
    const spec = await inner.compileImagePrompt(input, options);
    if (!aiValidators.ImageGenerationSpec(spec)) {
      throw new DesignCapabilityError(
        'BAD_OUTPUT',
        false,
        'Compiled image generation spec failed schema validation.',
      );
    }
    return spec;
  }
}
