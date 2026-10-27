import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePrepareArguments, runPrepareCli } from '../src/cli/prepare';
import { PreparationError } from '../src/generation-preparation/types';

test('CLI-P01 defaults and explicit fixture/shot/output arguments', () => {
  assert.deepEqual(parsePrepareArguments([]), { fixture: 'serum-enriched-v2', shot: 'research-hero-01' });
  assert.equal(parsePrepareArguments(['--fixture', 'serum-enriched-v2', '--shot', 'research-hero-01', '--output', 'example']).output, 'example');
});
test('CLI-N01 unknown, duplicate, missing and unsupported arguments reject', () => {
  for (const args of [['--unknown', 'a'], ['--output'], ['--shot', 'unknown'], ['--fixture', 'serum-minimal'], ['--output', 'a', '--output', 'b']])
    assert.throws(() => parsePrepareArguments(args), PreparationError);
});
test('CLI-P02 conditional readiness succeeds with zero exit and explicit runtime false', async () => {
  const output: unknown[] = [];
  const exit = await runPrepareCli([], { print: value => output.push(value), prepare: async () => ({ outputDirectory: 'temporary-output', packageId: 'research-unit', localPackage: 'LOCAL_PACKAGE_VALID', gpuHandoff: 'CONDITIONAL' }) });
  assert.equal(exit, 0); assert.deepEqual(output.at(-1), { status: 'PASS', outputDirectory: 'temporary-output', packageId: 'research-unit', localPackage: 'LOCAL_PACKAGE_VALID', gpuHandoff: 'CONDITIONAL', runtimeTested: false, productionExportReady: false });
});
test('CLI-N02 bad arguments exit2 without invoking downstream preparation', async () => {
  let calls = 0;
  assert.equal(await runPrepareCli(['--unknown', 'x'], { print: () => {}, prepare: async () => { calls++; throw Error(); } }), 2);
  assert.equal(calls, 0);
});
test('CLI-N03 stage failure exits1 once, no retry, and sanitizes arbitrary errors', async () => {
  let calls = 0; const output: unknown[] = [];
  assert.equal(await runPrepareCli([], { print: value => output.push(value), prepare: async () => { calls++; throw Error('sensitive arbitrary detail'); } }), 1);
  assert.equal(calls, 1); assert.doesNotMatch(JSON.stringify(output), /sensitive/);
});
test('CLI-N04 deterministic error code is preserved', async () => {
  const output: unknown[] = [];
  assert.equal(await runPrepareCli([], { print: value => output.push(value), prepare: async () => { throw new PreparationError('PREP_S04_INVALID'); } }), 1);
  assert.match(JSON.stringify(output), /PREP_S04_INVALID/);
});
