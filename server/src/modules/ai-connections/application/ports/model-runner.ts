import type { Capability, DesignCapability } from '../../domain/model';
import type { SelectionRecord, TestOutcome, VersionRecord } from '../../domain/records';
export interface ModelRunner {
  test(version: VersionRecord, key: string, selection: SelectionRecord,
    mode: 'smoke' | 'capability', capability: Capability | DesignCapability | null, maxOutputTokens: number): Promise<TestOutcome>;
}
