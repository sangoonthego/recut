import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import base from './fixtures/generation-context-v1/serum-minimal/generation-context.json';
import type { GenerationContextView } from '../src/local-foundation/types';
import { sha256 } from '../src/local-foundation/context';
import { normalizeAdaptiveContext } from '../src/generation-preparation/adaptive-context';
import { compileAdaptiveGeneration } from '../src/generation-preparation/adaptive-compiler';
import { digest, GenerationError, parse, promptDraftSchema, type GenerationSpec, type PromptDraft } from '../src/generation-preparation/generation-spec';
import { GeminiGenerationProvider } from '../providers/generation-gemini';
import { geminiModelId } from '../providers/control-script-gemini';
import { observeGeminiResponse } from './control-script-live';

export const LIVE_TASK_ID = 'AI-ADAPTIVE-GEMINI-LIVE-01';
export const LIVE_CASE_IDS = ['A', 'B', 'C', 'D'] as const;
export type LiveCaseId = typeof LIVE_CASE_IDS[number];
export const REVIEW_RUBRIC = {
  scale: { 1: 'Critical contradiction or unusable.', 2: 'Major correction required.', 3: 'Usable with explicit limitations or minor corrections.',
    4: 'Faithful and actionable with small reservations.', 5: 'Fully faithful and specific within text-only evaluation.' },
  dimensions: ['productGrounding', 'creativeIntent', 'storyboardAdherence', 'motionClarity', 'actionFeasibility', 'promptSpecificity', 'factualSafety', 'styleRestraint'],
  rule: 'Subjective reviewer judgment, never a performance measurement. Any critical factual/intent failure fails the case regardless of scores.',
  limitations: 'Text-only synthetic fixtures; no visual asset analysis, GPU/media quality, clinical proof or human approval is established.',
};
export const LIVE_COMPILATION_OPTIONS = { targetCapabilityId: 'unavailable-live-evaluation-only' };

/** Same canonical fixture scaffold as offline tests; all product/creative data is synthetic.
 * Generated SVG bytes substantiate the declared reference hash; nothing is uploaded or inferred visually. */
