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

export class PersistenceConflictError extends Error {
  readonly code = 'IDEMPOTENCY_CONFLICT';
  constructor(message = 'Idempotency key was already used for different input.') {
    super(message);
    this.name = 'PersistenceConflictError';
  }
}

export interface FoundationRepository {
  withTransaction<T>(work: (repository: FoundationRepository) => Promise<T>): Promise<T>;
  createUser(input: CreateUserInput): Promise<unknown>;
  findUser(userId: string): Promise<unknown | undefined>;
  createProject(input: CreateProjectInput): Promise<ReplayResult<unknown>>;
  findOwnedProject(projectId: string, ownerUserId: string): Promise<unknown | undefined>;
  updateProjectWorkflow(projectId: string, status: string, currentStage: string): Promise<unknown | undefined>;
  createProduct(input: CreateProductInput): Promise<ReplayResult<unknown>>;
  getProductByProject(projectId: string): Promise<unknown | undefined>;
  appendProductProfile(input: AppendProductProfileInput): Promise<unknown>;
  approveProductProfile(profileId: string, confirmedBy: string): Promise<unknown>;
  getLatestProductProfile(productId: string): Promise<unknown | undefined>;
  getApprovedProductProfile(productId: string): Promise<unknown | undefined>;
  createJob(input: CreateJobInput): Promise<ReplayResult<unknown>>;
  getJob(jobId: string): Promise<unknown | undefined>;
  updateJobStatus(jobId: string, status: JobStatus, changes?: JobStatusChanges): Promise<unknown | undefined>;
  createAiRun(input: CreateAiRunInput): Promise<unknown>;
  completeAiRun(aiRunId: string, outputSnapshot: JsonObject, latencyMs: number, costMetadata?: JsonObject): Promise<unknown | undefined>;
  failAiRun(aiRunId: string, errorCode: string, latencyMs: number): Promise<unknown | undefined>;
  getAiRun(aiRunId: string): Promise<unknown | undefined>;
}
