import type { Capability, DesignCapability, Protocol } from './model';
export interface ConnectionRecord { id: string; name: string; createdBy: string; createdAt: string }
export interface VersionRecord {
  id: string; connectionId: string; revision: number; baseUrl: string; protocol: Protocol;
  ciphertext: Uint8Array; iv: Uint8Array; authTag: Uint8Array; keyVersion: number;
  last4: string; createdBy: string; createdAt: string;
}
export type CatalogOutcome = 'ok' | 'auth_rejected' | 'quota_limited' | 'upstream_unavailable' | 'upstream_invalid' | 'timeout' | 'endpoint_blocked';
export type TestOutcome = Exclude<CatalogOutcome, 'upstream_invalid'> | 'protocol_unsupported' | 'output_invalid';
export interface CatalogRecord { id: string; connectionVersionId: string; result: CatalogOutcome; models: { id: string }[]; fetchedAt: string }
export interface SelectionRecord { id: string; name: string; connectionVersionId: string; catalogId: string; modelId: string; createdBy: string; createdAt: string }
export interface TestRecord { id: string; selectionId: string; mode: 'smoke' | 'capability'; capability: Capability | null; result: TestOutcome; adapterVersion: string; maxOutputTokens: number; testedAt: string }
export interface ConfigRecord { id: string; projectId: string; revision: number; productProfileSelectionId: string | null; creativeAngleSelectionId: string | null; controlScriptSelectionId: string | null; updatedBy: string; createdAt: string }
export interface ExecutionRecord { jobId: string; projectId: string; configId: string; capability: Capability; selectionId: string; connectionVersionId: string; modelId: string; protocol: Protocol; baseUrl: string; adapterVersion: string; createdAt: string }
export interface CommandRecord { id: string; actorId: string; operation: string; resource: string; requestKey: string; requestDigest: string; state: 'pending' | 'completed' | 'in_doubt'; connectionVersionId: string | null; response: unknown; responseStatus: number | null; reservedAt: string; outboundStartedAt: string | null; finishedAt: string | null; expiresAt: string }
export interface AuditRecord { id: string; actorId: string; action: 'connection.created' | 'connection.version_created' | 'model.selected' | 'project.config_applied'; resourceId: string; reason: string; metadata: Record<string, string | number | null>; createdAt: string }
export interface ProjectRecord { id: string; name: string; ownerId: string; createdAt: string }
export interface DesignTestRecord {
  id: string; selectionId: string; capability: DesignCapability; result: TestOutcome;
  adapterVersion: string; testedAt: string;
}
export interface DesignConfigRecord {
  id: string; projectId: string; revision: number;
  understandingId: string | null; plannerId: string | null; contentId: string | null;
  updatedBy: string; createdAt: string;
}
export type DesignBindings = Record<DesignCapability, string | null>;
export interface DesignPin { jobId: string; projectId: string; configId: string }
export type DefaultWorkflow = 'video' | 'design';
export type DefaultsRecord = Omit<ConfigRecord & DesignConfigRecord, 'projectId'> & {
  workflow: DefaultWorkflow;
  reason: string;
};
export interface Records { defaults: DefaultsRecord; designTests: DesignTestRecord; designConfigs: DesignConfigRecord; designPins: DesignPin; connections: ConnectionRecord; versions: VersionRecord; catalogs: CatalogRecord; selections: SelectionRecord; tests: TestRecord; configs: ConfigRecord; executions: ExecutionRecord; commands: CommandRecord; audit: AuditRecord }
export type Bindings = Record<Capability, string | null>;
export const bindingColumns = { product_profile: 'productProfileSelectionId', creative_angle: 'creativeAngleSelectionId', control_script: 'controlScriptSelectionId' } as const;
