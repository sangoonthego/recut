import { statisticsPeriod, type StatsClock, type StatsRange, type StatsMetric } from '../../domain/statistics';
import type { AdminStatsReader } from '../ports/stats-reader';

export class AdminStatsService {
  constructor(private readonly reader: Pick<AdminStatsReader, 'timeseries'>, private readonly clock: StatsClock = () => new Date()) {}

  async timeseries(metric: StatsMetric, range: StatsRange) {
    const period = statisticsPeriod(range, this.clock);
    return { metric, range, points: await this.reader.timeseries(metric, period) };
  }
}
