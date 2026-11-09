import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildFastifyApp, type AuthConfig } from '../server/src/fastify-app';
import type { ProductProfileApplicationService } from '../server/src/workflows/generate-product-profile/service';
import { DevIdentityVerifier } from '../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';

const token = 'swagger-test-only-token-1234567890';
const owner = '00000000-0000-4000-8000-000000000001';
const projectId = '00000000-0000-4000-8000-000000000002';
const project = { id: projectId, name: 'Swagger fixture', createdAt: '2026-10-19T00:00:00.000Z' };
const service = { getProject: async () => project } as unknown as ProductProfileApplicationService;
const specPath = new URL('../contracts/openapi/public.json', import.meta.url);
const registryPath = new URL('../contracts/delivery-registry.json', import.meta.url);
type RegistryOperation = { method: string; path: string };
type RegistryFile = { entries: { status: string; operations: RegistryOperation[] }[] };

function appFor(options = { documentation: true, nodeEnv: 'development' }, auth: AuthConfig = new Map([[token, owner]])) {
  return buildFastifyApp(service, auth, false, undefined, options);
}

test('SWG-001: registered local documentation HTML and assets load without authentication', async t => {
  const app = appFor();
  t.after(() => app.close());
  const redirect = await app.inject({ url: '/docs' });
  assert.ok([200, 301, 302].includes(redirect.statusCode));
  const html = await app.inject({ url: '/docs/' });
  assert.equal(html.statusCode, 200);
  assert.match(String(html.headers['content-type']), /text\/html/);
  assert.match(html.body, /swagger-ui/);
  assert.equal(html.headers['cache-control'], 'no-store');
  for (const url of ['/docs/static/swagger-ui.css', '/docs/static/swagger-ui-bundle.js']) {
    const asset = await app.inject({ url });
    assert.equal(asset.statusCode, 200, url);
    assert.ok(asset.headers['content-security-policy'], 'local assets have CSP');
    assert.equal(asset.headers['cache-control'], 'no-store', url);
  }
  const head = await app.inject({ method: 'HEAD', url: '/docs/json' });
  assert.equal(head.statusCode, 200);
});

test('SWG-002: served OpenAPI resolves local schemas, preserves frozen delivery metadata and labels every contract-only operation', async t => {
  const before = readFileSync(specPath);
  const app = appFor();
  t.after(() => app.close());
  const response = await app.inject({ url: '/docs/json' });
  assert.equal(response.statusCode, 200);
  const document = response.json();
  assert.equal(document.openapi, '3.1.0');
  assert.deepEqual(document.servers, [{ url: '/' }]);
  assert.equal(document.components.securitySchemes.bearerAuth.scheme, 'bearer');
  const methods = ['get', 'post', 'put', 'patch', 'delete'];
  const source = JSON.parse(readFileSync(specPath, 'utf8')) as { paths: Record<string, Record<string, unknown>> };
  const sourceOperations = Object.values(source.paths)
    .reduce((count, item) => count + Object.keys(item).filter(method => methods.includes(method)).length, 0);
  const registry = JSON.parse(readFileSync(registryPath, 'utf8')) as RegistryFile;
  const planned = registry.entries.filter(entry => entry.status === 'planned').flatMap(entry => entry.operations);
  const delivered = registry.entries.filter(entry => entry.status === 'delivered').flatMap(entry => entry.operations);
  // Frozen contract-only labels with no registry entry: the five Control Script operations and the project-list
  // freeze (GET /api/v1/projects). Registry operations are added on top while they are planned.
  const frozenContractOnly = 6;
  let operations = 0;
  let contractOnly = 0;
  for (const item of Object.values(document.paths) as Record<string, Record<string, unknown>>[]) {
    for (const [method, operation] of Object.entries(item)) {
      if (!methods.includes(method)) continue;
      operations++;
      if ((operation['x-recut-delivery'] as { status?: string } | undefined)?.status === 'contract-only') {
        contractOnly++;
        assert.match(String(operation.summary), /NOT IMPLEMENTED/);
      }
    }
  }
  assert.equal(operations, sourceOperations);
  assert.equal(document.paths['/api/v1/projects'].get.operationId, 'listProjects');
  assert.equal(document.paths['/api/v1/projects'].get['x-recut-delivery'].taskId, 'PROJECT-LIST-CONTRACT-01');
  // These are freeze-time metadata, not a claim about current runtime implementation.
  assert.equal(contractOnly, frozenContractOnly + planned.length);
  for (const { method, path } of planned) {
    const operation = document.paths[path]?.[method.toLowerCase()] as Record<string, unknown> | undefined;
    assert.ok(operation, `planned ${method} ${path} is served`);
    assert.equal((operation['x-recut-delivery'] as { status?: string } | undefined)?.status, 'contract-only', `${method} ${path}`);
    assert.match(String(operation.summary), /NOT IMPLEMENTED/, `${method} ${path}`);
  }
  for (const { method, path } of delivered) {
    const operation = document.paths[path]?.[method.toLowerCase()] as Record<string, unknown> | undefined;
    assert.notEqual((operation?.['x-recut-delivery'] as { status?: string } | undefined)?.status, 'contract-only', `${method} ${path}`);
    assert.doesNotMatch(String(operation?.summary ?? ''), /NOT IMPLEMENTED/, `${method} ${path}`);
  }
  // ADM-T66: the frozen admin manifest owns its operations; they are served and never carry a contract-only label.
  const adminManifest = JSON.parse(readFileSync(new URL('../contracts/frozen/admin-contract-v1.json', import.meta.url), 'utf8')) as {
    publicOperations: { method: string; path: string }[];
  };
  assert.equal(adminManifest.publicOperations.length, 10);
  for (const { method, path } of adminManifest.publicOperations) {
    const operation = document.paths[path]?.[method.toLowerCase()] as Record<string, unknown> | undefined;
    assert.ok(operation, `admin ${method} ${path} is served`);
    assert.equal(operation['x-recut-delivery'], undefined, `${method} ${path}`);
  }
  function checkRefs(value: unknown) {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref') {
        assert.equal(typeof child, 'string');
        assert.match(String(child), /^#\//, 'no browser request to a filesystem/schema URL');
        let target: unknown = document;
        for (const part of String(child).slice(2).split('/')) {
          target = (target as Record<string, unknown>)[part.replace(/~1/g, '/').replace(/~0/g, '~')];
          assert.notEqual(target, undefined, String(child));
        }
      } else checkRefs(child);
    }
  }
  checkRefs(document);
  assert.deepEqual(readFileSync(specPath), before);
});

