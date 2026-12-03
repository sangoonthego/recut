import type { components as Public } from '../../../../contracts/generated/public';
import type { components as Internal } from '../../../../contracts/generated/internal-ai';
import type { ProductIntelligenceProvider } from '../../integrations/ai/product-intelligence';

export type AngleDto = Public['schemas'];
export type AngleInput = Internal['schemas']['CreativeAngleGenerationInput'];
export type AngleOutput = Internal['schemas']['CreativeAngleGenerationResult'];
export interface AngleJob {
  snapshot: AngleDto['Job'];
  input: AngleInput;
  batch: number;
  maxAttempts: number;
}
export class CreativeAngleStateError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'PROFILE_NOT_CONFIRMED' | 'CREATIVE_SETUP_NOT_CONFIRMED'
    | 'ANGLE_NOT_CONFIRMABLE' | 'ANGLE_CONTEXT_STALE' | 'ANGLE_GENERATION_ACTIVE' | 'IDEMPOTENCY_CONFLICT' | 'JOB_NOT_RUNNING'
    | 'JOB_NOT_RETRYABLE' | 'JOB_NOT_CANCELLABLE' | 'SCRIPT_GENERATION_ACTIVE') {
    super('Creative Angle state does not allow this operation.');
  }
}
export interface AngleFailureDiagnostic {
  category: string;
  issues?: Array<{ dimension: string; path: string }>;
}

export interface CreativeAngleRepository {
  getState(projectId: string, ownerId: string): Promise<AngleDto['CreativeAngleState']>;
  start(projectId: string, ownerId: string, key: string): Promise<AngleJob>;
  confirm(angleId: string, ownerId: string): Promise<AngleDto['CreativeAngle']>;
  getJob(jobId: string, ownerId: string): Promise<AngleJob | undefined>;
  changeJob(jobId: string, ownerId: string, operation: 'retry' | 'cancel'): Promise<AngleJob | undefined>;
  claim(): Promise<AngleJob | undefined>;
  recover(): Promise<number>;
  beginRun(job: AngleJob, descriptor: ProductIntelligenceProvider['descriptor']): Promise<string>;
  complete(job: AngleJob, runId: string, output: AngleOutput, latencyMs: number): Promise<void>;
  fail(job: AngleJob, runId: string | undefined, code: string, retryable: boolean, latencyMs: number,
    diagnostic?: AngleFailureDiagnostic): Promise<void>;
}
