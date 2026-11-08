import { createHash } from 'node:crypto';
import type { components } from '../../contracts/generated/internal-ai';
import { validateContract } from '../../contracts/runtime';

export type ControlScriptInput = components['schemas']['ControlScriptGenerationInput'];
export type ControlScriptResult = components['schemas']['ControlScriptGenerationResult'];
type Content = ControlScriptResult['content'];
type Scene = Content['scenes'][number];
type Evidence = Scene['evidence'][number];

export interface ControlScriptProvider {
  readonly descriptor: Readonly<{
    provider: string; model: string; modelVersion: string; promptVersion: string;
    configurationVersion: string; simulated: boolean;
  }>;
  generate(input: ControlScriptInput): Promise<unknown>;
}

export type ControlScriptErrorKind = 'invalid-input' | 'unsupported-configuration'
  | 'malformed-output' | 'schema-invalid-output' | 'invalid-output' | 'provenance-mismatch' | 'provider-error'
  | 'provider-timeout' | 'provider-configuration';

/** Private capability errors; BE decides HTTP mapping and retry/lifecycle policy. */
export class ControlScriptError extends Error {
  constructor(readonly kind: ControlScriptErrorKind, message: string, readonly transient = false) {
    super(message);
    this.name = 'ControlScriptError';
  }
}

export function controlScriptProvenance(input: ControlScriptInput,
  descriptor: ControlScriptProvider['descriptor'], now: () => Date = () => new Date()): ControlScriptResult['provenance'] {
  return { provider: descriptor.provider, modelVersion: descriptor.modelVersion,
    promptVersion: descriptor.promptVersion, configurationVersion: descriptor.configurationVersion,
    simulated: descriptor.simulated,
    inputDigest: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    createdAt: now().toISOString() };
}

export function validateControlScriptInput(input: ControlScriptInput): void {
  try { validateContract('ControlScriptGenerationInput', input); }
  catch { throw new ControlScriptError('invalid-input', 'Invalid frozen Control Script input.'); }
}

// Conservative copy gate, not a clinical safety classifier. Never use supplied claims as proof.
const unsafeCopy = /[%％]|\b(?:SPF|PA\+|clinical|dermatolog\w*|certif\w*|cure\w*|treat\w*|guarantee\w*|CTR|CVR|ROAS|viral|winner)\b|\d+\s*(?:days?|weeks?|ngày|tuần)|lâm sàng|bác sĩ|chứng nhận|điều trị|chữa|trị mụn|cam kết|đảm bảo|before.?after|trước.?sau|\b\d+\s*(?:%|USD|VND|đồng|\$)|discount|giảm giá/i;

function unsupported(message: string): never {
  throw new ControlScriptError('unsupported-configuration', message);
}

function evidence(source: Evidence['source'], field: string, value: unknown): Evidence {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text || text.length > 1000) unsupported('Source evidence exceeds the frozen field limit.');
  return { source, field, value: text };
}

