import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import foundationSchema from '../../../../../../../contracts/schemas/foundation.json';
import productMediaSchema from '../../../../../../../contracts/schemas/product-media-v1.json';
import designSchema from '../../../../../../../contracts/schemas/design-generation-v1.json';
import { AppError } from '../../../../../shared/errors';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
ajv.addSchema(foundationSchema, 'foundation.json');
ajv.addSchema(foundationSchema, 'contracts/schemas/foundation.json');
ajv.addSchema(productMediaSchema, 'product-media-v1.json');
ajv.addSchema(productMediaSchema, 'contracts/schemas/product-media-v1.json');
ajv.addSchema(designSchema, 'design-generation-v1.json');
ajv.addSchema(designSchema, 'contracts/schemas/design-generation-v1.json');

export type DesignWireSchemaName = keyof typeof designSchema.$defs;

/**
 * Isolated Ajv validator for the REVIEW candidate `design-generation-v1-r1` public schemas.
 * Keeps `contracts/runtime.ts` untouched while strictly enforcing candidate wire shapes
 * on both incoming requests and outgoing responses.
 */
export function validateDesignRequest<T>(schemaName: DesignWireSchemaName, body: unknown): T {
  const validate = ajv.getSchema(`design-generation-v1.json#/$defs/${schemaName}`);
  if (!validate) {
    throw new AppError(500, 'INTERNAL_ERROR', `Unknown Design Generation schema: ${schemaName}.`);
  }
  if (!validate(body)) {
    throw new AppError(422, 'VALIDATION_ERROR', `Invalid ${schemaName} request payload.`, {
      schema: schemaName,
      issues: validate.errors ?? [],
    });
  }
  return body as T;
}

export function validateDesignResponse<T>(schemaName: DesignWireSchemaName, payload: T): T {
  const validate = ajv.getSchema(`design-generation-v1.json#/$defs/${schemaName}`);
  if (!validate) {
    throw new AppError(500, 'INTERNAL_ERROR', `Unknown Design Generation schema: ${schemaName}.`);
  }
  if (!validate(payload)) {
    throw new AppError(500, 'INTERNAL_ERROR', `Response failed ${schemaName} contract validation.`, {
      schema: schemaName,
      issues: validate.errors ?? [],
    });
  }
  return payload;
}

const SAFE_ID_PARAM = /^[a-zA-Z0-9_-]{1,100}$/;

export function assertValidRouteId(value: string, label: string): string {
  if (typeof value !== 'string' || !SAFE_ID_PARAM.test(value)) {
    throw new AppError(422, 'VALIDATION_ERROR', `Invalid ${label} path parameter.`);
  }
  return value;
}

export function requireIdempotencyKeyHeader(raw: string | string[] | undefined): string {
  const key = Array.isArray(raw) ? raw[0] : raw;
  if (typeof key !== 'string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(key)) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Valid Idempotency-Key header is required.');
  }
  return key;
}

