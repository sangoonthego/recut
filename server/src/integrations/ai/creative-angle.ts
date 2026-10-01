import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { components } from '../../../../contracts/generated/internal-ai';
import { generateCreativeAngles, angleBenefit, riskyAngleClaim } from '../../../../ai/capabilities/creative-angle-generation';
import { validateContract } from '../../../../contracts/runtime';
import { AppError } from '../../shared/errors';
import type { ProductIntelligenceProvider } from './product-intelligence';

export type AngleInput = components['schemas']['CreativeAngleGenerationInput'];
export type AngleOutput = components['schemas']['CreativeAngleGenerationResult'];

export interface CreativeAngleProvider {
  readonly descriptor: ProductIntelligenceProvider['descriptor'];
  generate(input: AngleInput): Promise<unknown>;
}

export class FakeCreativeAngleProvider implements CreativeAngleProvider {
  readonly descriptor = {
    provider: 'deterministic-local', model: 'rules', modelVersion: '1', promptVersion: 'none',
    configurationVersion: 'creative-angle-v1', simulated: true,
  } as const;
  constructor(private readonly behavior: 'valid' | 'provider-error' | 'invalid-output' = 'valid') {}
  async generate(input: AngleInput): Promise<unknown> {
    if (this.behavior === 'provider-error') throw new Error('Simulated Creative Angle provider interruption.');
    if (this.behavior === 'invalid-output') return { taskId: input.taskId, candidates: [] };
    return generateCreativeAngles(input);
  }
}

export async function executeValidatedCreativeAngles(provider: CreativeAngleProvider, input: AngleInput): Promise<AngleOutput> {
  validateContract('CreativeAngleGenerationInput', input);
  const output = await provider.generate(input);
  validateContract('CreativeAngleGenerationResult', output);
  const result = output as AngleOutput;
  const fail = () => { throw new AppError(422, 'AI_ANGLE_GROUNDING_INVALID', 'Creative Angle output was rejected.'); };
  if (result.taskId !== input.taskId || input.setup.projectId !== input.projectId || input.setup.status !== 'approved') fail();
  const expectedDigest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const p = result.provenance;
  const d = provider.descriptor;
  if (p.provider !== d.provider || p.simulated !== d.simulated || p.modelVersion !== d.modelVersion
    || p.promptVersion !== d.promptVersion || p.configurationVersion !== d.configurationVersion || p.inputDigest !== expectedDigest) fail();
  if (new Set(result.candidates.map(c => c.angleType)).size !== 3
    || new Set(result.candidates.map(c => c.hookDirection)).size !== 3) fail();
  const benefit = angleBenefit(input);
  // This MVP supports controlled offline reasoning, not unconstrained LLM prose.
  // Exact policy templates close the semantic gap a clinical-keyword filter cannot prove.
  const policy = await generateCreativeAngles(input);
  const allowedPromise = benefit ? `Hướng tìm hiểu: ${benefit}`
    : 'Tìm hiểu sản phẩm trước khi quyết định; chưa đủ bằng chứng để hứa hẹn hiệu quả.';
  for (const c of result.candidates) {
    const groundedTemplate = policy.candidates.find(candidate => candidate.angleType === c.angleType);
    if (!groundedTemplate || !isDeepStrictEqual(c, groundedTemplate)) fail();
    if (c.corePromise !== allowedPromise || c.productRole !== `Sản phẩm được giới thiệu: ${input.profile.facts.name}`) fail();
    if (riskyAngleClaim.test([c.targetProblem, c.corePromise, c.hookDirection, c.proofDirection, c.emotionalDriver, c.whyFits, c.title].join(' '))) fail();
    if (c.reasonToBelieve !== 'Dựa trên hồ sơ đã xác nhận do người dùng cung cấp, không phải bằng chứng lâm sàng độc lập.') fail();
    if (!c.grounding.some(g => g.source === 'product-profile') || !c.grounding.some(g => g.source === 'creative-setup')) fail();
    for (const g of c.grounding) {
      const context = g.source === 'product-profile' ? input.profile.facts : input.setup;
      const value = context[g.field as keyof typeof context] as unknown;
      if (Array.isArray(value) ? !value.includes(g.value) : value !== g.value) fail();
    }
    if (c.angleType === 'ingredient' && !c.grounding.some(g => g.field === 'ingredients' && g.source === 'product-profile')) fail();
    if (c.angleType === 'benefit' && !benefit) fail();
  }
  return result;
}
