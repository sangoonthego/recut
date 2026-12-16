import { DesignWorkerError } from './worker-errors';

const TOKEN_PATTERN = /^[A-Za-z0-9._~-]{24,512}$/;
const BARE_HOST_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export const DEFAULT_WORKER_TIMEOUT_MS = 15_000;
export const MAX_WORKER_TIMEOUT_MS = 60_000;

export interface DesignWorkerConfigInput {
  readonly url: string;
  readonly token: string;
  readonly expectedHost?: string;
  readonly allowLoopbackHttp?: boolean;
  readonly defaultTimeoutMs?: number;
}

export interface ValidatedDesignWorkerConfig {
  readonly origin: string;
  readonly protocol: 'http:' | 'https:';
  readonly hostname: string;
  readonly port: number;
  readonly expectedHost: string | null;
  readonly isLoopback: boolean;
  readonly token: string;
  readonly defaultTimeoutMs: number;
}

function configError(
  code: 'WORKER_CONFIG_INVALID' | 'WORKER_ORIGIN_INVALID' | 'WORKER_HOST_MISSING' | 'WORKER_HOST_MISMATCH' | 'WORKER_TOKEN_INVALID',
  message: string,
): DesignWorkerError {
  return new DesignWorkerError({
    code,
    category: 'DEFINITIVE_REJECTION',
    operation: 'health',
    message,
    retryable: false,
  });
}

function parseWorkerOrigin(rawUrl: string): {
  readonly parsed: URL;
  readonly hostname: string;
  readonly port: number;
  readonly isLoopback: boolean;
} {
  if (typeof rawUrl !== 'string' || !rawUrl || rawUrl !== rawUrl.trim() || /\s/.test(rawUrl)) {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL is empty or contains whitespace.');
  }
  if (rawUrl.includes('?') || rawUrl.includes('#')) {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL must not contain a query string or fragment.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL syntax is invalid.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL must use https:// (or explicit loopback http:// for tests).');
  }
  if (parsed.username || parsed.password) {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL must not embed credentials.');
  }
  if (parsed.pathname !== '' && parsed.pathname !== '/') {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL must be an origin without path segments.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL is missing a hostname.');
  }
  const port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw configError('WORKER_ORIGIN_INVALID', 'Worker URL port is invalid.');
  }
  return { parsed, hostname, port, isLoopback: LOOPBACK_HOSTS.has(hostname) };
}

/**
 * Validates server-side Design Worker configuration.
 * Remote endpoints always require HTTPS and an exact expectedHost pin.
 * Loopback HTTP is permitted only when `allowLoopbackHttp: true` is explicitly opted in.
 */
export function validateDesignWorkerConfig(input: DesignWorkerConfigInput): ValidatedDesignWorkerConfig {
  const { parsed, hostname, port, isLoopback } = parseWorkerOrigin(input.url);

  let effectiveExpectedHost: string | null = null;
  if (!isLoopback) {
    if (parsed.protocol !== 'https:') {
      throw configError('WORKER_ORIGIN_INVALID', 'Remote Design Worker destinations require https://.');
    }
    const host = input.expectedHost;
    if (typeof host !== 'string' || host.length === 0) {
      throw configError('WORKER_HOST_MISSING', 'RECUT_DESIGN_WORKER_HOST is required for remote HTTPS endpoints.');
    }
    if (host !== host.trim() || /\s/.test(host) || host.includes('://') || host.includes('/') || host.includes(':') || !BARE_HOST_PATTERN.test(host)) {
      throw configError('WORKER_CONFIG_INVALID', 'RECUT_DESIGN_WORKER_HOST must be a bare hostname without scheme, port, or path.');
    }
    if (hostname !== host) {
      throw configError('WORKER_HOST_MISMATCH', 'Worker URL hostname does not match RECUT_DESIGN_WORKER_HOST.');
    }
    effectiveExpectedHost = host;
  } else if (parsed.protocol === 'http:' && input.allowLoopbackHttp !== true) {
    throw configError('WORKER_ORIGIN_INVALID', 'Loopback http:// requires explicit allowLoopbackHttp opt-in.');
  }

  if (typeof input.token !== 'string' || !TOKEN_PATTERN.test(input.token)) {
    throw configError('WORKER_TOKEN_INVALID', 'RECUT_DESIGN_WORKER_TOKEN must be 24-512 chars matching [A-Za-z0-9._~-].');
  }

  const defaultTimeoutMs = input.defaultTimeoutMs ?? DEFAULT_WORKER_TIMEOUT_MS;
  if (!Number.isSafeInteger(defaultTimeoutMs) || defaultTimeoutMs < 1 || defaultTimeoutMs > MAX_WORKER_TIMEOUT_MS) {
    throw configError('WORKER_CONFIG_INVALID', 'Worker timeout must be between 1 and 60000 ms.');
  }

  return Object.freeze({
    origin: parsed.origin,
    protocol: parsed.protocol as 'http:' | 'https:',
    hostname: hostname.replace(/^\[|\]$/g, ''),
    port,
    expectedHost: effectiveExpectedHost,
    isLoopback,
    token: input.token,
    defaultTimeoutMs,
  });
}

export function parseDesignWorkerEnv(
  env: Readonly<Record<string, string | undefined>>,
  options?: { readonly allowLoopbackHttp?: boolean; readonly defaultTimeoutMs?: number },
): ValidatedDesignWorkerConfig {
  const url = env.RECUT_DESIGN_WORKER_URL;
  if (typeof url !== 'string' || url.length === 0) {
    throw configError('WORKER_ORIGIN_INVALID', 'RECUT_DESIGN_WORKER_URL must be explicitly configured.');
  }
  return validateDesignWorkerConfig({
    url,
    token: env.RECUT_DESIGN_WORKER_TOKEN ?? '',
    expectedHost: env.RECUT_DESIGN_WORKER_HOST,
    allowLoopbackHttp: options?.allowLoopbackHttp ?? false,
    defaultTimeoutMs: options?.defaultTimeoutMs,
  });
}

