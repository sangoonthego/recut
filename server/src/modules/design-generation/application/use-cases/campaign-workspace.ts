import { canonicalDigest } from '../../domain/digests';
import { DesignDomainError } from '../../domain/model';

export type WorkspaceStatus = 'draft' | 'in-progress' | 'completed' | 'archived' | 'trashed';
export type WorkspaceSort = 'recent' | 'oldest' | 'name-asc' | 'name-desc';

export interface WorkspaceCampaign {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  productName: string | null;
  brand: string | null;
  status: WorkspaceStatus;
  resumeStep: 'product' | 'direction' | 'campaign';
  generationId: string | null;
  revision: number;
  thumbnail: { kind: 'artifact' | 'reference'; id: string } | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceQuery {
  q?: string;
  status?: WorkspaceStatus | 'active';
  sort?: WorkspaceSort;
  cursor?: string;
}

export interface WorkspaceInput {
  name: string;
  description?: string;
}

export interface WorkspaceUpdate {
  expectedRevision: number;
  name?: string;
  description?: string;
  archived?: boolean;
  deleted?: boolean;
}

interface WorkspaceCursor {
  criteria: string;
  key: string;
  id: string;
}

interface WorkspacePageQuery {
  q: string;
  status: NonNullable<WorkspaceQuery['status']>;
  sort: WorkspaceSort;
  after?: Pick<WorkspaceCursor, 'id' | 'key'>;
}

const PAGE_SIZE = 24;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export interface CampaignWorkspaceRepository {
  list(owner: string, query: WorkspacePageQuery, limit: number): Promise<{ item: WorkspaceCampaign; key: string }[]>;
  read(owner: string, campaignId: string): Promise<WorkspaceCampaign | undefined>;
  create(owner: string, key: string, input: WorkspaceInput): Promise<{ item: WorkspaceCampaign; created: boolean }>;
  update(owner: string, campaignId: string, input: WorkspaceUpdate): Promise<WorkspaceCampaign>;
}

function readCursor(raw: string, expected: WorkspacePageQuery): WorkspaceCursor {
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(raw)) throw new Error();
    const decoded: Partial<WorkspaceCursor> = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (decoded.criteria === canonicalDigest(expected) &&
        typeof decoded.key === 'string' && decoded.key.length <= 255 &&
        typeof decoded.id === 'string' && UUID.test(decoded.id)) return decoded as WorkspaceCursor;
  } catch { /* Invalid input is reported with the same public error. */ }
  throw new DesignDomainError('VALIDATION_ERROR', 'Invalid campaign pagination cursor.');
}

function normalizeTitle(title: string): string {
  const normalized = title.trim();
  if (!normalized) throw new DesignDomainError('VALIDATION_ERROR', 'Campaign title must not be blank.');
  return normalized;
}

export class CampaignWorkspaceService {
  constructor(private readonly repository: CampaignWorkspaceRepository) {}

  async list(owner: string, query: WorkspaceQuery) {
    const q = (query.q ?? '').trim().replace(/\s+/gu, ' ');
    const sort = query.sort ?? 'recent';
    const status = query.status ?? 'active';
    const criteria = { q, sort, status };
    const after = query.cursor ? readCursor(query.cursor, criteria) : undefined;
    const rows = await this.repository.list(owner, { ...criteria, after }, PAGE_SIZE + 1);
    const page = rows.slice(0, PAGE_SIZE);
    const last = page.at(-1);
    const nextCursor = rows.length > PAGE_SIZE && last
      ? Buffer.from(JSON.stringify({ criteria: canonicalDigest(criteria), key: last.key, id: last.item.id })).toString('base64url')
      : null;
    return { items: page.map(row => row.item), nextCursor };
  }

  async read(owner: string, campaignId: string) {
    const item = await this.repository.read(owner, campaignId);
    if (!item) throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
    return item;
  }

  create(owner: string, key: string, input: WorkspaceInput) {
    return this.repository.create(owner, key, { name: normalizeTitle(input.name), description: input.description?.trim() });
  }

  update(owner: string, campaignId: string, input: WorkspaceUpdate) {
    if (input.archived !== undefined && input.deleted !== undefined) {
      throw new DesignDomainError('VALIDATION_ERROR', 'Archive and delete transitions cannot be combined in one request.');
    }
    return this.repository.update(owner, campaignId, {
      ...input, name: input.name === undefined ? undefined : normalizeTitle(input.name), description: input.description?.trim(),
    });
  }

  remove(owner: string, campaignId: string, expectedRevision: number) {
    return this.update(owner, campaignId, { expectedRevision, deleted: true });
  }
}
