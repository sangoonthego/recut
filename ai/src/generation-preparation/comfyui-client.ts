import { z } from 'zod';
import { sha256 } from '../local-foundation/context';
import { digest, freeze, GenerationError, parse } from './generation-spec';
import { assertBoundWorkflow, validateApiGraph, type BoundWorkflow } from './model-adapter';
import { canonicalHandoffJson } from './technical-handoff';

const file = z.string().min(1).max(512).regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/).refine(v => !v.endsWith('.') && !v.includes('..'));
const subfolder = z.string().max(512).refine(v => v === '' || v.split('/').every(p => file.safeParse(p).success));
const outputSchema = z.object({ filename: file, subfolder, type: z.literal('output') });
export type ComfyOutput = z.infer<typeof outputSchema>;
const promptIdSchema = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);
const bytesLimit = z.number().int().positive().max(64 * 1024 * 1024);
const httpSchema = z.object({
  kind: z.literal('comfyui-self-hosted'), mode: z.enum(['loopback-test', 'https']), enabled: z.boolean(),
  endpointId: promptIdSchema, endpoint: z.string().min(1).max(512),
  bearerToken: z.string().min(1).max(4096).regex(/^[A-Za-z0-9._~+/=-]+$/),
  timeoutMs: z.number().int().positive().max(60_000),
  maxResponseBytes: bytesLimit, maxUploadBytes: bytesLimit, maxDownloadBytes: bytesLimit,
}).strict();
export type ComfyHttpConfig = z.input<typeof httpSchema>;
export function validateComfyHttpConfig(raw: unknown): Readonly<ComfyHttpConfig> {
  const value = parse(httpSchema, raw, 'COMFY_CONFIGURATION');
  let url: URL;
  try { url = new URL(value.endpoint); } catch { throw new GenerationError('COMFY_CONFIGURATION'); }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash
    || (value.mode === 'loopback-test'
      ? !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/?$/.test(value.endpoint)
      : url.protocol !== 'https:' || value.enabled)) throw new GenerationError('COMFY_CONFIGURATION');
  return Object.freeze({ ...value, endpoint: url.origin });
}
export type ComfyPrompt = Readonly<{ body: string; payloadDigest: string; graphDigest: string; clientId: string }>;
const promptReceipt = z.object({ prompt_id: promptIdSchema, number: z.number().finite(), node_errors: z.record(z.unknown()) }).strict();
const rejectedPrompt = z.object({ error: z.object({ type: z.string().min(1), message: z.string() }),
  node_errors: z.record(z.unknown()) }).strict();
const queueItem = z.tuple([z.number().finite(), promptIdSchema, z.record(z.unknown()),
  z.object({ client_id: promptIdSchema }), z.array(z.string())]);
export type ComfyPromptIdentity = Pick<ComfyPrompt, 'graphDigest' | 'clientId'> & { promptId: string };
export type ComfyObservation = { kind: 'unknown' | 'queued' | 'running' | 'failed' }
  | { kind: 'succeeded'; outputs: readonly ComfyOutput[] };

type MockConfig = { mode: 'mock'; endpoint: string; fetch: typeof globalThis.fetch;
  bearerToken?: string; timeoutMs?: number; maxResponseBytes?: number };
type RequestOptions = { signal?: AbortSignal; maxBytes?: number; allowRejection?: boolean; video?: boolean };

