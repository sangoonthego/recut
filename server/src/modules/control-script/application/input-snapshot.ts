import { createHash } from 'node:crypto';
import { ScriptValidationError } from '../domain/errors';
import type { ScriptContext, ScriptInput, ScriptJson } from '../domain/model';

export type ScriptSnapshot = Readonly<{ snapshot: ScriptInput; inputDigest: string }>;

/** Copy data descriptors only: never execute caller getters or serialization hooks. */
export function createScriptSnapshot(raw: unknown): ScriptSnapshot {
  const ancestors = new WeakSet<object>();
  const reject = (path: string): never => {
    throw new ScriptValidationError([{ path, reason: 'Expected acyclic JSON data with data properties.' }]);
  };
  const copy = (value: unknown, path: string): ScriptJson => {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) return reject(path);
      return value;
    }
    if (typeof value !== 'object') return reject(path);
    const array = Array.isArray(value);
    const prototype = Object.getPrototypeOf(value);
    if (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null)
      return reject(path);
    if (ancestors.has(value)) return reject(path);
    ancestors.add(value);
    const result: ScriptJson[] | { [key: string]: ScriptJson } = array ? [] : {};
    const keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key === 'symbol')) return reject(path);
    if (array) {
      // Holes and extra array properties would be lost or coerced by JSON.stringify.
      if (keys.length !== value.length + 1) return reject(path);
      for (let index = 0; index < value.length; index++) {
        const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
        if (!descriptor || !Object.hasOwn(descriptor, 'value')) return reject(path + '/' + index);
        (result as ScriptJson[]).push(copy(descriptor.value, path + '/' + index));
      }
    } else {
      for (const key of (keys as string[]).sort()) {
        const childPath = path + '/' + key.replace(/~/g, '~0').replace(/\//g, '~1');
        const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
        if (!Object.hasOwn(descriptor, 'value')) return reject(childPath);
        Object.defineProperty(result, key, {
          value: copy(descriptor.value, childPath), enumerable: true, writable: false, configurable: false,
        });
      }
    }
    ancestors.delete(value);
    return Object.freeze(result) as ScriptJson;
  };
  const snapshot = copy(raw, '') as unknown as ScriptInput;
  const inputDigest = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  return Object.freeze({ snapshot, inputDigest });
}

export function scriptContextDigest(projectId: string,
  context: Omit<ScriptContext, 'contextDigest'> & { contextDigest?: string }): string {
  return createHash('sha256').update(JSON.stringify([
    'control-script-v1', projectId, context.profileId, context.profileVersion,
    context.setupId, context.setupVersion, context.angleId, context.angleBatch, context.angleGenerationId,
  ])).digest('hex');
}
