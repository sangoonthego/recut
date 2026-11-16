import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { describe, it } from 'node:test';
import { inspect } from 'node:util';

type AiCredentialsModule = typeof import('../server/src/modules/ai-credentials');

async function loadAiCredentials(): Promise<AiCredentialsModule> {
  const url = new URL('../server/src/modules/ai-credentials/index.ts', import.meta.url);
  assert.ok(existsSync(url), 'Missing module server/src/modules/ai-credentials/index.ts');
  return import(url.href) as Promise<AiCredentialsModule>;
}

const ASCII_PRINTABLE = Array.from({ length: 0x7e - 0x21 + 1 }, (_, i) => String.fromCharCode(0x21 + i)).join('');

function randomAsciiKey(length: number): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ASCII_PRINTABLE[bytes[i]! % ASCII_PRINTABLE.length]!;
  }
  return out;
}

function randomMasterKey(): { raw: Buffer; base64: string } {
  const raw = randomBytes(32);
  return { raw, base64: raw.toString('base64') };
}

function assertErrorFreeOfSecrets(error: unknown, secrets: string[]) {
  assert.ok(error instanceof Error);
  assert.equal((error as { cause?: unknown }).cause, undefined, 'Raw cause must not be attached');
  const serialized = [
    error.name,
    error.message,
    error.stack ?? '',
    JSON.stringify(error),
    JSON.stringify(Object.getOwnPropertyNames(error).map((k) => [k, (error as unknown as Record<string, unknown>)[k]])),
    inspect(error, { showHidden: true, depth: 5 }),
  ].join('\n');
  for (const secret of secrets) {
    if (secret.length > 0) {
      assert.equal(serialized.includes(secret), false, 'Error leaked a secret value');
    }
  }
}

