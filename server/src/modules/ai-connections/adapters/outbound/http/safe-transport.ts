import { BlockList, isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { IncomingHttpHeaders } from 'node:http';
import type { LookupAddress } from 'node:dns';
import type { ConnectionTransport, ProviderResponse } from '../../../application/ports/transport';
import { ConnectionError, type ProviderThrottle } from '../../../domain/model';

const blocked4 = new BlockList();
for (const [ip, prefix] of [ ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4],
  ['240.0.0.0', 4] ] as const) blocked4.addSubnet(ip, prefix, 'ipv4');
const global6 = new BlockList(); global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new BlockList();
for (const [ip, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const)
  blocked6.addSubnet(ip, prefix, 'ipv6');
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  return family === 4 ? !blocked4.check(address, 'ipv4')
    : family === 6 && global6.check(address, 'ipv6') && !blocked6.check(address, 'ipv6');
}
const blocked = () => new ConnectionError(422, 'AI_ENDPOINT_BLOCKED');
export function normalizeEndpoint(value: string): string {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\?#@]/.test(value)
    || /%(?:2e|2f|5c|25|00)/i.test(value) || /\/(?:\.|\.\.)(?:\/|$)/.test(value)) throw blocked();
  let url: URL;
  try { url = new URL(value); } catch { throw blocked(); }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || !host || host.endsWith('.')
    || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
    || (isIP(host) && !isPublicAddress(host))) throw blocked();
  return url.href.replace(/\/+$/, '');
}

type Execute = (url: URL, options: RequestOptions, body: string | undefined, signal: AbortSignal) => Promise<ProviderResponse>;
const MAX_BYTES = 1024 * 1024;
const quotaSignals = new Set(['insufficient_quota', 'billing_hard_limit_reached', 'credit_balance_exhausted']);
const rateSignals = new Set(['rate_limit_exceeded', 'rate_limit_error']);
const rateLimitHeaders = [
  'x-ratelimit-limit-requests', 'x-ratelimit-remaining-requests', 'x-ratelimit-reset-requests',
  'x-ratelimit-limit-tokens', 'x-ratelimit-remaining-tokens', 'x-ratelimit-reset-tokens',
] as const;

function retryAfterMs(value: string | string[] | undefined): number | undefined {
  if (typeof value !== 'string') return;
  if (/^\d{1,9}$/.test(value)) return Number(value) * 1000;
  const date = new Date(value);
  if (date.toUTCString() === value) return Math.max(0, date.getTime() - Date.now());
}

export function readProviderThrottle(headers: IncomingHttpHeaders, body: string): ProviderThrottle {
  let error: { code?: unknown; type?: unknown } | undefined;
  try { error = JSON.parse(body)?.error; } catch { /* A bare HTTP 429 has no proven cause. */ }
  const safeSignal = (value: unknown) => typeof value === 'string' && (quotaSignals.has(value) || rateSignals.has(value))
    ? value : undefined;
  const providerCode = safeSignal(error?.code);
  const providerType = safeSignal(error?.type);
  const signals = [providerCode ?? '', providerType ?? ''];
  const quota = signals.some(value => quotaSignals.has(value));
  const rate = signals.some(value => rateSignals.has(value));
  const category = quota === rate ? 'provider_http_429' : quota ? 'provider_quota' : 'provider_rate_limit';
  const delay = retryAfterMs(headers['retry-after']);
  const rateLimit: Record<string, string> = {};
  for (const name of rateLimitHeaders) {
    const value = headers[name];
    if (typeof value !== 'string') continue;
    const count = /^\d{1,12}$/.test(value);
    const duration = /^(?:\d{1,4}(?:\.\d{1,3})?(?:ms|[hms])){1,3}$/.test(value);
    if (count || (name.includes('-reset-') && duration)) rateLimit[name] = value;
  }
  return { status: 429, category, ...(providerCode && { providerCode }), ...(providerType && { providerType }),
    ...(delay !== undefined && { retryAfterMs: delay }), ...(Object.keys(rateLimit).length && { rateLimit }) };
}

function readSanitizedErrorSummary(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown; type?: unknown; param?: unknown; message?: unknown } };
    const err = parsed?.error;
    if (err && typeof err === 'object') {
      const parts: string[] = [`HTTP ${status}`];
      if (typeof err.type === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(err.type)) parts.push(err.type);
      if (typeof err.code === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(err.code)) parts.push(err.code);
      if (typeof err.param === 'string' && /^[A-Za-z0-9_.[\]-]{1,64}$/.test(err.param)) parts.push(`param=${err.param}`);
      if (typeof err.message === 'string' && err.message.trim()) {
        const clean = err.message
          .replace(/https?:\/\/\S+/gi, '[url]')
          .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 180);
        if (clean) parts.push(clean);
      }
      return parts.join(' · ');
    }
  } catch { /* fall through to status-only summary */ }
  return `HTTP ${status}`;
}

