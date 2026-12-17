import type { Records, ProjectRecord, CommandRecord } from '../../domain/records';
export interface QueryOptions<T> {
  orderBy?: keyof T; descending?: boolean; limit?: number;
  since?: { field: keyof T; value: string };
  after?: { value: string; id: string };
}
export interface ConnectionUnit {
  find<K extends keyof Records>(kind: K, filters?: Partial<Records[K]>, options?: QueryOptions<Records[K]>): Promise<Records[K][]>;
  insert<K extends keyof Records>(kind: K, value: Records[K]): Promise<void>;
  updateCommand(id: string, value: Partial<CommandRecord>): Promise<void>;
  removeCommand(id: string): Promise<void>;
  defaultsAvailable(): Promise<boolean>;
  designAvailable?(): Promise<boolean>;
  assertAdmin(actorId: string): Promise<void>;
  lockProject(projectId: string): Promise<void>;
  projects(query: { q?: string; ownerId?: string; limit: number; after?: { value: string; id: string } }): Promise<ProjectRecord[]>;
}
export interface ConnectionStore {
  read<T>(action: (unit: ConnectionUnit) => Promise<T>): Promise<T>;
  transaction<T>(locks: readonly string[], action: (unit: ConnectionUnit) => Promise<T>): Promise<T>;
}
