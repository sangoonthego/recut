import assert from 'node:assert/strict';
import { it } from 'node:test';
import { buildFastifyApp } from '../server/src/fastify-app';
import { ListProjectsUseCase } from '../server/src/modules/foundation/application/use-cases/list-projects';

const ownerId = '00000000-0000-4000-8000-000000000101';

it('PL-BE-001/006: authenticated empty project list returns the frozen page DTO; missing auth is 401', async () => {
  const app = buildFastifyApp({
    productProfile: {} as never,
    projectList: { list: async () => ({ items: [], nextCursor: null }) },
  } as never, new Map([['list-token', ownerId]]), false);
  try {
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/projects' });
    assert.equal(anonymous.statusCode, 401);

    const response = await app.inject({
      method: 'GET', url: '/api/v1/projects', headers: { authorization: 'Bearer list-token' },
    });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { items: [], nextCursor: null });
  } finally {
    await app.close();
  }
});

it('PL-BE-003/004: invalid search and cursor receive safe 422 before repository access', async () => {
  let reads = 0;
  const list = new ListProjectsUseCase({ listOwnedProjects: async () => { reads++; return []; } } as never);
  const app = buildFastifyApp({ productProfile: {} as never, projectList: list },
    new Map([['list-token', ownerId]]), false);
  try {
    for (const url of [
      '/api/v1/projects?q=%20%20',
      `/api/v1/projects?q=${'x'.repeat(101)}`,
      '/api/v1/projects?q=a&q=b',
      '/api/v1/projects?cursor=bad%2Btoken',
      `/api/v1/projects?cursor=${'a'.repeat(513)}`,
    ]) {
      const response = await app.inject({ method: 'GET', url, headers: { authorization: 'Bearer list-token' } });
      assert.equal(response.statusCode, 422, url);
      assert.equal(response.json().code, 'VALIDATION_ERROR');
    }
    assert.equal(reads, 0);
  } finally { await app.close(); }
});

it('PL-BE-003/005: cursor binds normalized search and resume follows artifact flags', async () => {
  const seen: Array<{ owner: string; query: string | null; cursor?: { id: string } }> = [];
  const rows = Array.from({ length: 21 }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    title: `CeraVe ${index}`, createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
    cursorAt: '2026-11-01T00:00:00.000000Z',
    hasApprovedProfile: index >= 1, hasApprovedSetup: index >= 2,
    hasCurrentAngle: index >= 3, hasCurrentScript: index >= 4,
  }));
  const list = new ListProjectsUseCase({ listOwnedProjects: async (owner: string, query: string | null, cursor?: { id: string }) => {
    seen.push({ owner, query, cursor });
    return cursor ? [] : rows;
  } } as never);
  const app = buildFastifyApp({ productProfile: {} as never, projectList: list },
    new Map([['list-token', ownerId]]), false);
  try {
    const first = await app.inject({ method: 'GET', url: '/api/v1/projects?q=%20cerave%20',
      headers: { authorization: 'Bearer list-token' } });
    assert.equal(first.statusCode, 200);
    assert.equal(first.json().items.length, 20);
    assert.deepEqual(first.json().items.slice(0, 5).map((item: { resumeStep: string }) => item.resumeStep),
      ['product', 'creative-setup', 'creative-angle', 'control-script', 'control-script']);
    const cursor = first.json().nextCursor as string;
    assert.ok(cursor);
    const second = await app.inject({ method: 'GET', url: `/api/v1/projects?q=CERAVE&cursor=${cursor}`,
      headers: { authorization: 'Bearer list-token' } });
    assert.equal(second.statusCode, 200);
    assert.equal(seen[1]?.owner, ownerId);
    assert.equal(seen[1]?.query, 'CERAVE');
    assert.equal(seen[1]?.cursor?.id, rows[19]?.id);
    const mismatch = await app.inject({ method: 'GET', url: `/api/v1/projects?q=other&cursor=${cursor}`,
      headers: { authorization: 'Bearer list-token' } });
    assert.equal(mismatch.statusCode, 422);
    assert.equal(seen.length, 2);
  } finally { await app.close(); }
});
