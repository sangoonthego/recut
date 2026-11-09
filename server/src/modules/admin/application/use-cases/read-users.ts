import type { AdminUserReader, UserListQuery, AdminUserRecord } from '../ports/user-reader';

const timestamps = (row: AdminUserRecord) => ({
  ...row, createdAt: row.createdAt.toISOString(), lastActivityAt: row.lastActivityAt?.toISOString() ?? null,
});
export class AdminUsersService {
  constructor(private readonly reader: AdminUserReader) {}

  async list(query: UserListQuery) {
    const result = await this.reader.list(query);
    return { items: result.items.map(timestamps), total: result.total, page: query.page, pageSize: query.pageSize };
  }

  async get(userId: string) {
    const row = await this.reader.get(userId);
    return row ? { ...timestamps(row), projectsByStatus: row.projectsByStatus, jobs: row.jobs, aiRuns: row.aiRuns } : null;
  }
}