/** Native HTTPS never follows Location. Response bytes are bounded before parsing. */
const executeHttps: Execute = (url, options, body, signal) => new Promise((resolve, reject) => {
  const request = httpsRequest(url, { ...options, signal }, response => {
    const chunks: Buffer[] = []; let bytes = 0;
    void (async () => {
      for await (const raw of response) {
        const chunk = Buffer.from(raw);
        bytes += chunk.length;
        if (bytes > MAX_BYTES) { response.destroy(); request.destroy(); throw new ConnectionError(502, 'AI_UPSTREAM_INVALID'); }
        chunks.push(chunk);
      }
      const status = response.statusCode ?? 502;
      if (status === 429) {
        resolve({ status, body: null, throttle: readProviderThrottle(response.headers, Buffer.concat(chunks).toString('utf8')) });
        return;
      }
      if (status < 200 || status >= 300) {
        const errorSummary = status >= 400 && status < 500
          ? readSanitizedErrorSummary(status, Buffer.concat(chunks).toString('utf8'))
          : `HTTP ${status}`;
        resolve({ status, body: null, errorSummary });
        return;
      }
      try { resolve({ status, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
      catch { reject(new ConnectionError(502, 'AI_UPSTREAM_INVALID')); }
    })().catch(error => reject(error instanceof ConnectionError ? error : new ConnectionError(502,'AI_UPSTREAM_UNAVAILABLE')));
  });
  request.on('error', () => reject(new ConnectionError(502, signal.aborted ? 'AI_TIMEOUT' : 'AI_UPSTREAM_UNAVAILABLE')));
  if (body !== undefined) request.write(body);
  request.end();
});

export class SafeEndpointTransport implements ConnectionTransport {
  constructor(private readonly dependencies: {
    resolve?: (hostname: string) => Promise<LookupAddress[]>;
    execute?: Execute;
  } = {}) {}

  async request(baseUrl: string, apiKey: string, suffix: '/models' | '/responses' | '/chat/completions',
    body?: unknown, outerSignal?: AbortSignal, payloadKind?: 'design-images'): Promise<ProviderResponse> {
    if (!['/models', '/responses', '/chat/completions'].includes(suffix)) throw blocked();
    if (!/^[\x21-\x7e]{8,512}$/.test(apiKey)) throw new ConnectionError(503, 'AI_CREDENTIAL_UNAVAILABLE');
    const base = normalizeEndpoint(baseUrl), url = new URL(base + suffix);
    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    const controller = new AbortController();
    const signal = outerSignal ? AbortSignal.any([controller.signal, outerSignal]) : controller.signal;
    const timer = setTimeout(() => controller.abort(), suffix === '/models' ? 10_000 : 60_000);
    let onAbort: (() => void) | undefined;
    try {
      signal.throwIfAborted();
      const resolve = this.dependencies.resolve ?? (host => lookup(host, { all: true, verbatim: true }));
      const addresses = await Promise.race([
        isIP(hostname) ? Promise.resolve([{ address: hostname, family: isIP(hostname) }]) : resolve(hostname),
        new Promise<never>((_, reject) => {
          onAbort = () => reject(new ConnectionError(502, 'AI_TIMEOUT'));
          signal.addEventListener('abort', onAbort, { once: true });
        }),
      ]);
      signal.throwIfAborted();
      if (!addresses.length || addresses.some(item => !isPublicAddress(item.address))) throw blocked();
      // Prefer IPv4 first and supply all verified public addresses so Node's autoSelectFamily
      // can fail over cleanly when a single IPv6 route stalls or blackholes packets.
      const ordered = [...addresses].sort((a, b) => a.family - b.family);
      const primary = ordered[0];
      const payload = body === undefined ? undefined : JSON.stringify(body);
      // Up to 12 MiB of validated Design attachments after base64 encoding, plus bounded JSON.
      const requestLimit = payloadKind === 'design-images' && suffix !== '/models' ? 17 * MAX_BYTES : MAX_BYTES;
      if (payload && Buffer.byteLength(payload) > requestLimit) throw new ConnectionError(422, 'VALIDATION_ERROR');
      const result = await (this.dependencies.execute ?? executeHttps)(url, {
        method: body === undefined ? 'GET' : 'POST', agent: false, rejectUnauthorized: true,
        servername: isIP(hostname) ? undefined : hostname,
        lookup: (_host, options, callback) => options.all
          ? callback(null, ordered) : callback(null, primary.address, primary.family),
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json',
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(payload)) } : {}) },
      }, payload, signal);
      if (result.status >= 300 && result.status < 400) throw blocked();
      if (JSON.stringify(result.body)?.includes(apiKey) || JSON.stringify(result.throttle)?.includes(apiKey)
        || result.errorSummary?.includes(apiKey)) {
        throw new ConnectionError(502,'AI_UPSTREAM_INVALID');
      }
      return result;
    } catch (error) {
      if (error instanceof ConnectionError) throw error;
      throw new ConnectionError(502, signal.aborted ? 'AI_TIMEOUT' : 'AI_UPSTREAM_UNAVAILABLE');
    } finally {
      clearTimeout(timer);
      if (onAbort) signal.removeEventListener('abort', onAbort);
    }
  }
}
