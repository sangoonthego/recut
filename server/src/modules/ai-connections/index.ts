export { AiConnectionsService } from './application/service';
export { EncryptedConnectionCipher } from './adapters/outbound/crypto/cipher';
export { PostgresConnectionStore, PostgresConnectionUnit } from './adapters/outbound/persistence/store';
export { SafeEndpointTransport, normalizeEndpoint } from './adapters/outbound/http/safe-transport';
export { ManagedModelRunner } from './adapters/outbound/ai/model-runner';
export { registerAiConnectionsRoutes } from './adapters/inbound/http/routes';
export type { ConnectionTransport } from './application/ports/transport';
export type { Capability } from './domain/model';
export { guardDisabledManagedExecution } from './adapters/outbound/persistence/disabled-guard';
export {
  invokeDesignModel,
  invokeDesignModelWithMeta,
  type DesignModelInvocationResult,
  type DesignModelUsage,
} from './adapters/outbound/ai/design-model';
export {
  DESIGN_ADAPTER_VERSION,
  ConnectionError,
  type DesignCapability,
  type ProviderFailureClassification,
  type ProviderResponseMeta,
} from './domain/model';
