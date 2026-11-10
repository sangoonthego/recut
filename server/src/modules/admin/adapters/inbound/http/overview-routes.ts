import type { FastifyInstance } from 'fastify';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import type { StatsRange } from '../../../domain/statistics';
import type { GetOverview } from '../../../application/use-cases/get-overview';

const invalid = (): never => { throw new AppError(422, 'VALIDATION_ERROR', 'Invalid statistics parameters.'); };
function parseRange(input: unknown): StatsRange {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return invalid();
  let range: string | undefined;
  for (const [key, value] of Object.entries(input)) {
    if (key !== 'range' || typeof value !== 'string') return invalid();
    range = value;
  }
  if (!range || !['24h', '7d', '30d'].includes(range)) return invalid();
  return range as StatsRange;
}
/** This capability is separate from timeseries and only mounted when supplied. */
export function registerAdminOverviewRoutes(app: FastifyInstance, service: Pick<GetOverview, 'execute'>): void {
  app.get('/stats/overview', async (request, reply) => {
    const range = parseRange(request.query);
    return send(reply, 200, 'AdminOverview', await service.execute(range));
  });
}
