import type { FoundationRepository, ProjectListCursor } from '../ports/repository';

const cursorId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cursorTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

export class ProjectListQueryError extends Error {}

function invalidQuery(): never {
  throw new ProjectListQueryError('Invalid project list query.');
}

function normalizeQuery(raw: unknown): string | null {
  if (raw === undefined) return null;
  if (typeof raw !== 'string') return invalidQuery();
  const trimmed = raw.trim();
  const length = Array.from(trimmed).length;
  if (length < 1 || length > 100) return invalidQuery();
  return trimmed;
}

function readCursor(raw: unknown, normalizedQuery: string | null): ProjectListCursor | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string' || raw.length < 1 || raw.length > 512 || !/^[A-Za-z0-9_-]+$/.test(raw))
    return invalidQuery();
  try {
    const decoded = Buffer.from(raw, 'base64url').toString('utf8');
    if (Buffer.from(decoded).toString('base64url') !== raw) return invalidQuery();
    const parsed: unknown = JSON.parse(decoded);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return invalidQuery();
    const value = parsed as Record<string, unknown>;
    if (Object.keys(value).sort().join(',') !== 'id,q,updatedAt,v' || value.v !== 1
      || value.q !== normalizedQuery?.toLowerCase() && !(value.q === null && normalizedQuery === null)
      || typeof value.updatedAt !== 'string' || !cursorTime.test(value.updatedAt)
      || !Number.isFinite(Date.parse(value.updatedAt))
      || new Date(value.updatedAt).toISOString().slice(0, 19) !== value.updatedAt.slice(0, 19)
      || typeof value.id !== 'string' || !cursorId.test(value.id)) return invalidQuery();
    return { updatedAt: value.updatedAt, id: value.id };
  } catch {
    return invalidQuery();
  }
}

function resumeStep(row: Awaited<ReturnType<FoundationRepository['listOwnedProjects']>>[number]) {
  if (row.hasCurrentAngle || row.hasCurrentScript) return 'control-script' as const;
  if (row.hasApprovedSetup) return 'creative-angle' as const;
  if (row.hasApprovedProfile) return 'creative-setup' as const;
  return 'product' as const;
}

export class ListProjectsUseCase {
  constructor(private readonly repository: FoundationRepository) {}

  async list(ownerUserId: string, raw: { q?: unknown; cursor?: unknown } = {}) {
    const query = normalizeQuery(raw.q);
    const cursor = readCursor(raw.cursor, query);
    const rows = await this.repository.listOwnedProjects(ownerUserId, query, cursor);
    const visible = rows.slice(0, 20);
    const last = visible.at(-1);
    const nextCursor = rows.length > 20 && last ? Buffer.from(JSON.stringify({
      v: 1, q: query?.toLowerCase() ?? null, updatedAt: last.cursorAt, id: last.id,
    })).toString('base64url') : null;
    return {
      items: visible.map(row => ({
        id: row.id, name: row.title, createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(), resumeStep: resumeStep(row),
      })),
      nextCursor,
    };
  }
}