/** Reproducible content; execution timestamp comes from the provider clock separately. */
function deterministicContent(input: ControlScriptInput): Content {
  const { profile: { facts }, setup, angle: { candidate } } = input;
  const english = /^en(?:[-_]|$)/i.test(setup.language);
  if (!english && !/^vi(?:[-_]|$)/i.test(setup.language)) {
    unsupported('Offline storyboard supports vi/en; configure a language-capable real provider explicitly.');
  }
  if (facts.name.length > 300 || facts.brand.length > 300) unsupported('Offline product identity exceeds copy limits.');
  // An unsafe selected promise must not be silently replaced with another angle.
  if ([candidate.corePromise, candidate.productRole, candidate.hookDirection, candidate.targetProblem, candidate.proofDirection,
    setup.cta ?? '', facts.name, facts.brand].some(v => unsafeCopy.test(v))) {
    unsupported('Selected promise, identity or CTA needs claim-safety review before offline generation.');
  }
  const constraints = [...(setup.creativeConstraints ?? []), ...(setup.claimSafetyConstraints ?? [])];
  const noBenefitCopy = constraints.some(v => /no (?:benefit |efficacy )?claims|no benefits|không (?:nêu |đọc |dùng )?(?:lợi ích|tuyên bố)/i.test(v));
  const silent = setup.voiceConfig?.enabled === false || setup.voiceConfig?.mute === true
    || constraints.some(v => /no voice.?over|no narration|không (?:dùng |có )?(?:giọng|lời đọc|voice)/i.test(v));
  const noText = constraints.some(v => /no (?:on.screen )?text|không (?:dùng |có )?(?:chữ|văn bản)/i.test(v));
  if (silent && noText && setup.cta) unsupported('Offline CTA cannot be quoted with both speech and text disabled.');
  const labels = english
    ? { direction: 'Direction', format: 'Format', tone: 'Tone', rules: 'Constraints', voice: 'Voice',
      identity: 'Show the supplied product identity without changing its packaging.',
      facts: 'Present supplied information; demonstrate no efficacy or before/after result.',
      closing: 'End on the supplied product without adding an offer.', cta: 'Close with the exact supplied CTA.' }
    : { direction: 'Định hướng', format: 'Định dạng', tone: 'Giọng điệu', rules: 'Giới hạn', voice: 'Giọng đọc',
      identity: 'Giới thiệu đúng sản phẩm đã cung cấp, giữ nguyên bao bì.',
      facts: 'Trình bày thông tin được cung cấp; không diễn dựng hiệu quả hay kết quả trước/sau.',
      closing: 'Kết bằng sản phẩm đã cung cấp, không thêm ưu đãi.', cta: 'Kết bằng đúng CTA đã cung cấp.' };
  const brief = `${labels.format}: ${setup.platform}, ${setup.aspectRatio}, ${setup.objective}. ${labels.tone}: ${setup.tone}.`
    + (constraints.length ? ` ${labels.rules}: ${constraints.join('; ')}.` : '')
    + (setup.voiceConfig ? ` ${labels.voice}: ${JSON.stringify(setup.voiceConfig)}.` : '');
  if (brief.length > 360 || setup.notes) unsupported('Offline template cannot safely interpret this long brief or free-form notes; use the real provider.');
  const setupEvidence = [evidence('creative-setup', '/platform', setup.platform),
    evidence('creative-setup', '/aspectRatio', setup.aspectRatio), evidence('creative-setup', '/tone', setup.tone),
    evidence('creative-setup', '/objective', setup.objective)];
  const scenes: Scene[] = [];
  const add = (role: Scene['functionalRole'], direction: string, refs: Evidence[], copy = '', isCTA = false) => {
    // Split long supplied directions without truncating their meaning or fabricating facts.
    const chunks = direction.match(/[\s\S]{1,380}/gu) ?? [''];
    for (const [i, chunk] of chunks.entries()) {
      scenes.push({ id: `scene_${scenes.length + 1}`, order: scenes.length, startSeconds: 0, endSeconds: 1,
        functionalRole: role, voiceOver: !silent && i === 0 && copy.length <= 500 ? copy : '',
        onScreenText: !noText && i === 0 && copy.length <= 300 ? copy : '',
        visualDirection: `${brief} ${labels.direction}: ${chunk}`,
        productDirection: { visible: true, action: labels.identity }, isCTA,
        evidence: [...refs, ...setupEvidence] });
    }
  };
  const angleRef = (field: keyof typeof candidate) => evidence('creative-angle', `/candidate/${field}`, candidate[field]);
  const nameRef = evidence('product-profile', '/facts/name', facts.name);
  const brandRef = evidence('product-profile', '/facts/brand', facts.brand);
  add('HOOK', candidate.hookDirection, [angleRef('hookDirection')]);
  // Selected angle direction is retained as production instruction, not unverified spoken efficacy.
  add(candidate.angleType === 'demo' ? 'DEMO' : 'PROBLEM', candidate.targetProblem, [angleRef('targetProblem')]);
  add(candidate.angleType === 'routine' || candidate.angleType === 'demo' ? 'DEMO' : 'SOLUTION',
    candidate.corePromise, [angleRef('corePromise')]);
  add('PRODUCT_REVEAL', candidate.productRole, [angleRef('productRole'), nameRef, brandRef], facts.name);
  const benefitIndex = noBenefitCopy ? -1 : facts.benefits.findIndex(v => v.length <= 300 && !unsafeCopy.test(v)
    && candidate.grounding.some(g => g.source === 'product-profile' && g.field === 'benefits' && g.value === v));
  // No novel application technique, ingredient mechanism or proof is inferred from product type.
  add('DEMO', `${candidate.proofDirection} ${labels.facts}`,
    [angleRef('proofDirection'), ...(benefitIndex >= 0 ? [evidence('product-profile', `/facts/benefits/${benefitIndex}`, facts.benefits[benefitIndex])] : [])],
    benefitIndex >= 0 ? facts.benefits[benefitIndex] : '');
  if (setup.cta) add('CTA', labels.cta, [evidence('creative-setup', '/cta', setup.cta)], setup.cta, true);
  else add('PRODUCT_REVEAL', labels.closing, [nameRef]);
  if (scenes.length > 20) unsupported('Offline selected direction exceeds the scene budget.');
  const totalMs = setup.durationSeconds * 1000;
  scenes.forEach((scene, i) => {
    scene.startSeconds = Math.floor(totalMs * i / scenes.length) / 1000;
    scene.endSeconds = Math.floor(totalMs * (i + 1) / scenes.length) / 1000;
  });
  return { title: candidate.title, language: setup.language, durationSeconds: setup.durationSeconds,
    cta: setup.cta ?? '', scenes };
}

