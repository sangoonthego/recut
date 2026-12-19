import { isAiProviderId, type AiProviderId } from '../../../../ai-credentials';
import { DesignCapabilityError } from '../../../application/ports/ai';

export type DesignAiMode = 'fake' | 'live';
export type DesignWorkerMode = 'mock' | 'http';
export type DesignAiServiceId =
  | 'product-understanding'
  | 'campaign-planner'
  | 'marketing-content'
  | 'creative-quality';

export interface DesignAiServiceConfig {
  readonly providerId: AiProviderId;
  readonly modelId: string;
  readonly modelRevision: string;
  readonly timeoutMs?: number;
  readonly maxInvocations?: number;
  readonly cacheTtlMs?: number;
}

export type DesignAiServicesConfig = Partial<Record<DesignAiServiceId, DesignAiServiceConfig>>;

export interface DesignHttpWorkerConfig {
  readonly baseUrl: string;
  readonly expectedHostname: string;
  readonly allowLoopbackHttp: boolean;
}

export interface DesignRuntimeConfigInit {
  readonly aiMode: DesignAiMode;
  readonly aiConfig: Readonly<DesignAiServicesConfig>;
  readonly workerMode: DesignWorkerMode;
  readonly workerHttp?: DesignHttpWorkerConfig;
  readonly workerToken?: string;
}

const VALID_SERVICE_IDS: readonly DesignAiServiceId[] = [
  'product-understanding',
  'campaign-planner',
  'marketing-content',
  'creative-quality',
];

const ACTIVE_MVP_LIVE_SERVICES: readonly DesignAiServiceId[] = [
  'product-understanding',
  'campaign-planner',
  'marketing-content',
];

const workerTokens = new WeakMap<DesignRuntimeConfig, string>();

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === '127.0.0.1'
    || normalized === 'localhost'
    || normalized === '[::1]'
    || normalized === '::1'
  );
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseServiceConfig(serviceId: DesignAiServiceId, raw: unknown): DesignAiServiceConfig {
  if (!isPlainRecord(raw)) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      `RECUT_DESIGN_AI_CONFIG entry for ${serviceId} must be an object.`,
    );
  }
  if (!isAiProviderId(raw.providerId)) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      `RECUT_DESIGN_AI_CONFIG.${serviceId}.providerId is invalid.`,
    );
  }
  const modelId = typeof raw.modelId === 'string' ? raw.modelId.trim() : '';
  if (!modelId) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      `RECUT_DESIGN_AI_CONFIG.${serviceId}.modelId is required.`,
    );
  }
  const modelRevision = typeof raw.modelRevision === 'string' ? raw.modelRevision.trim() : '';
  if (!modelRevision) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      `RECUT_DESIGN_AI_CONFIG.${serviceId}.modelRevision is required.`,
    );
  }

  let timeoutMs: number | undefined;
  if (raw.timeoutMs !== undefined) {
    if (
      typeof raw.timeoutMs !== 'number'
      || !Number.isInteger(raw.timeoutMs)
      || raw.timeoutMs < 1
      || raw.timeoutMs > 300_000
    ) {
      throw new DesignCapabilityError(
        'CONFIG',
        false,
        `RECUT_DESIGN_AI_CONFIG.${serviceId}.timeoutMs must be an integer between 1 and 300000.`,
      );
    }
    timeoutMs = raw.timeoutMs;
  }

  let maxInvocations: number | undefined;
  if (raw.maxInvocations !== undefined) {
    if (
      typeof raw.maxInvocations !== 'number'
      || !Number.isInteger(raw.maxInvocations)
      || raw.maxInvocations < 1
      || raw.maxInvocations > 2
    ) {
      throw new DesignCapabilityError(
        'CONFIG',
        false,
        `RECUT_DESIGN_AI_CONFIG.${serviceId}.maxInvocations must be 1 or 2.`,
      );
    }
    maxInvocations = raw.maxInvocations;
  }

  let cacheTtlMs: number | undefined;
  if (raw.cacheTtlMs !== undefined) {
    if (
      typeof raw.cacheTtlMs !== 'number'
      || !Number.isInteger(raw.cacheTtlMs)
      || raw.cacheTtlMs < 0
    ) {
      throw new DesignCapabilityError(
        'CONFIG',
        false,
        `RECUT_DESIGN_AI_CONFIG.${serviceId}.cacheTtlMs must be a non-negative integer.`,
      );
    }
    cacheTtlMs = raw.cacheTtlMs;
  }

  return {
    providerId: raw.providerId,
    modelId,
    modelRevision,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    ...(maxInvocations !== undefined ? { maxInvocations } : {}),
    ...(cacheTtlMs !== undefined ? { cacheTtlMs } : {}),
  };
}

