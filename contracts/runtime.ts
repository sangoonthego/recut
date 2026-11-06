import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import schema from './schemas/foundation.json';
import generationContext from './schemas/generation-context-v1.json';
import productMedia from './schemas/product-media-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(schema, 'foundation');
// File-relative refs match the standalone canonical JSON Schema and CLI registration.
ajv.addSchema(schema, 'contracts/schemas/foundation.json');
ajv.addSchema(generationContext, 'contracts/schemas/generation-context-v1.json');
ajv.addSchema(productMedia, 'contracts/schemas/product-media-v1.json');

export class ContractViolation extends Error {
  constructor(public readonly schemaName: string, public readonly issues: unknown) {
    super(`Invalid ${schemaName}`);
  }
}

export type ContractName =
  | keyof typeof schema.$defs
  | keyof typeof productMedia.$defs
  | 'GenerationContextV1';

/** Validate untrusted boundaries; never strip fields or coerce provider output. */
export function validateContract(name: ContractName, value: unknown): void {
  const isFoundation = name in schema.$defs;
  const isProductMedia = name in productMedia.$defs;
  if (isFoundation && isProductMedia) {
    throw new Error(`Duplicate contract definition in both foundation and product-media-v1: ${name}`);
  }
  const schemaId = name === 'GenerationContextV1'
    ? 'contracts/schemas/generation-context-v1.json'
    : isProductMedia
      ? `contracts/schemas/product-media-v1.json#/$defs/${name}`
      : `foundation#/$defs/${name}`;
  const validate = ajv.getSchema(schemaId);
  if (!validate) throw new Error(`Unknown contract: ${name}`);
  if (!validate(value)) throw new ContractViolation(name, validate.errors);
}
