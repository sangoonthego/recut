import { randomUUID } from 'node:crypto';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { RecutDatabase } from '../../../../../infrastructure/database/client';
import { products, projects } from '../../../../../shared/database/schema';
import type { CampaignWorkspaceRepository, WorkspaceCampaign } from '../../../application/use-cases/campaign-workspace';
import { canonicalDigest, identityDigest } from '../../../domain/digests';
import { defaultDesignSettings, DesignDomainError } from '../../../domain/model';
import { designCampaigns, designJobs } from './postgres-schema';

type Transaction = Parameters<Parameters<RecutDatabase['transaction']>[0]>[0];
type Query = Parameters<CampaignWorkspaceRepository['list']>[1];
type WorkspaceRow = Omit<WorkspaceCampaign, 'thumbnail'> & { artifactId: string | null; mediaId: string | null; sortKey: string };

function mapItem(row: WorkspaceRow): WorkspaceCampaign {
  const { artifactId, mediaId, sortKey, ...item } = row;
  void sortKey;
  return {
    ...item,
    createdAt: new Date(item.createdAt).toISOString(),
    updatedAt: new Date(item.updatedAt).toISOString(),
    thumbnail: artifactId ? { kind: 'artifact', id: artifactId } : mediaId ? { kind: 'reference', id: mediaId } : null,
  };
}

function collectionRows(db: RecutDatabase | Transaction, owner: string, filter: SQL, query: Query | (Omit<Query, 'status'> & { status: 'all' }), limit: number) {
  const nameSort = query.sort === 'name-asc' || query.sort === 'name-desc';
  const ascending = query.sort === 'name-asc' || query.sort === 'oldest';
  const orderKey = nameSort ? sql`lower(c.title)` : sql`(greatest(c.updated_at, p.updated_at, g.updated_at)::text)`;
  const comparison = ascending ? sql`>` : sql`<`;
  const direction = ascending ? sql`asc` : sql`desc`;
  const escaped = query.q.replace(/[!%_]/gu, '!$&');
  const pattern = '%' + escaped + '%';
  const search = query.q ? sql`and (
    c.title ilike ${pattern} escape '!' or coalesce(profile.name, product.name) ilike ${pattern} escape '!'
    or coalesce(profile.brand, product.brand) ilike ${pattern} escape '!'
  )` : sql``;
  const status = query.status === 'all' ? sql`true` : query.status === 'active' ? sql`"status" <> 'archived'` : sql`"status" = ${query.status}`;
  const after = query.after ? sql`and ("sortKey", id) ${comparison} (${query.after.key}, ${query.after.id}::uuid)` : sql``;

  return db.execute<WorkspaceRow>(sql`
    with summaries as (
      select c.id, p.id as "projectId", c.title as name, p.description, c.revision,
        coalesce(profile.name, product.name) as "productName", coalesce(profile.brand, product.brand) as brand,
        case when p.status = 'ARCHIVED' then 'archived'
          when g.initial_outcome = 'COMPLETED' then 'completed'
          when c.approved_profile_id is not null or jsonb_array_length(c.reference_ids) > 0
            or product.name is not null or g.id is not null then 'in-progress'
          else 'draft' end as status,
        case when c.state <> 'READY' then 'product' when g.id is not null then 'campaign' else 'direction' end as "resumeStep",
        g.id as "generationId", c.primary_media_id as "mediaId", approved.thumbnail_asset_id as "artifactId",
        c.created_at::text as "createdAt", greatest(c.updated_at, p.updated_at, g.updated_at)::text as "updatedAt",
        ${orderKey} as "sortKey"
      from design_campaigns c
      join projects p on p.id = c.project_id
      join products product on product.id = c.product_id and product.project_id = p.id
      left join product_profile_versions profile on profile.id = c.approved_profile_id and profile.status = 'approved'
      left join lateral (
        select id, initial_outcome, updated_at from design_generations
        where campaign_id = c.id order by generation_no desc limit 1
      ) g on true
      left join lateral (
        select version.thumbnail_asset_id
        from design_asset_slots slot
        join design_asset_versions version on version.id = slot.current_version_id and version.review_state = 'APPROVED'
        where slot.generation_id = g.id and version.thumbnail_asset_id is not null
        order by slot.ordinal limit 1
      ) approved on true
      where p.owner_user_id = ${owner}::uuid ${filter} ${search}
    )
    select * from summaries where ${status} ${after}
    order by "sortKey" ${direction}, id ${direction} limit ${limit}
  `);
}

