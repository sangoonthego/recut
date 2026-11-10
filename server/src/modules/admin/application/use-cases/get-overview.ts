import { statisticsPeriod, type StatsClock, type StatsRange } from '../../domain/statistics';
import type { AdminOverviewReader } from '../ports/stats-reader';

export class GetOverview {
  constructor(private readonly reader: AdminOverviewReader, private readonly clock: StatsClock = () => new Date()) {}

  async execute(range: StatsRange) {
    const period = statisticsPeriod(range, this.clock);
    const groups = await this.reader.withOverviewSnapshot(async queries => {
      const core = await queries.userAndProjectStats(period);
      const jobs = await queries.jobStats(period);
      const aiRuns = await queries.aiRunStats(period);
      return { ...core, jobs, aiRuns };
    });
    const to = period.to.toISOString();
    return { range, from: period.from.toISOString(), to, generatedAt: to, ...groups };
  }
}
