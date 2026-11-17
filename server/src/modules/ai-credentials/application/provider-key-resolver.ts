import { AI_PROVIDER_IDS, type AiProviderId } from '../domain/provider-id';

export interface ResolvedKey {
  readonly apiKey: string;
  readonly source: 'db' | 'env';
}

export interface ProviderKeyResolverDeps {
  readStored: ((provider: AiProviderId) => Promise<{ apiKey: string } | null>) | null;
  envKeys: Partial<Record<AiProviderId, string>>;
  ttlMs?: number;
  clock?: () => number;
}

interface CacheEntry {
  readonly value: ResolvedKey | undefined;
  readonly expiresAt: number;
}

interface ResolverInternalState {
  readonly readStored: ProviderKeyResolverDeps['readStored'];
  readonly envKeys: Partial<Record<AiProviderId, string>>;
  readonly ttlMs: number;
  readonly clock: () => number;
  readonly cache: Map<AiProviderId, CacheEntry>;
  readonly inFlight: Map<AiProviderId, Promise<ResolvedKey | undefined>>;
  readonly epochs: Map<AiProviderId, number>;
}

// Keep decrypted keys outside instance properties so inspect(..., { showHidden: true }) cannot expose them.
const resolverStates = new WeakMap<ProviderKeyResolver, ResolverInternalState>();

function normalizeEnvKeys(raw: Partial<Record<AiProviderId, string>>): Partial<Record<AiProviderId, string>> {
  const normalized: Partial<Record<AiProviderId, string>> = {};
  for (const provider of AI_PROVIDER_IDS) {
    const value = raw[provider]?.trim();
    if (value) normalized[provider] = value;
  }
  return normalized;
}

export class ProviderKeyResolver {
  constructor(deps: ProviderKeyResolverDeps) {
    resolverStates.set(this, {
      readStored: deps.readStored,
      envKeys: normalizeEnvKeys(deps.envKeys),
      ttlMs: deps.ttlMs ?? 30_000,
      clock: deps.clock ?? Date.now,
      cache: new Map(),
      inFlight: new Map(),
      epochs: new Map(),
    });
  }

  async resolve(provider: AiProviderId): Promise<ResolvedKey | undefined> {
    const state = resolverStates.get(this)!;
    const cached = state.cache.get(provider);
    if (cached && state.clock() < cached.expiresAt) {
      return cached.value;
    }

    if (state.readStored === null) {
      const envKey = state.envKeys[provider];
      return envKey ? Object.freeze({ apiKey: envKey, source: 'env' as const }) : undefined;
    }

    const active = state.inFlight.get(provider);
    if (active) return active;

    const startEpoch = state.epochs.get(provider) ?? 0;
    const promise = (async (): Promise<ResolvedKey | undefined> => {
      const stored = await state.readStored!(provider);
      const dbKey = stored?.apiKey.trim();
      let resolved: ResolvedKey | undefined;
      if (dbKey) {
        resolved = Object.freeze({ apiKey: dbKey, source: 'db' as const });
      } else {
        const envKey = state.envKeys[provider];
        if (envKey) {
          resolved = Object.freeze({ apiKey: envKey, source: 'env' as const });
        }
      }

      // Skip caching if invalidate() happened while the read was in flight, so stale reads cannot repopulate cache.
      if ((state.epochs.get(provider) ?? 0) === startEpoch && state.ttlMs > 0) {
        state.cache.set(provider, { value: resolved, expiresAt: state.clock() + state.ttlMs });
      }
      return resolved;
    })().finally(() => {
      if (state.inFlight.get(provider) === promise) {
        state.inFlight.delete(provider);
      }
    });

    state.inFlight.set(provider, promise);
    return promise;
  }

  invalidate(provider?: AiProviderId): void {
    const state = resolverStates.get(this)!;
    if (provider !== undefined) {
      state.epochs.set(provider, (state.epochs.get(provider) ?? 0) + 1);
      state.cache.delete(provider);
      state.inFlight.delete(provider);
      return;
    }
    for (const id of AI_PROVIDER_IDS) {
      state.epochs.set(id, (state.epochs.get(id) ?? 0) + 1);
    }
    state.cache.clear();
    state.inFlight.clear();
  }

  toJSON() {
    return {};
  }

  [Symbol.for('nodejs.util.inspect.custom')]() {
    return 'ProviderKeyResolver {}';
  }
}
