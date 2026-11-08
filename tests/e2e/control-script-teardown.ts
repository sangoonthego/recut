import { access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

/** Playwright force-kills web servers on Windows; ask this owned harness to clean up first. */
export default async function teardown() {
  const response = await fetch('http://127.0.0.1:4177/__e2e/shutdown', {
    method: 'POST', headers: { 'x-recut-test-token': 'recut-script-e2e-local-token-2026' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Owned Script E2E harness refused cleanup.');
  const payload: unknown = await response.json();
  const name = payload && typeof payload === 'object' && 'bundle' in payload ? payload.bundle : undefined;
  if (typeof name !== 'string' || !/^recut-script-e2e-bundle-[a-zA-Z0-9]+$/.test(name))
    throw new Error('Owned Script E2E harness returned an invalid bundle name.');
  const root = path.resolve(tmpdir()), target = path.resolve(root, name);
  if (path.dirname(target) !== root) throw new Error('Refusing an unexpected bundle path.');
  for (let attempt = 0; attempt < 150; attempt++) {
    try { await access(target); }
    catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') return;
      throw error;
    }
    await delay(200);
  }
  throw new Error('Owned Script E2E bundle did not close in time.');
}