function parseAiConfigJson(rawJson: string | undefined): Readonly<DesignAiServicesConfig> {
  const trimmed = rawJson?.trim();
  if (!trimmed) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new DesignCapabilityError('CONFIG', false, 'RECUT_DESIGN_AI_CONFIG must be valid JSON.');
  }
  if (!isPlainRecord(parsed)) {
    throw new DesignCapabilityError('CONFIG', false, 'RECUT_DESIGN_AI_CONFIG must be a JSON object.');
  }

  const services: Record<string, DesignAiServiceConfig> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!(VALID_SERVICE_IDS as readonly string[]).includes(key)) {
      throw new DesignCapabilityError('CONFIG', false, `Unknown AI service key in RECUT_DESIGN_AI_CONFIG: ${key}.`);
    }
    const serviceId = key as DesignAiServiceId;
    services[serviceId] = parseServiceConfig(serviceId, value);
  }
  return services as DesignAiServicesConfig;
}

/**
 * Validated runtime configuration for Design Generation AI and FLUX Worker transport.
 * Worker bearer tokens are kept inside a WeakMap and never serialized or inspected.
 */
export class DesignRuntimeConfig {
  readonly aiMode: DesignAiMode;
  readonly aiConfig: Readonly<DesignAiServicesConfig>;
  readonly workerMode: DesignWorkerMode;
  readonly workerHttp?: DesignHttpWorkerConfig;

  constructor(init: DesignRuntimeConfigInit) {
    this.aiMode = init.aiMode;
    this.aiConfig = init.aiConfig;
    this.workerMode = init.workerMode;
    this.workerHttp = init.workerHttp;
    if (init.workerToken !== undefined) {
      workerTokens.set(this, init.workerToken);
    }
  }

  getWorkerToken(): string | undefined {
    return workerTokens.get(this);
  }

  toJSON(): Record<string, unknown> {
    return {
      aiMode: this.aiMode,
      aiConfig: this.aiConfig,
      workerMode: this.workerMode,
      ...(this.workerHttp
        ? {
          workerHttp: {
            ...this.workerHttp,
            tokenConfigured: workerTokens.has(this),
          },
        }
        : {}),
    };
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return `DesignRuntimeConfig ${JSON.stringify(this.toJSON())}`;
  }
}

export function readDesignWorkerToken(config: DesignRuntimeConfig): string | undefined {
  return config.getWorkerToken();
}

