import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import schema from './schemas/foundation.json';
import generationContext from './schemas/generation-context-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(schema, 'foundation');
// File-relative refs match the standalone canonical JSON Schema and CLI registration.
ajv.addSchema(schema, 'contracts/schemas/foundation.json');
ajv.addSchema(generationContext, 'contracts/schemas/generation-context-v1.json');

export class ContractViolation extends Error {
  constructor(public readonly schemaName: string, public readonly issues: unknown) {
    super(`Invalid ${schemaName}`);
  }
}

/** Validate untrusted boundaries; never strip fields or coerce provider output. */
export function validateContract(name: keyof typeof schema.$defs | 'GenerationContextV1', value: unknown): void {
  const validate = ajv.getSchema(name === 'GenerationContextV1'
    ? 'contracts/schemas/generation-context-v1.json' : `foundation#/$defs/${name}`);
  if (!validate) throw new Error(`Unknown contract: ${name}`);
  if (!validate(value)) throw new ContractViolation(name, validate.errors);
}
