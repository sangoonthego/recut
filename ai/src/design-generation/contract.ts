import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import foundation from '../../../contracts/schemas/foundation.json';
import design from '../../../contracts/schemas/design-generation-v1.json';
import capabilities from '../../../contracts/schemas/design-generation-ai-v1.json';
import worker from '../../../contracts/schemas/design-generation-worker-v1.json';
import type { components } from '../../../contracts/generated/internal-ai-design-generation-ai-v1';
import type { components as workerTypes } from '../../../contracts/generated/internal-ai-design-generation-worker-v1';
import { sha256 } from '../local-foundation/context';
import { GenerationError } from '../generation-preparation/generation-spec';

export type CompilerInput = components['schemas']['CompilerInput'];
export type ImageSpec = components['schemas']['ImageGenerationSpec'];
export type AssetSpec = CompilerInput['plan']['assets'][number];
export type Binding = CompilerInput['bindings'][number];
export type ReferenceMetadata = components['schemas']['ProductUnderstandingResult']['references'][number];
export type WorkerProfile = workerTypes['schemas']['Profile'];

const origin = 'https://schemas.recut.invalid/';
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
for (const [filename, schema] of [
  ['foundation.json', foundation], ['design-generation-v1.json', design],
  ['design-generation-ai-v1.json', capabilities], ['design-generation-worker-v1.json', worker],
] as const) ajv.addSchema(schema, origin + filename);

export function validateDesign<T>(schema: string, data: unknown, surface: 'ai' | 'worker' = 'ai'): T {
  const validate = ajv.getSchema(`${origin}design-generation-${surface}-v1.json#/$defs/${schema}`);
  if (!validate?.(data)) {
    throw new GenerationError('DESIGN_SCHEMA_INVALID', false, validate?.errors?.map(issue => issue.instancePath));
  }
  return data as T;
}

/** JCS uses UTF-16 key order and ECMAScript number serialization. */
function canonical(value: unknown): string {
  if (typeof value === 'string') {
    if (/\p{Surrogate}/u.test(value)) throw new GenerationError('DESIGN_CANONICAL_STRING_INVALID');
    return JSON.stringify(value);
  }
  if (value === null || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : Number(a > b))
      .map(([key, entry]) => `${canonical(key)}:${canonical(entry)}`).join(',')}}`;
  }
  throw new GenerationError('DESIGN_CANONICAL_VALUE_INVALID');
}

export const designDigest = (value: unknown) => sha256(canonical(value));
