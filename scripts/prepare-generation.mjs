import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, lstatSync, realpathSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ENRICHED_FIXTURE_ROOT, runResearchFoundation } from '../ai/evaluation/local-foundation-runner.ts';
import { validateGenerationContext } from '../ai/src/local-foundation/context.ts';
import { runGenerationPreparation } from '../ai/src/generation-preparation/pipeline.ts';
import { portablePath, verifyExperimentPackage } from '../ai/src/generation-preparation/experiment-package.ts';
import { PreparationError } from '../ai/src/generation-preparation/types.ts';
import { runPrepareCli } from '../ai/src/cli/prepare.ts';

const within = (root, path) => { const rel = relative(root, path); return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };

/** Deliberate TOOLING composition root: AI modules never import this filesystem adapter. */
export function createOutputDirectory(output) {
  const temp = realpathSync(tmpdir());
  if (!output) return mkdtempSync(resolve(temp, 'recut-generation-preparation-'));
  const target = resolve(output), parent = realpathSync(dirname(target));
  if (!within(temp, parent) || !portablePath(basename(target)) || /^(?:\.recut-data|recut-evidence)$/i.test(basename(target)))
    throw new PreparationError('PREP_OUTPUT_ROOT_INVALID');
  // Nonrecursive creation refuses existing directories, symlinks and accidental overwrites.
  mkdirSync(target);
  return target;
}

export function readPackageDirectory(root) {
  const packageRoot = realpathSync(root), files = {};
  const visit = (folder, prefix = '') => {
    for (const name of readdirSync(folder)) {
      const key = prefix + name, absolute = resolve(folder, name), info = lstatSync(absolute);
      if (!portablePath(key) || info.isSymbolicLink() || !within(packageRoot, realpathSync(absolute)))
        throw new PreparationError('PREP_PACKAGE_PATH_INVALID');
      if (info.isDirectory()) visit(absolute, key + '/');
      else if (info.isFile() && info.size <= 32 * 1024 * 1024) files[key] = readFileSync(absolute);
      else throw new PreparationError('PREP_PACKAGE_FILE_INVALID');
    }
  };
  visit(packageRoot); return files;
}

export async function prepareGeneration(options = { fixture: 'serum-enriched-v2', shot: 'research-hero-01' }) {
  if (options.fixture !== 'serum-enriched-v2' || options.shot !== 'research-hero-01') throw new PreparationError('PREP_SELECTION_UNSUPPORTED');
  // Existing runner validates exact package-manifest/context/evidence/asset bytes and runs real S01-S03.
  const prior = await runResearchFoundation({ fixtureAnnotations: true });
  const contextBytes = readFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'generation-context.json'));
  const evidenceBytes = readFileSync(resolve(ENRICHED_FIXTURE_ROOT, 'evidence.json'));
  const validated = validateGenerationContext(JSON.parse(contextBytes.toString('utf8')), contextBytes);
  const prepared = await runGenerationPreparation({ validated, foundation: prior.result, contextBytes, evidenceBytes, probeId: options.shot });
  const outputDirectory = createOutputDirectory(options.output);
  for (const [path, bytes] of Object.entries(prepared.files)) {
    if (!portablePath(path)) throw new PreparationError('PREP_PACKAGE_PATH_INVALID');
    const target = resolve(outputDirectory, path);
    if (!within(outputDirectory, target)) throw new PreparationError('PREP_PACKAGE_PATH_INVALID');
    mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, bytes, { flag: 'wx' });
  }
  const verification = await verifyExperimentPackage(readPackageDirectory(outputDirectory));
  if (!verification.valid) throw new PreparationError('PREP_PACKAGE_DISK_VERIFY_FAILED');
  return { outputDirectory, localPackage: verification.readiness, gpuHandoff: verification.gpuHandoff,
    packageId: prepared.manifest.experimentId };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await runPrepareCli(process.argv.slice(2), { prepare: prepareGeneration, print: value => console.log(JSON.stringify(value)) });
