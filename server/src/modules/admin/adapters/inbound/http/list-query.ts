import { AppError } from '../../../../../shared/errors';

export const invalidQuery = (): never => { throw new AppError(422, 'VALIDATION_ERROR', 'Invalid query parameters.'); };
export const uuidQueryPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function integer(value: string | undefined, fallback: number, maximum = Number.MAX_SAFE_INTEGER): number {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(value)) return invalidQuery();
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > maximum) return invalidQuery();
  return parsed;
}
function utc(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})[Tt](\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z$/.exec(value);
  if (!match || match[1].startsWith('0000')) return invalidQuery();
  const stem = match[1] + 'T' + match[2];
  const milliseconds = Date.parse(stem + 'Z');
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 19) !== stem) return invalidQuery();
  return { milliseconds, fraction: match[3] ?? '' };
}
/** Audit pagination and UTC comparison, shared without changing their semantics. */
export function parseListWindowQuery(query: Record<string, string>) {
  const result: { page: number; pageSize: number; from?: string; to?: string } = {
    page: integer(query.page, 1), pageSize: integer(query.pageSize, 20, 100),
  };
  if (!Number.isSafeInteger((result.page - 1) * result.pageSize)) return invalidQuery();
  for (const key of ['from', 'to'] as const) if (query[key] !== undefined) { utc(query[key]); result[key] = query[key]; }
  if (result.from !== undefined && result.to !== undefined) {
    const from = utc(result.from), to = utc(result.to);
    const width = Math.max(from.fraction.length, to.fraction.length);
    if (from.milliseconds > to.milliseconds || (from.milliseconds === to.milliseconds
      && from.fraction.padEnd(width, '0') >= to.fraction.padEnd(width, '0'))) return invalidQuery();
  }
  return result;
}
