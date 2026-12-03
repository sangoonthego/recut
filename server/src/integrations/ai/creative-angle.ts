import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { components } from '../../../../contracts/generated/internal-ai';
import { generateCreativeAngles, angleBenefit, riskyAngleClaim, eligibleAngleTypes,
  qwenAngleTemplate } from '../../../../ai/capabilities/creative-angle-generation';
import { QwenCreativeAngleProvider } from '../../../../ai/providers/creative-angle-qwen';
import { withAvailability } from '../../../../ai/providers/qwen-chat';
import { CreativeAngleError, evaluateCreativeAngleQuality, usesAuthoredAngleReasons, type CreativeAngleDiagnostic } from '../../../../ai/capabilities/creative-angle-real';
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

export function creativeAngleProviderFactory(env: NodeJS.ProcessEnv = process.env): CreativeAngleProvider {
  const selected = env.RECUT_ANGLE_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return new FakeCreativeAngleProvider();
  if (selected === 'groq') {
    const apiKey = env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error('GROQ_API_KEY is required when RECUT_ANGLE_PROVIDER=groq.');
    return new QwenCreativeAngleProvider({ apiKey, transport: 'groq' });
  }
  if (selected !== 'qwen') throw new Error(`Unsupported RECUT_ANGLE_PROVIDER: ${selected}`);
  const apiKey = env.XKIRO_API_KEY?.trim();
  if (!apiKey) throw new Error('XKIRO_API_KEY is required when RECUT_ANGLE_PROVIDER=qwen.');
  return new QwenCreativeAngleProvider({ apiKey });
}

export async function executeValidatedCreativeAngles(provider: CreativeAngleProvider, input: AngleInput): Promise<AngleOutput> {
  validateContract('CreativeAngleGenerationInput', input);
  let output: unknown;
  try { output = await provider.generate(input); }
  catch (error) {
    if (error instanceof CreativeAngleError && !error.transient) {
      const code = error.kind === 'provider-configuration' ? 'AI_PROVIDER_CONFIGURATION' : 'AI_ANGLE_GROUNDING_INVALID';
      const appError = withAvailability(new AppError(422, code, 'Creative Angle output was rejected.'), error);
      if (error.diagnostic) Object.assign(appError, { angleDiagnostic: error.diagnostic });
      throw appError;
    }
    throw error;
  }
  validateContract('CreativeAngleGenerationResult', output);
  const result = output as AngleOutput;
  const fail = (diagnostic?: CreativeAngleDiagnostic): never => {
    const appError = new AppError(422, 'AI_ANGLE_GROUNDING_INVALID', 'Creative Angle output was rejected.');
    if (diagnostic) Object.assign(appError, { angleDiagnostic: diagnostic });
    throw appError;
  };
  if (result.taskId !== input.taskId || input.setup.projectId !== input.projectId || input.setup.status !== 'approved') fail();
  const expectedDigest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const p = result.provenance;
  const d = provider.descriptor;
  if (p.provider !== d.provider || p.simulated !== d.simulated || p.modelVersion !== d.modelVersion
    || p.promptVersion !== d.promptVersion || p.configurationVersion !== d.configurationVersion || p.inputDigest !== expectedDigest) fail();
  if (new Set(result.candidates.map(c => c.angleType)).size !== 3
    || new Set(result.candidates.map(c => c.hookDirection)).size !== 3) fail();
  const benefit = angleBenefit(input);
  // Model selection may choose eligible templates, but never supply candidate prose.
  // Exact policy templates close the semantic gap a clinical-keyword filter cannot prove.
  const policy = await generateCreativeAngles(input);
  const qwenSelection = d.provider === 'xkiro-qwen' || d.provider === 'groq';
  const eligible = qwenSelection ? eligibleAngleTypes(input) : [];
  const english = qwenSelection && /^en(?:[-_]|$)/i.test(input.setup.language);
  const authoredReasons = usesAuthoredAngleReasons(d);
  if (authoredReasons) {
    const qualityIssues = evaluateCreativeAngleQuality(input, result);
    if (qualityIssues.length) fail({ category: 'quality-invalid', issues: qualityIssues.slice(0, 12) });
  }
  const allowedPromise = english
    ? benefit ? `Explore the stated benefit: ${benefit}` : 'Explore the product before deciding; there is not enough evidence for an efficacy promise.'
    : benefit ? `Hướng tìm hiểu: ${benefit}` : 'Tìm hiểu sản phẩm trước khi quyết định; chưa đủ bằng chứng để hứa hẹn hiệu quả.';
  for (const c of result.candidates) {
    if (qwenSelection && !eligible.includes(c.angleType)) fail({ category: 'ineligible-angle-type' });
    const groundedTemplate = qwenSelection ? qwenAngleTemplate(input, c.angleType)
      : policy.candidates.find(candidate => candidate.angleType === c.angleType);
    const expected = authoredReasons && groundedTemplate
      ? { ...groundedTemplate, title: c.title, targetProblem: c.targetProblem, hookDirection: c.hookDirection,
        proofDirection: c.proofDirection, emotionalDriver: c.emotionalDriver, whyFits: c.whyFits }
      : groundedTemplate;
    if (!expected || !isDeepStrictEqual(c, expected)) fail({ category: 'template-safety-mismatch' });
    const expectedProductRole = english ? `Product introduced: ${input.profile.facts.name}`
      : `Sản phẩm được giới thiệu: ${input.profile.facts.name}`;
    if (c.corePromise !== allowedPromise || c.productRole !== expectedProductRole) fail({ category: 'promise-or-role-mismatch' });
    if (riskyAngleClaim.test([c.targetProblem, c.corePromise, c.hookDirection, c.proofDirection, c.emotionalDriver, c.whyFits, c.title].join(' '))) {
      fail({ category: 'risky-claim-detected' });
    }
    const expectedReason = qwenSelection
      ? english
        ? 'Based on the confirmed user-supplied profile; no independent observed result is available.'
        : 'Dựa trên hồ sơ đã xác nhận do người dùng cung cấp; chưa có kết quả quan sát độc lập.'
      : 'Dựa trên hồ sơ đã xác nhận do người dùng cung cấp, không phải bằng chứng lâm sàng độc lập.';
    if (c.reasonToBelieve !== expectedReason) fail();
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
