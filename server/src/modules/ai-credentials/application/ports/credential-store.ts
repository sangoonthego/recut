import type { AiProviderId } from '../../domain/provider-id';
import type { EncryptedCredential } from './credential-cipher';

export interface StoredCredential {
  provider: AiProviderId;
  ciphertext: Buffer;
  iv: Buffer;
  authTag: Buffer;
  keyVersion: number;
  last4: string;
  revision: number;
  updatedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface SetCredentialCommand {
  provider: AiProviderId;
  encrypted: EncryptedCredential;
  last4: string;
  actorUserId: string;
  verified: boolean;
  reason: string | null;
  now: Date;
}

export interface RemoveCredentialCommand {
  provider: AiProviderId;
  actorUserId: string;
  reason: string | null;
  now: Date;
}

export interface RemoveCredentialResult {
  removed: boolean;
  previousLast4: string | null;
}

export interface CredentialStore {
  get(provider: AiProviderId): Promise<StoredCredential | null>;
  list(): Promise<StoredCredential[]>;
  set(command: SetCredentialCommand): Promise<StoredCredential>;
  remove(command: RemoveCredentialCommand): Promise<RemoveCredentialResult>;
}
