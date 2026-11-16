import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/shared/database/client';
import { databaseConfig } from '../../server/src/shared/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';

type AiCredentialsModule = typeof import('../../server/src/modules/ai-credentials');

async function loadAiCredentials(): Promise<AiCredentialsModule> {
  const url = new URL('../../server/src/modules/ai-credentials/index.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing module server/src/modules/ai-credentials/index.ts');
  return import(url.href) as Promise<AiCredentialsModule>;
}

// Never permit an inherited shared URL to become a test fixture.
delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED ??= 'true';
const { PostgreSqlContainer } = await import('@testcontainers/postgresql');

const ASCII_PRINTABLE = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join('');

function randomAsciiKey(length = 32, suffix?: string): string {
  const sfx = suffix ?? '';
  const bodyLen = Math.max(8, length) - sfx.length;
  const bytes = randomBytes(bodyLen);
  let out = '';
  for (let i = 0; i < bodyLen; i++) {
    out += ASCII_PRINTABLE[bytes[i]! % ASCII_PRINTABLE.length]!;
  }
  return out + sfx;
}

let container: StartedPostgreSqlContainer;
let runtime: DatabaseContext;
const actorA = randomUUID();
const actorB = randomUUID();
const masterKey = randomBytes(32);

async function seedUser(id: string) {
  await runtime.pool.query(
    'insert into users (id, email, role, status, created_at, updated_at) values ($1, $2, $3, $4, now(), now())',
    [id, `${id}@aik-be.test`, 'admin', 'active'],
  );
}

async function createTempEventFailTrigger(name: string) {
  await runtime.pool.query(
    `create function "${name}"() returns trigger language plpgsql as $$
     begin
       raise exception 'injected event insert failure';
     end;
     $$`,
  );
  await runtime.pool.query(
    `create trigger "${name}_trg" before insert on "public"."ai_provider_credential_events"
     for each row execute function "${name}"()`,
  );
}

async function dropTempEventFailTrigger(name: string) {
  await runtime.pool.query(`drop trigger if exists "${name}_trg" on "public"."ai_provider_credential_events"`);
  await runtime.pool.query(`drop function if exists "${name}"()`);
}

function buildService(clock: () => Date = () => new Date()) {
  return loadAiCredentials().then(({ AesGcmCredentialCipher, PostgresCredentialStore, CredentialService }) => {
    const cipher = new AesGcmCredentialCipher(masterKey);
    const store = new PostgresCredentialStore(runtime.db);
    const service = new CredentialService(cipher, store, clock);
    return { cipher, store, service };
  });
}

