import type { ScriptResult } from '../../domain/model';
import type { ScriptSnapshot } from '../input-snapshot';
import type { ScriptProviderDescriptor } from './provider';
import type { ScriptFailureDiagnostic } from '../../domain/failure-diagnostic';

export interface ScriptJob {
  readonly id: string;
  readonly projectId: string;
  readonly attempt: number;
  readonly maxAttempts: number;
}

/** Missing snapshot means corrupt stored input has already been failed final under lock. */
export interface ScriptClaim { job: ScriptJob; snapshot: ScriptSnapshot | undefined }

export interface ControlScriptRepository {
  getState(projectId: string, ownerId: string): Promise<unknown>;
  getVersion(scriptId: string, ownerId: string): Promise<unknown>;
  accept(projectId: string, ownerId: string, key: string): Promise<{ jobId: string }>;
  getJob(jobId: string, ownerId: string): Promise<unknown | undefined>;
  ownsJob(jobId: string, ownerId: string): Promise<boolean>;
  save(scriptId: string, ownerId: string, body: unknown): Promise<unknown>;
  confirm(scriptId: string, ownerId: string, body: unknown): Promise<unknown>;
  claim(): Promise<ScriptClaim | undefined>;
  beginRun(job: ScriptJob, snapshot: ScriptSnapshot, descriptor: ScriptProviderDescriptor, timeoutMs: number): Promise<string | undefined>;
  complete(job: ScriptJob, runId: string, result: ScriptResult, latencyMs: number): Promise<void>;
  fail(job: ScriptJob, runId: string | undefined, code: string, retryable: boolean, latencyMs: number | null,
    diagnostic?: ScriptFailureDiagnostic): Promise<void>;
  recover(): Promise<number>;
  changeJob(jobId: string, ownerId: string, operation: 'retry' | 'cancel'): Promise<unknown | undefined>;
}
