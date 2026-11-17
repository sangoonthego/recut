export { AI_PROVIDER_IDS, isAiProviderId, providerIndexOf } from './domain/provider-id';
export type { AiProviderId } from './domain/provider-id';
export {
  validateProviderId,
  validateApiKey,
  last4Of,
  validateReason,
  validateActorUserId,
} from './domain/api-key';
export {
  CredentialConfigError,
  CredentialDecryptError,
  InvalidCredentialInputError,
} from './domain/errors';
export {
  classifyProviderHealthResponse,
  classifyProviderHealthError,
} from './domain/provider-health';
export type {
  ProviderHealthState,
  ProviderHealthErrorCategory,
  ObservedProviderHealthState,
} from './domain/provider-health';
export type { EncryptedCredential, CredentialCipher } from './application/ports/credential-cipher';
export type {
  StoredCredential,
  SetCredentialCommand,
  RemoveCredentialCommand,
  RemoveCredentialResult,
  CredentialStore,
} from './application/ports/credential-store';
export type { ProviderHealthRecorder } from './application/ports/provider-health-recorder';
export { CredentialService } from './application/credential-service';
export type {
  SetKeyInput,
  SetKeyMetadata,
  RemoveKeyInput,
  ReadKeyResult,
} from './application/credential-service';
export { ProviderKeyResolver } from './application/provider-key-resolver';
export type {
  ResolvedKey,
  ProviderKeyResolverDeps,
} from './application/provider-key-resolver';
export { loadCredentialMasterKey } from './adapters/outbound/crypto/master-key';
export { AesGcmCredentialCipher } from './adapters/outbound/crypto/aes-gcm-cipher';
export { createObservedFetch } from './adapters/outbound/http/observed-fetch';
export {
  PostgresCredentialStore,
  AI_CREDENTIAL_LOCK_NAMESPACE,
  providerAdvisoryKey,
} from './adapters/outbound/persistence/postgres-credential-store';
export { PostgresProviderHealthRecorder } from './adapters/outbound/persistence/postgres-provider-health-recorder';