export class DeterministicControlScriptProvider implements ControlScriptProvider {
  readonly descriptor = Object.freeze({ provider: 'deterministic-local', model: 'none', modelVersion: '1',
    promptVersion: 'control-script-template-v1', configurationVersion: 'control-script-offline-v1', simulated: true });
  constructor(private readonly now: () => Date = () => new Date()) {}
  async generate(input: ControlScriptInput): Promise<ControlScriptResult> {
    validateControlScriptInput(input);
    const result: ControlScriptResult = { schemaVersion: input.schemaVersion, taskId: input.taskId,
      content: deterministicContent(input), provenance: controlScriptProvenance(input, this.descriptor, this.now) };
    validateContract('ControlScriptGenerationResult', result);
    return result;
  }
}

/** Candidate-quality checks only. BE must independently validate business/claim semantics. */
function checkCandidate(input: ControlScriptInput, result: ControlScriptResult): void {
  const { content } = result;
  const invalid = () => { throw new ControlScriptError('invalid-output', 'Provider returned an inconsistent storyboard.'); };
  if (result.taskId !== input.taskId || result.schemaVersion !== input.schemaVersion
    || content.language !== input.setup.language || content.durationSeconds !== input.setup.durationSeconds
    || content.cta !== (input.setup.cta ?? '')) invalid();
  const ids = new Set<string>();
  let endMs = 0;
  for (const [i, scene] of content.scenes.entries()) {
    const start = scene.startSeconds * 1000, end = scene.endSeconds * 1000;
    if (Math.abs(start - Math.round(start)) > 0.000001 || Math.abs(end - Math.round(end)) > 0.000001
      || Math.round(start) !== endMs || end <= start || scene.order !== i || ids.has(scene.id)) invalid();
    ids.add(scene.id); endMs = Math.round(end);
    if (scene.functionalRole === 'CTA' && !scene.isCTA) invalid();
    if (!content.cta && (scene.isCTA || scene.functionalRole === 'CTA')) invalid();
    for (const ref of scene.evidence) {
      if (!/^\/(?:[^~]|~[01])*$/.test(ref.field)) invalid();
      const root = ref.source === 'product-profile' ? input.profile : ref.source === 'creative-setup' ? input.setup : input.angle;
      let value: unknown = root;
      for (const part of ref.field.slice(1).split('/')) {
        const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
        if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) invalid();
        value = (value as Record<string, unknown>)[key];
      }
      if (ref.value !== (typeof value === 'string' ? value : JSON.stringify(value))) invalid();
    }
  }
  if (endMs !== input.setup.durationSeconds * 1000 || !content.scenes.some(s => s.productDirection.visible)
    || (content.cta && !content.scenes.some(s => s.isCTA && (s.voiceOver.includes(content.cta) || s.onScreenText.includes(content.cta))))
    || Buffer.byteLength(JSON.stringify({ expectedRevision: 1, title: content.title, scenes: content.scenes }), 'utf8') > 65536) invalid();
}

export async function generateControlScript(input: ControlScriptInput,
  provider: ControlScriptProvider = new DeterministicControlScriptProvider()): Promise<ControlScriptResult> {
  validateControlScriptInput(input);
  // Freeze the accepted JSON snapshot; the provider cannot rewrite context or digest after await.
  const snapshot: ControlScriptInput = JSON.parse(JSON.stringify(input));
  const digest = controlScriptProvenance(snapshot, provider.descriptor).inputDigest;
  const descriptor = { ...provider.descriptor };
  let raw: unknown;
  try { raw = await provider.generate(structuredClone(snapshot)); }
  catch (error) {
    if (error instanceof ControlScriptError) throw error;
    throw new ControlScriptError('provider-error', 'Control Script provider failed.');
  }
  try { validateContract('ControlScriptGenerationResult', raw); }
  catch { throw new ControlScriptError('invalid-output', 'Provider output violates the frozen Control Script schema.'); }
  const result = raw as ControlScriptResult;
  const p = result.provenance;
  if (p.inputDigest !== digest || p.provider !== descriptor.provider || p.modelVersion !== descriptor.modelVersion
    || p.promptVersion !== descriptor.promptVersion || p.configurationVersion !== descriptor.configurationVersion
    || p.simulated !== descriptor.simulated) {
    throw new ControlScriptError('provenance-mismatch', 'Provider provenance does not match the accepted snapshot and descriptor.');
  }
  checkCandidate(snapshot, result);
  return result;
}
