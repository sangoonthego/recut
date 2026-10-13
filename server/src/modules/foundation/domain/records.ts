export type JsonObject = Record<string, unknown>;
export type JobStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED_RETRYABLE' | 'FAILED_FINAL' | 'CANCELLED';
export type JobStage = 'ANALYZING' | 'PLANNING' | 'GENERATING' | 'VALIDATING' | 'RENDERING';

export interface JobStatusChanges {
  stage?: JobStage | null;
  result?: JsonObject | null;
  attempt?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  startedAt?: Date | null;
  completedAt?: Date | null;
}

export interface CreateUserInput {
  id?: string;
  email: string;
  fullName?: string;
  role?: 'marketer' | 'reviewer' | 'admin';
}

export interface CreateProjectInput {
  id?: string;
  ownerUserId: string;
  idempotencyKey: string;
  title: string;
  description?: string;
}

export interface CreateProductInput {
  id?: string;
  projectId: string;
  name?: string;
  brand?: string;
  category?: string;
}

export interface AppendProductProfileInput {
  id?: string;
  productId: string;
  status?: 'draft' | 'approved';
  name?: string;
  brand?: string;
  category?: string;
  description?: string;
  benefits?: unknown;
  usps?: unknown;
  ingredients?: unknown;
  claims?: unknown;
  targetAudience?: string;
  missingFields?: unknown;
  sourceTrace?: JsonObject;
  aiRunId?: string;
}

export interface CreateJobInput {
  id?: string;
  projectId: string;
  jobType: string;
  targetType?: string;
  targetId?: string;
  stage?: JobStage;
  idempotencyKey: string;
  payload: JsonObject;
  maxAttempts?: number;
}

export interface CreateAiRunInput {
  id?: string;
  projectId: string;
  jobId?: string;
  capability: string;
  provider: string;
  model: string;
  modelVersion?: string;
  promptVersion?: string;
  inputSnapshot: JsonObject;
  config?: JsonObject;
}

export interface ReplayResult<T> {
  value: T;
  replayed: boolean;
}
