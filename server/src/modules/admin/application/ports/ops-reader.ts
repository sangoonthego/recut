export interface OpsListWindow { page: number; pageSize: number; from?: string; to?: string }
export interface JobListQuery extends OpsListWindow { type?: string; status?: string; userId?: string }
export interface AiRunListQuery extends OpsListWindow { capability?: string; provider?: string; status?: string }
export interface AdminJobRecord {
  id: string; projectId: string; ownerUserId: string; jobType: string; status: string; stage: string | null;
  attempt: number; maxAttempts: number; errorCode: string | null; createdAt: Date; startedAt: Date | null; completedAt: Date | null;
}
export interface AdminAiRunRecord {
  id: string; projectId: string; jobId: string | null; capability: string | null; provider: string | null;
  model: string | null; promptVersion: string | null; status: string | null; provenance: 'simulated' | 'real' | 'unknown';
  latencyMs: number | null; errorCode: string | null; createdAt: Date; completedAt: Date | null;
}
export interface AdminJobReader { listJobs(query: JobListQuery): Promise<{ items: AdminJobRecord[]; total: number }> }
export interface AdminAiRunReader { listAiRuns(query: AiRunListQuery): Promise<{ items: AdminAiRunRecord[]; total: number }> }
