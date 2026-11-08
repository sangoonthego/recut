import { linkSync, mkdtempSync, realpathSync, rmdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { verifyExperimentPackage } from '../ai/src/generation-preparation/experiment-package.ts';
import { absent, assertSafeAncestors, cleanupOwned, createZip, digest, ensureSafeDirectory, extractZip,
  ownedFile, readSafeFile, readSafeTree, safeRelativePath, within } from './kaggle-archive.mjs';
import { t4Readme, t4Setup } from './kaggle-t4-docs.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EXPORT = resolve(REPO, 'ai/export/kaggle-bundles');
export const EXPERIMENT = 'research-578738d1d459c81771f08795';
export const PREFIX = 'recut-p0f-t4-bundle/';
const PHOTO = '7c7f2caf8e463e92664d6b104e680f1b0c38122b73cebf94799ba42d8dd65abc';
const OLD_SHA = '153df6c2b28fba1defda73bf29494cc61c73514d46b6233996ba4f1f83d94734';
const REQUIRED = ['runtime/run_inference.py', 'runtime/model_resolver.py', 'runtime/verify_bundle.py',
  'runtime/bootstrap.py', 'runtime/preflight.py', 'runtime/workflow.py', 'runtime/runtime-config.json',
  'runtime/requirements.txt', 'runtime/requirements.lock', 'workflow/wan22-ti2v-api.json', 'workflow/node-contracts.json',
  'kaggle/recut_p0f_t4_inference.ipynb', 'README.md', 'kaggle/KAGGLE_SETUP.md'];
const fail = code => { throw new Error(code); };
const encode = value => Buffer.from(JSON.stringify(value));

export function validateT4Graph(graph, definitions) {
  const nodes = Object.keys(graph);
  if (nodes.length !== 12 || !graph['55'] || graph['55'].class_type !== 'Wan22ImageToVideoLatent'
    || JSON.stringify(graph['55'].inputs.start_image) !== '["56",0]' || graph['56'].class_type !== 'LoadImage'
    || graph['37'].class_type !== 'UnetLoaderGGUF' || graph['38'].inputs.device !== 'cpu'
    || graph['55'].inputs.batch_size !== 1 || graph['58'].class_type !== 'SaveVideo') fail('T4_I2V_GRAPH_INVALID');
  for (const node of Object.values(graph)) {
    const definition = definitions[node.class_type]; if (!definition) fail('T4_NODE_UNAVAILABLE');
    const required = definition.input.required, optional = definition.input.optional ?? {};
    if (Object.keys(required).some(key => !Object.hasOwn(node.inputs, key))
      || Object.keys(node.inputs).some(key => !Object.hasOwn(required, key) && !Object.hasOwn(optional, key))) fail('T4_NODE_INPUT_INVALID');
    for (const [key, value] of Object.entries(node.inputs)) {
      const type = (required[key] ?? optional[key])[0];
      if (Array.isArray(value)) {
        if (value.length !== 2 || !Number.isInteger(value[1]) || definitions[graph[value[0]]?.class_type]?.output[value[1]] !== type) fail('T4_GRAPH_LINK_INVALID');
      } else if (Array.isArray(type) && !type.includes(value)) fail('T4_NODE_ENUM_INVALID');
      else if (type === 'INT' && !Number.isInteger(value)) fail('T4_NODE_NUMBER_INVALID');
      else if (type === 'FLOAT' && !Number.isFinite(value)) fail('T4_NODE_NUMBER_INVALID');
    }
  }
  const visited = new Set(), active = new Set();
  const visit = id => {
    if (active.has(id)) fail('T4_GRAPH_CYCLE'); if (visited.has(id)) return;
    active.add(id); for (const value of Object.values(graph[id].inputs)) if (Array.isArray(value)) visit(value[0]);
    active.delete(id); visited.add(id);
  };
  visit('58'); if (visited.size !== nodes.length) fail('T4_GRAPH_DISCONNECTED');
}

export async function verifyT4Files(files) {
  const manifest = JSON.parse(files['bundle-manifest.json']);
  if (manifest.format !== 'recut-kaggle-bundle-v1' || manifest.runtimeProfile !== 'wan22-gguf-t4-v1' || manifest.bundleRevision !== 't4-v1-r2'
    || manifest.experimentId !== EXPERIMENT || REQUIRED.some(key => !files[key])) fail('T4_BUNDLE_INVALID');
  const actual = Object.keys(files).filter(key => key !== 'bundle-manifest.json').sort();
  if (JSON.stringify(actual) !== JSON.stringify(Object.keys(manifest.files).sort())) fail('T4_INVENTORY_INVALID');
  if (JSON.stringify(actual.filter(key => !key.startsWith('experiment/'))) !== JSON.stringify([...REQUIRED].sort())) fail('T4_RUNTIME_FILE_SET_INVALID');
  for (const key of actual) {
    if (!safeRelativePath(key) || digest(files[key]) !== manifest.files[key].sha256 || files[key].length !== manifest.files[key].bytes) fail('T4_HASH_INVALID');
    const text = files[key].toString('utf8');
    if (!key.startsWith('experiment/') && (/[A-Za-z]:[\\/](?:Users|saves)[\\/]|\/Users\/[^/]+\/|\/home\/[^/]+\//.test(text)
      || /\b(?:sk-[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{20,})\b|(?:api_key|access_token)\s*[:=]\s*["'][A-Za-z0-9_-]{16,}["']/i.test(text))) fail('T4_SECRET_OR_PATH_LEAK');
  }
  if (manifest.runtimeConfigHash !== digest(files['runtime/runtime-config.json']) || manifest.readiness.localIntegrity !== 'VERIFIED'
    || manifest.readiness.gpuRuntimeValidated !== false || manifest.readiness.videoGenerated !== false
    || manifest.rights.productId !== 'golden-serum-product-v1' || manifest.rights.sourceImageSha256 !== PHOTO
    || manifest.rights.researchScenarioUseConfirmed !== true
    || manifest.rights.scope !== 'user-confirmed IMAGE MD research scenario only; no general redistribution licence') fail('T4_METADATA_INVALID');
  const experiment = Object.fromEntries(actual.filter(key => key.startsWith('experiment/')).map(key => [key.slice(11), files[key]]));
  const experimentManifest = JSON.parse(experiment['package-manifest.json']);
  if (experimentManifest.experimentId !== EXPERIMENT || digest(experiment['assets/product-source.png']) !== PHOTO
    || !(await verifyExperimentPackage(experiment)).valid) fail('T4_EXPERIMENT_INVALID');
  const config = JSON.parse(files['runtime/runtime-config.json']), graph = JSON.parse(files['workflow/wan22-ti2v-api.json']);
  if (config.profile !== manifest.runtimeProfile || config.models.diffusion.path !== 'Wan2.2-TI2V-5B-Q4_K_M.gguf'
    || config.models.diffusion.revision !== '57437632ddd08bdcbd1508c866aa22e126ed51d2'
    || config.environment.python !== '3.12.11' || config.environment.packages.torch !== '2.8.0+cu126') fail('T4_CONFIG_INVALID');
  if (config.environment.requirementsLockSha256 !== digest(files['runtime/requirements.lock'])) fail('T4_ENVIRONMENT_LOCK_INVALID');
  const selected = JSON.parse(experiment['planning/prompt-manifest.json']).prompts.find(prompt => prompt.probeId === 'research-hero-01');
  if (graph['6'].inputs.text !== selected.positiveText || graph['7'].inputs.text !== [...new Set([...selected.blocks.constraints, ...selected.negativeConstraints])].join('\n')) fail('T4_PROMPT_BINDING_INVALID');
  validateT4Graph(graph, JSON.parse(files['workflow/node-contracts.json']).nodes);
  const notebook = JSON.parse(files['kaggle/recut_p0f_t4_inference.ipynb']);
  if (notebook.nbformat !== 4 || !Array.isArray(notebook.cells)) fail('T4_NOTEBOOK_INVALID');
  return manifest;
}

export async function packT4(options = {}) {
  if (options.experimentId && options.experimentId !== EXPERIMENT) fail('T4_EXPERIMENT_ID_INVALID');
  const exportRoot = resolve(options.exportRoot ?? EXPORT), temp = realpathSync(tmpdir());
  if (exportRoot !== EXPORT && (exportRoot === temp || !within(temp, exportRoot))) fail('T4_EXPORT_ROOT_INVALID');
  ensureSafeDirectory(exportRoot);
  const owned = [], lock = resolve(exportRoot, '.t4-pack.lock');
  try {
    ownedFile(lock, Buffer.alloc(0), owned);
    const old = resolve(EXPORT, 'recut-p0f-' + EXPERIMENT + '.zip');
    if (digest(readSafeFile(old)) !== OLD_SHA) fail('T4_OLD_ZIP_DRIFT');
    const experimentRoot = resolve(REPO, 'ai/export/experiments', EXPERIMENT);
    const experiment = readSafeTree(experimentRoot);
    if (!(await verifyExperimentPackage(experiment)).valid) fail('T4_EXPERIMENT_INVALID');
    const payload = readSafeTree(options.runtimeRoot ?? resolve(REPO, 'ai/kaggle-t4-runtime'));
    const expectedPayload = REQUIRED.filter(key => key !== 'README.md' && key !== 'kaggle/KAGGLE_SETUP.md').sort();
    if (JSON.stringify(Object.keys(payload).sort()) !== JSON.stringify(expectedPayload)) fail('T4_PAYLOAD_FILE_SET_INVALID');
    const files = Object.fromEntries(Object.entries(experiment).map(([key, bytes]) => ['experiment/' + key, bytes]));
    for (const [key, bytes] of Object.entries(payload)) { if (key.startsWith('experiment/') || key === 'bundle-manifest.json') fail('T4_PAYLOAD_INVALID'); files[key] = bytes; }
    files['README.md'] = Buffer.from(t4Readme); files['kaggle/KAGGLE_SETUP.md'] = Buffer.from(t4Setup);
    const inventory = Object.fromEntries(Object.keys(files).sort().map(key => [key, { bytes: files[key].length, sha256: digest(files[key]) }]));
    files['bundle-manifest.json'] = encode({ format: 'recut-kaggle-bundle-v1', runtimeProfile: 'wan22-gguf-t4-v1', bundleRevision: 't4-v1-r2', experimentId: EXPERIMENT,
      files: inventory, runtimeConfigHash: digest(files['runtime/runtime-config.json']),
      rights: { productId: 'golden-serum-product-v1', sourceImageSha256: PHOTO, researchScenarioUseConfirmed: true,
        scope: 'user-confirmed IMAGE MD research scenario only; no general redistribution licence' },
      readiness: { localIntegrity: 'VERIFIED', gpuRuntimeValidated: false, videoGenerated: false }, tools: { archive: 'recut-store-zip-v1' } });
    await verifyT4Files(files);
    const zip = createZip(Object.fromEntries(Object.entries(files).map(([key, bytes]) => [PREFIX + key, bytes])));
    const parent = mkdtempSync(resolve(temp, 'recut-t4-verify-'));
    let extracted;
    try {
      extracted = extractZip(zip, resolve(parent, 'extracted'));
      const tree = readSafeTree(resolve(parent, 'extracted'));
      if (Object.keys(tree).some(key => !key.startsWith(PREFIX))) fail('T4_ZIP_ROOT_INVALID');
      const unpacked = Object.fromEntries(Object.entries(tree).map(([key, bytes]) => [key.slice(PREFIX.length), bytes]));
      await verifyT4Files(unpacked);
      if (Object.keys(files).some(key => !files[key].equals(unpacked[key]))) fail('T4_EXTRACTION_INVALID');
    } finally { if (extracted) extracted.cleanup(); rmdirSync(parent); }
    const zipPath = resolve(exportRoot, 'recut-p0f-t4-v1-r2-' + EXPERIMENT + '.zip');
    if (!absent(zipPath)) { if (!readSafeFile(zipPath).equals(zip)) fail('T4_ZIP_COLLISION'); }
    else {
      const stage = resolve(exportRoot, '.t4-' + randomUUID() + '.stage'); ownedFile(stage, zip, owned);
      assertSafeAncestors(exportRoot);
      try { linkSync(stage, zipPath); } catch (error) { if (error.code !== 'EEXIST' || !readSafeFile(zipPath).equals(zip)) throw error; }
    }
    if (!readSafeFile(zipPath).equals(zip) || digest(readSafeFile(old)) !== OLD_SHA) fail('T4_PUBLICATION_INVALID');
    return { zipPath, zipBytes: zip.length, zipSha256: digest(zip), fileCount: Object.keys(files).length,
      experimentId: EXPERIMENT, originalExperimentFiles: Object.keys(experiment).length, oldZipPreserved: true,
      gpuLoadingTested: false, gpuInferenceTested: false, videoGenerated: false };
  } finally { cleanupOwned(owned); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 0 && (args.length !== 2 || args[0] !== '--experiment')) fail('T4_CLI_ARGUMENT_INVALID');
    console.log(JSON.stringify(await packT4({ experimentId: args.length ? args[1] : EXPERIMENT })));
  } catch (error) { console.log(JSON.stringify({ error: error.message })); process.exitCode = 1; }
}
