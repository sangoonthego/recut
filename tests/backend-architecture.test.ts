import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildFastifyApp, type FastifyAppServices, type UserProvisioner } from '../server/src/fastify-app';
import { createDatabaseContext, type RecutDatabase } from '../server/src/shared/database/client';
import type { FoundationRepository } from '../server/src/modules/foundation/repository';
import type { BootstrapDependencies } from '../server/src/app/bootstrap/start-backend';
import type { IntervalScheduler } from '../server/src/infrastructure/queue/dispatcher';

// Dynamic load permits recording missing scaffolding as NOT_IMPLEMENTED during the
// pre-code run. Missing targets fail assertions; final/future acceptance never skips them.
async function scaffold<T>(path: string): Promise<T> {
  const url = new URL('../server/src/' + path + '.ts', import.meta.url);
  assert.ok(existsSync(url), 'Required structural target absent: ' + path);
  return import(url.href) as Promise<T>;
}

test('BA-TC-001/002: injectable factory preserves HTTP behavior without starting runtime', async () => {
  let called = 0;
  const services = { productProfile: { createProject: async () => { called++; throw new Error('private SQL diagnostic'); } },
    creativeSetup: {}, creativeAngle: {} } as unknown as FastifyAppServices;
  const app = buildFastifyApp(services, new Map([['test-token', 'owner-1']]), false);
  try {
    await app.ready();
    assert.equal(app.server.listening, false);
    assert.equal(called, 0);
    const health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    assert.equal(health.statusCode, 200);
    assert.deepEqual(health.json(), { status: 'ok', mode: 'postgresql' });
    assert.equal(health.headers['cache-control'], 'no-store');
    const unauthorized = await app.inject({ method: 'POST', url: '/api/v1/projects', payload: {} });
    assert.equal(unauthorized.statusCode, 401);
    assert.equal(unauthorized.json().code, 'UNAUTHORIZED');
    assert.equal(called, 0);
    const failed = await app.inject({ method: 'POST', url: '/api/v1/projects',
      headers: { authorization: 'Bearer test-token', 'x-request-id': 'request_test' }, payload: {} });
    assert.equal(failed.statusCode, 500);
    assert.deepEqual(failed.json(), { code: 'INTERNAL_ERROR', message: 'An internal error occurred.',
      details: {}, requestId: 'request_test', retryable: true });
    assert.equal(called, 1);
  } finally { await app.close(); }
});

