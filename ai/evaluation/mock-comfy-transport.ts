import { digest, freeze } from '../src/generation-preparation/generation-spec';
import { sha256 } from '../src/local-foundation/context';
import { preflightBoundWorkflow, type MockWorkflowTarget } from '../src/generation-preparation/workflow-preflight';
import type { ApiGraph, WorkflowTemplate } from '../src/generation-preparation/model-adapter';

/** In-memory HTTP protocol fixture, not a ComfyUI worker. No filesystem/network/timers or video bytes. */
export class MockComfyTransport {
  readonly calls: { method: string; path: string; graph?: ApiGraph; upload?: { filename: string; sha256: string } }[] = [];
  private readonly uploaded = new Map<string, string>();
  private readonly executions = new Map<string, { graph: ApiGraph; polls: number }>();
  constructor(private readonly template: WorkflowTemplate, private readonly target: MockWorkflowTarget,
    private readonly failure?: 'submission' | 'execution' | 'missing-output' | 'malformed' | 'timeout') {}
  readonly fetch: typeof globalThis.fetch = async (url, init) => {
    const request = new URL(String(url)), method = init?.method ?? 'GET';
    if (request.origin !== 'https://comfy.invalid') throw new Error('Mock transport rejects external destinations.');
    const record: typeof this.calls[number] = { method, path: request.pathname }; this.calls.push(record);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (this.failure === 'timeout') return new Promise((_resolve, reject) => {
      if (init?.signal?.aborted) reject(new DOMException('Mock aborted', 'AbortError'));
      else init?.signal?.addEventListener('abort', () => reject(new DOMException('Mock aborted', 'AbortError')), { once: true });
    });
    if (request.pathname === '/upload/image' && method === 'POST') {
      const image = init?.body instanceof FormData ? init.body.get('image') : null;
      if (!(image instanceof File)) return json({ error: 'mock_upload_invalid' }, 400);
      const bytes = new Uint8Array(await image.arrayBuffer());
      record.upload = { filename: image.name, sha256: sha256(bytes) }; this.uploaded.set(image.name, sha256(bytes));
      return json({ name: image.name, subfolder: '', type: 'input' });
    }
    if (request.pathname === '/prompt' && method === 'POST') {
      if (this.failure === 'submission') return json({ error: 'mock_submission_rejected' }, 503);
      if (this.failure === 'malformed') return new Response('{not-json');
      let graph: ApiGraph;
      try { graph = JSON.parse(String(init?.body)).prompt; } catch { return json({ error: 'mock_invalid_request' }, 400); }
      const fpsBinding = this.template.profile.bindings.fps;
      const issues = preflightBoundWorkflow({ graph, profileId: this.template.profile.id, executionTarget: 'comfyui-api-mock',
        fps: Number(graph?.[fpsBinding.nodeId]?.inputs?.[fpsBinding.input]) }, this.template,
      { ...this.target, images: [...this.target.images, ...this.uploaded.keys()] });
      if (issues.length) return json({ error: 'mock_preflight_rejected', node_errors: { mock: issues.map(i => i.code) } }, 400);
      record.graph = freeze(structuredClone(graph));
      const id = `mock-${digest(graph).slice(0, 24)}`;
      // Explicit process-local fixture behavior; no durable queue/idempotency contract is invented.
      if (this.executions.has(id)) return json({ error: 'mock_duplicate_submission' }, 409);
      this.executions.set(id, { graph: structuredClone(graph), polls: 0 });
      return json({ prompt_id: id, number: 0, node_errors: {} });
    }
    if (request.pathname.startsWith('/history/')) {
      const id = request.pathname.slice('/history/'.length), execution = this.executions.get(id);
      if (!execution) return json({});
      const index = execution.polls++;
      if (this.failure === 'execution') return json({ [id]: { status: { completed: false, status_str: 'error' }, outputs: {} } });
      if (index < 2) return json({ [id]: { status: { completed: false, status_str: index ? 'running' : 'queued' }, outputs: {} } });
      const outputs = this.failure === 'missing-output' ? {} : Object.fromEntries(this.template.profile.outputNodes.map(n => [n.nodeId,
        { videos: [{ filename: `${id}.mock.json`, subfolder: 'mock', type: 'output' }] }]));
      return json({ [id]: { status: { completed: true, status_str: 'success' }, outputs } });
    }
    if (request.pathname === '/view') return json({ kind: 'mock-artifact-descriptor', mock: true, generatedVideo: false });
    return json({ error: 'mock_route_unavailable' }, 404);
  };
}
