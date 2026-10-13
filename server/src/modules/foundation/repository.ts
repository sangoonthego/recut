// Legacy workflows/tests consume this path. Remove only when those callers migrate.
// One class identity and one application port; no duplicate implementation.
export { PersistenceConflictError } from './index';
export type { FoundationRepository, JsonObject, JobStatus, JobStage, JobStatusChanges, CreateUserInput, CreateProjectInput, CreateProductInput, AppendProductProfileInput, CreateJobInput, CreateAiRunInput, ReplayResult } from './index';
