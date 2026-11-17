import { createHash } from 'node:crypto';
import type { QwenChatConfig } from '../../../../ai/providers/qwen-chat';
import { QwenCreativeAngleProvider } from '../../../../ai/providers/creative-angle-qwen';
import { QwenControlScriptProvider } from '../../../../ai/providers/control-script-qwen';
import { GeminiControlScriptProvider, geminiModelId } from '../../../../ai/providers/control-script-gemini';
import {
  CredentialDecryptError,
  createObservedFetch,
  type AiProviderId,
  type ProviderHealthRecorder,
  type ProviderKeyResolver,
} from '../../modules/ai-credentials';
import { createFakeScriptProvider, wrapControlScriptProvider, type ScriptProvider } from '../../modules/control-script';
import {
  ProviderNotConfiguredError,
  fixedProviderSource,
  type ProviderSelection,
  type ProviderSource,
} from '../../shared/kernel/provider-source';
import { FakeCreativeAngleProvider, type CreativeAngleProvider } from './creative-angle';
import { orderedModelRouteConfigs } from './model-route';
import { OpenAiProductIntelligenceProvider } from './openai-product-intelligence';
import { FakeProductIntelligenceProvider, type ProductIntelligenceProvider } from './product-intelligence';
import { QwenProductIntelligenceProvider } from './qwen-product-intelligence';

export interface AiProviderSourceDeps {
  readonly resolver: Pick<ProviderKeyResolver, 'resolve'>;
  readonly healthRecorder: ProviderHealthRecorder;
  readonly fetch?: typeof globalThis.fetch;
  readonly clock?: () => Date;
}

function keyFingerprint(apiKey: string): string {
  return createHash('sha256').update(apiKey).digest('hex');
}

async function safeRecordNotConfigured(
  recorder: ProviderHealthRecorder,
  provider: AiProviderId,
  clock: () => Date,
): Promise<void> {
  try {
    await recorder.record(provider, 'not_configured', clock());
  } catch {
    // Health recording is best-effort (E4).
  }
}

function createMemoizedFactory<T>(
  provider: AiProviderId,
  deps: AiProviderSourceDeps,
  factory: (apiKey: string, observedFetch: typeof globalThis.fetch) => T,
): (apiKey: string) => T {
  let cached: { digest: string; instance: T } | undefined;
  const clock = deps.clock ?? (() => new Date());
  return (apiKey: string) => {
    const digest = keyFingerprint(apiKey);
    if (cached && cached.digest === digest) return cached.instance;
    const observedFetch = createObservedFetch(provider, deps.healthRecorder, deps.fetch, clock);
    const instance = factory(apiKey, observedFetch);
    cached = { digest, instance };
    return instance;
  };
}

async function resolveProviderKey(
  deps: AiProviderSourceDeps,
  provider: AiProviderId,
): Promise<string | undefined> {
  const clock = deps.clock ?? (() => new Date());
  let resolved;
  try {
    resolved = await deps.resolver.resolve(provider);
  } catch (error) {
    if (error instanceof CredentialDecryptError) {
      await safeRecordNotConfigured(deps.healthRecorder, provider, clock);
    }
    throw error;
  }
  if (!resolved) {
    await safeRecordNotConfigured(deps.healthRecorder, provider, clock);
    return undefined;
  }
  return resolved.apiKey;
}

function createSingleProviderSource<T>(
  provider: AiProviderId,
  deps: AiProviderSourceDeps,
  factory: (apiKey: string, observedFetch: typeof globalThis.fetch) => T,
): ProviderSource<T> {
  const getInstance = createMemoizedFactory(provider, deps, factory);
  return {
    simulated: false,
    async acquire(): Promise<ProviderSelection<T>> {
      const apiKey = await resolveProviderKey(deps, provider);
      if (!apiKey) {
        throw new ProviderNotConfiguredError([provider]);
      }
      return {
        primary: getInstance(apiKey),
        backups: [],
        routed: false,
      };
    },
  };
}

function createAutoProviderSource<T>(
  step: 'product' | 'angle' | 'script',
  deps: AiProviderSourceDeps,
  factory: (config: QwenChatConfig) => T,
): ProviderSource<T> {
  const slots = new Map<string, (apiKey: string) => T>();

  return {
    simulated: false,
    async acquire(): Promise<ProviderSelection<T>> {
      const settled = await Promise.allSettled([
        resolveProviderKey(deps, 'xkiro'),
        resolveProviderKey(deps, 'groq'),
      ]);
      for (const item of settled) {
        if (item.status === 'rejected') throw item.reason;
      }
      const xkiro = settled[0].status === 'fulfilled' ? settled[0].value : undefined;
      const groq = settled[1].status === 'fulfilled' ? settled[1].value : undefined;
      const configs = orderedModelRouteConfigs(step, { xkiro, groq });
      if (!configs.length) {
        throw new ProviderNotConfiguredError(['xkiro', 'groq']);
      }

      const instances = configs.map(config => {
        const slotKey = config.transport ?? 'flash';
        const providerId: AiProviderId = config.transport === 'groq' ? 'groq' : 'xkiro';
        let getInstance = slots.get(slotKey);
        if (!getInstance) {
          getInstance = createMemoizedFactory(
            providerId,
            deps,
            (apiKey, observedFetch) => factory({ ...config, apiKey, fetch: observedFetch }),
          );
          slots.set(slotKey, getInstance);
        }
        return getInstance(config.apiKey);
      });

      return {
        primary: instances[0]!,
        backups: instances.slice(1),
        routed: true,
      };
    },
  };
}

