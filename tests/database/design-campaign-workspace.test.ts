import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';

const owner = randomUUID();
const stranger = randomUUID();
const headers = { authorization: 'Bearer campaign-owner' };
const foreignHeaders = { authorization: 'Bearer campaign-stranger' };
const collection = '/api/v1/design-campaigns';
const title = 'Chiến dịch Đà Nẵng';
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext | undefined;
let runtime: Awaited<ReturnType<typeof composeApp>> | undefined;

function create(name: string, key = randomUUID()) {
  return runtime!.app.inject({
    method: 'POST', url: collection,
    headers: { ...headers, 'idempotency-key': key },
    payload: { name, description: 'Mô tả' },
  });
}

describe('Campaign Workspace — authenticated API and isolated PostgreSQL', () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm').start();
    database = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 5, idleTimeoutMs: 5_000, statementTimeoutMs: 20_000 });
    await migrateDatabase(database);
    const foundation = new PostgresFoundationRepository(database.db);
    await foundation.createUser({ id: owner, email: 'campaign-owner@recut.test' });
    await foundation.createUser({ id: stranger, email: 'campaign-stranger@recut.test' });
    runtime = await composeApp({
      database,
      env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: 'campaign-workspace-test-owner-token',
        RECUT_AI_PROVIDER: 'fake', RECUT_SCRIPT_PROVIDER: 'fake', RECUT_MEDIA_STORAGE: 'memory',
        RECUT_DESIGN_WORKSPACE_ENABLED: 'true', NODE_ENV: 'test' },
      verifier: new DevIdentityVerifier(new Map([['campaign-owner', owner], ['campaign-stranger', stranger]])),
      logger: false,
    });
  });

  after(async () => {
    await runtime?.app.close();
    await database?.close();
    await container?.stop();
  });

  it('CW01–03, CW28: creates one owned project, empty product and campaign atomically under concurrent replay', async () => {
    const key = randomUUID();
    const [first, replay] = await Promise.all([create(title, key), create(title, key)]);
    assert.deepEqual([first.statusCode, replay.statusCode].sort(), [200, 201], first.body);
    const campaign = first.json();
    assert.equal(replay.json().id, campaign.id);
    assert.equal((await create('Changed request', key)).statusCode, 409);
    assert.equal((await create('   ')).statusCode, 422);
    const draft = await runtime!.app.inject({
      method: 'GET', url: '/api/v1/projects/' + campaign.projectId + '/design-campaign', headers,
    });
    assert.equal(draft.statusCode, 200, draft.body);
    assert.equal(draft.json().draft.state, 'DRAFT');
    const blankProduct = await runtime!.app.inject({
      method: 'GET', url: '/api/v1/projects/' + campaign.projectId + '/product', headers,
    });
    assert.equal(blankProduct.statusCode, 404, blankProduct.body);
    const { rows } = await database!.pool.query(
      'select name, brand, category from products where project_id = $1', [campaign.projectId],
    );
    assert.deepEqual(rows, [{ name: null, brand: null, category: null }]);
  });

  it('CW16–24: filters the authorized collection before deterministic cursor pagination', async () => {
    for (let i = 0; i < 25; i++) {
      const created = await create('Trang thử nghiệm ' + String(i).padStart(2, '0'));
      assert.equal(created.statusCode, 201, created.body);
    }
    const target = (await create('Trang thử nghiệm Z')).json();
    const product = await runtime!.app.inject({
      method: 'PUT', url: '/api/v1/projects/' + target.projectId + '/product', headers,
      payload: { name: 'Kem dưỡng mùa đông', brand: 'Thương hiệu Ánh Trăng', category: 'Skincare', description: 'Mẫu kiểm thử' },
    });
    assert.equal(product.statusCode, 200, product.body);
    const query = (q: string, extra = '') => runtime!.app.inject({
      method: 'GET', url: collection + '?q=' + encodeURIComponent(q) + '&sort=name-asc' + extra, headers,
    });
    const pageOne = (await query('trang thử nghiệm')).json();
    assert.equal(pageOne.items.length, 24);
    assert.ok(pageOne.nextCursor);
    const pageTwo = (await query('trang thử nghiệm', '&cursor=' + encodeURIComponent(pageOne.nextCursor))).json();
    assert.equal(pageTwo.items.length, 2);
    assert.equal(pageTwo.items.at(-1).id, target.id);
    assert.equal(pageTwo.nextCursor, null);
    assert.equal((await query('MÙA ĐÔNG')).json().items[0].id, target.id);
    assert.equal((await query('ánh trăng', '&status=in-progress')).json().items[0].id, target.id);
    assert.deepEqual((await query('not found')).json(), { items: [], nextCursor: null });
  });

  it('CW05–15, CW19, CW21, CW33–34: searches, checks ownership and revisions, archives, restores and logically removes', async () => {
    const created = await create('Thử nghiệm Dưỡng Ẩm');
    assert.equal(created.statusCode, 201, created.body);
    const item = created.json();
    const record = collection + '/' + item.id + '/workspace';
    const list = (suffix = '') => runtime!.app.inject({ method: 'GET', url: collection + suffix, headers });
    for (const method of ['PATCH', 'DELETE'] as const) {
      const denied = await runtime!.app.inject({ method, url: record, headers: foreignHeaders,
        payload: { expectedRevision: item.revision, ...(method === 'PATCH' ? { name: 'Other owner' } : {}) } });
      assert.equal(denied.statusCode, 404, denied.body);
    }
    assert.equal((await runtime!.app.inject({ method: 'GET', url: collection })).statusCode, 401);
    assert.equal((await runtime!.app.inject({ method: 'GET', url: record, headers: foreignHeaders })).statusCode, 404);
    assert.equal((await runtime!.app.inject({ method: 'GET', url: collection, headers: foreignHeaders })).json().items.length, 0);
    assert.equal((await list('?q=' + encodeURIComponent('  DƯỠNG  ẨM   '))).json().items[0].id, item.id);
    const update = (payload: object, method: 'PATCH' | 'DELETE' = 'PATCH') =>
      runtime!.app.inject({ method, url: record, headers, payload });
    const edited = await update({ expectedRevision: item.revision, name: 'Đổi tên', description: 'Đã chỉnh sửa' });
    assert.equal(edited.statusCode, 200, edited.body);
    assert.equal((await update({ expectedRevision: item.revision, name: 'stale' })).statusCode, 409);
    assert.equal((await runtime!.app.inject({ method: 'GET', url: record, headers })).json().description, 'Đã chỉnh sửa');
    const archived = await update({ expectedRevision: edited.json().revision, archived: true });
    assert.equal(archived.statusCode, 200, archived.body);
    assert.equal(archived.json().status, 'archived');
    assert.equal(archived.json().deletedAt, null);
    assert.equal((await list()).json().items.some((row: { id: string }) => row.id === item.id), false);
    assert.equal((await list('?status=archived')).json().items[0].id, item.id);
    const restored = await update({ expectedRevision: archived.json().revision, archived: false });
    assert.equal(restored.json().status, 'draft');

    // DEL01, DEL03–06, DEL11–15, DEL19: Distinct soft-delete into Trash + mutation guard + restore
    const deleted = await update({ expectedRevision: restored.json().revision }, 'DELETE');
    assert.equal(deleted.statusCode, 200, deleted.body);
    assert.equal(deleted.json().status, 'trashed');
    assert.ok(deleted.json().deletedAt);
    assert.equal((await list()).json().items.some((row: { id: string }) => row.id === item.id), false);
    assert.equal((await list('?status=archived')).json().items.some((row: { id: string }) => row.id === item.id), false);
    assert.equal((await list('?status=trashed')).json().items.some((row: { id: string }) => row.id === item.id), true);
    assert.equal((await list('?status=trashed&q=' + encodeURIComponent('Đổi tên'))).json().items[0].id, item.id);
    // DEL14: Duplicate soft-delete at current revision is idempotently safe
    const dupDelete = await update({ expectedRevision: deleted.json().revision }, 'DELETE');
    assert.equal(dupDelete.statusCode, 200, dupDelete.body);
    assert.equal(dupDelete.json().status, 'trashed');
    // DEL11: Trashed campaigns reject ordinary creative reads/mutations and metadata edits
    assert.equal((await update({ expectedRevision: deleted.json().revision, name: 'Blocked' })).statusCode, 422);
    assert.equal((await runtime!.app.inject({ method: 'GET', url: '/api/v1/projects/' + item.projectId + '/design-campaign', headers })).statusCode, 404);
    assert.equal((await runtime!.app.inject({
      method: 'PUT', url: '/api/v1/projects/' + item.projectId + '/product', headers,
      payload: { name: 'Blocked', brand: 'Blocked', category: 'Skincare', description: 'Blocked' },
    })).statusCode, 404);
    assert.equal((await runtime!.app.inject({
      method: 'PATCH', url: collection + '/' + item.id, headers,
      payload: { expectedRevision: deleted.json().revision, title: 'Blocked' },
    })).statusCode, 404);
    // DEL08–09: Foreign user cannot restore trashed campaign
    assert.equal((await runtime!.app.inject({
      method: 'PATCH', url: record, headers: foreignHeaders,
      payload: { expectedRevision: deleted.json().revision, deleted: false },
    })).statusCode, 404);
    // DEL06: Restore active campaign from Trash returns to draft
    const restoredFromTrash = await update({ expectedRevision: deleted.json().revision, deleted: false });
    assert.equal(restoredFromTrash.statusCode, 200, restoredFromTrash.body);
    assert.equal(restoredFromTrash.json().status, 'draft');
    assert.equal(restoredFromTrash.json().deletedAt, null);
    assert.equal((await list('?status=trashed')).json().items.some((row: { id: string }) => row.id === item.id), false);
    assert.equal((await list()).json().items.some((row: { id: string }) => row.id === item.id), true);

    // DEL07: Delete an ARCHIVED campaign -> appears in Trash (not Archived) -> Restore returns to ARCHIVED
    const archivedAgain = await update({ expectedRevision: restoredFromTrash.json().revision, archived: true });
    assert.equal(archivedAgain.json().status, 'archived');
    const trashedArchived = await update({ expectedRevision: archivedAgain.json().revision }, 'DELETE');
    assert.equal(trashedArchived.statusCode, 200);
    assert.equal(trashedArchived.json().status, 'trashed');
    assert.equal((await list('?status=archived')).json().items.some((row: { id: string }) => row.id === item.id), false);
    const restoredToArchived = await update({ expectedRevision: trashedArchived.json().revision, deleted: false });
    assert.equal(restoredToArchived.statusCode, 200);
    assert.equal(restoredToArchived.json().status, 'archived');
    assert.equal((await list('?status=archived')).json().items.some((row: { id: string }) => row.id === item.id), true);

    // DEL10: Active job blocks soft delete with 409 DESIGN_JOB_ACTIVE
    const activeAgain = await update({ expectedRevision: restoredToArchived.json().revision, archived: false });
    assert.equal(activeAgain.statusCode, 200);
    await database!.pool.query(
      `insert into design_jobs (id, campaign_id, operation, state, attempt, max_attempts, revision, simulated, created_at, updated_at)
       values ($1, $2, 'ANALYSIS', 'RUNNING', 1, 3, 1, true, now(), now())`,
      [randomUUID(), item.id],
    );
    const blockedByJob = await update({ expectedRevision: activeAgain.json().revision }, 'DELETE');
    assert.equal(blockedByJob.statusCode, 409, blockedByJob.body);
    assert.equal(blockedByJob.json().code, 'DESIGN_JOB_ACTIVE');
    assert.equal((await database!.pool.query('select id from design_campaigns where id = $1', [item.id])).rowCount, 1);
  });
});
