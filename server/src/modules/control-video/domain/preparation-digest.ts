import { createHash } from 'node:crypto';

/** SHA-256 over UTF-8 JSON with UTF-16-sorted object keys and unchanged array order.
 * The accepted snapshot and preparation envelopes contain only plain JSON values.
 */
export function videoDigest(value: unknown): string {
  function encode(item: unknown): string {
    if (Array.isArray(item)) return '[' + item.map(encode).join(',') + ']';
    if (item !== null && typeof item === 'object') {
      const object = item as Record<string, unknown>;
      return '{' + Object.keys(object).sort().map(key => JSON.stringify(key) + ':' + encode(object[key])).join(',') + '}';
    }
    if (item === null || typeof item === 'string' || typeof item === 'boolean'
      || typeof item === 'number' && Number.isFinite(item)) return JSON.stringify(item);
    throw new Error('Expected a JSON value in Video provenance.');
  }
  return createHash('sha256').update(encode(value)).digest('hex');
}