export function adaptiveLiveFixture(id: LiveCaseId) {
  if (!LIVE_CASE_IDS.includes(id)) throw new GenerationError('EVAL_CASE_INVALID');
  const tube = id === 'B' || id === 'D', ugc = id === 'B' || id === 'C';
  const style = ugc ? 'Natural UGC skincare routine' : 'Premium studio product presentation';
  const name = tube ? 'Sample Moisturizer' : 'Sample Serum';
  const summary = tube ? 'Flexible white squeeze tube with a blue flip cap and plain ReCut Synthetic label; white cream formulation.'
    : 'Amber glass serum bottle with a black dropper cap, a clear pipette, a plain ReCut Synthetic label and clear liquid formulation.';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640"><rect width="360" height="640" fill="#eeeeee"/>${tube
    ? '<path d="M125 150H235L220 440H140Z" fill="white" stroke="#333"/><rect x="140" y="440" width="80" height="45" fill="blue"/>'
    : '<rect x="130" y="240" width="100" height="230" rx="12" fill="#9b581b"/><rect x="140" y="190" width="80" height="50" fill="black"/><path d="M165 190V155Q180 125 195 155V190" fill="black"/>'}<rect x="142" y="290" width="76" height="90" fill="white"/><text x="180" y="330" text-anchor="middle" font-size="9">ReCut Synthetic</text></svg>`;
  const bytes = Buffer.from(svg), c = structuredClone(base) as GenerationContextView;
  const prefix = `synthetic-${id.toLowerCase()}`;
  const stamp = '2026-11-22T00:00:00.000Z';
  c.source = { kind: 'research-fixture', approvalBasis: 'fixture-simulation', fixtureId: `${prefix}-fixture`, fixtureVersion: 1 };
  c.projectId = `${prefix}-project`; c.productId = `${prefix}-product`; c.pinnedAt = stamp;
  const provenance = { provider: 'synthetic-fixture', modelVersion: 'none', promptVersion: 'adaptive-live-fixture-v1',
    configurationVersion: 'adaptive-live-fixture-v1', inputDigest: digest({ id, summary, style }), simulated: true, createdAt: stamp };
  c.profile = { ...c.profile, id: `${prefix}-profile`, projectId: c.projectId, productId: c.productId, version: 1,
    status: 'approved', confirmedAt: stamp, provenance, facts: { name, brand: 'ReCut Synthetic', category: 'Skincare', summary,
      productType: tube ? 'Moisturizer' : 'Serum', benefits: [], usps: [], ingredients: [], claims: [], targetAudience: 'Synthetic evaluation only',
      useCases: [], evidence: [{ field: 'name', value: name, source: 'product-input' }, { field: 'summary', value: summary, source: 'product-input' }],
      missingFields: ['ingredients', 'benefits', 'claims'] } };
  c.setup = { ...c.setup, id: `${prefix}-setup`, projectId: c.projectId, version: 1, status: 'approved', confirmedAt: stamp, createdAt: stamp,
    tone: style, language: 'en', durationSeconds: 15, cta: '', creativeConstraints: ['Preserve the supplied packaging, label and approved camera instructions.'],
    claimSafetyConstraints: ['No efficacy, ingredient, medical, numerical or advertising claims.'], notes: 'Synthetic text-only evaluation. No asset or video-quality verification.' };
  c.selectedAngle = { ...c.selectedAngle, id: `${prefix}-angle`, projectId: c.projectId, profileId: c.profile.id, setupId: c.setup.id,
    generationId: `${prefix}-angle-generation`, batch: 1, position: 1, status: 'selected', confirmedAt: stamp, provenance,
    candidate: { angleType: 'demo', title: style, targetProblem: 'Show supplied packaging and plausible handling.',
      corePromise: 'Present the supplied product without efficacy claims.', productRole: 'The supplied physical product is the subject.',
      reasonToBelieve: 'Supplied synthetic structure and label only.', hookDirection: 'Reveal the product in the approved setting.',
      proofDirection: 'Demonstrate the approved packaging interaction.', emotionalDriver: 'Clear presentation.', whyFits: style,
      grounding: [{ source: 'product-profile', field: 'name', value: name }, { source: 'creative-setup', field: 'tone', value: style }] } };
  const camera = ugc ? 'Handheld camera with steady framing.' : 'Static camera.';
  const actions = tube ? [ugc ? 'Hold the capped tube facing the camera.' : 'Show the closed tube upright.',
    ugc ? 'With the blue flip cap open, gently squeeze a small amount of white cream onto a fingertip.' : 'Show the closed tube in a closer detail view.',
    'Show the closed tube in a final packshot.'] : ['Show the capped bottle upright.',
    'Lift the dropper above the bottle to show the clear pipette and liquid; keep both visible.', 'Show the recapped bottle in a final packshot.'];
  const sceneStyle = ugc ? 'Natural UGC at a plain bathroom counter, casual daylight.' : 'Premium studio on a plain neutral surface with soft lighting.';
  c.approvedScript = { ...c.approvedScript, id: `${prefix}-script`, projectId: c.projectId, version: 1, revision: 1,
    jobId: `${prefix}-fixture-job`, status: 'approved', confirmedAt: stamp, createdAt: stamp, updatedAt: stamp, userEdited: true, provenance,
    context: { profileId: c.profile.id, profileVersion: 1, setupId: c.setup.id, setupVersion: 1,
      angleId: c.selectedAngle.id, angleBatch: 1, angleGenerationId: c.selectedAngle.generationId,
      contextDigest: digest(['control-script-v1', c.projectId, c.profile.id, 1, c.setup.id, 1, c.selectedAngle.id, 1, c.selectedAngle.generationId]) },
    content: { title: `${name}: ${style}`, language: 'en', durationSeconds: 15, cta: '', scenes: actions.map((action, i) => ({
      id: `${prefix}-shot-${i + 1}`, order: i, startSeconds: i * 5, endSeconds: (i + 1) * 5,
      functionalRole: i === 0 ? 'PRODUCT_REVEAL' : 'DEMO', voiceOver: '', onScreenText: '',
      visualDirection: `${sceneStyle} ${action}`, cameraDirection: camera, productDirection: { visible: true, action }, isCTA: false, evidence: [] })) } };
  c.assets = [{ id: `${prefix}-hero`, role: 'hero', required: true, mediaType: 'image/svg+xml',
    reference: { kind: 'package-relative', path: `synthetic/${id.toLowerCase()}-hero.svg` },
    sha256: sha256(bytes), attribution: { source: 'Locally authored synthetic SVG diagram.', rightsStatement: 'Original synthetic evaluation fixture; no third-party photograph.' } }];
  normalizeAdaptiveContext(c, LIVE_COMPILATION_OPTIONS);
  return { caseId: id, product: tube ? 'moisturizer squeeze tube' : 'serum dropper bottle', style,
    context: c, referenceSvg: svg, referenceUse: 'Declared/hash-bound synthetic diagram; not uploaded to or visually inspected by Gemini.' };
}

type Observation = ReturnType<typeof observeGeminiResponse>;
export interface AdaptiveLiveCaseResult {
  caseId: LiveCaseId; attempt: number; input: ReturnType<typeof adaptiveLiveFixture>;
  compilerPromptVersion: string; providerModel: string; providerConfigurationVersion: string;
  requestCount: number; requestLatencyMs?: number; compilerLatencyMs: number;
  httpStatus?: number; responseStatus?: string; responseModel?: string; usage?: Observation['usage'];
  jsonValid: boolean; draftSchemaValid: boolean; generationSpecValid: boolean;
  draft?: PromptDraft; spec?: GenerationSpec; errorCode?: string;
  outputBytes?: number; review: 'PENDING_REVIEW';
}
export interface AdaptiveLiveReport {
  taskId: typeof LIVE_TASK_ID; mode: 'LIVE' | 'MOCK'; model: string; createdAt: string;
  requestCount: number; priorMetadataRequests: number; inferenceRequests: number; retryCount: number;
  maximumRequests: 8; maximumRetries: 2; cases: AdaptiveLiveCaseResult[]; rubric: typeof REVIEW_RUBRIC;
  status: 'STRUCTURALLY_VALID_PENDING_REVIEW' | 'PARTIAL' | 'BLOCKED';
}
export async function evaluateAdaptiveGemini(options: { live: boolean; apiKey: string; model: string;
  caseIds?: LiveCaseId[]; fetch?: typeof globalThis.fetch; prior?: AdaptiveLiveReport; priorMetadataRequests?: number;
  checkpoint?: (value: { requestCount: number; caseId: LiveCaseId }) => void }): Promise<AdaptiveLiveReport> {
  if (!options.live) throw new GenerationError('EVAL_LIVE_OPT_IN_REQUIRED');
  if (!options.apiKey?.trim() || !geminiModelId(options.model)) throw new GenerationError('EVAL_CONFIGURATION');
  const mode = options.fetch ? 'MOCK' : 'LIVE', ids = options.caseIds ?? [...LIVE_CASE_IDS], prior = options.prior;
  const metadata = prior?.priorMetadataRequests ?? options.priorMetadataRequests ?? 0;
  if (!Number.isInteger(metadata) || metadata < 0 || metadata > 1 || !ids.length || ids.length > 4
    || new Set(ids).size !== ids.length || ids.some(id => !LIVE_CASE_IDS.includes(id))) throw new GenerationError('EVAL_BUDGET_INVALID');
  if (prior && (prior.taskId !== LIVE_TASK_ID || prior.model !== options.model || prior.mode !== mode
    || !Number.isInteger(prior.requestCount) || prior.requestCount < metadata || prior.requestCount > 8
    || !Number.isInteger(prior.retryCount) || prior.retryCount < 0 || prior.retryCount > 2
    || prior.inferenceRequests + metadata !== prior.requestCount || prior.cases.reduce((sum, c) => sum + c.requestCount, 0) !== prior.inferenceRequests))
    throw new GenerationError('EVAL_PRIOR_INVALID');
  const retryCount = (prior?.retryCount ?? 0) + ids.filter(id => prior?.cases.some(c => c.caseId === id)).length;
  if (retryCount > 2 || (prior?.requestCount ?? metadata) + ids.length > 8) throw new GenerationError('EVAL_BUDGET_EXHAUSTED');
  const report: AdaptiveLiveReport = { taskId: LIVE_TASK_ID, mode, model: options.model, createdAt: new Date().toISOString(),
    requestCount: prior?.requestCount ?? metadata, priorMetadataRequests: metadata, inferenceRequests: prior?.inferenceRequests ?? 0,
    retryCount: prior?.retryCount ?? 0, maximumRequests: 8, maximumRetries: 2, cases: structuredClone(prior?.cases ?? []),
    rubric: REVIEW_RUBRIC, status: 'PARTIAL' };
  for (const id of ids) {
    const input = adaptiveLiveFixture(id), previous = report.cases.filter(c => c.caseId === id).length;
    const result: AdaptiveLiveCaseResult = { caseId: id, attempt: previous + 1, input,
      compilerPromptVersion: '', providerModel: options.model, providerConfigurationVersion: '', requestCount: 0,
      compilerLatencyMs: 0, jsonValid: false, draftSchemaValid: false, generationSpecValid: false, review: 'PENDING_REVIEW' };
    const transport: typeof globalThis.fetch = async (url, init) => {
      if (result.requestCount || report.requestCount >= 8) throw new GenerationError('EVAL_BUDGET_EXHAUSTED');
      if (String(url) !== `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent`)
        throw new GenerationError('EVAL_ENDPOINT_INVALID');
      result.requestCount++; report.requestCount++; report.inferenceRequests++;
      if (previous) report.retryCount++;
      options.checkpoint?.({ requestCount: report.requestCount, caseId: id });
      const started = performance.now();
      try {
        const response = await (options.fetch ?? globalThis.fetch)(url, { ...init, redirect: 'error' });
        let body: unknown;
        try { body = await response.clone().json(); } catch { /* No raw malformed response retained. */ }
        const observation = observeGeminiResponse(response.status, body, response.headers, options.apiKey);
        result.httpStatus = observation.httpStatus; result.responseStatus = observation.responseStatus;
        result.responseModel = observation.responseModel; result.usage = observation.usage;
        if (response.ok) {
          const candidateBody = body as { candidates?: { content?: { parts?: { thought?: boolean; text?: string }[] } }[] };
          const text = (candidateBody?.candidates?.[0]?.content?.parts ?? []).filter(p => !p.thought).map(p => p.text ?? '').join('');
          result.outputBytes = Buffer.byteLength(text);
          try { const draft: unknown = JSON.parse(text); result.jsonValid = true;
            result.draft = parse(promptDraftSchema, draft, 'EVAL_DRAFT_INVALID'); result.draftSchemaValid = true;
          } catch { /* Invalid output remains invalid and is never repaired. */ }
        }
        return response;
      } finally { result.requestLatencyMs = Math.round(performance.now() - started); }
    };
    const provider = new GeminiGenerationProvider({ apiKey: options.apiKey, model: options.model, fetch: transport });
    result.compilerPromptVersion = provider.descriptor.promptVersion;
    result.providerConfigurationVersion = provider.descriptor.configurationVersion;
    const started = performance.now();
    try { result.spec = await compileAdaptiveGeneration(input.context, LIVE_COMPILATION_OPTIONS, provider); result.generationSpecValid = true; }
    catch (error) { result.errorCode = error instanceof GenerationError ? error.code : 'EVAL_UNCLASSIFIED_ERROR'; }
    result.compilerLatencyMs = Math.round(performance.now() - started); report.cases.push(result);
    if (result.httpStatus && [401, 403, 404, 429].includes(result.httpStatus)) { report.status = 'BLOCKED'; break; }
  }
  if (report.status !== 'BLOCKED') report.status = LIVE_CASE_IDS.every(id => report.cases.filter(c => c.caseId === id).at(-1)?.generationSpecValid)
    ? 'STRUCTURALLY_VALID_PENDING_REVIEW' : 'PARTIAL';
  return report;
}

export function serializeAdaptiveLiveReport(report: AdaptiveLiveReport, secret: string): string {
  const text = JSON.stringify(report, null, 2);
  if (secret && text.includes(secret)) throw new GenerationError('EVAL_SECRET_IN_REPORT');
  return text;
}
async function main() {
  const args = process.argv.slice(2);
  if (!args.includes('--live')) throw new GenerationError('EVAL_LIVE_OPT_IN_REQUIRED');
  const flag = (name: string) => { const index = args.indexOf(name); return index < 0 ? undefined : args[index + 1]; };
  const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '', model = flag('--model') ?? process.env.RECUT_GEMINI_MODEL ?? '';
  let prior: AdaptiveLiveReport | undefined;
  if (args.includes('--continue')) {
    const chunks: Buffer[] = []; for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
    prior = JSON.parse(Buffer.concat(chunks).toString('utf8')) as AdaptiveLiveReport;
  }
  const report = await evaluateAdaptiveGemini({ live: true, apiKey, model, prior,
    caseIds: (flag('--cases') ?? 'A,B,C,D').split(',') as LiveCaseId[],
    priorMetadataRequests: Number(flag('--metadata-requests') ?? 0),
    checkpoint: value => console.error(JSON.stringify({ event: 'live-request-dispatched', ...value })) });
  console.log(serializeAdaptiveLiveReport(report, apiKey));
  if (report.status !== 'STRUCTURALLY_VALID_PENDING_REVIEW') process.exitCode = 2;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  void main().catch(() => { console.error('Adaptive live evaluation stopped; no automatic retry.'); process.exitCode = 1; });
