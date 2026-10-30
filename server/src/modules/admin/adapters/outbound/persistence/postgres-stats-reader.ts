import { sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { users, projects, jobs } from '../../../../../shared/database/schema';
import type { AdminStatsReader, CoreStats, StatsPoint } from '../../../application/ports/stats-reader';
import type { StatsMetric, StatsPeriod } from '../../../domain/statistics';

export class PostgresAdminStatsReader implements AdminStatsReader {
  constructor(private readonly database: RecutDatabase) {}

  async userAndProjectStats(period: StatsPeriod): Promise<CoreStats> {
    const from = period.from.toISOString(), to = period.to.toISOString();
    // A single statement provides one snapshot across both groups. Never select
    // content columns or multiply counts by joining users/projects/jobs together.
    const result = await this.database.execute<CoreStats & Record<string, unknown>>(sql`
      with user_counts as (
        select count(*)::int as total,
          count(*) filter (where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz)::int as new_in_range,
          count(*) filter (where status = 'disabled')::int as disabled,
          count(*) filter (where coalesce(role, 'marketer') = 'marketer')::int as marketer,
          count(*) filter (where role = 'reviewer')::int as reviewer,
          count(*) filter (where role = 'admin')::int as admin
        from users
      ), activity as (
        select count(distinct p.owner_user_id)::int as active_in_range
        from jobs j join projects p on p.id = j.project_id
        where j.created_at >= ${from}::timestamptz and j.created_at < ${to}::timestamptz
      ), project_counts as (
        select count(*)::int as total,
          count(*) filter (where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz)::int as new_in_range
        from projects
      ), status_counts as (
        select coalesce(status, 'UNKNOWN') as status, count(*)::int as total from projects group by coalesce(status, 'UNKNOWN')
      )
      select jsonb_build_object('total', u.total, 'newInRange', u.new_in_range, 'disabled', u.disabled,
        'activeInRange', a.active_in_range, 'byRole', jsonb_build_object('marketer', u.marketer, 'reviewer', u.reviewer, 'admin', u.admin)) as users,
        jsonb_build_object('total', p.total, 'newInRange', p.new_in_range,
          'byStatus', coalesce((select jsonb_object_agg(status, total) from status_counts), '{}'::jsonb)) as projects
      from user_counts u cross join activity a cross join project_counts p`);
    return { users: result.rows[0].users, projects: result.rows[0].projects };
  }

  async timeseries(metric: StatsMetric, period: StatsPeriod): Promise<StatsPoint[]> {
    const source = {
      users_created: { table: users, at: users.createdAt }, projects_created: { table: projects, at: projects.createdAt },
      jobs_created: { table: jobs, at: jobs.createdAt }, jobs_failed: { table: jobs, at: jobs.completedAt },
    }[metric];
    const day = sql`to_char(${source.at} at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')`;
    const result = await this.database.execute<StatsPoint & Record<string, unknown>>(sql`
      select ${day} as date, count(*)::int as value from ${source.table}
      where ${source.at} >= ${period.from.toISOString()}::timestamptz and ${source.at} < ${period.to.toISOString()}::timestamptz
        ${metric === 'jobs_failed' ? sql`and ${jobs.status} = 'FAILED_FINAL' and ${jobs.completedAt} is not null` : sql``}
      group by ${day} order by ${day} asc`);
    return result.rows.map(row => ({ date: row.date, value: row.value }));
  }
}
