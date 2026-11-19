import { last4Of, validateProviderId } from '../domain/api-key';
import { CredentialDecryptError, InvalidCredentialInputError } from '../domain/errors';
import { providerLabel, type AiProviderStep } from '../domain/provider-catalog';
import type { ProviderHealthState } from '../domain/provider-health';
import { AI_PROVIDER_IDS, type AiProviderId } from '../domain/provider-id';
import type { CredentialService } from './credential-service';
import type { KeyProbe, KeyProbeOutcome } from './ports/key-probe';
import type { CredentialStore, StoredCredential } from './ports/credential-store';
import type { ProviderHealthReader, ProviderHealthSnapshot } from './ports/provider-health-reader';
import type { ProviderHealthRecorder } from './ports/provider-health-recorder';
import type { ProviderKeyResolver } from './provider-key-resolver';
import type { SlidingWindowRateLimiter } from './rate-limiter';

export class AiProviderAdminError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AiProviderAdminError';
  }
}

export interface AiProviderHealthDto {
  readonly state: ProviderHealthState;
  readonly lastOkAt: string | null;
  readonly lastErrorAt: string | null;
  readonly lastErrorCategory: ProviderHealthState | null;
}

export interface AiProviderStatusDto {
  readonly provider: AiProviderId;
  readonly label: string;
  readonly configured: boolean;
  readonly source: 'db' | 'env' | 'none';
  readonly last4: string | null;
  readonly updatedAt: string | null;
  readonly updatedBy: string | null;
  readonly health: AiProviderHealthDto | null;
  readonly usedBy: readonly AiProviderStep[];
}

export interface AiProviderListDto {
  readonly storeEnabled: boolean;
  readonly providers: readonly AiProviderStatusDto[];
}

export interface AiProviderKeyTestResultDto {
  readonly provider: AiProviderId;
  readonly result: KeyProbeOutcome;
  readonly testedAt: string;
}

export interface SetAdminProviderKeyInput {
  readonly apiKey: string;
  readonly verify?: boolean;
  readonly reason?: string;
}

export interface TestAdminProviderKeyInput {
  readonly apiKey?: string;
}

export interface AiProviderAdminServiceDeps {
  readonly credentials: CredentialService | null;
  readonly store: Pick<CredentialStore, 'list' | 'get'> | null;
  readonly resolver: Pick<ProviderKeyResolver, 'resolve' | 'invalidate'>;
  readonly healthReader: ProviderHealthReader | null;
  readonly healthRecorder: ProviderHealthRecorder | null;
  readonly probe: KeyProbe;
  readonly envKeys: Partial<Record<AiProviderId, string>>;
  readonly usage: Readonly<Record<AiProviderId, readonly AiProviderStep[]>>;
  readonly rateLimiter: SlidingWindowRateLimiter;
  readonly clock?: () => Date;
}

function normalizeEnvKeys(raw: Partial<Record<AiProviderId, string>>): Partial<Record<AiProviderId, string>> {
  const out: Partial<Record<AiProviderId, string>> = {};
  for (const id of AI_PROVIDER_IDS) {
    const trimmed = raw[id]?.trim();
    if (trimmed) out[id] = trimmed;
  }
  return out;
}

function safeEnvLast4(envKey: string): string | null {
  try {
    return last4Of(envKey);
  } catch {
    const tail = envKey.slice(-4);
    return /^[\x21-\x7E]{4}$/.test(tail) ? tail : null;
  }
}

function mapHealthDto(snapshot: ProviderHealthSnapshot | undefined): AiProviderHealthDto | null {
  if (!snapshot) return null;
  return {
    state: snapshot.state,
    lastOkAt: snapshot.lastOkAt?.toISOString() ?? null,
    lastErrorAt: snapshot.lastErrorAt?.toISOString() ?? null,
    lastErrorCategory: snapshot.lastErrorCategory,
  };
}

