import sharp from 'sharp';
import contextJson from './fixtures/generation-context-v1/serum-enriched-v2/generation-context.json';
import evidenceJson from './fixtures/generation-context-v1/serum-enriched-v2/evidence.json';
import { sha256, validateGenerationContext } from '../src/local-foundation/context';
import { runLocalFoundation } from '../src/local-foundation/pipeline';
import type { GenerationContextView, ProductAttribute, ProductResearchEvidence, VisualObservation } from '../src/local-foundation/types';
import type { ShotPlanningInput } from '../src/generation-preparation/types';

/** Small in-memory upstream fixture for unit tests. Actual-photo E2E uses the existing runner. */
export async function preparationScenario(): Promise<ShotPlanningInput> {
  const bytes = await sharp({ create: { width: 64, height: 96, channels: 4, background: '#00000000' } })
    .composite([{ input: await sharp({ create: { width: 24, height: 72, channels: 4, background: '#a06020' } }).png().toBuffer(), left: 20, top: 12 }])
    .png().toBuffer();
  const context = structuredClone(contextJson) as GenerationContextView;
  context.assets[0].sha256 = sha256(bytes);
  const validated = validateGenerationContext(context);
  const evidence = structuredClone(evidenceJson) as ProductResearchEvidence;
  evidence.contextSha256 = validated.identity.contextSha256;
  evidence.heroSha256 = evidence.packagingReference.assetSha256 = sha256(bytes);
  const observe = (hash: string): VisualObservation[] => Object.entries(evidence.packagingReference.attributes)
    .map(([attribute, value]) => ({ attribute: attribute as ProductAttribute, value: value ?? null,
      source: { kind: 'fixture-annotation', id: evidence.packagingReference.observationSource, assetSha256: hash } }));
  const foundation = await runLocalFoundation({ context, evidence,
    resolver: { resolve: async asset => ({ bytes, sourceReference: asset.reference.kind === 'package-relative' ? asset.reference.path : 'injected.png' }) },
    observe: ({ prepared }) => ({ source: observe(sha256(bytes)), prepared: observe(prepared.imageSha256) }) });
  return { validated, foundation };
}
