import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ControlScriptInput } from '../capabilities/control-script-generation';
import { DeterministicControlScriptProvider, generateControlScript } from '../capabilities/control-script-generation';
import { extractProductFacts } from '../capabilities/product-intelligence';
import { generateCreativeAngles } from '../capabilities/creative-angle-generation';
import { inspectGenerationContext } from '../../contracts/generation-context';
import { decodeFixturePng, GOLDEN_FIXTURE_ROOT, FROZEN_GENERATION_DIGEST } from './generation-context-package';

export const FIXTURE_TIME = '2026-10-26T00:00:00.000Z';
const sha256 = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');

export const GOLDEN_PRODUCT_INPUT: Parameters<typeof extractProductFacts>[0] = {
  taskId: 'golden-serum-profile-job-v1', input: {
    name: 'IMAGE MD restoring power-C serum', brand: 'IMAGE MD', category: 'Skincare' as const, productType: 'Serum',
    description: 'Ảnh serum do người dùng cung cấp cho nghiên cứu offline: chai màu hổ phách, nắp ống nhỏ giọt đen, nhãn xanh tím ghi IMAGE MD và restoring power-C serum. Tên trên nhãn không xác minh thành phần hoặc hiệu quả.',
    benefits: [], ingredients: [], claims: [],
    targetAudience: 'Người trưởng thành tìm hiểu sản phẩm chăm sóc da',
  } };

/** Fixture authoring only. No business confirmation, provider factory or source rewriting. */
export async function buildGoldenContext(heroSha256: string) {
  const projectId = 'golden-serum-project-v1', productId = 'golden-serum-product-v1';
  const productInput = structuredClone(GOLDEN_PRODUCT_INPUT);
  const product = await extractProductFacts(productInput);
  // Legitimate fixture clock normalization; facts and actual accepted-input digest are unchanged.
  const profile: ControlScriptInput['profile'] = { id: 'golden-serum-profile-v1', projectId, productId,
    version: 1, facts: product.facts, provenance: { ...product.provenance, createdAt: FIXTURE_TIME },
    status: 'approved', confirmedAt: FIXTURE_TIME };
  const setup: ControlScriptInput['setup'] = { id: 'golden-serum-setup-v1', projectId, version: 1,
    status: 'approved', confirmedAt: FIXTURE_TIME, createdAt: FIXTURE_TIME, platform: 'TikTok',
    objective: 'Nhận biết', durationSeconds: 15, aspectRatio: '9:16', language: 'vi', tone: 'Tự nhiên',
    cta: 'Tìm hiểu sản phẩm', creativeConstraints: ['Giữ nguyên chai hổ phách, nắp đen và nhãn IMAGE MD xanh tím'],
    claimSafetyConstraints: ['Không dựng kết quả sử dụng'] };
  const angleInput = { taskId: 'golden-serum-angle-job-v1', projectId,
    profile: { id: profile.id, version: profile.version, facts: profile.facts }, setup };
  const angles = await generateCreativeAngles(angleInput);
  const position = angles.candidates.findIndex(candidate => candidate.angleType === 'demo');
  if (position < 0) throw new Error('Canonical deterministic demo angle unavailable.');
  const angle: ControlScriptInput['angle'] = { id: 'golden-serum-angle-v1', projectId,
    profileId: profile.id, setupId: setup.id, generationId: angleInput.taskId, batch: 1, position: position + 1,
    status: 'selected', confirmedAt: FIXTURE_TIME, candidate: angles.candidates[position],
    provenance: { ...angles.provenance, createdAt: FIXTURE_TIME } };
  const input: ControlScriptInput = { schemaVersion: 'control-script-v1', taskId: 'golden-serum-script-job-v1',
    projectId, profile, setup, angle };
  const generated = await generateControlScript(input, new DeterministicControlScriptProvider(() => new Date(FIXTURE_TIME)));
  const contextDigest = sha256(JSON.stringify(['control-script-v1', projectId, profile.id, profile.version,
    setup.id, setup.version, angle.id, angle.batch, angle.generationId]));
  const context = { schemaVersion: 'generation-context-v1' as const,
    source: { kind: 'research-fixture' as const, approvalBasis: 'fixture-simulation' as const,
      fixtureId: 'serum-minimal', fixtureVersion: 1 }, pinnedAt: FIXTURE_TIME, projectId, productId, profile, setup,
    selectedAngle: angle, approvedScript: { id: 'golden-serum-script-v1', projectId, version: 1, revision: 1,
      status: 'approved' as const, context: { profileId: profile.id, profileVersion: profile.version,
        setupId: setup.id, setupVersion: setup.version, angleId: angle.id, angleBatch: angle.batch,
        angleGenerationId: angle.generationId, contextDigest }, content: generated.content,
      jobId: input.taskId, provenance: generated.provenance, userEdited: false,
      createdAt: FIXTURE_TIME, updatedAt: FIXTURE_TIME, confirmedAt: FIXTURE_TIME },
    assets: [{ id: 'golden-serum-hero-v1', role: 'hero' as const, required: true, mediaType: 'image/png',
      reference: { kind: 'package-relative' as const, path: 'assets/product-hero.png' }, sha256: heroSha256,
      attribution: { source: 'User-supplied IMAGE MD product photo; explicitly selected unchanged by the user on 2026-10-27; external source URL not provided.',
        rightsStatement: 'User authorized this supplied image for the offline research fixture. External ownership, licence, model training and production export permissions are not independently verified.' } }] };
  if (!inspectGenerationContext(context).contractReady) throw new Error('Generated fixture fails frozen contract readiness.');
  return context;
}