export class AiProviderAdminService {
  private readonly credentials: CredentialService | null;
  private readonly store: Pick<CredentialStore, 'list' | 'get'> | null;
  private readonly resolver: Pick<ProviderKeyResolver, 'resolve' | 'invalidate'>;
  private readonly healthReader: ProviderHealthReader | null;
  private readonly healthRecorder: ProviderHealthRecorder | null;
  private readonly probe: KeyProbe;
  private readonly envKeys: Partial<Record<AiProviderId, string>>;
  private readonly usage: Readonly<Record<AiProviderId, readonly AiProviderStep[]>>;
  private readonly rateLimiter: SlidingWindowRateLimiter;
  private readonly clock: () => Date;

  constructor(deps: AiProviderAdminServiceDeps) {
    this.credentials = deps.credentials;
    this.store = deps.store;
    this.resolver = deps.resolver;
    this.healthReader = deps.healthReader;
    this.healthRecorder = deps.healthRecorder;
    this.probe = deps.probe;
    this.envKeys = normalizeEnvKeys(deps.envKeys);
    this.usage = deps.usage;
    this.rateLimiter = deps.rateLimiter;
    this.clock = deps.clock ?? (() => new Date());
  }

  private get storeEnabled(): boolean {
    return this.credentials !== null;
  }

  private buildStatus(
    provider: AiProviderId,
    cred: StoredCredential | null | undefined,
    health: ProviderHealthSnapshot | undefined,
  ): AiProviderStatusDto {
    const envKey = this.envKeys[provider];
    if (this.storeEnabled && cred) {
      return {
        provider,
        label: providerLabel(provider),
        configured: true,
        source: 'db',
        last4: cred.last4,
        updatedAt: cred.updatedAt.toISOString(),
        updatedBy: cred.updatedBy,
        health: mapHealthDto(health),
        usedBy: [...(this.usage[provider] ?? [])],
      };
    }

    if (envKey) {
      return {
        provider,
        label: providerLabel(provider),
        configured: true,
        source: 'env',
        last4: safeEnvLast4(envKey),
        updatedAt: null,
        updatedBy: null,
        health: this.storeEnabled ? mapHealthDto(health) : null,
        usedBy: [...(this.usage[provider] ?? [])],
      };
    }

    return {
      provider,
      label: providerLabel(provider),
      configured: false,
      source: 'none',
      last4: null,
      updatedAt: null,
      updatedBy: null,
      health: this.storeEnabled ? mapHealthDto(health) : null,
      usedBy: [...(this.usage[provider] ?? [])],
    };
  }

  private async getStatus(provider: AiProviderId): Promise<AiProviderStatusDto> {
    const [cred, health] = await Promise.all([
      this.storeEnabled && this.store ? this.store.get(provider) : Promise.resolve(null),
      this.storeEnabled && this.healthReader ? this.healthReader.get(provider) : Promise.resolve(undefined),
    ]);
    return this.buildStatus(provider, cred, health);
  }

  async list(): Promise<AiProviderListDto> {
    const [creds, healths] = await Promise.all([
      this.storeEnabled && this.store ? this.store.list() : Promise.resolve([] as StoredCredential[]),
      this.storeEnabled && this.healthReader ? this.healthReader.list() : Promise.resolve([] as ProviderHealthSnapshot[]),
    ]);

    const credByProvider = new Map(creds.map((item) => [item.provider, item] as const));
    const healthByProvider = new Map(healths.map((item) => [item.provider, item] as const));

    return {
      storeEnabled: this.storeEnabled,
      providers: AI_PROVIDER_IDS.map((provider) =>
        this.buildStatus(provider, credByProvider.get(provider), healthByProvider.get(provider)),
      ),
    };
  }

