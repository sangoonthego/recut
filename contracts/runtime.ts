import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import schema from './schemas/foundation.json';
import admin from './schemas/admin.json';
import generationContext from './schemas/generation-context-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const schemaBase = 'https://recut.local/contracts/schemas/';
ajv.addSchema(schema, schemaBase + 'foundation.json');
ajv.addSchema(admin, schemaBase + 'admin.json');
// The context's file-relative Foundation refs share the same canonical base.
ajv.addSchema(generationContext, schemaBase + 'generation-context-v1.json');
for (const name of Object.keys(admin.$defs)) {
  if (Object.hasOwn(schema.$defs, name)) throw new Error(`Duplicate contract: ${name}`);
}

export class ContractViolation extends Error {
  constructor(public readonly schemaName: string, public readonly issues: unknown) {
    super(`Invalid ${schemaName}`);
  }
}

/** Validate untrusted boundaries; never strip fields or coerce provider output. */
export function validateContract(name: keyof typeof schema.$defs | keyof typeof admin.$defs | 'GenerationContextV1', value: unknown): void {
  const source = Object.hasOwn(schema.$defs, name) ? 'foundation' : 'admin';
  const validate = ajv.getSchema(name === 'GenerationContextV1'
    ? schemaBase + 'generation-context-v1.json' : `${schemaBase}${source}.json#/$defs/${name}`);
  if (!validate) throw new Error(`Unknown contract: ${name}`);
  if (!validate(value)) throw new ContractViolation(name, validate.errors);
}
