import {
  last4Of,
  validateActorUserId,
  validateApiKey,
  validateProviderId,
  validateReason,
} from '../domain/api-key';
import { InvalidCredentialInputError } from '../domain/errors';
import type { AiProviderId } from '../domain/provider-id';
import type { CredentialCipher } from './ports/credential-cipher';
import type { CredentialStore, RemoveCredentialResult } from './ports/credential-store';

export interface SetKeyInput {
  provider: AiProviderId;
  apiKey: string;
  actorUserId: string;
  verified: boolean;
  reason?: string | null;
}

export interface SetKeyMetadata {
  provider: AiProviderId;
  last4: string;
  revision: number;
  updatedBy: string;
  updatedAt: Date;
}

export interface RemoveKeyInput {
  provider: AiProviderId;
  actorUserId: string;
  reason?: string | null;
}

export interface ReadKeyResult {
  apiKey: string;
  last4: string;
  revision: number;
}

export class CredentialService {
  constructor(
    private readonly cipher: CredentialCipher,
    private readonly store: CredentialStore,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async setKey(input: SetKeyInput): Promise<SetKeyMetadata> {
    const provider = validateProviderId(input.provider);
    const apiKey = validateApiKey(input.apiKey);
    const actorUserId = validateActorUserId(input.actorUserId);
    const reason = validateReason(input.reason);
    if (typeof input.verified !== 'boolean') {
      throw new InvalidCredentialInputError('Verified flag must be a boolean.');
    }

    const now = this.clock();
    const last4 = last4Of(apiKey);
    const encrypted = this.cipher.encrypt(provider, apiKey);
    const stored = await this.store.set({
      provider,
      encrypted,
      last4,
      actorUserId,
      verified: input.verified,
      reason,
      now,
    });

    return {
      provider: stored.provider,
      last4: stored.last4,
      revision: stored.revision,
      updatedBy: stored.updatedBy,
      updatedAt: stored.updatedAt,
    };
  }

  async removeKey(input: RemoveKeyInput): Promise<RemoveCredentialResult> {
    const provider = validateProviderId(input.provider);
    const actorUserId = validateActorUserId(input.actorUserId);
    const reason = validateReason(input.reason);
    const now = this.clock();

    return this.store.remove({
      provider,
      actorUserId,
      reason,
      now,
    });
  }

  async readKey(provider: AiProviderId): Promise<ReadKeyResult | null> {
    const validProvider = validateProviderId(provider);
    const stored = await this.store.get(validProvider);
    if (!stored) return null;

    const apiKey = this.cipher.decrypt(validProvider, {
      ciphertext: stored.ciphertext,
      iv: stored.iv,
      authTag: stored.authTag,
      keyVersion: stored.keyVersion,
    });

    return {
      apiKey,
      last4: stored.last4,
      revision: stored.revision,
    };
  }
}