export function createProductProviderSource(
  env: NodeJS.ProcessEnv,
  deps: AiProviderSourceDeps,
): ProviderSource<ProductIntelligenceProvider> {
  const selected = env.RECUT_AI_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return fixedProviderSource(new FakeProductIntelligenceProvider());
  if (selected === 'qwen') {
    return createSingleProviderSource('xkiro', deps, (apiKey, fetch) => new QwenProductIntelligenceProvider({ apiKey, fetch }));
  }
  if (selected === 'groq') {
    return createSingleProviderSource(
      'groq',
      deps,
      (apiKey, fetch) => new QwenProductIntelligenceProvider({ apiKey, transport: 'groq', fetch }),
    );
  }
  if (selected === 'auto') {
    return createAutoProviderSource('product', deps, config => new QwenProductIntelligenceProvider(config));
  }
  if (selected !== 'openai') throw new Error(`Unsupported RECUT_AI_PROVIDER: ${selected}`);
  const model = env.RECUT_OPENAI_MODEL?.trim();
  if (!model) throw new Error('RECUT_OPENAI_MODEL is required when RECUT_AI_PROVIDER=openai.');
  return createSingleProviderSource(
    'openai',
    deps,
    (apiKey, fetch) => new OpenAiProductIntelligenceProvider({ apiKey, model, fetch }),
  );
}

export function createAngleProviderSource(
  env: NodeJS.ProcessEnv,
  deps: AiProviderSourceDeps,
): ProviderSource<CreativeAngleProvider> {
  const selected = env.RECUT_ANGLE_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return fixedProviderSource(new FakeCreativeAngleProvider());
  if (selected === 'qwen') {
    return createSingleProviderSource('xkiro', deps, (apiKey, fetch) => new QwenCreativeAngleProvider({ apiKey, fetch }));
  }
  if (selected === 'groq') {
    return createSingleProviderSource(
      'groq',
      deps,
      (apiKey, fetch) => new QwenCreativeAngleProvider({ apiKey, transport: 'groq', fetch }),
    );
  }
  if (selected === 'auto') {
    return createAutoProviderSource('angle', deps, config => new QwenCreativeAngleProvider(config));
  }
  throw new Error(`Unsupported RECUT_ANGLE_PROVIDER: ${selected}`);
}

export function createScriptProviderSource(
  env: NodeJS.ProcessEnv,
  deps: AiProviderSourceDeps,
): ProviderSource<ScriptProvider> {
  const selected = env.RECUT_SCRIPT_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return fixedProviderSource(createFakeScriptProvider());
  if (selected === 'qwen') {
    return createSingleProviderSource(
      'xkiro',
      deps,
      (apiKey, fetch) => wrapControlScriptProvider(new QwenControlScriptProvider({ apiKey, fetch })),
    );
  }
  if (selected === 'groq') {
    return createSingleProviderSource(
      'groq',
      deps,
      (apiKey, fetch) => wrapControlScriptProvider(new QwenControlScriptProvider({ apiKey, transport: 'groq', fetch })),
    );
  }
  if (selected === 'auto') {
    return createAutoProviderSource('script', deps, config => wrapControlScriptProvider(new QwenControlScriptProvider(config)));
  }
  if (selected !== 'gemini') throw new Error('RECUT_SCRIPT_PROVIDER must be fake, qwen, groq or gemini.');

  const model = env.RECUT_GEMINI_MODEL?.trim();
  const outputMode = env.RECUT_GEMINI_OUTPUT_MODE?.trim().toLowerCase() || 'prompt';
  if (!model) throw new Error('RECUT_GEMINI_MODEL is required when RECUT_SCRIPT_PROVIDER=gemini.');
  if (!geminiModelId(model)) throw new Error('Gemini Control Script configuration is invalid.');
  if (outputMode !== 'schema' && outputMode !== 'prompt') {
    throw new Error('RECUT_GEMINI_OUTPUT_MODE must be schema or prompt.');
  }
  return createSingleProviderSource(
    'gemini',
    deps,
    (apiKey, fetch) => wrapControlScriptProvider(new GeminiControlScriptProvider({ apiKey, model, outputMode, fetch })),
  );
}
