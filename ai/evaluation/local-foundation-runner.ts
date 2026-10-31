import { mkdtempSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from '../src/local-foundation/context';
import { runLocalFoundation } from '../src/local-foundation/pipeline';
import { createPackageAssetResolver } from '../src/local-foundation/package-asset-resolver';
import { LocalFoundationError, type ProductAttribute, type ProductResearchEvidence,
  type VisualObservation } from '../src/local-foundation/types';

export const ENRICHED_FIXTURE_ROOT = fileURLToPath(new URL('./fixtures/generation-context-v1/serum-enriched-v2/', import.meta.url));
export interface ResearchRunOptions { packageRoot?: string; outputParent?: string; fixtureAnnotations?: boolean }

/** Explicit fixture annotations, not a pixel-recognition model or clinical evidence. */
export function annotatedObservations(evidence: ProductResearchEvidence, sourceHash: string, preparedHash: string) {
  const observations = (hash: string): VisualObservation[] => Object.entries(evidence.packagingReference.attributes)
    .map(([attribute, value]) => ({ attribute: attribute as ProductAttribute, value: value ?? null,
      source: { kind: 'fixture-annotation', id: evidence.packagingReference.observationSource, assetSha256: hash } }));
  return { source: observations(sourceHash), prepared: observations(preparedHash) };
}

function checkEntry(value: unknown, path: string, bytes: Buffer) {
  const entry = value as { path?: unknown; sha256?: unknown; bytes?: unknown } | undefined;
  if (!entry || entry.path !== path || entry.sha256 !== sha256(bytes) || entry.bytes !== bytes.length)
    throw new LocalFoundationError('LF_PACKAGE_HASH_MISMATCH');
}

export async function runResearchFoundation(options: ResearchRunOptions = {}) {
  const packageRoot = realpathSync(options.packageRoot ?? ENRICHED_FIXTURE_ROOT);
  const contextBytes = readFileSync(resolve(packageRoot, 'generation-context.json'));
  const evidenceBytes = readFileSync(resolve(packageRoot, 'evidence.json'));
  const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package-manifest.json'), 'utf8'));
  checkEntry(manifest.context, 'generation-context.json', contextBytes);
  checkEntry(manifest.evidence, 'evidence.json', evidenceBytes);
  const context: unknown = JSON.parse(contextBytes.toString('utf8'));
  const evidence = JSON.parse(evidenceBytes.toString('utf8')) as ProductResearchEvidence;
  const resolver = createPackageAssetResolver(packageRoot);
  const result = await runLocalFoundation({ context, contextBytes, resolver, evidence,
    ...(options.fixtureAnnotations ? { observe: ({ prepared }: { prepared: { sourceSha256: string; imageSha256: string } }) =>
      annotatedObservations(evidence, prepared.sourceSha256, prepared.imageSha256) } : {}) });
  for (const asset of result.intake.assets) {
    const entry = manifest.assets?.find((row: { id?: string }) => row.id === asset.id);
    if (!entry || entry.path !== asset.sourceReference || entry.sha256 !== asset.sha256 || entry.bytes !== asset.byteLength)
      throw new LocalFoundationError('LF_PACKAGE_ASSET_MISMATCH');
  }
  // Outputs are confined to a new child of OS-managed temporary storage.
  const temp = realpathSync(tmpdir());
  const parent = realpathSync(options.outputParent ?? temp), rel = relative(temp, parent);
  if (rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) throw new LocalFoundationError('LF_OUTPUT_ROOT_INVALID');
  const outputDirectory = mkdtempSync(resolve(parent, 'recut-local-foundation-'));
  if (dirname(outputDirectory) !== parent) throw new LocalFoundationError('LF_OUTPUT_ROOT_INVALID');
  mkdirSync(resolve(outputDirectory, 'artifacts'));
  const artifacts: Record<string, { path: string; bytes: number; sha256: string }> = {};
  const put = (name: string, value: Uint8Array | object) => {
    const bytes = value instanceof Uint8Array ? Buffer.from(value) : Buffer.from(JSON.stringify(value));
    const path = 'artifacts/' + name;
    writeFileSync(resolve(outputDirectory, path), bytes, { flag: 'wx' });
    artifacts[name] = { path, bytes: bytes.length, sha256: sha256(bytes) };
  };
  put('prepared-reference.png', result.prepared.referencePng);
  put('product-mask.png', result.prepared.maskPng);
  const { assets, ...intakeHeader } = result.intake;
  put('asset-intake.json', { ...intakeHeader,
    assets: assets.map(({ id, role, sourceReference, sha256, byteLength, mediaType, metadata, alpha }) =>
      ({ id, role, sourceReference, sha256, byteLength, mediaType, metadata, alpha })) });
  put('transform.json', { ...result.prepared.transform, alpha: result.prepared.alpha, tool: result.prepared.tool,
    diagnostics: result.prepared.diagnostics, sourceSha256: result.prepared.sourceSha256,
    imageSha256: result.prepared.imageSha256, maskSha256: result.prepared.maskSha256 });
  put('product-grounding.json', result.grounding);
  const report = { format: 'recut-local-foundation-research-v1', context: result.context,
    technicalStatus: result.technicalStatus, creativeReadiness: result.creativeReadiness,
    localE2EResult: result.creativeReadiness === 'READY' ? 'PASS' : result.creativeReadiness === 'NEEDS_REVIEW' ? 'CONDITIONAL' : 'FAIL',
    productionExportReady: false, observationMethod: options.fixtureAnnotations ? 'fixture-annotation' : 'none',
    artifacts };
  writeFileSync(resolve(outputDirectory, 'local-foundation-report.json'), JSON.stringify(report), { flag: 'wx' });
  return { outputDirectory, report, result };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const run = await runResearchFoundation({ fixtureAnnotations: true });
  console.log(JSON.stringify({ outputDirectory: run.outputDirectory, ...run.report }));
}
