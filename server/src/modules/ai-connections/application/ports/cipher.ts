import type { VersionRecord } from '../../domain/records';
export type SealedSecret = Pick<VersionRecord, 'ciphertext' | 'iv' | 'authTag' | 'keyVersion' | 'last4'>;
export interface ConnectionCipher {
  seal(versionId: string, value: string): SealedSecret;
  open(version: VersionRecord): string;
  digest(value: unknown): string;
}
