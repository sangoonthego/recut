import type { StatsPeriod } from './statistics';

export const JOB_STUCK_AFTER_MS = 15 * 60 * 1000;
/** Strict SQL comparison against this bound excludes exactly fifteen minutes. */
export function jobStuckCutoff(period: Pick<StatsPeriod, 'to'>): Date {
  return new Date(period.to.getTime() - JOB_STUCK_AFTER_MS);
}
