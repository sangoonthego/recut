import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { ConnectionCipher, SealedSecret } from '../../../application/ports/cipher';
import type { VersionRecord } from '../../../domain/records';
import { ConnectionError } from '../../../domain/model';
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)])) : value;
export class EncryptedConnectionCipher implements ConnectionCipher {
  private readonly key: Buffer;
  constructor(key: Uint8Array) {
    if (key.length !== 32) throw new ConnectionError(503, 'CREDENTIAL_STORE_DISABLED');
    this.key = Buffer.from(key);
  }
  seal(versionId: string, value: string): SealedSecret {
    if (!/^[\x21-\x7e]{8,512}$/.test(value)) throw new ConnectionError(422, 'VALIDATION_ERROR');
    const iv = randomBytes(12), keyVersion = 1;
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(`recut:aic:${versionId}:${keyVersion}`));
    return { ciphertext: Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]), iv,
      authTag: cipher.getAuthTag(), keyVersion, last4: value.slice(-4) };
  }
  open(version: VersionRecord): string {
    try {
      const cipher = createDecipheriv('aes-256-gcm', this.key, version.iv);
      cipher.setAAD(Buffer.from(`recut:aic:${version.id}:${version.keyVersion}`));
      cipher.setAuthTag(Buffer.from(version.authTag));
      return Buffer.concat([cipher.update(version.ciphertext), cipher.final()]).toString('utf8');
    } catch { throw new ConnectionError(503, 'AI_CREDENTIAL_UNAVAILABLE'); }
  }
  digest(value: unknown): string {
    return createHmac('sha256', this.key).update('recut:aic:idempotency:').update(JSON.stringify(canonical(value))).digest('hex');
  }
}
