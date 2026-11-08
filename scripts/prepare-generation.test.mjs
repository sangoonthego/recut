import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { prepareGeneration, createOutputDirectory, readPackageDirectory } from './prepare-generation.mjs';
import { verifyExperimentPackage } from '../ai/src/generation-preparation/experiment-package.ts';
import { sha256 } from '../ai/src/local-foundation/context.ts';
import { ENRICHED_FIXTURE_ROOT } from '../ai/evaluation/local-foundation-runner.ts';

let run, files, sourceHashes;
const fixturePaths = ['generation-context.json', 'evidence.json', 'package-manifest.json', 'assets/product-hero.png'];
before(async () => {
  sourceHashes = fixturePaths.map(path => sha256(readFileSync(resolve(ENRICHED_FIXTURE_ROOT, path))));
  run = await prepareGeneration(); files = readPackageDirectory(run.outputDirectory);
});
const read = path => JSON.parse(Buffer.from(files[path]).toString('utf8'));
test('E2E-P01 actual Golden V2 photo runs frozen validation/S01-S07 and verifies disk package', async () => {
  assert.equal(run.localPackage, 'LOCAL_PACKAGE_VALID'); assert.equal((await verifyExperimentPackage(files)).valid, true);
  assert.equal(read('context/product-grounding.json').readiness, 'NEEDS_REVIEW');
  assert.equal(sha256(files['assets/product-source.png']), '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc');
  assert.equal(sha256(files['assets/prepared-reference.png']), 'f4f45a98860dce50e4b59135395efed79014f47b1c8f4b888afe81a2ed1dd9c8');
});
test('E2E-P02 exact six canonical scenes and fifteen seconds survive actual handoff', async () => {
  const context = read('context/generation-context.json'), shots = read('planning/shot-manifest.json');
  assert.equal(shots.canonicalShots.length, 6); assert.equal(shots.durationSeconds, 15);
  assert.deepEqual(shots.canonicalShots.map(row => row.originalScene), context.approvedScript.content.scenes);
  assert.deepEqual(shots.canonicalShots.map(row => [row.startSeconds, row.endSeconds]), [[0, 2.5], [2.5, 5], [5, 7.5], [7.5, 10], [10, 12.5], [12.5, 15]]);
});
test('E2E-P03 research probe has separate duration, product anchor and exact hash lineage', async () => {
  const shots = read('planning/shot-manifest.json'), prompts = read('planning/prompt-manifest.json');
  const probe = shots.researchProbes.find(row => row.id === 'research-hero-01');
  assert.equal(probe.originalDurationSeconds, 2.5); assert.equal(probe.generationDurationSeconds, 5); assert.equal(probe.approvedScriptRevision, false);
  assert.equal(prompts.anchor.preparedImageSha256, sha256(files['assets/prepared-reference.png']));
  assert.ok(prompts.prompts.every(row => row.anchorId === prompts.anchor.id));
});
test('E2E-P04 unresolved workflow/checkpoint/T4/rights gates cannot produce GPU success', async () => {
  const audit = read('workflow/workflow-audit.json'), manifest = read('package-manifest.json');
  assert.equal(audit.runtimeTested, false); assert.equal(manifest.runtimeTested, false);
  assert.equal(run.gpuHandoff, 'CONDITIONAL'); assert.equal(manifest.rights.externalUploadApproved, false);
  assert.equal(files['workflow/workflow-api.json'], undefined);
});
test('E2E-P05 copy to a fresh temporary directory retains all verification and readiness', async () => {
  const parent = mkdtempSync(resolve(tmpdir(), 'recut-p0e-portability-')), copy = resolve(parent, 'portable-package');
  cpSync(run.outputDirectory, copy, { recursive: true, errorOnExist: true });
  const result = await verifyExperimentPackage(readPackageDirectory(copy));
  assert.equal(result.valid, true); assert.equal(result.gpuHandoff, run.gpuHandoff);
});
test('E2E-P06 repeated real-photo run produces identical artifacts and package identity', async () => {
  const second = await prepareGeneration(), secondFiles = readPackageDirectory(second.outputDirectory);
  assert.equal(second.packageId, run.packageId); assert.deepEqual(secondFiles, files);
});
test('E2E-P07 existing fixture inputs and P0-D baseline files stay byte-identical', async () => {
  assert.deepEqual(fixturePaths.map(path => sha256(readFileSync(resolve(ENRICHED_FIXTURE_ROOT, path)))), sourceHashes);
});
test('E2E-N01 corrupted file on copied package is detected', async () => {
  const parent = mkdtempSync(resolve(tmpdir(), 'recut-p0e-corruption-')), copy = resolve(parent, 'package');
  cpSync(run.outputDirectory, copy, { recursive: true }); writeFileSync(resolve(copy, 'assets/model-input.png'), 'corrupted');
  assert.equal((await verifyExperimentPackage(readPackageDirectory(copy))).valid, false);
});
test('E2E-N02 output creation rejects repository path and pre-existing output', async () => {
  assert.throws(() => createOutputDirectory(resolve(process.cwd(), 'unauthorized-output')));
  assert.throws(() => createOutputDirectory(run.outputDirectory));
});
test('E2E-N03 invalid fixture/shot rejects before creating downstream package', async () => {
  await assert.rejects(prepareGeneration({ fixture: 'unknown', shot: 'research-hero-01' }));
  await assert.rejects(prepareGeneration({ fixture: 'serum-enriched-v2', shot: 'unknown' }));
});
test('E2E-N04 actual CLI rejects unsupported arguments with exit2 and structured error', async () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/prepare-generation.mjs', '--fixture', 'unknown'], { encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 2); assert.match(result.stdout, /PREP_CLI_FIXTURE_UNSUPPORTED/);
});
test('E2E-N05 directory reader refuses unsafe portable names', async () => {
  const parent = mkdtempSync(resolve(tmpdir(), 'recut-p0e-names-')); mkdirSync(resolve(parent, 'invalid name'));
  assert.throws(() => readPackageDirectory(parent));
});
