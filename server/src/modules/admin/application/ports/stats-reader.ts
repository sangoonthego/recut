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
export interface AdminStatsReader {
  /** The two groups and all their counters share one database snapshot. */
  userAndProjectStats(period: StatsPeriod): Promise<CoreStats>;
  timeseries(metric: StatsMetric, period: StatsPeriod): Promise<StatsPoint[]>;
}
