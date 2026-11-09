export type StatsRange = '24h' | '7d' | '30d';
export type StatsMetric = 'users_created' | 'projects_created' | 'jobs_created' | 'jobs_failed';
export interface StatsPeriod { range: StatsRange; from: Date; to: Date }
export type StatsClock = () => Date;
const durationMs: Record<StatsRange, number> = { '24h': 24 * 60 * 60 * 1000, '7d': 7 * 24 * 60 * 60 * 1000, '30d': 30 * 24 * 60 * 60 * 1000 };

/** Rolling elapsed time, never calendar-day alignment. Capture the clock once
 * so future overview readers can share these exact [from,to) bounds. */
export function statisticsPeriod(range: StatsRange, clock: StatsClock): StatsPeriod {
  const to = new Date(clock().getTime());
  return { range, from: new Date(to.getTime() - durationMs[range]), to };
}
