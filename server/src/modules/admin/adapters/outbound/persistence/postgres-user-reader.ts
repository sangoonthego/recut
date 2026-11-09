import { sql, type SQL } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import type { AdminUserReader, AdminUserRecord, AdminUserDetailRecord, UserListQuery } from '../../../application/ports/user-reader';
import { validateUserListQuery } from '../../../domain/user-read-model';

interface UserSqlRow extends Record<string, unknown> {
  id: string | null;
  email: string;
  full_name: string | null;
  role: AdminUserRecord['role'];
  status: AdminUserRecord['status'];
  created_at: Date;
  last_activity_at: Date | null;
  project_count: number;
  total: number;
  projects_by_status: Record<string, number>;
  jobs: AdminUserDetailRecord['jobs'];
  ai_runs: AdminUserDetailRecord['aiRuns'];
}
function record(row: UserSqlRow): AdminUserRecord {
  return { id: row.id!, email: row.email, fullName: row.full_name, role: row.role, status: row.status,
    createdAt: new Date(row.created_at), lastActivityAt: row.last_activity_at === null ? null : new Date(row.last_activity_at),
    projectCount: row.project_count };
}

export class PostgresAdminUserReader implements AdminUserReader {
  constructor(private readonly database: RecutDatabase) {}

  async list(query: UserListQuery) {
    validateUserListQuery(query);
    const filters: SQL[] = [];
    if (query.role !== undefined) filters.push(sql`coalesce(u.role, 'marketer') = ${query.role}`);
    if (query.status !== undefined) filters.push(sql`coalesce(u.status, 'active') = ${query.status}`);
    if (query.q) {
      const pattern = '%' + query.q.replace(/[\\%_]/g, '\\$&') + '%';
      filters.push(sql`(u.email ilike ${pattern} escape ${'\\'} or u.full_name ilike ${pattern} escape ${'\\'})`);
    }
    // Only fixed SQL fragments can select ordering. Activity for ALL owners is
    // aggregated before the page, including owners absent from creation-order pages.
    const ordering = {
      createdAt_desc: sql`created_at desc, id asc`, createdAt_asc: sql`created_at asc, id asc`,
      email_asc: sql`lower(email) asc, id asc`, lastActivityAt_desc: sql`last_activity_at desc nulls last, id asc`,
    }[query.sort ?? 'createdAt_desc'];
    const result = await this.database.execute<UserSqlRow>(sql`
      with project_counts as (
        select owner_user_id, count(*)::int as project_count from projects group by owner_user_id
      ), activity as (
        select p.owner_user_id, max(j.created_at) as last_activity_at
        from projects p join jobs j on j.project_id = p.id group by p.owner_user_id
      ), filtered as (
        select u.id, u.email, u.full_name, coalesce(u.role, 'marketer') as role,
          coalesce(u.status, 'active') as status, u.created_at,
          coalesce(p.project_count, 0) as project_count, a.last_activity_at
        from users u left join project_counts p on p.owner_user_id = u.id
          left join activity a on a.owner_user_id = u.id
        ${filters.length ? sql`where ${sql.join(filters, sql` and `)}` : sql``}
      )
      select page.*, totals.total from (select count(*)::int as total from filtered) totals
      left join lateral (select * from filtered order by ${ordering}
        limit ${query.pageSize} offset ${(query.page - 1) * query.pageSize}) page on true
      order by ${ordering}`);
    // LEFT JOIN keeps the total even when OFFSET is past the final page.
    return { items: result.rows.filter(row => row.id !== null).map(record), total: result.rows[0].total };
  }

  async get(userId: string): Promise<AdminUserDetailRecord | null> {
    // Independent aggregates prevent jobs × AI runs × projects join fanout.
    const result = await this.database.execute<UserSqlRow>(sql`
      with owned as (select id, status from projects where owner_user_id = ${userId}::uuid),
      project_groups as (select coalesce(status, 'UNKNOWN') as status, count(*)::int as n from owned group by coalesce(status, 'UNKNOWN')),
      job_counts as (select count(*)::int as total, count(*) filter (where j.status = 'FAILED_FINAL')::int as failed,
        max(j.created_at) as last_activity_at from jobs j join owned p on p.id = j.project_id),
      ai_counts as (select count(*)::int as total, count(*) filter (where a.status = 'failed')::int as failed
        from ai_runs a join owned p on p.id = a.project_id)
      select u.id, u.email, u.full_name, coalesce(u.role, 'marketer') as role, coalesce(u.status, 'active') as status,
        u.created_at, j.last_activity_at, (select count(*)::int from owned) as project_count,
        coalesce((select jsonb_object_agg(status, n) from project_groups), '{}'::jsonb) as projects_by_status,
        jsonb_build_object('total', j.total, 'failed', j.failed) as jobs,
        jsonb_build_object('total', a.total, 'failed', a.failed) as ai_runs
      from users u cross join job_counts j cross join ai_counts a where u.id = ${userId}::uuid`);
    const row = result.rows[0];
    return row ? { ...record(row), projectsByStatus: row.projects_by_status, jobs: row.jobs, aiRuns: row.ai_runs } : null;
  }
}
