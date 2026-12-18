import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import schema from './schemas/foundation.json';
import admin from './schemas/admin.json';
import generationContext from './schemas/generation-context-v1.json';
import productMedia from './schemas/product-media-v1.json';
import generationContextExport from './schemas/generation-context-export-v1.json';
import aiProviderKeys from './schemas/ai-provider-keys-v1.json';
import aiConnections from './schemas/ai-connections-v1.json';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(schema, 'foundation');
// File-relative refs match the standalone canonical JSON Schema and CLI registration.
ajv.addSchema(schema, 'contracts/schemas/foundation.json');
ajv.addSchema(admin, 'contracts/schemas/admin.json');
ajv.addSchema(generationContext, 'contracts/schemas/generation-context-v1.json');
ajv.addSchema(productMedia, 'contracts/schemas/product-media-v1.json');
ajv.addSchema(generationContextExport, 'contracts/schemas/generation-context-export-v1.json');
ajv.addSchema(aiProviderKeys, 'contracts/schemas/ai-provider-keys-v1.json');
ajv.addSchema(aiConnections, 'contracts/schemas/ai-connections-v1.json');
for (const name of Object.keys(admin.$defs)) {
  if (Object.hasOwn(schema.$defs, name)) throw new Error(`Duplicate contract: ${name}`);
}

export class ContractViolation extends Error {
  constructor(public readonly schemaName: string, public readonly issues: unknown) {
    super(`Invalid ${schemaName}`);
  }
}

export type ContractName =
  | keyof typeof schema.$defs
  | keyof typeof admin.$defs
  | keyof typeof productMedia.$defs
  | keyof typeof generationContextExport.$defs
  | keyof typeof aiProviderKeys.$defs
  | keyof typeof aiConnections.$defs
  | 'GenerationContextV1';

/** Validate untrusted boundaries; never strip fields or coerce provider output. */
export function validateContract(name: ContractName, value: unknown): void {
  const owners = [
    name in schema.$defs ? 'foundation' : null,
    name in admin.$defs ? 'admin' : null,
    name in productMedia.$defs ? 'product-media-v1' : null,
    name in generationContextExport.$defs ? 'generation-context-export-v1' : null,
    name in aiProviderKeys.$defs ? 'ai-provider-keys-v1' : null,
    name in aiConnections.$defs ? 'ai-connections-v1' : null,
  ].filter(Boolean);
  if (owners.length > 1) {
    throw new Error(`Duplicate contract definition in both ${owners.join(" and ")}: ${name}`);
  }
  const schemaId = name === 'GenerationContextV1'
    ? 'contracts/schemas/generation-context-v1.json'
    : owners[0] === 'admin'
      ? `contracts/schemas/admin.json#/$defs/${name}`
      : owners[0] === 'product-media-v1'
        ? `contracts/schemas/product-media-v1.json#/$defs/${name}`
        : owners[0] === 'generation-context-export-v1'
          ? `contracts/schemas/generation-context-export-v1.json#/$defs/${name}`
          : owners[0] === 'ai-provider-keys-v1'
            ? `contracts/schemas/ai-provider-keys-v1.json#/$defs/${name}`
            : owners[0] === 'ai-connections-v1'
              ? `contracts/schemas/ai-connections-v1.json#/$defs/${name}`
              : `foundation#/$defs/${name}`;
  const validate = ajv.getSchema(schemaId);
  if (!validate) throw new Error(`Unknown contract: ${name}`);
  if (!validate(value)) throw new ContractViolation(name, validate.errors);
}