/** Self-hosted protocol fixture. HTTPS configuration is validated for handoff and cannot execute here. */
export class ComfyUIClientAdapter {
  private readonly origin: string;
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  readonly endpointKey?: string;
  private readonly transport: typeof globalThis.fetch;
  private readonly uploadLimit: number;
  private readonly downloadLimit: number;
  private readonly issued = new WeakSet<ComfyPrompt>();
  constructor(config: MockConfig | ComfyHttpConfig) {
    if (config?.mode !== 'mock') {
      const http = validateComfyHttpConfig(config);
      if (!http.enabled || http.mode !== 'loopback-test') throw new GenerationError('COMFY_DISABLED');
      this.origin = http.endpoint;
      this.endpointKey = sha256(canonicalHandoffJson([http.endpointId, this.origin]));
      this.headers = { Authorization: `Bearer ${http.bearerToken}` };
      this.timeoutMs = http.timeoutMs;
      this.maxResponseBytes = http.maxResponseBytes;
      this.uploadLimit = http.maxUploadBytes;
      this.downloadLimit = http.maxDownloadBytes;
      this.transport = globalThis.fetch;
      return;
    }
    let endpoint: URL;
    try { endpoint = new URL(config.endpoint); } catch { throw new GenerationError('COMFY_CONFIGURATION'); }
    this.timeoutMs = config.timeoutMs ?? 10_000;
    this.maxResponseBytes = config.maxResponseBytes ?? 10_000_000;
    if (config.mode !== 'mock' || typeof config.fetch !== 'function' || config.fetch === globalThis.fetch
      || endpoint.protocol !== 'https:' || !endpoint.hostname.endsWith('.invalid') || endpoint.username || endpoint.password
      || endpoint.pathname !== '/' || endpoint.search || endpoint.hash || !Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0
      || this.timeoutMs > 120_000 || !Number.isSafeInteger(this.maxResponseBytes) || this.maxResponseBytes <= 0
      || /[\r\n]/.test(config.bearerToken ?? '')) throw new GenerationError('COMFY_CONFIGURATION');
    this.origin = endpoint.origin;
    this.headers = config.bearerToken ? { Authorization: `Bearer ${config.bearerToken}` } : {};
    this.transport = config.fetch;
    this.uploadLimit = this.downloadLimit = this.maxResponseBytes;
  }
  private async request(path: string, init?: RequestInit, options: RequestOptions = {}) {
    const abort = new AbortController();
    let rejectTimeout: (error: GenerationError) => void = () => {};
    const deadline = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const cancel = () => {
      rejectTimeout(new GenerationError('COMFY_ABORTED')); abort.abort();
      void reader?.cancel().catch(() => {});
    };
    if (options.signal?.aborted) throw new GenerationError('COMFY_ABORTED');
    options.signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(() => {
      rejectTimeout(new GenerationError('COMFY_TIMEOUT', true)); abort.abort();
      void reader?.cancel().catch(() => {});
    }, this.timeoutMs);
    try {
      const response = await Promise.race([this.transport(this.origin + path, { ...init, redirect: 'error',
        headers: { ...this.headers, 'Accept-Encoding': 'identity', ...init?.headers }, signal: abort.signal }), deadline]);
      if (response.redirected || response.url && new URL(response.url).origin !== this.origin) throw new GenerationError('COMFY_ORIGIN_INVALID');
      reader = response.body?.getReader();
      try {
        if (!response.ok && !(options.allowRejection && response.status === 400))
          throw new GenerationError(`COMFY_HTTP_${response.status}`, response.status === 429 || response.status >= 500);
        if (!reader) throw new GenerationError('COMFY_EMPTY_RESPONSE');
        const limit = options.maxBytes ?? this.maxResponseBytes;
        const contentLength = response.headers.get('content-length');
        const expected = contentLength === null ? undefined : Number(contentLength);
        if (expected !== undefined && (!/^\d+$/.test(contentLength!) || !Number.isSafeInteger(expected) || expected > limit))
          throw new GenerationError('COMFY_RESPONSE_TOO_LARGE');
        if (options.video && (response.headers.get('content-type')?.split(';')[0]?.trim() !== 'video/mp4'
          || ![null, 'identity'].includes(response.headers.get('content-encoding')) || response.status !== 200))
          throw new GenerationError('COMFY_ARTIFACT_TYPE');
        const chunks: Uint8Array[] = []; let length = 0;
        while (true) {
          const { done, value } = await Promise.race([reader.read(), deadline]);
          if (done) break;
          length += value.byteLength;
          if (length > limit) throw new GenerationError('COMFY_RESPONSE_TOO_LARGE');
          chunks.push(value);
        }
        if (expected !== undefined && expected !== length) throw new GenerationError('COMFY_RESPONSE_INCOMPLETE');
        return { bytes: Buffer.concat(chunks, length), status: response.status };
      } finally { void reader?.cancel().catch(() => {}); }
    } catch (error) {
      if (error instanceof GenerationError) throw error;
      throw new GenerationError(abort.signal.aborted ? 'COMFY_TIMEOUT' : 'COMFY_TRANSPORT', true);
    } finally { clearTimeout(timer); options.signal?.removeEventListener('abort', cancel); }
  }
  private async responseJson(path: string, init?: RequestInit, options?: RequestOptions) {
    const { bytes, status } = await this.request(path, init, options);
    try { return { data: JSON.parse(bytes.toString('utf8')) as unknown, status }; }
    catch { throw new GenerationError('COMFY_RESPONSE_INVALID'); }
  }
  private async json(path: string, init?: RequestInit, options?: RequestOptions): Promise<unknown> {
    return (await this.responseJson(path, init, options)).data;
  }
  async uploadImage(bytes: Uint8Array, filename: string, directory = '', signal?: AbortSignal): Promise<{ workerFile: string; sha256: string; mock: true }> {
    const name = parse(file, filename, 'COMFY_FILENAME_INVALID');
    const folder = parse(subfolder, directory, 'COMFY_FILENAME_INVALID');
    if (!bytes.length || bytes.length > this.uploadLimit) throw new GenerationError('COMFY_UPLOAD_SIZE');
    const body = new FormData(); body.append('image', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), name);
    body.append('type', 'input'); body.append('overwrite', 'false');
    if (folder) body.append('subfolder', folder);
    const response = parse(z.object({ name: file, subfolder, type: z.literal('input') }), await this.json('/upload/image', { method: 'POST', body }, { signal }), 'COMFY_UPLOAD_INVALID');
    if (this.endpointKey && (response.name !== name || response.subfolder !== folder)) throw new GenerationError('COMFY_UPLOAD_IDENTITY');
    return freeze({ workerFile: [response.subfolder, response.name].filter(Boolean).join('/'), sha256: sha256(bytes), mock: true });
  }
  objectInfo(signal?: AbortSignal) { return this.json('/object_info', undefined, { signal }); }
  async models(folder: string, signal?: AbortSignal) {
    const name = parse(promptIdSchema, folder, 'COMFY_MODEL_FOLDER');
    return parse(z.array(z.string().max(512)), await this.json('/models/' + name, undefined, { signal }), 'COMFY_MODELS_INVALID');
  }
  preparePrompt(workflow: BoundWorkflow, clientId: string): ComfyPrompt {
    assertBoundWorkflow(workflow);
    validateApiGraph(workflow.graph);
    const correlation = parse(promptIdSchema, clientId, 'COMFY_CLIENT_ID_INVALID');
    const body = JSON.stringify({ prompt: workflow.graph, client_id: correlation });
    const prompt = Object.freeze({ body, clientId: correlation, payloadDigest: sha256(body),
      graphDigest: sha256(canonicalHandoffJson(workflow.graph)) });
    this.issued.add(prompt);
    return prompt;
  }
  async submitPrompt(prompt: ComfyPrompt, signal?: AbortSignal): Promise<{ kind: 'accepted'; promptId: string } | { kind: 'rejected' }> {
    if (!this.endpointKey || !this.issued.delete(prompt)) throw new GenerationError('COMFY_PROMPT_INVALID');
    const { data, status } = await this.responseJson('/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: prompt.body }, { allowRejection: true, signal });
    if (status === 400) {
      parse(rejectedPrompt, data, 'COMFY_SUBMISSION_INVALID');
      return { kind: 'rejected' };
    }
    const accepted = parse(promptReceipt, data, 'COMFY_SUBMISSION_INVALID');
    // A successful response can include errors for non-executed branches. Keep
    // the prompt ID and let attempt-specific output evidence determine success.
    return { kind: 'accepted', promptId: accepted.prompt_id };
  }
  async submit(workflow: BoundWorkflow): Promise<{ promptId: string; mock: true }> {
    if (this.endpointKey) throw new GenerationError('COMFY_MOCK_ONLY');
    assertBoundWorkflow(workflow);
    if (!workflow.fixture || workflow.submissionReady !== false || digest(workflow.graph) !== workflow.graphSha256)
      throw new GenerationError('COMFY_WORKFLOW_INVALID');
    validateApiGraph(workflow.graph);
    const body = await this.json('/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow.graph }) });
    const response = parse(z.object({ prompt_id: promptIdSchema, number: z.number().int().nonnegative(),
      node_errors: z.record(z.unknown()).optional(), error: z.unknown().optional() }), body, 'COMFY_SUBMISSION_INVALID');
    if (response.error || Object.keys(response.node_errors ?? {}).length) throw new GenerationError('COMFY_GRAPH_REJECTED');
    return freeze({ promptId: response.prompt_id, mock: true });
  }
  async waitForOutputs(promptId: string, outputNodeIds: string[], options: { maxPolls: number; intervalMs: number },
    pause: (ms: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms))): Promise<readonly ComfyOutput[]> {
    if (this.endpointKey) throw new GenerationError('COMFY_MOCK_ONLY');
    const id = parse(promptIdSchema, promptId, 'COMFY_PROMPT_ID_INVALID');
    if (!outputNodeIds.length || !Number.isInteger(options.maxPolls) || options.maxPolls < 1 || options.maxPolls > 120
      || !Number.isFinite(options.intervalMs) || options.intervalMs < 0 || options.intervalMs > 30_000)
      throw new GenerationError('COMFY_POLL_BUDGET_INVALID');
    for (let i = 0; i < options.maxPolls; i++) {
      const history = parse(z.record(z.unknown()), await this.json('/history/' + encodeURIComponent(id)), 'COMFY_HISTORY_INVALID');
      if (Object.hasOwn(history, id)) {
        const entry = parse(z.object({ status: z.object({ completed: z.boolean(), status_str: z.string() }),
          outputs: z.record(z.unknown()) }), history[id], 'COMFY_HISTORY_INVALID');
        if (entry.status.status_str === 'error') throw new GenerationError('COMFY_EXECUTION_FAILED');
        if (entry.status.completed) {
          if (entry.status.status_str !== 'success') throw new GenerationError('COMFY_EXECUTION_FAILED');
          const outputs: ComfyOutput[] = [];
          for (const nodeId of outputNodeIds) {
            const node = parse(z.object({ videos: z.array(outputSchema).optional(), gifs: z.array(outputSchema).optional(),
              images: z.array(outputSchema).optional() }), entry.outputs[nodeId], 'COMFY_OUTPUT_INVALID');
            outputs.push(...node.videos ?? [], ...node.gifs ?? [], ...node.images ?? []);
          }
          if (!outputs.length) throw new GenerationError('COMFY_OUTPUT_MISSING');
          return freeze(outputs);
        }
      }
      if (i + 1 < options.maxPolls) await pause(options.intervalMs);
    }
    // Timeout is uncertain execution, never permission to resubmit an expensive prompt.
    throw new GenerationError('COMFY_POLL_EXHAUSTED');
  }
  async retrieve(output: ComfyOutput): Promise<{ bytes: Uint8Array; sha256: string; mock: true; qualityValidated: false }> {
    if (this.endpointKey) throw new GenerationError('COMFY_MOCK_ONLY');
    const metadata = parse(outputSchema, output, 'COMFY_OUTPUT_INVALID');
    const { bytes } = await this.request('/view?' + new URLSearchParams(metadata));
    if (!bytes.length) throw new GenerationError('COMFY_OUTPUT_EMPTY');
    return { bytes, sha256: sha256(bytes), mock: true, qualityValidated: false };
  }
  async observe(identity: ComfyPromptIdentity, outputNodeIds: readonly string[], signal?: AbortSignal): Promise<ComfyObservation> {
    const id = parse(promptIdSchema, identity.promptId, 'COMFY_PROMPT_ID_INVALID');
    const matches = (raw: unknown) => {
      const [, promptId, graph, extra] = parse(queueItem, raw, 'COMFY_PROMPT_IDENTITY');
      return promptId === id && extra.client_id === identity.clientId
        && sha256(canonicalHandoffJson(graph)) === identity.graphDigest;
    };
    const history = parse(z.record(z.unknown()), await this.json('/history/' + id, undefined, { signal }), 'COMFY_HISTORY_INVALID');
    if (Object.hasOwn(history, id)) {
      const entry = parse(z.object({ prompt: z.unknown(), status: z.object({
        status_str: z.string(), completed: z.boolean(),
      }), outputs: z.record(z.unknown()) }), history[id], 'COMFY_HISTORY_INVALID');
      if (!matches(entry.prompt)) return { kind: 'unknown' };
      if (!entry.status.completed && entry.status.status_str === 'error') return { kind: 'failed' };
      if (!entry.status.completed || entry.status.status_str !== 'success' || !outputNodeIds.length) return { kind: 'unknown' };
      const outputs = outputNodeIds.map(node => {
        if (!Object.hasOwn(entry.outputs, node)) throw new GenerationError('COMFY_OUTPUT_INVALID');
        const value = parse(z.object({ images: z.array(outputSchema).length(1) }), entry.outputs[node], 'COMFY_OUTPUT_INVALID').images[0]!;
        if (!value.filename.endsWith('.mp4')) throw new GenerationError('COMFY_OUTPUT_INVALID');
        return value;
      });
      return { kind: 'succeeded', outputs };
    }
    if (Object.keys(history).length) return { kind: 'unknown' };
    const queue = parse(z.object({ queue_running: z.array(z.unknown()), queue_pending: z.array(z.unknown()) }),
      await this.json('/queue', undefined, { signal }), 'COMFY_QUEUE_INVALID');
    const running = queue.queue_running.filter(row => Array.isArray(row) && row[1] === id);
    const queued = queue.queue_pending.filter(row => Array.isArray(row) && row[1] === id);
    if (running.length + queued.length !== 1 || !matches((running[0] ?? queued[0]))) return { kind: 'unknown' };
    return { kind: running.length ? 'running' : 'queued' };
  }
  async retrieveVideo(output: ComfyOutput, signal?: AbortSignal) {
    const metadata = parse(outputSchema, output, 'COMFY_OUTPUT_INVALID');
    if (!this.endpointKey || !metadata.filename.endsWith('.mp4')) throw new GenerationError('COMFY_OUTPUT_INVALID');
    const { bytes } = await this.request('/view?' + new URLSearchParams(metadata), undefined,
      { signal, maxBytes: this.downloadLimit, video: true });
    if (!bytes.length) throw new GenerationError('COMFY_OUTPUT_EMPTY');
    return { bytes, sha256: sha256(bytes), mediaType: 'video/mp4' as const, sizeBytes: bytes.length };
  }
}
