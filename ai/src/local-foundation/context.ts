import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { validateContract } from '../../../contracts/runtime';
import { inspectGenerationContext } from '../../../contracts/generation-context';
import { LocalFoundationError, type GenerationContextView, type ValidatedGenerationContext } from './types';

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

function freezeJson<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeJson(child);
    Object.freeze(value);
  }
  return value;
}

/** Canonical validation precedes this internal view; no duplicate schema or approval authority. */
export function validateGenerationContext(input: unknown, contextBytes?: Uint8Array): ValidatedGenerationContext {
  const inspected = inspectGenerationContext(input);
  if (!inspected.schemaValid) throw new LocalFoundationError('LF_CONTEXT_SCHEMA_INVALID');
  validateContract('GenerationContextV1', input);
  if (!inspected.contractReady) throw new LocalFoundationError('LF_CONTEXT_SEMANTIC_INVALID', inspected.issues.map(x => x.code).join(','));
  if (contextBytes) {
    let parsed: unknown;
    try { parsed = JSON.parse(Buffer.from(contextBytes).toString('utf8')); }
    catch { throw new LocalFoundationError('LF_CONTEXT_BYTES_INVALID'); }
    if (!isDeepStrictEqual(input, parsed)) throw new LocalFoundationError('LF_CONTEXT_BYTES_MISMATCH');
  }
  const context = structuredClone(input) as GenerationContextView;
  return freezeJson({ context, identity: {
    projectId: context.projectId, productId: context.productId,
    profileId: context.profile.id, profileVersion: context.profile.version,
    scriptId: context.approvedScript.id, scriptVersion: context.approvedScript.version,
    scriptRevision: context.approvedScript.revision,
    ...(context.source.kind === 'research-fixture' ? { fixtureId: context.source.fixtureId, fixtureVersion: context.source.fixtureVersion } : {}),
    contextSha256: sha256(contextBytes ?? JSON.stringify(context)),
  }, contextJsonSha256: sha256(JSON.stringify(context)),
    digestBasis: contextBytes ? 'supplied-bytes' : 'json-serialization', executionReady: false } as ValidatedGenerationContext);
}
