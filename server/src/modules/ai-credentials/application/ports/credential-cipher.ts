import type { AiProviderId } from '../../domain/provider-id';

export interface EncryptedCredential {
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
}

export interface CredentialCipher {
  encrypt(provider: AiProviderId, plaintext: string): EncryptedCredential;
  decrypt(provider: AiProviderId, encrypted: EncryptedCredential): string;
}