describe('AI credentials domain, crypto and service unit contract', () => {
  it('AIK-T01: encrypt then decrypt returns exact plaintext (8..512 chars) with fresh 12-byte IV and distinct ciphertext', async () => {
    const { AI_PROVIDER_IDS, AesGcmCredentialCipher } = await loadAiCredentials();
    const { raw } = randomMasterKey();
    const cipher = new AesGcmCredentialCipher(raw);

    for (const provider of AI_PROVIDER_IDS) {
      for (const length of [8, 48, 512]) {
        const plaintext = randomAsciiKey(length);
        const first = cipher.encrypt(provider, plaintext);
        const second = cipher.encrypt(provider, plaintext);

        assert.equal(first.iv.length, 12);
        assert.equal(first.authTag.length, 16);
        assert.equal(first.keyVersion, 1);
        assert.equal(second.iv.length, 12);
        assert.equal(second.authTag.length, 16);
        assert.equal(second.keyVersion, 1);

        assert.notEqual(Buffer.compare(first.iv, second.iv), 0);
        assert.notEqual(Buffer.compare(first.ciphertext, second.ciphertext), 0);

        assert.equal(cipher.decrypt(provider, first), plaintext);
        assert.equal(cipher.decrypt(provider, second), plaintext);
      }
    }
  });

  it('AIK-T02: tampering any bit or length of ciphertext, iv or authTag throws CredentialDecryptError without plaintext', async () => {
    const { AesGcmCredentialCipher, CredentialDecryptError } = await loadAiCredentials();
    const { raw } = randomMasterKey();
    const cipher = new AesGcmCredentialCipher(raw);
    const plaintext = randomAsciiKey(36);
    const encrypted = cipher.encrypt('xkiro', plaintext);

    const flipByte = (buf: Buffer, index: number) => {
      const copy = Buffer.from(buf);
      copy[index] = copy[index]! ^ 0x01;
      return copy;
    };

    const mutated = [
      { ...encrypted, ciphertext: flipByte(encrypted.ciphertext, 0) },
      { ...encrypted, ciphertext: flipByte(encrypted.ciphertext, Math.floor(encrypted.ciphertext.length / 2)) },
      { ...encrypted, ciphertext: flipByte(encrypted.ciphertext, encrypted.ciphertext.length - 1) },
      { ...encrypted, ciphertext: encrypted.ciphertext.subarray(0, encrypted.ciphertext.length - 1) },
      { ...encrypted, ciphertext: Buffer.alloc(0) },
      { ...encrypted, iv: flipByte(encrypted.iv, 0) },
      { ...encrypted, iv: flipByte(encrypted.iv, 11) },
      { ...encrypted, iv: encrypted.iv.subarray(0, 11) },
      { ...encrypted, iv: Buffer.concat([encrypted.iv, Buffer.from([0])]) },
      { ...encrypted, authTag: flipByte(encrypted.authTag, 0) },
      { ...encrypted, authTag: flipByte(encrypted.authTag, 15) },
      { ...encrypted, authTag: encrypted.authTag.subarray(0, 15) },
      { ...encrypted, authTag: Buffer.concat([encrypted.authTag, Buffer.from([0])]) },
    ];

    for (const candidate of mutated) {
      assert.throws(
        () => cipher.decrypt('xkiro', candidate),
        (err: unknown) => {
          assert.ok(err instanceof CredentialDecryptError);
          assertErrorFreeOfSecrets(err, [
            plaintext,
            raw.toString('base64'),
            encrypted.ciphertext.toString('hex'),
            encrypted.iv.toString('hex'),
            encrypted.authTag.toString('hex'),
          ]);
          return true;
        },
      );
    }
  });

  it('AIK-T03: decrypting with mismatched provider (AAD) or unknown keyVersion throws CredentialDecryptError', async () => {
    const { AesGcmCredentialCipher, CredentialDecryptError } = await loadAiCredentials();
    const { raw } = randomMasterKey();
    const cipher = new AesGcmCredentialCipher(raw);
    const plaintext = randomAsciiKey(32);
    const encrypted = cipher.encrypt('xkiro', plaintext);

    assert.throws(
      () => cipher.decrypt('groq', encrypted),
      (err: unknown) => err instanceof CredentialDecryptError,
    );
    assert.throws(
      () => cipher.decrypt('xkiro', { ...encrypted, keyVersion: 2 }),
      (err: unknown) => err instanceof CredentialDecryptError,
    );
    assert.throws(
      () => cipher.decrypt('xkiro', { ...encrypted, keyVersion: 0 }),
      (err: unknown) => err instanceof CredentialDecryptError,
    );
  });

  it('AIK-T04: loadCredentialMasterKey, invalid Buffer length, and decrypting with wrong master key', async () => {
    const {
      loadCredentialMasterKey,
      AesGcmCredentialCipher,
      CredentialConfigError,
      CredentialDecryptError,
    } = await loadAiCredentials();

    assert.equal(loadCredentialMasterKey(undefined), undefined);
    assert.equal(loadCredentialMasterKey(''), undefined);
    assert.equal(loadCredentialMasterKey('   \t\n  '), undefined);

    const { raw, base64 } = randomMasterKey();
    const loaded = loadCredentialMasterKey(`  ${base64}\n`);
    assert.ok(Buffer.isBuffer(loaded));
    assert.equal(loaded.length, 32);
    assert.equal(Buffer.compare(loaded, raw), 0);

    const badKeys = [
      randomBytes(16).toString('base64'),
      randomBytes(33).toString('base64'),
      'not!valid*base64===' + randomAsciiKey(12),
      randomBytes(32).toString('base64').replace(/=+$/, ''),
      randomBytes(32).toString('base64url'),
    ];
    for (const bad of badKeys) {
      assert.throws(
        () => loadCredentialMasterKey(bad),
        (err: unknown) => {
          assert.ok(err instanceof CredentialConfigError);
          assert.match(err.message, /RECUT_CREDENTIAL_KEY/);
          assertErrorFreeOfSecrets(err, [bad, bad.slice(0, 8)]);
          return true;
        },
      );
    }

    assert.throws(
      () => new AesGcmCredentialCipher(randomBytes(31)),
      (err: unknown) => err instanceof CredentialConfigError && /RECUT_CREDENTIAL_KEY|32/i.test(err.message),
    );
    assert.throws(
      () => new AesGcmCredentialCipher(randomBytes(33)),
      (err: unknown) => err instanceof CredentialConfigError,
    );

    const cipherA = new AesGcmCredentialCipher(randomMasterKey().raw);
    const cipherB = new AesGcmCredentialCipher(randomMasterKey().raw);
    const encrypted = cipherA.encrypt('openai', randomAsciiKey(24));
    assert.throws(
      () => cipherB.decrypt('openai', encrypted),
      (err: unknown) => err instanceof CredentialDecryptError,
    );
  });

  it('AIK-B01: CredentialService validates provider, apiKey and reason before calling store; last4Of returns last 4 chars', async () => {
    const {
      CredentialService,
      AesGcmCredentialCipher,
      InvalidCredentialInputError,
      last4Of,
    } = await loadAiCredentials();

    let storeCalls = 0;
    const spyStore = {
      async get() { storeCalls++; return null; },
      async list() { storeCalls++; return []; },
      async set() { storeCalls++; throw new Error('unexpected store.set'); },
      async remove() { storeCalls++; throw new Error('unexpected store.remove'); },
    };
    const cipher = new AesGcmCredentialCipher(randomMasterKey().raw);
    const service = new CredentialService(cipher, spyStore, () => new Date('2026-11-16T00:00:00.000Z'));

    assert.equal(last4Of('abcd1234'), '1234');
    assert.equal(last4Of('x'.repeat(508) + 'Z9!q'), 'Z9!q');

    const invalidInputs: Array<Record<string, unknown>> = [
      { provider: 'xkiro', apiKey: randomAsciiKey(7), reason: 'too short' },
      { provider: 'xkiro', apiKey: randomAsciiKey(513), reason: 'too long' },
      { provider: 'xkiro', apiKey: 'sk-test 123456', reason: 'has space' },
      { provider: 'xkiro', apiKey: 'sk-test\t123456', reason: 'has tab' },
      { provider: 'xkiro', apiKey: 'sk-test-é12345', reason: 'non-ascii' },
      { provider: 'anthropic', apiKey: randomAsciiKey(24), reason: 'bad provider' },
      { provider: 'XKIRO', apiKey: randomAsciiKey(24), reason: 'uppercase provider' },
      { provider: 'xkiro', apiKey: randomAsciiKey(24), reason: '' },
      { provider: 'xkiro', apiKey: randomAsciiKey(24), reason: 'r'.repeat(501) },
    ];

    for (const item of invalidInputs) {
      await assert.rejects(
        () => service.setKey({
          provider: item.provider as never,
          apiKey: item.apiKey as string,
          actorUserId: '00000000-0000-4000-8000-000000000001',
          verified: true,
          reason: item.reason as string,
        }),
        (err: unknown) => err instanceof InvalidCredentialInputError,
      );
    }
    assert.equal(storeCalls, 0);

    await assert.rejects(
      () => service.removeKey({
        provider: 'anthropic' as never,
        actorUserId: '00000000-0000-4000-8000-000000000001',
        reason: 'valid reason',
      }),
      (err: unknown) => err instanceof InvalidCredentialInputError,
    );
    await assert.rejects(
      () => service.removeKey({
        provider: 'xkiro',
        actorUserId: '00000000-0000-4000-8000-000000000001',
        reason: '',
      }),
      (err: unknown) => err instanceof InvalidCredentialInputError,
    );
    await assert.rejects(
      () => service.removeKey({
        provider: 'xkiro',
        actorUserId: '00000000-0000-4000-8000-000000000001',
        reason: 'r'.repeat(501),
      }),
      (err: unknown) => err instanceof InvalidCredentialInputError,
    );
    assert.equal(storeCalls, 0);
  });

  it('AIK-B02: errors and setKey return value never leak plaintext apiKey, masterKey base64 or encrypted bytes', async () => {
    const {
      loadCredentialMasterKey,
      AesGcmCredentialCipher,
      CredentialService,
    } = await loadAiCredentials();

    const { raw, base64 } = randomMasterKey();
    const cipher = new AesGcmCredentialCipher(loadCredentialMasterKey(base64)!);
    const otherCipher = new AesGcmCredentialCipher(randomMasterKey().raw);
    const plaintextKey = 'sk-fake-secret-' + randomAsciiKey(24);
    const shortBadKey = 'bad' + randomAsciiKey(4);
    const spaceBadKey = 'bad ' + randomAsciiKey(12);
    const badMasterInput = 'bad-master-' + randomBytes(16).toString('base64');

    const encrypted = cipher.encrypt('gemini', plaintextKey);
    const secrets = [
      plaintextKey,
      shortBadKey,
      spaceBadKey,
      base64,
      badMasterInput,
      encrypted.ciphertext.toString('hex'),
      encrypted.ciphertext.toString('base64'),
      encrypted.iv.toString('hex'),
      encrypted.authTag.toString('hex'),
      raw.toString('hex'),
    ];

    const capturedErrors: unknown[] = [];
    for (const action of [
      () => cipher.decrypt('gemini', { ...encrypted, authTag: Buffer.alloc(16, 0) }),
      () => cipher.decrypt('openai', encrypted),
      () => otherCipher.decrypt('gemini', encrypted),
      () => loadCredentialMasterKey(badMasterInput),
    ]) {
      try {
        action();
        assert.fail('Expected error to be thrown');
      } catch (err) {
        capturedErrors.push(err);
      }
    }

    const storeStub = {
      async get() { return null; },
      async list() { return []; },
      async set(cmd: { provider: 'gemini'; last4: string; actorUserId: string; now: Date }) {
        return {
          provider: cmd.provider,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: 1,
          last4: cmd.last4,
          revision: 1,
          updatedBy: cmd.actorUserId,
          createdAt: cmd.now,
          updatedAt: cmd.now,
        };
      },
      async remove() { return { removed: false, previousLast4: null }; },
    };
    const service = new CredentialService(cipher, storeStub as never, () => new Date('2026-11-16T01:00:00.000Z'));

    for (const badApiKey of [shortBadKey, spaceBadKey]) {
      try {
        await service.setKey({
          provider: 'gemini',
          apiKey: badApiKey,
          actorUserId: '00000000-0000-4000-8000-000000000001',
          verified: false,
          reason: null,
        });
        assert.fail('Expected InvalidCredentialInputError');
      } catch (err) {
        capturedErrors.push(err);
      }
    }

    for (const err of capturedErrors) {
      assertErrorFreeOfSecrets(err, secrets);
    }

    const result = await service.setKey({
      provider: 'gemini',
      apiKey: plaintextKey,
      actorUserId: '00000000-0000-4000-8000-000000000001',
      verified: true,
      reason: 'Rotate fake test key',
    });
    const resultDump = `${JSON.stringify(result)}\n${inspect(result, { showHidden: true, depth: 5 })}`;
    assert.equal(result.provider, 'gemini');
    assert.equal(result.last4, plaintextKey.slice(-4));
    assert.equal(result.revision, 1);
    for (const secret of [
      plaintextKey,
      base64,
      encrypted.ciphertext.toString('hex'),
      encrypted.ciphertext.toString('base64'),
      encrypted.iv.toString('hex'),
      encrypted.authTag.toString('hex'),
    ]) {
      assert.equal(resultDump.includes(secret), false, 'setKey result leaked a secret value');
    }
  });
});
