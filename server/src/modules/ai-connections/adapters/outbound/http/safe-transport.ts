import { BlockList, isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { request as httpsRequest, type RequestOptions } from 'node:https';
import type { LookupAddress } from 'node:dns';
import type { ConnectionTransport, ProviderResponse } from '../../../application/ports/transport';
import { ConnectionError } from '../../../domain/model';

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
      if (status < 200 || status >= 300) { resolve({ status, body: null }); return; }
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
      const address = addresses[0];
      const payload = body === undefined ? undefined : JSON.stringify(body);
      // Up to 12 MiB of validated Design attachments after base64 encoding, plus bounded JSON.
      const requestLimit = payloadKind === 'design-images' && suffix !== '/models' ? 17 * MAX_BYTES : MAX_BYTES;
      if (payload && Buffer.byteLength(payload) > requestLimit) throw new ConnectionError(422, 'VALIDATION_ERROR');
      const result = await (this.dependencies.execute ?? executeHttps)(url, {
        method: body === undefined ? 'GET' : 'POST', agent: false, rejectUnauthorized: true,
        servername: isIP(hostname) ? undefined : hostname,
        lookup: (_host, options, callback) => options.all
          ? callback(null, [address]) : callback(null, address.address, address.family),
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json',
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(payload)) } : {}) },
      }, payload, signal);
      if (result.status >= 300 && result.status < 400) throw blocked();
      if (JSON.stringify(result.body)?.includes(apiKey)) throw new ConnectionError(502,'AI_UPSTREAM_INVALID');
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