async function readIncludingArchived(db: RecutDatabase | Transaction, owner: string, id: string) {
  const result = await collectionRows(db, owner, sql`and c.id = ${id}::uuid`,
    { q: '', sort: 'recent', status: 'all' }, 1);
  return result.rows[0] ? mapItem(result.rows[0]) : undefined;
}

export class PostgresCampaignWorkspaceRepository implements CampaignWorkspaceRepository {
  constructor(private readonly database: RecutDatabase) {}

  async list(owner: string, query: Query, limit: number) {
    const { rows } = await collectionRows(this.database, owner, sql``, query, limit);
    return rows.map(row => ({ item: mapItem(row), key: row.sortKey }));
  }

  read(owner: string, campaignId: string) {
    return readIncludingArchived(this.database, owner, campaignId);
  }

  create(owner: string, key: string, input: Parameters<CampaignWorkspaceRepository['create']>[2]) {
    const idempotencyKey = 'design-workspace-' + canonicalDigest(key);
    return this.database.transaction(async tx => {
      const now = new Date();
      const [project] = await tx.insert(projects).values({
        id: randomUUID(), ownerUserId: owner, idempotencyKey, title: input.name, description: input.description || null,
        status: 'DRAFT', currentStage: '1', createdAt: now, updatedAt: now,
      }).onConflictDoNothing({ target: [projects.ownerUserId, projects.idempotencyKey] }).returning();

      if (!project) {
        const [existing] = await tx.select({ id: designCampaigns.id, title: projects.title, description: projects.description })
          .from(projects).innerJoin(designCampaigns, eq(designCampaigns.projectId, projects.id))
          .where(and(eq(projects.ownerUserId, owner), eq(projects.idempotencyKey, idempotencyKey)));
        if (!existing || existing.title !== input.name || existing.description !== (input.description || null)) {
          throw new DesignDomainError('IDEMPOTENCY_CONFLICT', 'Campaign creation key already used.');
        }
        const item = await readIncludingArchived(tx, owner, existing.id);
        if (!item) throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
        return { item, created: false };
      }

      const productId = randomUUID();
      await tx.insert(products).values({ id: productId, projectId: project.id, createdAt: now, updatedAt: now });
      const settings = defaultDesignSettings();
      const id = randomUUID();
      await tx.insert(designCampaigns).values({
        id, projectId: project.id, productId, title: input.name, revision: 1, state: 'DRAFT',
        referenceIds: [], settings: { ...settings }, createdAt: now, updatedAt: now,
        identityDigest: identityDigest({
          product: { id: productId, name: '', brand: '', category: 'Skincare', description: '', benefits: [], ingredients: [], claims: [] },
          primaryMediaId: null, references: [], locale: settings.locale,
        }),
      });
      const item = await readIncludingArchived(tx, owner, id);
      if (!item) throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      return { item, created: true };
    });
  }

  update(owner: string, campaignId: string, input: Parameters<CampaignWorkspaceRepository['update']>[2]) {
    return this.database.transaction(async tx => {
      const [owned] = await tx.select({
        id: designCampaigns.id, revision: designCampaigns.revision, projectId: projects.id, status: projects.status,
      }).from(designCampaigns).innerJoin(projects, eq(designCampaigns.projectId, projects.id))
        .where(and(eq(designCampaigns.id, campaignId), eq(projects.ownerUserId, owner))).for('update', { of: designCampaigns });
      if (!owned) throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      if (input.expectedRevision !== owned.revision) {
        throw new DesignDomainError('DESIGN_REVISION_CONFLICT', 'Campaign revision does not match.');
      }
      if (input.archived === true) {
        const [active] = await tx.select({ id: designJobs.id }).from(designJobs)
          .where(and(eq(designJobs.campaignId, campaignId), sql`${designJobs.state} in ('QUEUED', 'RUNNING', 'CANCEL_PENDING')`)).limit(1);
        if (active) throw new DesignDomainError('DESIGN_JOB_ACTIVE', 'Campaign has an active job.');
      }
      const now = new Date();
      await tx.update(designCampaigns).set({ title: input.name, revision: owned.revision + 1, updatedAt: now })
        .where(eq(designCampaigns.id, campaignId));
      if (input.description !== undefined || input.archived !== undefined) {
        await tx.update(projects).set({
          description: input.description === undefined ? undefined : input.description || null,
          status: input.archived ? 'ARCHIVED' : input.archived === false && owned.status === 'ARCHIVED' ? 'DRAFT' : undefined,
          updatedAt: now,
        }).where(eq(projects.id, owned.projectId));
      }
      const item = await readIncludingArchived(tx, owner, campaignId);
      if (!item) throw new DesignDomainError('NOT_FOUND', 'Resource not found.');
      return item;
    });
  }
}
