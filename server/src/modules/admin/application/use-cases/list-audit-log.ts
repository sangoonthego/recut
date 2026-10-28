import type { AdminAuditReader, AuditListQuery } from '../ports/audit-repository';

export class AdminAuditService {
  constructor(private readonly repository: AdminAuditReader) {}

  async list(query: AuditListQuery) {
    const result = await this.repository.list(query);
    return {
      items: result.items.map(entry => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
    };
  }
}
