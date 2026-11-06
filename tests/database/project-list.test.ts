import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { ListProjectsUseCase } from '../../server/src/modules/foundation/application/use-cases/list-projects';
import { buildFastifyApp } from '../../server/src/fastify-app';

process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
const id = (suffix: number) => `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;
const ownerA = id(1000);
const ownerB = id(1001);
const ownerC = id(1002);

describe('PL-BE project list on isolated PostgreSQL', { concurrency: false }, () => {
  let container: StartedPostgreSqlContainer;
  let context: DatabaseContext;
  let repository: PostgresFoundationRepository;
  let app: ReturnType<typeof buildFastifyApp>;

  const get = async (url: string, token = 'owner-a') => app.inject({
    method: 'GET', url, headers: { authorization: `Bearer ${token}` },
  });
  const createProject = async (owner: string, suffix: number, title: string) => {
    await repository.createProject({ id: id(suffix), ownerUserId: owner,
      idempotencyKey: `list-${suffix}`, title });
    return id(suffix);
  };
  const counts = async () => (await context.pool.query<{ projects: number; jobs: number; scripts: number }>(
    'select (select count(*)::int from projects) as projects, (select count(*)::int from jobs) as jobs, (select count(*)::int from scripts) as scripts',
  )).rows[0];

  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_test').withUsername('recut_test').withPassword('recut-test-password').start();
    context = createDatabaseContext({ connectionString: container.getConnectionUri(),
      poolMax: 4, idleTimeoutMs: 5_000, statementTimeoutMs: 10_000 });
    await migrateDatabase(context);
    repository = new PostgresFoundationRepository(context.db);
    await repository.createUser({ id: ownerA, email: 'list-a@recut.test' });
    await repository.createUser({ id: ownerB, email: 'list-b@recut.test' });
    await repository.createUser({ id: ownerC, email: 'list-c@recut.test' });
    app = buildFastifyApp({ productProfile: {} as never, projectList: new ListProjectsUseCase(repository) },
      new Map([['owner-a', ownerA], ['owner-b', ownerB], ['owner-c', ownerC]]), false);
  });

  after(async () => {
    await app?.close();
    await context?.close();
    await container?.stop();
  });

  it('PL-BE-001: an owner with no projects gets an empty page from PostgreSQL without writes', async () => {
    const beforeCounts = await counts();
    const response = await get('/api/v1/projects', 'owner-c');
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { items: [], nextCursor: null });
    assert.deepEqual(await counts(), beforeCounts);
  });

  it('PL-BE-002/006: owner filtering and repeated reads expose no foreign row or write', async () => {
    const own = await createProject(ownerA, 1100, 'tenant-a-only');
    await createProject(ownerB, 1101, 'tenant-b-only');
    await context.pool.query("update projects set status='ARCHIVED' where id=$1", [own]);
    const beforeCounts = await counts();
    for (let repeat = 0; repeat < 2; repeat++) {
      const result = await get('/api/v1/projects?q=tenant-');
      assert.equal(result.statusCode, 200);
      assert.deepEqual(result.json().items.map((item: { id: string }) => item.id), [own]);
      assert.equal(result.json().items[0].resumeStep, 'product');
      assert.equal(JSON.stringify(result.json()).includes(ownerA), false);
    }
    assert.deepEqual(await counts(), beforeCounts);
  });

  it('PL-BE-003: equal-timestamp keyset pages have no duplicate and bind the search', async () => {
    const expected: string[] = [];
    for (let n = 0; n < 24; n++) expected.push(await createProject(ownerA, 1200 + n, `page-${n}`));
    await context.pool.query("update projects set updated_at='2026-11-01T00:00:00.123456Z' where title like 'page-%'");
    const beforeCounts = await counts();
    const first = await get('/api/v1/projects?q=page-');
    assert.equal(first.statusCode, 200);
    assert.equal(first.json().items.length, 20);
    const cursor = first.json().nextCursor as string;
    assert.ok(cursor);
    const second = await get(`/api/v1/projects?q=page-&cursor=${cursor}`);
    assert.equal(second.statusCode, 200);
    assert.equal(second.json().items.length, 4);
    assert.equal(second.json().nextCursor, null);
    assert.deepEqual([...first.json().items, ...second.json().items].map((item: { id: string }) => item.id),
      expected.reverse());
    const wrongSearch = await get(`/api/v1/projects?q=tenant-&cursor=${cursor}`);
    assert.equal(wrongSearch.statusCode, 422);
    assert.deepEqual(await counts(), beforeCounts);
  });

  it('PL-BE-004: search treats percent/underscore literally and preserves accents', async () => {
    await createProject(ownerA, 1250, 'Pro%uct');
    await createProject(ownerA, 1251, 'Pro_uct');
    await createProject(ownerA, 1252, 'CeraVé');
    await createProject(ownerA, 1253, 'Cerave');
    const percent = await get('/api/v1/projects?q=%25');
    const underscore = await get('/api/v1/projects?q=_');
    const accented = await get('/api/v1/projects?q=%20cerav%C3%A9%20');
    assert.deepEqual(percent.json().items.map((item: { id: string }) => item.id), [id(1250)]);
    assert.deepEqual(underscore.json().items.map((item: { id: string }) => item.id), [id(1251)]);
    assert.deepEqual(accented.json().items.map((item: { id: string }) => item.id), [id(1252)]);
  });

  it('PL-BE-005: approved artifacts determine resume; old selection and project status do not', async () => {
    for (const suffix of [1300, 1310, 1320, 1330, 1340, 1350])
      await createProject(ownerA, suffix, `stage-${suffix}`);
    const seedProfile = async (suffix: number) => {
      await context.pool.query('insert into products (id,project_id,created_at,updated_at) values ($1,$2,now(),now())',
        [id(suffix + 1), id(suffix)]);
      await context.pool.query("insert into product_profile_versions (id,product_id,version_no,status,created_at) values ($1,$2,1,'approved',now())",
        [id(suffix + 2), id(suffix + 1)]);
    };
    const seedSetup = async (suffix: number, status = 'approved', version = 1, setupSuffix = 3) => {
      await context.pool.query('insert into creative_setup_versions (id,project_id,version_no,status,created_at) values ($1,$2,$3,$4,now())',
        [id(suffix + setupSuffix), id(suffix), version, status]);
    };
    const seedAngle = async (suffix: number, setupSuffix = 3) => {
      await context.pool.query("insert into jobs (id,project_id,job_type,status,idempotency_key,payload,created_at,updated_at) values ($1,$2,'CREATIVE_ANGLE','SUCCEEDED',$3,$4,now(),now())",
        [id(suffix + 4), id(suffix), `angle-${suffix}`, JSON.stringify({ batch: 1 })]);
      await context.pool.query("insert into ai_runs (id,project_id,job_id,capability,input_snapshot,status,created_at) values ($1,$2,$3,'creative-angle',$4,'succeeded',now())",
        [id(suffix + 5), id(suffix), id(suffix + 4), JSON.stringify({ profile: { id: id(suffix + 2) }, setup: { id: id(suffix + setupSuffix) } })]);
      await context.pool.query("insert into creative_angles (id,project_id,setup_version_id,batch_no,rank_no,status,ai_run_id,created_at) values ($1,$2,$3,1,1,'selected',$4,now())",
        [id(suffix + 6), id(suffix), id(suffix + setupSuffix), id(suffix + 5)]);
    };
    for (const suffix of [1310, 1320, 1330, 1340, 1350]) await seedProfile(suffix);
    for (const suffix of [1320, 1330, 1340, 1350]) await seedSetup(suffix);
    for (const suffix of [1330, 1340, 1350]) await seedAngle(suffix);
    await context.pool.query("insert into jobs (id,project_id,job_type,status,idempotency_key,created_at,updated_at) values ($1,$2,'CONTROL_SCRIPT','FAILED_FINAL','script-failed',now(),now())",
      [id(1337), id(1330)]);
    await context.pool.query("insert into scripts (id,project_id,angle_id,version_no,role,status,language,created_at) values ($1,$2,$3,1,'control','confirmed','vi',now())",
      [id(1347), id(1340), id(1346)]);
    await context.pool.query("update creative_setup_versions set status='superseded' where id=$1", [id(1353)]);
    await seedSetup(1350, 'approved', 2, 8);
    await context.pool.query("update projects set status='SCRIPT_CONFIRMED', current_stage='5' where id=$1", [id(1300)]);
    const beforeCounts = await counts();
    const response = await get('/api/v1/projects?q=stage-');
    assert.equal(response.statusCode, 200);
    const stages = new Map(response.json().items.map((item: { id: string; resumeStep: string }) => [item.id, item.resumeStep]));
    assert.deepEqual([...stages.entries()].sort(), [
      [id(1300), 'product'], [id(1310), 'creative-setup'], [id(1320), 'creative-angle'],
      [id(1330), 'control-script'], [id(1340), 'control-script'], [id(1350), 'creative-angle'],
    ]);
    assert.deepEqual(await counts(), beforeCounts);
  });
});
