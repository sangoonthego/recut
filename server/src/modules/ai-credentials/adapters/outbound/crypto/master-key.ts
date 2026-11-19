import { CredentialConfigError } from '../../../domain/errors';

const MASTER_KEY_BYTES = 32;

/** Decode RECUT_CREDENTIAL_KEY from a passed value without reading process.env. */
export function loadCredentialMasterKey(value: string | undefined): Buffer | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0) return undefined;

  const decoded = Buffer.from(trimmed, 'base64');
  if (decoded.toString('base64') !== trimmed) {
    throw new CredentialConfigError('RECUT_CREDENTIAL_KEY must be valid standard base64.');
  }
  if (decoded.length !== MASTER_KEY_BYTES) {
    throw new CredentialConfigError('RECUT_CREDENTIAL_KEY must decode to 32 bytes.');
  }
  return decoded;
}