test('BA-TC-001: importing canonical factories with invalid runtime environment has no startup effects', () => {
  for (const path of ['app/bootstrap/start-backend', 'app/composition/backend', 'app/server/http']) {
    assert.ok(existsSync(new URL('../server/src/' + path + '.ts', import.meta.url)), path);
  }
  // Hang guard only: this import graph took up to 55 s when several suites shared the machine.
  const output = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    process.env.RECUT_DEV_TOKEN = '';
    process.env.PORT = 'invalid';
    process.env.DATABASE_URL = 'invalid';
    const signals = [process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')];
    globalThis.setInterval = () => { throw new Error('worker started on import'); };
    await import('./server/src/app/bootstrap/start-backend.ts');
    await import('./server/src/app/composition/backend.ts');
    await import('./server/src/app/server/http.ts');
    assert.deepEqual([process.listenerCount('SIGINT'), process.listenerCount('SIGTERM')], signals);
    console.log('side-effect-free imports PASS');
  `], { encoding: 'utf8', timeout: 120_000 });
  assert.match(output, /side-effect-free imports PASS/);
});

test('BA-TC-003: composition reuses supplied database and unchanged fake provider without queries', async () => {
  const { createFoundationRepository, composeBackend } = await scaffold<typeof import('../server/src/app/composition/backend')>('app/composition/backend');
  const database = createDatabaseContext({ connectionString: 'postgresql://localhost/recut_test',
    poolMax: 1, idleTimeoutMs: 1_000, statementTimeoutMs: 1_000 }, () => undefined);
  try {
    const foundation = createFoundationRepository(database.db);
    const composition = composeBackend(database.db, foundation, {});
    assert.equal(database.pool.totalCount, 0);
    assert.deepEqual(composition.workers.map(worker => worker.jobType), ['PRODUCT_PROFILE', 'CREATIVE_ANGLE', 'CONTROL_SCRIPT', 'DESIGN_GENERATION']);
    const profile = composition.services.productProfile as unknown as { foundation: unknown; profiles: { database: unknown }; provider: { simulated: boolean } };
    const setup = composition.services.creativeSetup as unknown as { foundation: unknown; repository: { database: unknown } };
    const angle = composition.services.creativeAngle as unknown as { repository: { database: unknown }; provider: { simulated: boolean } };
    assert.equal(profile.foundation, foundation);
    assert.equal(setup.foundation, foundation);
    for (const actual of [profile.profiles.database, setup.repository.database, angle.repository.database]) assert.equal(actual, database.db);
    assert.equal(profile.provider.simulated, true);
    assert.equal(angle.provider.simulated, true);
    assert.throws(() => composeBackend(database.db, foundation, { RECUT_AI_PROVIDER: 'invalid' }), /Unsupported RECUT_AI_PROVIDER/);
    assert.equal(database.pool.totalCount, 0);
  } finally { await database.close(); }
});

test('BA-TC-003: compatibility paths preserve constructor/error/pool identity without duplicate implementations', async () => {
  const legacyFoundation = await import('../server/src/modules/foundation/repository');
  const foundation = await scaffold<typeof import('../server/src/modules/foundation')>('modules/foundation/index');
  const legacyAdapter = await import('../server/src/shared/persistence/postgresFoundationRepository');
  const adapter = await scaffold<typeof import('../server/src/modules/foundation/adapters/outbound/persistence/postgres-repository')>('modules/foundation/adapters/outbound/persistence/postgres-repository');
  const infrastructure = await scaffold<typeof import('../server/src/infrastructure/database/client')>('infrastructure/database/client');
  assert.equal(legacyFoundation.PersistenceConflictError, foundation.PersistenceConflictError);
  assert.equal(legacyAdapter.PostgresFoundationRepository, adapter.PostgresFoundationRepository);
  assert.equal(createDatabaseContext, infrastructure.createDatabaseContext);
  assert.deepEqual(Object.keys(foundation), ['PersistenceConflictError'], 'Core surface must not eagerly export adapters');
});

test('BA-TC-004: runtime config preserves token/port validation and loopback defaults', async () => {
  const { runtimeConfig } = await scaffold<typeof import('../server/src/infrastructure/config/runtime')>('infrastructure/config/runtime');
  assert.throws(() => runtimeConfig({}), /AUTH_MODE/);
  assert.throws(() => runtimeConfig({ AUTH_MODE: 'dev' }), /RECUT_DEV_TOKEN/);
  const token = 'architecture-test-token-24-chars';
  for (const port of ['0', '65536', '1.5', 'invalid']) assert.throws(() => runtimeConfig({ AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token, PORT: port }), /Invalid PORT/);
  assert.equal(runtimeConfig({ AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token }).port, 3001);
  assert.equal(runtimeConfig({ AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token, PORT: '4100' }).port, 4100);
  const devConfig = runtimeConfig({ AUTH_MODE: 'dev', RECUT_DEV_TOKEN: token });
  assert.equal(devConfig.mode, 'dev');
  if (devConfig.mode === 'dev') assert.equal(devConfig.ownerId, '00000000-0000-4000-8000-000000000001');
});

function manualScheduler() {
  let tick = () => undefined as void;
  let stops = 0;
  const schedule: IntervalScheduler = (callback, interval) => {
    assert.equal(interval, 250);
    tick = callback;
    return () => { stops++; };
  };
  return { schedule, tick: () => tick(), stops: () => stops };
}

test('BA-TC-005: dispatcher runs actors in parallel, guards overlap, logs and drains on stop', async () => {
  const { startDispatcher } = await scaffold<typeof import('../server/src/infrastructure/queue/dispatcher')>('infrastructure/queue/dispatcher');
  const scheduler = manualScheduler();
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  const calls: string[] = [];
  const failures: string[] = [];
  const dispatcher = startDispatcher([
    { jobType: 'PRODUCT_PROFILE', run: async () => { calls.push('profile'); await waiting; } },
    { jobType: 'CREATIVE_ANGLE', run: async () => { calls.push('angle'); throw new Error('actor failed'); } },
  ], (_error, jobType) => failures.push(jobType), scheduler.schedule);
  scheduler.tick(); scheduler.tick();
  assert.deepEqual(calls, ['profile', 'angle']);
  let drained = false;
  const closing = dispatcher.stop().then(() => { drained = true; });
  await Promise.resolve();
  assert.equal(drained, false);
  scheduler.tick();
  assert.deepEqual(calls, ['profile', 'angle']);
  release(); await closing; await dispatcher.stop();
  assert.deepEqual(failures, ['CREATIVE_ANGLE']);
  assert.equal(scheduler.stops(), 1);
});

function bootstrapFixture(failure?: 'check' | 'recovery' | 'listen', ownerExists = false) {
  const calls: string[] = [];
  const scheduler = manualScheduler();
  const signals = new Map<string, () => void>();
  const database = { db: {} as RecutDatabase, check: async () => { calls.push('check'); if (failure === 'check') throw new Error('startup-check'); },
    close: async () => { calls.push('pool-close'); } };
  const foundation = { findUser: async () => { calls.push('find-owner'); return ownerExists ? {} : undefined; },
    createUser: async (input: { id?: string; email: string }) => { calls.push('seed'); assert.equal(input.id, '00000000-0000-4000-8000-000000000001'); return {}; } } as unknown as FoundationRepository & UserProvisioner;
  const dependencies: BootstrapDependencies = {
    createDatabase: () => { calls.push('pool'); return database; },
    createFoundation: db => { assert.equal(db, database.db); calls.push('foundation'); return foundation; },
    compose: (db, suppliedFoundation) => {
      assert.equal(db, database.db); assert.equal(suppliedFoundation, foundation); calls.push('compose');
      return { services: {} as FastifyAppServices, workers: ['PRODUCT_PROFILE', 'CREATIVE_ANGLE'].map(jobType => ({
        jobType, processNext: async () => { calls.push('work-' + jobType); return false; },
        recoverInterruptedJobs: async () => { calls.push('recover-' + jobType); if (failure === 'recovery') throw new Error('startup-recovery'); return 0; },
      })) };
    },
    createServer: (_services, identities) => {
      assert.ok('get' in identities && typeof identities.get === 'function', 'Injected dev bootstrap must retain the token-map compatibility seam');
      assert.equal(identities.get('architecture-test-token-24-chars'), '00000000-0000-4000-8000-000000000001');
      calls.push('server');
      return { log: { error: () => undefined },
        listen: async options => { assert.deepEqual(options, { port: 3001, host: '127.0.0.1' }); calls.push('listen'); if (failure === 'listen') throw new Error('startup-listen'); },
        close: async () => { calls.push('server-close'); } };
    },
    schedule: (callback, interval) => { calls.push('schedule'); return scheduler.schedule(callback, interval); },
    signals: { on: (signal, callback) => { calls.push('on-' + signal); signals.set(signal, callback); },
      off: (signal, callback) => { assert.equal(signals.get(signal), callback); signals.delete(signal); } },
  };
  return { calls, scheduler, signals, dependencies };
}

test('BA-TC-006: explicit bootstrap retains startup order, worker registration and idempotent close', async () => {
  const { startBackend } = await scaffold<typeof import('../server/src/app/bootstrap/start-backend')>('app/bootstrap/start-backend');
  const fixture = bootstrapFixture();
  const runtime = await startBackend({ env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: 'architecture-test-token-24-chars' }, dependencies: fixture.dependencies });
  assert.deepEqual(fixture.calls, ['pool', 'check', 'foundation', 'find-owner', 'seed', 'compose', 'server',
    'recover-PRODUCT_PROFILE', 'recover-CREATIVE_ANGLE', 'schedule', 'listen', 'on-SIGINT', 'on-SIGTERM']);
  fixture.scheduler.tick();
  await Promise.all([runtime.close(), runtime.close()]);
  assert.equal(fixture.scheduler.stops(), 1);
  assert.equal(fixture.calls.filter(call => call === 'pool-close').length, 1);
  assert.equal(fixture.calls.filter(call => call === 'server-close').length, 1);
  assert.equal(fixture.signals.size, 0);
  const existing = bootstrapFixture(undefined, true);
  const existingRuntime = await startBackend({ env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: 'architecture-test-token-24-chars' }, dependencies: existing.dependencies });
  assert.equal(existing.calls.includes('seed'), false);
  await existingRuntime.close();
});

test('BA-TC-004/006: invalid startup acquires nothing; SIGTERM uses the same draining close', async () => {
  const { startBackend } = await scaffold<typeof import('../server/src/app/bootstrap/start-backend')>('app/bootstrap/start-backend');
  const invalid = bootstrapFixture();
  await assert.rejects(startBackend({ env: {}, dependencies: invalid.dependencies }), /AUTH_MODE/);
  assert.deepEqual(invalid.calls, []);
  await assert.rejects(startBackend({ env: { AUTH_MODE: 'dev' }, dependencies: invalid.dependencies }), /RECUT_DEV_TOKEN/);
  assert.deepEqual(invalid.calls, []);
  const fixture = bootstrapFixture();
  const runtime = await startBackend({ env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: 'architecture-test-token-24-chars' }, dependencies: fixture.dependencies });
  fixture.signals.get('SIGTERM')!();
  await runtime.close();
  assert.equal(fixture.signals.size, 0);
  assert.equal(fixture.scheduler.stops(), 1);
  assert.equal(fixture.calls.filter(call => call === 'pool-close').length, 1);
});

for (const failure of ['check', 'recovery', 'listen'] as const) {
  test('BA-TC-007: startup ' + failure + ' failure releases resources without replacing original error', async () => {
    const { startBackend } = await scaffold<typeof import('../server/src/app/bootstrap/start-backend')>('app/bootstrap/start-backend');
    const fixture = bootstrapFixture(failure);
    await assert.rejects(startBackend({ env: { AUTH_MODE: 'dev', RECUT_DEV_TOKEN: 'architecture-test-token-24-chars' }, dependencies: fixture.dependencies }), new RegExp('startup-' + failure));
    assert.equal(fixture.calls.filter(call => call === 'pool-close').length, 1);
    assert.equal(fixture.calls.filter(call => call === 'server-close').length, failure === 'check' ? 0 : 1);
    assert.equal(fixture.scheduler.stops(), failure === 'listen' ? 1 : 0);
    assert.equal(fixture.signals.size, 0);
  });
}

test('BA-TC-008: kernel canonical JSON retains nested key ordering, primitive and array semantics', async () => {
  const { canonicalJson } = await scaffold<typeof import('../server/src/shared/kernel/canonical-json')>('shared/kernel/canonical-json');
  assert.equal(canonicalJson({ z: [3, { b: false, a: null }], a: 'serum' }), '{"a":"serum","z":[3,{"a":null,"b":false}]}');
  assert.equal(canonicalJson([2, 1]), '[2,1]');
  assert.notEqual(canonicalJson([2, 1]), canonicalJson([1, 2]));
  assert.equal(canonicalJson({ b: 2, a: 1 }), canonicalJson({ a: 1, b: 2 }));
  assert.equal(canonicalJson({ a: undefined }), '{"a":undefined}'); // Preserve existing non-JSON edge, do not silently repair.
});

test('BE-PERF-TC-001: dispatcher backs off on consecutive idle ticks and resets immediately on work or nudge', async () => {
  const { startDispatcher } = await scaffold<typeof import('../server/src/infrastructure/queue/dispatcher')>('infrastructure/queue/dispatcher');
  const scheduler = manualScheduler();
  let runs = 0;
  let hasWork = false;
  const dispatcher = startDispatcher([
    { jobType: 'PRODUCT_PROFILE', run: async () => { runs++; return hasWork; } },
  ], () => undefined, scheduler.schedule) as ReturnType<typeof startDispatcher> & { nudge?: () => void };

  // Tick 1 & Tick 2 run, then idle backoff skips redundant DB polls
  scheduler.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(runs, 1);

  scheduler.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(runs, 2);

  // Tick 3 is skipped due to consecutive idle streak
  scheduler.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(runs, 2);

  // Explicit nudge() resets idle backoff so the very next tick runs immediately
  assert.equal(typeof dispatcher.nudge, 'function');
  dispatcher.nudge!();
  hasWork = true;
  scheduler.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(runs, 3);

  // Because previous tick returned true (work processed), next tick also runs without skipping
  scheduler.tick();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(runs, 4);

  await dispatcher.stop();
});

test('BE-PERF-TC-002: job lookup checks script and angle ownership concurrently rather than sequentially', async () => {
  const started: string[] = [];
  let releaseScript!: () => void;
  const scriptGate = new Promise<void>(resolve => { releaseScript = resolve; });
  const app = buildFastifyApp({
    productProfile: {
      getJob: async () => ({
        id: 'job-1', projectId: 'proj-1', state: 'QUEUED', attempt: 0,
        createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z',
      }),
    } as unknown as FastifyAppServices['productProfile'],
    controlScript: {
      handlesJob: async () => { started.push('script'); await scriptGate; return false; },
    } as unknown as FastifyAppServices['controlScript'],
    creativeAngle: {
      handlesJob: async () => { started.push('angle'); return false; },
    } as unknown as FastifyAppServices['creativeAngle'],
  }, new Map([['test-token', 'owner-1']]), false);

  try {
    const pending = app.inject({
      method: 'GET',
      url: '/api/v1/jobs/job-1',
      headers: { authorization: 'Bearer test-token' },
    });
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(started, ['script', 'angle'], 'Both handlesJob checks must start concurrently before scriptGate resolves');
    releaseScript();
    const res = await pending;
    assert.equal(res.statusCode, 200);
  } finally {
    releaseScript();
    await app.close();
  }
});

test('BE-PERF-TC-004: ProductProfile and CreativeSetup Postgres read methods issue single JOIN queries instead of pre-reading projects', async () => {
  const { PostgresProductProfileRepository } = await import('../server/src/shared/persistence/postgresProductProfileRepository');
  const { PostgresCreativeSetupRepository } = await import('../server/src/shared/persistence/postgresCreativeSetupRepository');
  let selectCalls = 0;
  let joinCalls = 0;
  const fakeDb = {
    select: () => {
      selectCalls++;
      const chain = {
        from: () => chain,
        innerJoin: () => { joinCalls++; return chain; },
        where: () => chain,
        orderBy: () => chain,
        limit: () => Promise.resolve([]),
        then: (resolve: (value: unknown[]) => unknown) => Promise.resolve([]).then(resolve),
      };
      return chain;
    },
  };
  const profileRepo = new PostgresProductProfileRepository(fakeDb as never);
  assert.equal(await profileRepo.getLatestProfileByProject('proj-1', 'owner-1'), undefined);
  assert.equal(selectCalls, 1, 'getLatestProfileByProject must issue 1 joined query instead of 4');
  assert.equal(joinCalls, 2);

  selectCalls = 0; joinCalls = 0;
  assert.equal(await profileRepo.getLatestProductProfileJob('proj-1', 'owner-1'), undefined);
  assert.equal(selectCalls, 1, 'getLatestProductProfileJob must issue 1 joined query instead of 2');
  assert.equal(joinCalls, 1);

  const setupRepo = new PostgresCreativeSetupRepository(fakeDb as never);
  selectCalls = 0; joinCalls = 0;
  assert.equal(await setupRepo.isProjectProfileApproved('proj-1', 'owner-1'), false);
  assert.equal(selectCalls, 1, 'isProjectProfileApproved must issue 1 joined query instead of 2');
  assert.equal(joinCalls, 2);

  selectCalls = 0; joinCalls = 0;
  assert.deepEqual(await setupRepo.getAllSetupsByProject('proj-1', 'owner-1'), []);
  assert.equal(selectCalls, 1, 'getAllSetupsByProject must issue 1 joined query instead of 2');
  assert.equal(joinCalls, 1);
});