test('SWG-003: Swagger initializer avoids external validation and persistent or embedded credentials', async t => {
  const app = appFor();
  t.after(() => app.close());
  const response = await app.inject({ url: '/docs/static/swagger-initializer.js' });
  assert.equal(response.statusCode, 200);
  assert.match(response.body, /"validatorUrl"\s*:\s*null/);
  assert.match(response.body, /"persistAuthorization"\s*:\s*false/);
  assert.ok(!response.body.includes(token));
});

test('SWG-004: documentation exemption never grants anonymous access to API, lookalikes or other methods', async t => {
  let provisions = 0;
  const app = appFor(undefined, {
    mode: 'dev', verifier: new DevIdentityVerifier(new Map([[token, owner]])),
    userRepository: { findOrProvisionUser: async () => { provisions++; return { id: owner }; } },
  });
  t.after(() => app.close());
  assert.equal((await app.inject({ url: '/docs/json' })).statusCode, 200);
  assert.equal(provisions, 0);
  for (const url of [`/api/v1/projects/${projectId}`, '/docs-private', '/docs/api/v1/projects', '/docs/private']) {
    const response = await app.inject({ url });
    assert.equal(response.statusCode, 401, url);
    assert.equal(response.json().code, 'UNAUTHORIZED');
  }
  assert.equal((await app.inject({ method: 'POST', url: '/docs/json' })).statusCode, 401);
  assert.equal((await app.inject({ url: `/api/v1/projects/${projectId}`, headers: { authorization: 'Bearer invalid' } })).statusCode, 401);
  assert.equal(provisions, 0);
  const authorized = await app.inject({ url: `/api/v1/projects/${projectId}`, headers: { authorization: `Bearer ${token}` } });
  assert.equal(authorized.statusCode, 200);
  assert.deepEqual(authorized.json(), project);
  assert.equal(provisions, 1);
  assert.equal((await app.inject({ url: '/api/v1/health' })).statusCode, 200);
});

test('SWG-005: documentation remains unavailable by default, when opted out, in production and with Supabase auth', async t => {
  const apps = [
    buildFastifyApp(service, new Map([[token, owner]]), false),
    appFor({ documentation: false, nodeEnv: 'development' }),
    appFor({ documentation: true, nodeEnv: 'production' }),
    appFor(undefined, { mode: 'supabase', verifier: new DevIdentityVerifier(new Map([[token, owner]])) }),
  ];
  t.after(async () => { await Promise.all(apps.map(app => app.close())); });
  for (const app of apps) {
    assert.equal((await app.inject({ url: '/docs/' })).statusCode, 401);
    assert.equal((await app.inject({ url: '/docs/json', headers: { authorization: `Bearer ${token}` } })).statusCode, 404);
    assert.equal((await app.inject({ url: '/api/v1/health' })).statusCode, 200);
    assert.equal((await app.inject({ url: `/api/v1/projects/${projectId}` })).statusCode, 401);
  }
});
