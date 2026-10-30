import { sql } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { users, projects, jobs } from '../../../../../shared/database/schema';
import type { AdminStatsReader, CoreStats, StatsPoint, JobsStats } from '../../../application/ports/stats-reader';
import type { StatsMetric, StatsPeriod } from '../../../domain/statistics';
import { jobStuckCutoff } from '../../../domain/job-statistics';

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

  async jobStats(period: StatsPeriod): Promise<JobsStats> {
    const from = period.from.toISOString(), to = period.to.toISOString(), cutoff = jobStuckCutoff(period).toISOString();
    const waitValid = sql`attempt = 1 and started_at is not null and started_at >= created_at`;
    const runValid = sql`status in ('SUCCEEDED', 'FAILED_FINAL') and started_at is not null
      and completed_at is not null and completed_at >= started_at`;
    const waitMs = sql`(extract(epoch from (started_at - created_at)) * 1000)::float8`;
    const runMs = sql`(extract(epoch from (completed_at - started_at)) * 1000)::float8`;
    // One statement snapshot for period metrics AND global queue state. No joins
    // to projects or content reads; each grouped CTE has one row per grouping key.
    const result = await this.database.execute<{ jobs: JobsStats }>(sql`
      with in_range as (
        select job_type, status, attempt, created_at, started_at, completed_at, error_code
        from jobs where created_at >= ${from}::timestamptz and created_at < ${to}::timestamptz
      ), status_counts as (
        select job_type, status, count(*)::int as n from in_range group by job_type, status
      ), status_groups as (
        select job_type, jsonb_object_agg(status, n) as by_status from status_counts group by job_type
      ), measures as (
        select job_type,
          (count(*) filter (where status = 'SUCCEEDED'))::float8
            / nullif(count(*) filter (where status in ('SUCCEEDED', 'FAILED_FINAL')), 0) as success_rate,
          count(*) filter (where ${waitValid})::int as wait_count,
          percentile_cont(0.5) within group (order by ${waitMs}) filter (where ${waitValid}) as wait_p50,
          percentile_cont(0.95) within group (order by ${waitMs}) filter (where ${waitValid}) as wait_p95,
          count(*) filter (where ${runValid})::int as run_count,
          percentile_cont(0.5) within group (order by ${runMs}) filter (where ${runValid}) as run_p50,
          percentile_cont(0.95) within group (order by ${runMs}) filter (where ${runValid}) as run_p95
        from in_range group by job_type
      ), type_rows as (
        select m.job_type, jsonb_build_object('jobType', m.job_type, 'byStatus', s.by_status, 'successRate', m.success_rate,
          'waitMs', case when m.wait_count = 0 then null else jsonb_build_object('p50', m.wait_p50, 'p95', m.wait_p95, 'sampleCount', m.wait_count) end,
          'runMs', case when m.run_count = 0 then null else jsonb_build_object('p50', m.run_p50, 'p95', m.run_p95, 'sampleCount', m.run_count) end) as value
        from measures m join status_groups s on s.job_type = m.job_type
      ), snapshot_counts as (
        select count(*) filter (where status = 'QUEUED')::int as queued,
          count(*) filter (where status = 'RUNNING')::int as running,
          count(*) filter (where status = 'RUNNING' and started_at < ${cutoff}::timestamptz)::int as stuck from jobs
      ), errors as (
        select error_code as code, count(*)::int as n from in_range
        where status in ('FAILED_RETRYABLE', 'FAILED_FINAL') and error_code is not null
        group by error_code order by n desc, error_code asc limit 5
      ), retries as (
        select (count(*) filter (where attempt > 1))::float8 / nullif(count(*) filter (where attempt >= 1), 0) as rate from in_range
      )
      select jsonb_build_object(
        'byType', coalesce((select jsonb_agg(value order by job_type asc) from type_rows), '[]'::jsonb),
        'queued', q.queued, 'running', q.running, 'stuck', q.stuck,
        'topErrorCodes', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'count', n) order by n desc, code asc) from errors), '[]'::jsonb),
        'retryRate', r.rate) as jobs from snapshot_counts q cross join retries r`);
    return result.rows[0].jobs;
  }
}
