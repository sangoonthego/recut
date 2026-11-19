import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { CredentialConfigError, CredentialDecryptError } from '../../../domain/errors';
import { isAiProviderId, type AiProviderId } from '../../../domain/provider-id';
import type { CredentialCipher, EncryptedCredential } from '../../../application/ports/credential-cipher';

const MASTER_KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export class AesGcmCredentialCipher implements CredentialCipher {
  static readonly KEY_VERSION = 1;
  private readonly masterKey: Buffer;

  constructor(masterKey: Buffer) {
    if (!Buffer.isBuffer(masterKey) || masterKey.length !== MASTER_KEY_BYTES) {
      throw new CredentialConfigError('RECUT_CREDENTIAL_KEY master key must decode to 32 bytes.');
    }
    this.masterKey = Buffer.from(masterKey);
  }

  encrypt(provider: AiProviderId, plaintext: string): EncryptedCredential {
    if (!isAiProviderId(provider)) {
      throw new CredentialConfigError('Unsupported AI provider for credential encryption.');
    }
    const keyVersion = AesGcmCredentialCipher.KEY_VERSION;
    const iv = randomBytes(IV_BYTES);
    const aad = Buffer.from(`${provider}:${keyVersion}`, 'utf8');
    const cipher = createCipheriv('aes-256-gcm', this.masterKey, iv, { authTagLength: AUTH_TAG_BYTES });
    cipher.setAAD(aad);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return { ciphertext, iv, authTag, keyVersion };
  }

  decrypt(provider: AiProviderId, encrypted: EncryptedCredential): string {
    if (
      !isAiProviderId(provider)
      || encrypted.keyVersion !== AesGcmCredentialCipher.KEY_VERSION
      || !Buffer.isBuffer(encrypted.iv)
      || encrypted.iv.length !== IV_BYTES
      || !Buffer.isBuffer(encrypted.authTag)
      || encrypted.authTag.length !== AUTH_TAG_BYTES
      || !Buffer.isBuffer(encrypted.ciphertext)
      || encrypted.ciphertext.length === 0
    ) {
      throw new CredentialDecryptError(provider);
    }

    try {
      const aad = Buffer.from(`${provider}:${encrypted.keyVersion}`, 'utf8');
      const decipher = createDecipheriv('aes-256-gcm', this.masterKey, encrypted.iv, {
        authTagLength: AUTH_TAG_BYTES,
      });
      decipher.setAAD(aad);
      decipher.setAuthTag(encrypted.authTag);
      const plaintext = Buffer.concat([decipher.update(encrypted.ciphertext), decipher.final()]);
      return plaintext.toString('utf8');
    } catch {
      throw new CredentialDecryptError(provider);
    }
  }
}
