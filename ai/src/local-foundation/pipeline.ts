import { validateGenerationContext } from './context';
import { intakeAssets } from './asset-intake';
import { prepareProductImage } from './image-preprocessing';
import { groundProduct } from './product-grounding';
import { LocalFoundationError, type AssetResolver, type AssetLimits, type AssetIntakeResult,
  type ImagePreparationOptions, type PreparedProductImage, type ProductResearchEvidence,
  type ProductGroundingInput, type ValidatedGenerationContext, type LocalFoundationResult } from './types';

export interface LocalFoundationInput {
  context: unknown; contextBytes?: Uint8Array; resolver: AssetResolver;
  evidence?: ProductResearchEvidence; limits?: Partial<AssetLimits>; preparation?: Partial<ImagePreparationOptions>;
  observe?: (input: { validated: ValidatedGenerationContext; intake: AssetIntakeResult; prepared: PreparedProductImage })
    => ProductGroundingInput['observations'] | Promise<ProductGroundingInput['observations']>;
}

/** Stateless composition. Caller supplies I/O and observation ports; no business approval. */
export async function runLocalFoundation(input: LocalFoundationInput): Promise<LocalFoundationResult> {
  const validated = validateGenerationContext(input.context, input.contextBytes);
  const intake = await intakeAssets(validated, input.resolver, input.limits);
  const hero = intake.assets.find(asset => asset.role === 'hero');
  if (!hero) throw new LocalFoundationError('LF_HERO_MISSING');
  const prepared = await prepareProductImage(hero, input.preparation);
  const observations = input.observe ? await input.observe({ validated, intake, prepared }) : { source: [], prepared: [] };
  const grounding = groundProduct({ validated, intake, prepared, evidence: input.evidence, observations });
  return { context: validated.identity, intake, prepared, grounding,
    technicalStatus: 'PASS', creativeReadiness: grounding.readiness, productionExportReady: false };
}
