import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import sharp from 'sharp';
import { composeApp } from '../../server/src/app/bootstrap/start-backend';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { PostgresFoundationRepository } from '../../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { validateContract } from '../../contracts/runtime';

// BE-PRODUCT-MEDIA-01B PMS-DB-HTTP-001: the seven operations served through the production composeApp wiring on an
// owned PostgreSQL 18 container with RECUT_MEDIA_STORAGE=memory. Never reads shared or Neon configuration.

const OWNER_A = '00000000-0000-4000-8000-0000000000a1';
const OWNER_B = '00000000-0000-4000-8000-0000000000b1';
const TOKEN_A = 'product-media-db-http-owner-a-token-01';
const TOKEN_B = 'product-media-db-http-owner-b-token-02';
let container: StartedPostgreSqlContainer | undefined;
let database: DatabaseContext;
let app: Awaited<ReturnType<typeof composeApp>>['app'];

const environment: NodeJS.ProcessEnv = {
  AUTH_MODE: 'dev', RECUT_DEV_TOKEN: TOKEN_A, RECUT_AI_PROVIDER: 'fake', NODE_ENV: 'test', SWAGGER_ENABLED: 'false',
  RECUT_MEDIA_STORAGE: 'memory',
};

function auth(token: string): Record<string, string> {
  return { authorization: 'Bearer ' + token };
}