describe('AI credentials store — transactional Postgres persistence on owned PostgreSQL', { concurrency: false }, () => {
  before(async () => {
    container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
      .withDatabase('recut_aik_be01_test')
      .withUsername('recut_aik_be01')
      .withPassword('owned-aik-be01-test-only')
      .start();
    const uri = new URL(container.getConnectionUri());
    runtime = createDatabaseContext(databaseConfig({ DATABASE_URL: uri.href, DATABASE_POOL_MAX: '8' }));
    await migrateDatabase(runtime);
    await seedUser(actorA);
    await seedUser(actorB);
  });

  after(async () => {
    try {
      await runtime?.close();
    } finally {
      await container?.stop();
    }
  });

  beforeEach(async () => {
    await runtime.pool.query('delete from ai_provider_credentials');
  });

  it('AIK-T15: first and second setKey record revision/timestamps/events and roll back atomically on event insert failure', async () => {
    let now = new Date('2026-11-16T01:00:00.000Z');
    const { service } = await buildService(() => now);
    const key1 = randomAsciiKey(28);
    const key2 = randomAsciiKey(28);
    assert.notEqual(key1.slice(-4), key2.slice(-4));

    const eventsBefore = (await runtime.pool.query('select id from ai_provider_credential_events')).rowCount ?? 0;

    const firstMeta = await service.setKey({
      provider: 'xkiro',
      apiKey: key1,
      actorUserId: actorA,
      verified: true,
      reason: 'Initial xkiro key',
    });
    assert.deepEqual(firstMeta, {
      provider: 'xkiro',
      last4: key1.slice(-4),
      revision: 1,
      updatedBy: actorA,
      updatedAt: now,
    });

    const credRows1 = (await runtime.pool.query('select * from ai_provider_credentials where provider=$1', ['xkiro'])).rows;
    assert.equal(credRows1.length, 1);
    assert.equal(credRows1[0].revision, 1);
    assert.equal(credRows1[0].key_version, 1);
    assert.equal(credRows1[0].last4, key1.slice(-4));
    assert.equal(credRows1[0].updated_by, actorA);
    assert.equal(new Date(credRows1[0].created_at).toISOString(), now.toISOString());
    assert.equal(new Date(credRows1[0].updated_at).toISOString(), now.toISOString());

    const evRows1 = (await runtime.pool.query(
      'select * from ai_provider_credential_events where provider=$1 order by created_at, id',
      ['xkiro'],
    )).rows;
    assert.equal(evRows1.length, 1);
    assert.equal(evRows1[0].action, 'key.set');
    assert.equal(evRows1[0].last4_before, null);
    assert.equal(evRows1[0].last4_after, key1.slice(-4));
    assert.equal(evRows1[0].verified, true);
    assert.equal(evRows1[0].reason, 'Initial xkiro key');
    assert.equal(evRows1[0].actor_user_id, actorA);

    now = new Date('2026-11-16T02:00:00.000Z');
    const secondMeta = await service.setKey({
      provider: 'xkiro',
      apiKey: key2,
      actorUserId: actorB,
      verified: false,
      reason: 'Rotated xkiro key',
    });
    assert.equal(secondMeta.revision, 2);
    assert.equal(secondMeta.last4, key2.slice(-4));
    assert.equal(secondMeta.updatedBy, actorB);

    const credRows2 = (await runtime.pool.query('select * from ai_provider_credentials where provider=$1', ['xkiro'])).rows;
    assert.equal(credRows2.length, 1);
    assert.equal(credRows2[0].revision, 2);
    assert.equal(new Date(credRows2[0].created_at).toISOString(), '2026-11-16T01:00:00.000Z');
    assert.equal(new Date(credRows2[0].updated_at).toISOString(), '2026-11-16T02:00:00.000Z');

    const evRows2 = (await runtime.pool.query(
      'select * from ai_provider_credential_events where provider=$1 order by created_at, id',
      ['xkiro'],
    )).rows;
    assert.equal(evRows2.length, eventsBefore + 2);
    assert.equal(evRows2[1].action, 'key.set');
    assert.equal(evRows2[1].last4_before, key1.slice(-4));
    assert.equal(evRows2[1].last4_after, key2.slice(-4));
    assert.equal(evRows2[1].verified, false);
    assert.equal(evRows2[1].reason, 'Rotated xkiro key');

    // Rollback test (a): existing provider row remains untouched if event insert fails
    const trigName = 'aik_t15_fault_' + randomUUID().replaceAll('-', '');
    await createTempEventFailTrigger(trigName);
    try {
      const rowSnap = credRows2[0];
      const credBeforeRollback = {
        ...rowSnap,
        ciphertext: Buffer.from(rowSnap.ciphertext),
        iv: Buffer.from(rowSnap.iv),
        auth_tag: Buffer.from(rowSnap.auth_tag),
      };
      const evCountBeforeRollback = (await runtime.pool.query('select count(*)::int as n from ai_provider_credential_events')).rows[0].n;
      now = new Date('2026-11-16T03:00:00.000Z');
      await assert.rejects(
        () => service.setKey({
          provider: 'xkiro',
          apiKey: randomAsciiKey(28),
          actorUserId: actorA,
          verified: true,
          reason: 'Should roll back',
        }),
        /injected event insert failure/,
      );
      const credAfterRollback = (await runtime.pool.query('select * from ai_provider_credentials where provider=$1', ['xkiro'])).rows[0];
      assert.deepEqual(credAfterRollback, credBeforeRollback);
      assert.equal((await runtime.pool.query('select count(*)::int as n from ai_provider_credential_events')).rows[0].n, evCountBeforeRollback);

      // Rollback test (b): empty provider remains absent if event insert fails
      await assert.rejects(
        () => service.setKey({
          provider: 'groq',
          apiKey: randomAsciiKey(28),
          actorUserId: actorA,
          verified: true,
          reason: 'Should roll back empty',
        }),
        /injected event insert failure/,
      );
      assert.equal((await runtime.pool.query('select 1 from ai_provider_credentials where provider=$1', ['groq'])).rowCount, 0);
      assert.equal((await runtime.pool.query('select count(*)::int as n from ai_provider_credential_events')).rows[0].n, evCountBeforeRollback);
    } finally {
      await dropTempEventFailTrigger(trigName);
    }
  });

  it('AIK-T16: removeKey deletes row, records key.removed preserving all prior events, and second removeKey is idempotent no-op', async () => {
    let tick = 0;
    const { service } = await buildService(() => new Date(Date.UTC(2026, 10, 16, 4, 0, tick++)));
    const key = randomAsciiKey(32);

    await service.setKey({
      provider: 'groq',
      apiKey: key,
      actorUserId: actorA,
      verified: true,
      reason: 'Set before remove',
    });

    const eventsBeforeRemove = (await runtime.pool.query('select * from ai_provider_credential_events order by created_at, id')).rows;
    const removed1 = await service.removeKey({
      provider: 'groq',
      actorUserId: actorB,
      reason: 'Clear groq key',
    });
    assert.deepEqual(removed1, { removed: true, previousLast4: key.slice(-4) });

    assert.equal((await runtime.pool.query('select 1 from ai_provider_credentials where provider=$1', ['groq'])).rowCount, 0);
    assert.equal(await service.readKey('groq'), null);

    const eventsAfterRemove = (await runtime.pool.query('select * from ai_provider_credential_events order by created_at, id')).rows;
    assert.equal(eventsAfterRemove.length, eventsBeforeRemove.length + 1);
    assert.deepEqual(eventsAfterRemove.slice(0, eventsBeforeRemove.length), eventsBeforeRemove);

    const removedEvent = eventsAfterRemove.at(-1)!;
    assert.equal(removedEvent.provider, 'groq');
    assert.equal(removedEvent.action, 'key.removed');
    assert.equal(removedEvent.actor_user_id, actorB);
    assert.equal(removedEvent.last4_before, key.slice(-4));
    assert.equal(removedEvent.last4_after, null);
    assert.equal(removedEvent.reason, 'Clear groq key');

    const removed2 = await service.removeKey({
      provider: 'groq',
      actorUserId: actorB,
      reason: 'Idempotent second remove',
    });
    assert.deepEqual(removed2, { removed: false, previousLast4: null });
    assert.equal(
      (await runtime.pool.query('select count(*)::int as n from ai_provider_credential_events')).rows[0].n,
      eventsAfterRemove.length,
    );
  });

  it('AIK-T19: concurrent setKey/removeKey serialize per provider with intact revision and single unbroken event chain', async () => {
    const { service } = await buildService();

    // (a) Empty provider: two concurrent setKey calls
    const existingIdsA = new Set(
      (await runtime.pool.query<{ id: string }>('select id from ai_provider_credential_events where provider=$1', ['openai']))
        .rows.map((r) => r.id),
    );
    const keyA = randomAsciiKey(24, 'AA11');
    const keyB = randomAsciiKey(24, 'BB22');
    const [resA, resB] = await Promise.all([
      service.setKey({ provider: 'openai', apiKey: keyA, actorUserId: actorA, verified: true, reason: 'Concurrent A' }),
      service.setKey({ provider: 'openai', apiKey: keyB, actorUserId: actorB, verified: true, reason: 'Concurrent B' }),
    ]);
    assert.deepEqual([resA.revision, resB.revision].sort((x, y) => x - y), [1, 2]);

    const credA = (await runtime.pool.query('select last4, revision from ai_provider_credentials where provider=$1', ['openai'])).rows[0];
    assert.equal(credA.revision, 2);
    const newEventsA = (await runtime.pool.query(
      'select id, action, last4_before, last4_after from ai_provider_credential_events where provider=$1',
      ['openai'],
    )).rows.filter((r) => !existingIdsA.has(r.id));
    assert.equal(newEventsA.length, 2);
    const firstEvA = newEventsA.find((e) => e.last4_before === null);
    const secondEvA = newEventsA.find((e) => e.last4_before !== null);
    assert.ok(firstEvA, 'Expected one initial key.set event with last4_before = null');
    assert.ok(secondEvA, 'Expected one chained key.set event');
    assert.equal(secondEvA.last4_before, firstEvA.last4_after);
    assert.equal(credA.last4, secondEvA.last4_after);

    // (b) Existing provider: 5 concurrent setKey calls with distinct last4 form a unique unbroken chain
    const initialLast4 = credA.last4 as string;
    const seenIdsB = new Set(
      (await runtime.pool.query<{ id: string }>('select id from ai_provider_credential_events where provider=$1', ['openai']))
        .rows.map((r) => r.id),
    );
    const suffixes = ['C301', 'D402', 'E503', 'F604', 'G705'];
    const keys5 = suffixes.map((sfx) => randomAsciiKey(24, sfx));
    const results5 = await Promise.all(
      keys5.map((k, idx) => service.setKey({
        provider: 'openai',
        apiKey: k,
        actorUserId: idx % 2 === 0 ? actorA : actorB,
        verified: true,
        reason: `Burst ${idx}`,
      })),
    );
    assert.deepEqual(results5.map((r) => r.revision).sort((x, y) => x - y), [3, 4, 5, 6, 7]);

    const credB = (await runtime.pool.query('select last4, revision from ai_provider_credentials where provider=$1', ['openai'])).rows[0];
    assert.equal(credB.revision, 7);

    const newEventsB = (await runtime.pool.query(
      'select id, action, last4_before, last4_after from ai_provider_credential_events where provider=$1',
      ['openai'],
    )).rows.filter((r) => !seenIdsB.has(r.id));
    assert.equal(newEventsB.length, 5);

    const remaining = [...newEventsB];
    let cursor = initialLast4;
    for (let step = 0; step < 5; step++) {
      const matches = remaining.filter((e) => e.last4_before === cursor);
      assert.equal(matches.length, 1, `Expected unique next event from ${cursor} at step ${step}`);
      const next = matches[0]!;
      remaining.splice(remaining.indexOf(next), 1);
      cursor = next.last4_after;
    }
    assert.equal(remaining.length, 0);
    assert.equal(cursor, credB.last4);

    // (c) Concurrent setKey and removeKey without CHECK violation or deadlock
    const existingIdsC = new Set(
      (await runtime.pool.query<{ id: string }>('select id from ai_provider_credential_events where provider=$1', ['gemini']))
        .rows.map((r) => r.id),
    );
    await Promise.all([
      service.setKey({ provider: 'gemini', apiKey: randomAsciiKey(20, 'H101'), actorUserId: actorA, verified: true, reason: 'Race set 1' }),
      service.removeKey({ provider: 'gemini', actorUserId: actorB, reason: 'Race remove 1' }),
      service.setKey({ provider: 'gemini', apiKey: randomAsciiKey(20, 'H202'), actorUserId: actorA, verified: true, reason: 'Race set 2' }),
      service.removeKey({ provider: 'gemini', actorUserId: actorB, reason: 'Race remove 2' }),
      service.setKey({ provider: 'gemini', apiKey: randomAsciiKey(20, 'H303'), actorUserId: actorA, verified: true, reason: 'Race set 3' }),
      service.removeKey({ provider: 'gemini', actorUserId: actorB, reason: 'Race remove 3' }),
    ]);

    const credC = (await runtime.pool.query('select last4 from ai_provider_credentials where provider=$1', ['gemini'])).rows;
    const eventsC = (await runtime.pool.query(
      'select id, action, last4_before, last4_after from ai_provider_credential_events where provider=$1',
      ['gemini'],
    )).rows.filter((r) => !existingIdsC.has(r.id));
    assert.ok(eventsC.length >= 3);
    if (credC.length === 0) {
      assert.equal(await service.readKey('gemini'), null);
    } else {
      assert.equal(credC.length, 1);
      const read = await service.readKey('gemini');
      assert.equal(read?.last4, credC[0].last4);
    }
  });

  it('AIK-T03 (DB): copying ciphertext/iv/auth_tag from xkiro row to groq row fails with CredentialDecryptError', async () => {
    const { CredentialDecryptError } = await loadAiCredentials();
    const { service } = await buildService();
    const keyXkiro = randomAsciiKey(30);
    const keyGroq = randomAsciiKey(30);

    await service.setKey({ provider: 'xkiro', apiKey: keyXkiro, actorUserId: actorA, verified: true, reason: 'Set xkiro' });
    await service.setKey({ provider: 'groq', apiKey: keyGroq, actorUserId: actorA, verified: true, reason: 'Set groq' });

    await runtime.pool.query(
      `update ai_provider_credentials dst
       set ciphertext = src.ciphertext, iv = src.iv, auth_tag = src.auth_tag
       from ai_provider_credentials src
       where dst.provider = 'groq' and src.provider = 'xkiro'`,
    );

    assert.equal((await service.readKey('xkiro'))?.apiKey, keyXkiro);
    await assert.rejects(() => service.readKey('groq'), (err: unknown) => err instanceof CredentialDecryptError);
  });

  it('AIK-B03: readKey returns exact plaintext while DB credential and event rows store no plaintext key', async () => {
    const { service } = await buildService();
    const secretKey = 'sk-fake-db-only-' + randomAsciiKey(32);
    const seenEventIds = new Set(
      (await runtime.pool.query<{ id: string }>('select id from ai_provider_credential_events where provider=$1', ['gemini']))
        .rows.map((r) => r.id),
    );

    await service.setKey({
      provider: 'gemini',
      apiKey: secretKey,
      actorUserId: actorA,
      verified: true,
      reason: 'Verify no plaintext in DB',
    });

    const read = await service.readKey('gemini');
    assert.deepEqual(read, {
      apiKey: secretKey,
      last4: secretKey.slice(-4),
      revision: 1,
    });

    const credRow = (await runtime.pool.query('select * from ai_provider_credentials where provider=$1', ['gemini'])).rows[0];
    assert.equal(Buffer.isBuffer(credRow.ciphertext), true);
    assert.equal(credRow.ciphertext.includes(Buffer.from(secretKey, 'utf8')), false);
    assert.equal(credRow.ciphertext.toString('utf8').includes(secretKey), false);
    assert.equal(JSON.stringify({ ...credRow, ciphertext: credRow.ciphertext.toString('base64') }).includes(secretKey), false);

    const eventRows = (await runtime.pool.query('select * from ai_provider_credential_events where provider=$1', ['gemini'])).rows;
    const newEvents = eventRows.filter((ev) => !seenEventIds.has(ev.id));
    assert.equal(newEvents.length, 1);
    assert.equal(newEvents[0].last4_after, secretKey.slice(-4));
    for (const ev of eventRows) {
      assert.equal(JSON.stringify(ev).includes(secretKey), false);
    }
  });

  it('AIK-B04: list() follows AI_PROVIDER_IDS order for present rows only; unknown actorUserId is rejected by FK cleanly', async () => {
    const { AI_PROVIDER_IDS } = await loadAiCredentials();
    const { store, service } = await buildService();

    assert.deepEqual(await store.list(), []);

    await service.setKey({ provider: 'gemini', apiKey: randomAsciiKey(20), actorUserId: actorA, verified: true, reason: 'Add gemini' });
    await service.setKey({ provider: 'xkiro', apiKey: randomAsciiKey(20), actorUserId: actorA, verified: true, reason: 'Add xkiro' });

    const partial = await store.list();
    assert.deepEqual(partial.map((r) => r.provider), ['xkiro', 'gemini']);

    await service.setKey({ provider: 'openai', apiKey: randomAsciiKey(20), actorUserId: actorA, verified: true, reason: 'Add openai' });
    await service.setKey({ provider: 'groq', apiKey: randomAsciiKey(20), actorUserId: actorA, verified: true, reason: 'Add groq' });

    const full = await store.list();
    assert.deepEqual(full.map((r) => r.provider), [...AI_PROVIDER_IDS]);

    const eventsBefore = (await runtime.pool.query('select count(*)::int as n from ai_provider_credential_events')).rows[0].n;
    await runtime.pool.query('delete from ai_provider_credentials where provider=$1', ['groq']);
    await assert.rejects(
      () => service.setKey({
        provider: 'groq',
        apiKey: randomAsciiKey(20),
        actorUserId: randomUUID(),
        verified: true,
        reason: 'Missing user FK check',
      }),
      { code: '23503' },
    );
    assert.equal((await runtime.pool.query('select 1 from ai_provider_credentials where provider=$1', ['groq'])).rowCount, 0);
    assert.equal((await runtime.pool.query('select count(*)::int as n from ai_provider_credential_events')).rows[0].n, eventsBefore);
  });
});
