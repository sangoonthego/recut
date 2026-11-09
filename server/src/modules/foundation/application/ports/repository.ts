import type { JsonObject, JobStatus, JobStatusChanges, CreateUserInput, CreateProjectInput, CreateProductInput, AppendProductProfileInput, CreateJobInput, CreateAiRunInput, ReplayResult } from '../../domain/records';

export interface OwnedProjectListRow {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
  cursorAt: string;
  hasApprovedProfile: boolean;
  hasApprovedSetup: boolean;
  hasCurrentAngle: boolean;
  hasCurrentScript: boolean;
}

export interface ProjectListCursor {
  updatedAt: string;
  id: string;
}

export interface FoundationRepository {
  withTransaction<T>(work: (repository: FoundationRepository) => Promise<T>): Promise<T>;
  createUser(input: CreateUserInput): Promise<unknown>;
  findUser(userId: string): Promise<unknown | undefined>;
  createProject(input: CreateProjectInput): Promise<ReplayResult<unknown>>;
  findOwnedProject(projectId: string, ownerUserId: string): Promise<unknown | undefined>;
  listOwnedProjects(ownerUserId: string, query: string | null, cursor?: ProjectListCursor): Promise<OwnedProjectListRow[]>;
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