  async setKey(
    actorUserId: string,
    providerId: AiProviderId,
    input: SetAdminProviderKeyInput,
  ): Promise<AiProviderStatusDto> {
    if (!this.credentials || !this.store) {
      throw new AiProviderAdminError(503, 'CREDENTIAL_STORE_DISABLED', 'Credential store is disabled.');
    }

    let provider: AiProviderId;
    try {
      provider = validateProviderId(providerId);
    } catch (error) {
      if (error instanceof InvalidCredentialInputError) {
        throw new AiProviderAdminError(422, 'VALIDATION_ERROR', 'Invalid AI provider key request.');
      }
      throw error;
    }

    const verify = input.verify ?? true;
    let verifiedHealth: 'ok' | 'quota_limited' | undefined;
    if (verify) {
      const probeResult = await this.probe.probe(provider, input.apiKey);
      if (probeResult.result === 'auth_rejected') {
        throw new AiProviderAdminError(422, 'AI_KEY_REJECTED', 'Upstream provider rejected the API key.');
      }
      if (probeResult.result === 'upstream_unavailable') {
        throw new AiProviderAdminError(
          503,
          'AI_KEY_VERIFY_UNAVAILABLE',
          'Unable to verify API key with upstream provider.',
        );
      }
      verifiedHealth = probeResult.result;
    }

    try {
      await this.credentials.setKey({
        provider,
        apiKey: input.apiKey,
        actorUserId,
        verified: verify,
        reason: input.reason ?? null,
      });
    } catch (error) {
      if (error instanceof InvalidCredentialInputError) {
        throw new AiProviderAdminError(422, 'VALIDATION_ERROR', 'Invalid AI provider key request.');
      }
      throw error;
    }

    this.resolver.invalidate(provider);

    if (verify && verifiedHealth && this.healthRecorder) {
      await this.healthRecorder.record(provider, verifiedHealth, this.clock());
    }

    return this.getStatus(provider);
  }

  async removeKey(actorUserId: string, providerId: AiProviderId): Promise<AiProviderStatusDto> {
    if (!this.credentials || !this.store) {
      throw new AiProviderAdminError(503, 'CREDENTIAL_STORE_DISABLED', 'Credential store is disabled.');
    }

    let provider: AiProviderId;
    try {
      provider = validateProviderId(providerId);
      await this.credentials.removeKey({
        provider,
        actorUserId,
        reason: null,
      });
    } catch (error) {
      if (error instanceof InvalidCredentialInputError) {
        throw new AiProviderAdminError(422, 'VALIDATION_ERROR', 'Invalid AI provider key request.');
      }
      throw error;
    }

    this.resolver.invalidate(provider);
    return this.getStatus(provider);
  }

  recordInvalidTestAttempt(actorUserId: string): void {
    this.rateLimiter.record(actorUserId);
  }

  async test(
    actorUserId: string,
    providerId: AiProviderId,
    input: TestAdminProviderKeyInput,
  ): Promise<AiProviderKeyTestResultDto> {
    if (!this.rateLimiter.consume(actorUserId)) {
      throw new AiProviderAdminError(429, 'RATE_LIMITED', 'Too many AI provider key test requests.');
    }

    let provider: AiProviderId;
    try {
      provider = validateProviderId(providerId);
    } catch (error) {
      if (error instanceof InvalidCredentialInputError) {
        throw new AiProviderAdminError(422, 'VALIDATION_ERROR', 'Invalid AI provider key request.');
      }
      throw error;
    }

    if (input.apiKey !== undefined) {
      const probeResult = await this.probe.probe(provider, input.apiKey);
      return {
        provider,
        result: probeResult.result,
        testedAt: this.clock().toISOString(),
      };
    }

    let activeKey: string | undefined;
    if (this.storeEnabled) {
      try {
        activeKey = (await this.resolver.resolve(provider))?.apiKey;
      } catch (error) {
        if (error instanceof CredentialDecryptError) {
          throw new AiProviderAdminError(409, 'AI_PROVIDER_NOT_CONFIGURED', 'AI provider key is not configured.');
        }
        throw error;
      }
    } else {
      activeKey = this.envKeys[provider];
    }

    if (!activeKey) {
      throw new AiProviderAdminError(409, 'AI_PROVIDER_NOT_CONFIGURED', 'AI provider key is not configured.');
    }

    const probeResult = await this.probe.probe(provider, activeKey);
    if (this.storeEnabled && this.healthRecorder) {
      await this.healthRecorder.record(provider, probeResult.result, this.clock());
    }

    return {
      provider,
      result: probeResult.result,
      testedAt: this.clock().toISOString(),
    };
  }
}