function multipart(file: Buffer, filename: string, type: string, role?: string) {
  const boundary = '----recutDbBoundary' + randomUUID().replace(/-/g, '');
  const chunks: Buffer[] = [];
  if (role !== undefined) chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="role"\r\n\r\n${role}\r\n`, 'utf8'));
  chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${type}\r\n\r\n`, 'utf8'));
  chunks.push(file, Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'));
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function seedProject(owner: string): Promise<{ projectId: string; productId: string }> {
  const projectId = randomUUID();
  const productId = randomUUID();
  const now = new Date('2026-11-07T00:00:00.000Z');
  await database.pool.query('insert into projects (id, owner_user_id, idempotency_key, title, created_at, updated_at) values ($1,$2,$3,$4,$5,$5)',
    [projectId, owner, 'key-' + projectId, 'Product media HTTP fixture', now]);
  await database.pool.query('insert into products (id, project_id, created_at, updated_at) values ($1,$2,$3,$3)', [productId, projectId, now]);
  return { projectId, productId };
}

async function count(sql: string, params: unknown[] = []): Promise<number> {
  return Number((await database.pool.query(sql, params)).rows[0]?.count ?? 0);
}

before(async () => {
  process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
  const { PostgreSqlContainer } = await import('@testcontainers/postgresql');
  container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('recut_product_media_http_test').withUsername('recut_test').withPassword('product-media-http-owned-test').start();
  database = createDatabaseContext({ connectionString: container.getConnectionUri(), poolMax: 8, idleTimeoutMs: 5000, statementTimeoutMs: 20000 });
  await migrateDatabase(database);
  const foundation = new PostgresFoundationRepository(database.db);
  await foundation.createUser({ id: OWNER_A, email: 'product-media-http-a@recut.test' });
  await foundation.createUser({ id: OWNER_B, email: 'product-media-http-b@recut.test' });
  const verifier = new DevIdentityVerifier(new Map([[TOKEN_A, OWNER_A], [TOKEN_B, OWNER_B]]));
  const assembled = await composeApp({ database, env: environment, verifier, logger: false });
  app = assembled.app;
});

after(async () => {
  await app?.close();
  await database?.close();
  await container?.stop();
});

describe('PMS-DB-HTTP-001 product media through composeApp on owned PostgreSQL', () => {
  it('serves price, upload, list, content, role and delete with the database rows removed on delete', async () => {
    const { projectId } = await seedProject(OWNER_A);
    const png = await sharp({ create: { width: 8, height: 6, channels: 3, background: { r: 200, g: 30, b: 60 } } }).png().toBuffer();
    const jpeg = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 10, g: 200, b: 90 } } }).jpeg().toBuffer();

    const price = await app.inject({ method: 'PUT', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_A),
      payload: { price: { amount: 349000, currency: 'VND' } } });
    assert.equal(price.statusCode, 200);
    validateContract('ProductCommercial', price.json());
    assert.deepEqual(price.json().price, { amount: 349000, currency: 'VND' });
    assert.equal(await count(`select count(*) from products where project_id='${projectId}' and price_amount=349000 and price_currency='VND'`), 1);

    const pngBody = multipart(png, 'front.png', 'image/png');
    const first = await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...pngBody.headers, ...auth(TOKEN_A), 'idempotency-key': 'db-http-png' }, payload: pngBody.payload });
    assert.equal(first.statusCode, 201);
    validateContract('ProductMedia', first.json());
    assert.equal(first.json().role, 'hero');
    assert.equal(first.json().sha256, createHash('sha256').update(png).digest('hex'));

    const jpegBody = multipart(jpeg, 'side.jpg', 'image/jpeg');
    const second = await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...jpegBody.headers, ...auth(TOKEN_A), 'idempotency-key': 'db-http-jpeg' }, payload: jpegBody.payload });
    assert.equal(second.statusCode, 201);
    assert.equal(second.json().role, 'gallery');

    const replay = await app.inject({ method: 'POST', url: `/api/v1/projects/${projectId}/product-media`,
      headers: { ...pngBody.headers, ...auth(TOKEN_A), 'idempotency-key': 'db-http-png' }, payload: pngBody.payload });
    assert.equal(replay.statusCode, 201);
    assert.equal(replay.json().id, first.json().id);
    assert.equal(await count(`select count(*) from product_media where product_id in (select id from products where project_id='${projectId}')`), 2);

    const list = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-media`, headers: auth(TOKEN_A) });
    validateContract('ProductMediaList', list.json());
    assert.equal(list.json().items.length, 2);

    const content = await app.inject({ method: 'GET', url: `/api/v1/product-media/${first.json().id}/content`, headers: auth(TOKEN_A) });
    assert.equal(content.statusCode, 200);
    assert.equal(content.headers['content-type'], 'image/png');
    assert.ok(png.equals(content.rawPayload));

    const swapped = await app.inject({ method: 'PUT', url: `/api/v1/product-media/${second.json().id}/role`, headers: auth(TOKEN_A),
      payload: { role: 'hero' } });
    assert.equal(swapped.statusCode, 200);
    assert.equal(await count(`select count(*) from product_media where role='hero' and product_id in (select id from products where project_id='${projectId}')`), 1);

    const deleted = await app.inject({ method: 'DELETE', url: `/api/v1/product-media/${second.json().id}`, headers: auth(TOKEN_A) });
    assert.equal(deleted.statusCode, 204);
    assert.equal(await count(`select count(*) from product_media where id='${second.json().id}'`), 0, 'media row removed');
    assert.equal(await count(`select count(*) from assets where project_id='${projectId}'`), 1, 'asset row removed with the media');
    assert.equal(await count(`select count(*) from product_media where product_id in (select id from products where project_id='${projectId}') and role='hero'`), 0,
      'deleting the hero does not promote the remaining image');
    const gone = await app.inject({ method: 'GET', url: `/api/v1/product-media/${second.json().id}/content`, headers: auth(TOKEN_A) });
    assert.equal(gone.statusCode, 404);
  });

  it('keeps another owner out with 404 and rejects missing bearer tokens with 401', async () => {
    const { projectId } = await seedProject(OWNER_A);
    const foreign = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-commercial`, headers: auth(TOKEN_B) });
    assert.equal(foreign.statusCode, 404);
    const anonymous = await app.inject({ method: 'GET', url: `/api/v1/projects/${projectId}/product-commercial` });
    assert.equal(anonymous.statusCode, 401);
  });
});