export async function writeGoldenPackage() {
  const hero = readFileSync(resolve(GOLDEN_FIXTURE_ROOT, 'assets/product-hero.png'));
  const decoded = decodeFixturePng(hero);
  const context = await buildGoldenContext(sha256(hero));
  // No actual CR/LF bytes: Git autocrlf cannot change these exact hashed JSON files on checkout.
  const contextBytes = Buffer.from(JSON.stringify(context), 'utf8');
  const manifest = { format: 'recut-golden-fixture-v1', fixtureId: 'serum-minimal', fixtureVersion: 1,
    researchOnly: true, approvalBasis: 'fixture-simulation', schemaVersion: 'generation-context-v1',
    schemaReference: 'contracts/schemas/generation-context-v1.json', schemaSemanticSha256: FROZEN_GENERATION_DIGEST,
    encoding: 'UTF-8 compact JSON without BOM or terminating newline; embedded newlines are JSON escapes',
    context: { path: 'generation-context.json', mediaType: 'application/json', bytes: contextBytes.length,
      sha256: sha256(contextBytes) },
    assets: [{ id: context.assets[0].id, role: 'hero', path: context.assets[0].reference.path,
      mediaType: 'image/png', bytes: hero.length, width: decoded.width, height: decoded.height, sha256: sha256(hero) }],
    provenance: { sourceKind: 'user-supplied-product-photo', assetSynthetic: false,
      userAuthorizedOn: '2026-10-27', externalRightsVerified: false, fixtureTimestamp: FIXTURE_TIME,
      acquisitionMethod: 'User placed the real serum photo at assets/product-hero.png and explicitly requested retaining its exact bytes; no download, rendering or transformation performed for this package.',
      contextBuilder: 'ai/evaluation/build-golden-serum-fixture.ts',
      permissionBasis: 'Explicit user instruction on 2026-10-27 to use this supplied serum photo for P0-C offline research; independent external licence/ownership evidence was not supplied.',
      limitations: ['Real product photo supplied by the user; no independent image authenticity or external rights verification.',
        'Profile/Angle/Script approvals are simulated; no clinical, ingredient, marketing-compliance or production authorization is established.',
        'Checked-in user image bytes are pinned and must not be rerendered, resized or replaced during verification.',
        'Fixture integrity metadata only, not an S07 experiment or production intake manifest.'] },
    annotations: { origin: 'manual-visual-inspection', bottle: 'Amber cylindrical glass serum bottle',
      colors: ['amber glass', 'black dropper cap', 'blue-purple label'], cap: 'Black dropper and black collar',
      labelText: ['IMAGE MD', 'restoring power-C serum', '1 fl oz / 30 mL'],
      background: 'PNG alpha transparency; some pale edge/background residue remains around the cutout',
      observationsAreScientificEvidence: false } };
  writeFileSync(resolve(GOLDEN_FIXTURE_ROOT, 'generation-context.json'), contextBytes);
  writeFileSync(resolve(GOLDEN_FIXTURE_ROOT, 'package-manifest.json'), JSON.stringify(manifest));
  console.log(JSON.stringify({ contextSha256: manifest.context.sha256, heroSha256: manifest.assets[0].sha256,
    width: decoded.width, height: decoded.height, bytes: hero.length }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await writeGoldenPackage();
