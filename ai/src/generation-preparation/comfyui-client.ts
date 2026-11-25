import { z } from 'zod';
import { sha256 } from '../local-foundation/context';
import { digest, freeze, GenerationError, parse } from './generation-spec';
import { assertBoundWorkflow, validateApiGraph, type BoundWorkflow } from './model-adapter';

const file = z.string().min(1).max(512).regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]*$/).refine(v => !v.endsWith('.'));
const subfolder = z.string().max(512).refine(v => v === '' || v.split('/').every(p => file.safeParse(p).success));
const outputSchema = z.object({ filename: file, subfolder, type: z.literal('output') });
export type ComfyOutput = z.infer<typeof outputSchema>;
const promptIdSchema = z.string().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/);

/** Protocol harness only. Live workers require exact installed-version/graph/auth approval in Backend integration.
 * Official route references: https://docs.comfy.org/development/comfyui-server/comms_routes
 * No production opt-in is accepted while all compiler outputs still require review and media verification. */
export class ComfyUIClientAdapter {
  private readonly origin: string;
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  constructor(private readonly config: { mode: 'mock'; endpoint: string; fetch: typeof globalThis.fetch;
    bearerToken?: string; timeoutMs?: number; maxResponseBytes?: number }) {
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
  }
  private async request(path: string, init?: RequestInit): Promise<Uint8Array> {
    const abort = new AbortController();
    let rejectTimeout: (error: GenerationError) => void = () => {};
    const deadline = new Promise<never>((_resolve, reject) => { rejectTimeout = reject; });
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    const timer = setTimeout(() => {
      rejectTimeout(new GenerationError('COMFY_TIMEOUT', true)); abort.abort();
      void reader?.cancel().catch(() => {});
    }, this.timeoutMs);
    try {
      const response = await Promise.race([this.config.fetch(this.origin + path, { ...init, redirect: 'error',
        headers: { ...this.headers, ...init?.headers }, signal: abort.signal }), deadline]);
      if (!response.ok) throw new GenerationError(`COMFY_HTTP_${response.status}`, response.status === 429 || response.status >= 500);
      reader = response.body?.getReader();
      if (!reader) throw new GenerationError('COMFY_EMPTY_RESPONSE');
      const chunks: Uint8Array[] = []; let length = 0;
      try {
        while (true) {
          const { done, value } = await Promise.race([reader.read(), deadline]);
          if (done) break;
          length += value.byteLength;
          if (length > this.maxResponseBytes) throw new GenerationError('COMFY_RESPONSE_TOO_LARGE');
          chunks.push(value);
        }
      } finally { void reader.cancel().catch(() => {}); }
      return Buffer.concat(chunks);
    } catch (error) {
      if (error instanceof GenerationError) throw error;
      throw new GenerationError(abort.signal.aborted ? 'COMFY_TIMEOUT' : 'COMFY_TRANSPORT', true);
    } finally { clearTimeout(timer); }
  }
  private async json(path: string, init?: RequestInit): Promise<unknown> {
    const bytes = await this.request(path, init);
    try { return JSON.parse(Buffer.from(bytes).toString('utf8')); }
    catch { throw new GenerationError('COMFY_RESPONSE_INVALID'); }
  }
  async uploadImage(bytes: Uint8Array, filename: string): Promise<{ workerFile: string; sha256: string; mock: true }> {
    const name = parse(file, filename, 'COMFY_FILENAME_INVALID');
    if (!bytes.length || bytes.length > this.maxResponseBytes) throw new GenerationError('COMFY_UPLOAD_SIZE');
    const body = new FormData(); body.append('image', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), name);
    body.append('type', 'input'); body.append('overwrite', 'false');
    const response = parse(z.object({ name: file, subfolder, type: z.literal('input') }), await this.json('/upload/image', { method: 'POST', body }), 'COMFY_UPLOAD_INVALID');
    return freeze({ workerFile: [response.subfolder, response.name].filter(Boolean).join('/'), sha256: sha256(bytes), mock: true });
  }
  async submit(workflow: BoundWorkflow): Promise<{ promptId: string; mock: true }> {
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
    const metadata = parse(outputSchema, output, 'COMFY_OUTPUT_INVALID');
    const bytes = await this.request('/view?' + new URLSearchParams(metadata));
    if (!bytes.length) throw new GenerationError('COMFY_OUTPUT_EMPTY');
    return { bytes, sha256: sha256(bytes), mock: true, qualityValidated: false };
  }
}
