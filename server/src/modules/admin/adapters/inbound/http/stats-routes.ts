import type { FastifyInstance } from 'fastify';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import type { StatsMetric, StatsRange } from '../../../domain/statistics';
import type { AdminStatsService } from '../../../application/use-cases/read-timeseries';

const invalid = (): never => { throw new AppError(422, 'VALIDATION_ERROR', 'Invalid statistics parameters.'); };
function parseStatsQuery(input: unknown): { metric: StatsMetric; range: StatsRange } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!['metric', 'range'].includes(key) || typeof value !== 'string') return invalid();
    values[key] = value;
  }
  if (!['users_created', 'projects_created', 'jobs_created', 'jobs_failed'].includes(values.metric)
    || !['24h', '7d', '30d'].includes(values.range)) return invalid();
  return { metric: values.metric as StatsMetric, range: values.range as StatsRange };
}
/** Mounted through the guarded admin extension; retain normal operational logs. */
export function registerAdminStatsRoutes(app: FastifyInstance, service: Pick<AdminStatsService, 'timeseries'>): void {
  app.get('/stats/timeseries', async (request, reply) => {
    const query = parseStatsQuery(request.query);
    return send(reply, 200, 'AdminTimeseries', await service.timeseries(query.metric, query.range));
  });
}
