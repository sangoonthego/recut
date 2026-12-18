import { publicClient } from '@/api/client';
import type { components } from '../../../../contracts/generated/public';
import type {
  AiProviderId,
  AiProviderKeyTestResultData,
  AiProviderListData,
  AiProviderStatusData,
} from '../model/admin-types';

function mapProviderStatus(dto: components['schemas']['AiProviderStatus']): AiProviderStatusData {
  return {
    provider: dto.provider,
    label: dto.label,
    configured: dto.configured,
    source: dto.source,
    last4: dto.last4,
    updatedAt: dto.updatedAt,
    updatedBy: dto.updatedBy,
    health: dto.health ? {
      state: dto.health.state,
      lastOkAt: dto.health.lastOkAt,
      lastErrorAt: dto.health.lastErrorAt,
      lastErrorCategory: dto.health.lastErrorCategory,
    } : null,
    usedBy: [...dto.usedBy],
  };
}

export async function listAdminAiProviders(signal?: AbortSignal): Promise<AiProviderListData> {
  const dto = await publicClient('get', '/api/v1/admin/ai-providers', { signal });
  return {
    storeEnabled: dto.storeEnabled,
    providers: dto.providers.map(mapProviderStatus),
  };
}

/**
 * Imperative secret-bearing write: never stored in TanStack Query mutation cache or localStorage.
 * Strict body shape matches AiProviderKeyInput; omits undefined reason.
 */
export async function putAdminAiProviderKey(
  provider: AiProviderId,
  input: { apiKey: string; verify: boolean; reason?: string },
  signal?: AbortSignal,
): Promise<AiProviderStatusData> {
  const trimmedReason = input.reason?.trim();
  const body: components['schemas']['AiProviderKeyInput'] = {
    apiKey: input.apiKey,
    verify: input.verify,
    ...(trimmedReason ? { reason: trimmedReason } : {}),
  };
  const dto = await publicClient('put', '/api/v1/admin/ai-providers/{provider}/key', {
    params: { provider },
    body,
    signal,
  });
  return mapProviderStatus(dto);
}

/** Removes the DB key so resolution falls back to .env if configured. Sends no query or body. */
export async function deleteAdminAiProviderKey(
  provider: AiProviderId,
  signal?: AbortSignal,
): Promise<AiProviderStatusData> {
  const dto = await publicClient('delete', '/api/v1/admin/ai-providers/{provider}/key', {
    params: { provider },
    signal,
  });
  return mapProviderStatus(dto);
}

/** Explicit probe: sends `{}` for active key or `{ apiKey }` for unsaved candidate without saving. */
export async function testAdminAiProviderKey(
  provider: AiProviderId,
  input: { apiKey?: string },
  signal?: AbortSignal,
): Promise<AiProviderKeyTestResultData> {
  const body: components['schemas']['AiProviderKeyTestInput'] =
    input.apiKey !== undefined ? { apiKey: input.apiKey } : {};
  const dto = await publicClient('post', '/api/v1/admin/ai-providers/{provider}/test', {
    params: { provider },
    body,
    signal,
  });
  return {
    provider: dto.provider,
    result: dto.result,
    testedAt: dto.testedAt,
  };
}