export function loadDesignRuntimeConfig(
  env: Record<string, string | undefined> = process.env,
): DesignRuntimeConfig {
  const rawAiMode = env.RECUT_DESIGN_AI_MODE?.trim().toLowerCase() || 'fake';
  if (rawAiMode !== 'fake' && rawAiMode !== 'live') {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      `Unsupported RECUT_DESIGN_AI_MODE: ${rawAiMode}. Expected 'fake' or 'live'.`,
    );
  }
  const aiMode: DesignAiMode = rawAiMode;
  const aiConfig = parseAiConfigJson(env.RECUT_DESIGN_AI_CONFIG);

  if (aiMode === 'live') {
    for (const serviceId of ACTIVE_MVP_LIVE_SERVICES) {
      if (!aiConfig[serviceId]) {
        throw new DesignCapabilityError(
          'CONFIG',
          false,
          `RECUT_DESIGN_AI_CONFIG must define '${serviceId}' when RECUT_DESIGN_AI_MODE='live'.`,
        );
      }
    }
  }

  const rawWorkerMode = env.RECUT_DESIGN_WORKER_MODE?.trim().toLowerCase() || 'mock';
  if (rawWorkerMode !== 'mock' && rawWorkerMode !== 'http') {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      `Unsupported RECUT_DESIGN_WORKER_MODE: ${rawWorkerMode}. Expected 'mock' or 'http'.`,
    );
  }
  const workerMode: DesignWorkerMode = rawWorkerMode;

  if (workerMode === 'mock') {
    return new DesignRuntimeConfig({
      aiMode,
      aiConfig,
      workerMode,
    });
  }

  const baseUrl = env.RECUT_DESIGN_WORKER_URL?.trim() ?? '';
  const explicitExpectedHost = env.RECUT_DESIGN_WORKER_EXPECTED_HOST?.trim() ?? '';
  const sharedWorkerHost = env.RECUT_DESIGN_WORKER_HOST?.trim() ?? '';
  if (
    explicitExpectedHost
    && sharedWorkerHost
    && explicitExpectedHost.toLowerCase() !== sharedWorkerHost.toLowerCase()
  ) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      'RECUT_DESIGN_WORKER_EXPECTED_HOST and RECUT_DESIGN_WORKER_HOST must match when both are set.',
    );
  }
  const expectedHostname = explicitExpectedHost || sharedWorkerHost;
  const workerToken = env.RECUT_DESIGN_WORKER_TOKEN?.trim() ?? '';
  const allowLoopbackHttp = env.RECUT_DESIGN_WORKER_ALLOW_LOOPBACK_HTTP?.trim().toLowerCase() === 'true';

  if (!baseUrl || !expectedHostname || !workerToken) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      'RECUT_DESIGN_WORKER_URL, RECUT_DESIGN_WORKER_EXPECTED_HOST (or RECUT_DESIGN_WORKER_HOST), and RECUT_DESIGN_WORKER_TOKEN are required when RECUT_DESIGN_WORKER_MODE=\'http\'.',
    );
  }

  if (baseUrl.includes('?') || baseUrl.includes('#')) {
    throw new DesignCapabilityError('CONFIG', false, 'RECUT_DESIGN_WORKER_URL must not include query or fragment.');
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new DesignCapabilityError('CONFIG', false, 'RECUT_DESIGN_WORKER_URL is not a valid URL.');
  }

  if (parsedUrl.username !== '' || parsedUrl.password !== '' || parsedUrl.search !== '' || parsedUrl.hash !== '') {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      'RECUT_DESIGN_WORKER_URL must not contain credentials, query, or hash.',
    );
  }

  if (parsedUrl.protocol === 'https:') {
    // Valid
  } else if (parsedUrl.protocol === 'http:') {
    if (!allowLoopbackHttp || !isLoopbackHost(parsedUrl.hostname)) {
      throw new DesignCapabilityError(
        'CONFIG',
        false,
        'RECUT_DESIGN_WORKER_URL must use HTTPS unless loopback HTTP is explicitly allowed.',
      );
    }
  } else {
    throw new DesignCapabilityError('CONFIG', false, 'Unsupported RECUT_DESIGN_WORKER_URL protocol.');
  }

  if (parsedUrl.hostname.toLowerCase() !== expectedHostname.toLowerCase()) {
    throw new DesignCapabilityError(
      'CONFIG',
      false,
      'RECUT_DESIGN_WORKER_URL hostname does not match RECUT_DESIGN_WORKER_EXPECTED_HOST.',
    );
  }

  return new DesignRuntimeConfig({
    aiMode,
    aiConfig,
    workerMode,
    workerHttp: {
      baseUrl,
      expectedHostname,
      allowLoopbackHttp,
    },
    workerToken,
  });
}
