import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { createBudgetedQwenFetch } from './e2e/qwen-live-budget';

const endpoint = 'https://api.xkiro.com/v1/chat/completions';
const prompts = {
  product: 'You analyze a Beauty/Skincare product brief. Select at most three benefit indices.',
  angle: 'Select exactly three distinct eligible template types from this list: demo, routine, benefit.',
  script: 'System instructions. Return only the ControlScriptContent JSON object.',
};

function request(stage: keyof typeof prompts): RequestInit {
  return { method: 'POST', body: JSON.stringify({ model: 'qwen/qwen3.8-omni-flash:free',
    messages: [{ role: 'system', content: prompts[stage] }] }) };
}

async function fixture(t: TestContext) {
  const root = path.resolve(tmpdir());
  const directory = await mkdtemp(path.join(root, 'recut-qwen-budget-unit-'));
  t.after(async () => {
    assert.equal(path.dirname(path.resolve(directory)), root);
    for (const name of await readdir(directory)) {
      assert.match(name, /^(product|angle|script)\.claim$/);
      await unlink(path.join(directory, name));
    }
    await rmdir(directory);
  });
  return directory;
}

test('QLE-005a: no live opt-in or unexpected destination can reach transport', async t => {
  const directory = await fixture(t);
  let calls = 0;
  const transport: typeof fetch = async () => { calls++; return new Response('{}'); };
  const disabled = createBudgetedQwenFetch({ directory, enabled: false, transport });
  await assert.rejects(disabled(endpoint, request('product')));
  const enabled = createBudgetedQwenFetch({ directory, enabled: true, transport });
  await assert.rejects(enabled('https://example.com/v1/chat/completions', request('product')));
  await assert.rejects(enabled(endpoint, { ...request('product'), method: 'GET' }));
  await assert.rejects(enabled(endpoint, { ...request('product'), body: '{}' }));
  assert.equal(calls, 0);
  assert.deepEqual(await readdir(directory), []);
});

test('QLE-005b: each stage can be spent once across new guard instances', async t => {
  const directory = await fixture(t);
  const calls: string[] = [];
  const transport: typeof fetch = async (_input, init) => {
    calls.push(String(init?.body));
    return new Response('{}');
  };
  const first = createBudgetedQwenFetch({ directory, enabled: true, transport });
  await first(endpoint, request('product'));
  const restarted = createBudgetedQwenFetch({ directory, enabled: true, transport });
  await assert.rejects(restarted(endpoint, request('product')));
  await restarted(endpoint, request('angle'));
  await restarted(endpoint, request('script'));
  await assert.rejects(restarted(endpoint, request('script')));
  assert.equal(calls.length, 3);
  for (const stage of Object.keys(prompts)) {
    const marker = await readFile(path.join(directory, `${stage}.claim`), 'utf8');
    assert.ok(!marker.includes('offline-secret'));
    assert.ok(!marker.includes('messages'));
  }
});

test('QLE-005c: concurrent requests cannot spend a stage twice', async t => {
  const directory = await fixture(t);
  let calls = 0;
  const guarded = createBudgetedQwenFetch({ directory, enabled: true,
    transport: async () => { calls++; return new Response('{}'); } });
  const outcomes = await Promise.allSettled([
    guarded(endpoint, request('angle')), guarded(endpoint, request('angle')),
  ]);
  assert.equal(outcomes.filter(outcome => outcome.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter(outcome => outcome.status === 'rejected').length, 1);
  assert.equal(calls, 1);
});

test('QLE-005d: a Script-only diagnostic cannot contact Qwen for either upstream stage', async t => {
  const directory = await fixture(t);
  let calls = 0;
  const guarded = createBudgetedQwenFetch({ directory, enabled: true, allowedStages: ['script'],
    transport: async () => { calls++; return new Response('{}'); } });
  await assert.rejects(guarded(endpoint, request('product')));
  await assert.rejects(guarded(endpoint, request('angle')));
  assert.deepEqual(await readdir(directory), []);
  await guarded(endpoint, request('script'));
  assert.equal(calls, 1);
  await assert.rejects(guarded(endpoint, request('script')));
});
