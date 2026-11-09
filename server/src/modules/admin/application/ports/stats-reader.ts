import type { StatsMetric, StatsPeriod } from '../../domain/statistics';

export interface UserStats {
  total: number;
  newInRange: number;
  disabled: number;
  activeInRange: number;
  byRole: { marketer: number; reviewer: number; admin: number };
}
export interface ProjectStats { total: number; newInRange: number; byStatus: Record<string, number> }
export interface CoreStats { users: UserStats; projects: ProjectStats }
export interface StatsPoint { date: string; value: number }
export interface JobMeasurement { p50: number; p95: number; sampleCount: number }
export interface JobTypeStats {
  // Preserve stored types; the public validator, not the query, rejects unknown values.
  jobType: string;
  byStatus: Record<string, number>;
  successRate: number | null;
  waitMs: JobMeasurement | null;
  runMs: JobMeasurement | null;
}
export interface JobsStats {
  byType: JobTypeStats[];
  queued: number;
  running: number;
  stuck: number;
  topErrorCodes: { code: string; count: number }[];
  retryRate: number | null;
}
export interface AiRunStats {
  capability: string | null;
  provider: string | null;
  model: string | null;
  provenance: 'simulated' | 'real' | 'unknown';
  count: number;
  succeeded: number;
  failed: number;
  running: number;
  unknownStatus: number;
  failureRate: number | null;
  latencyMs: JobMeasurement | null;
}
export interface AdminStatsReader {
  /** The two groups and all their counters share one database snapshot. */
  userAndProjectStats(period: StatsPeriod): Promise<CoreStats>;
  timeseries(metric: StatsMetric, period: StatsPeriod): Promise<StatsPoint[]>;
  jobStats(period: StatsPeriod): Promise<JobsStats>;
  aiRunStats(period: StatsPeriod): Promise<AiRunStats[]>;
}
export type OverviewQueries = Pick<AdminStatsReader, 'userAndProjectStats' | 'jobStats' | 'aiRunStats'>;
export interface AdminOverviewReader {
  withOverviewSnapshot<T>(action: (queries: OverviewQueries) => Promise<T>): Promise<T>;
}
