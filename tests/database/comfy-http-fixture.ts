import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { p0bWorkflowFixture } from '../../ai/evaluation/workflow-integration-fixtures';

export async function startComfyHttpFixture(mediaForPrompt?: (index: number) => Buffer | undefined) {
  const { template, target } = p0bWorkflowFixture();
  const modelFolders = { diffusion_models: [target.modelBindings[0]!.filename],
    text_encoders: [target.modelBindings[1]!.filename], vae: [target.modelBindings[2]!.filename] };
  const token = 'test-only-comfy-token';
  const remoteJobs = new Map<string, [number, string, unknown, { client_id: string }, string[]]>();
  const uploads = new Map<string, string>();
  const calls: string[] = [];
  const switches = {
    fault: 'none' as 'none' | 'missing-node' | 'missing-model' | 'upload' | 'upload-identity' | 'redirect' | 'oversize'
      | 'reject' | 'lost' | 'malformed' | 'http-500' | 'wrong-history' | 'traversal' | 'large-view' | 'truncated' | 'delay',
    status: 'queued' as 'queued' | 'running' | 'hidden' | 'succeeded' | 'failed',
  };
  const outputNode = template.profile.outputNodes[0]!.nodeId;
  const media = Buffer.from('Phase 2A HTTP fixture bytes. No encoded video.');
  const json = (reply: ServerResponse, status: number, value: unknown) => {
    reply.writeHead(status, { 'Content-Type': 'application/json' });
    reply.end(JSON.stringify(value));
  };
  const server = createServer((req, reply) => void handle(req, reply).catch(() => {
    if (!reply.headersSent) json(reply, 500, { error: 'fixture-failure' });
    else reply.destroy();
  }));
  async function handle(req: IncomingMessage, reply: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const path = url.pathname;
    calls.push(req.method + ' ' + path);
    if (req.headers.authorization !== 'Bearer ' + token) {
      // Verify the client never surfaces raw worker response details.
      return json(reply, 401, { reason: token });
    }
    if (req.method === 'GET' && path === '/object_info') {
      if (switches.fault === 'redirect') {
        reply.writeHead(302, { location: '/unexpected' }); reply.end(); return;
      }
      if (switches.fault === 'oversize') return json(reply, 200, 'z'.repeat(100_000));
      if (switches.fault === 'delay') return;
      const nodes = Object.fromEntries(Object.entries(target.definitions).map(([key, node]) => [
        key, { ...node, output_node: key === 'SaveVideo' },
      ]));
      if (switches.fault === 'missing-node') delete nodes.LoadImage;
      return json(reply, 200, nodes);
    }
    if (req.method === 'GET' && path.startsWith('/models/') && Object.hasOwn(modelFolders, path.slice(8))) {
      return json(reply, 200, switches.fault === 'missing-model' ? [] : modelFolders[path.slice(8) as keyof typeof modelFolders]);
    }
    if (req.method === 'POST' && path === '/upload/image') {
      if (switches.fault === 'upload') return json(reply, 503, {});
      const multipart = await new Response(await body(req), {
        headers: { 'content-type': req.headers['content-type'] ?? '' },
      }).formData();
      const image = multipart.get('image');
      const subfolder = String(multipart.get('subfolder'));
      if (!(image instanceof File) || image.type !== 'image/png' || multipart.get('overwrite') !== 'false'
        || multipart.get('type') !== 'input' || !/^recut-[a-f0-9-]{36}$/.test(subfolder))
        return json(reply, 400, {});
      uploads.set(subfolder + '/' + image.name, createHash('sha256').update(Buffer.from(await image.arrayBuffer())).digest('hex'));
      return json(reply, 200, { name: image.name, subfolder: switches.fault === 'upload-identity' ? 'different-owner' : subfolder, type: 'input' });
    }
    if (req.method === 'POST' && path === '/prompt') {
      const submitted = JSON.parse((await body(req)).toString()) as { prompt: typeof template.api; client_id: string };
      if (switches.fault === 'reject' || !uploads.has(String(submitted.prompt['56']?.inputs.image))) {
        return json(reply, 400, { error: { type: 'prompt_outputs_failed_validation', message: 'fixture validation' }, node_errors: {} });
      }
      const index = remoteJobs.size + 1;
      const id = 'fixture-prompt-' + index;
      remoteJobs.set(id, [index, id, submitted.prompt, { client_id: submitted.client_id }, [outputNode]]);
      if (switches.fault === 'http-500') return json(reply, 500, { error: 'worker reply unavailable' });
      if (switches.fault === 'lost') { req.socket.destroy(); return; }
      if (switches.fault === 'malformed') { reply.writeHead(200); reply.end('{broken'); return; }
      return json(reply, 200, { prompt_id: id, number: index, node_errors: {} });
    }
    if (req.method === 'GET' && path === '/queue') {
      const queued = switches.status === 'queued' ? [...remoteJobs.values()] : [];
      const running = switches.status === 'running' ? [...remoteJobs.values()] : [];
      return json(reply, 200, { queue_pending: queued, queue_running: running });
    }
    if (req.method === 'GET' && path.startsWith('/history/')) {
      const id = path.slice(9), prompt = remoteJobs.get(id);
      if (!prompt || !['succeeded', 'failed'].includes(switches.status)) return json(reply, 200, {});
      const failed = switches.status === 'failed';
      return json(reply, 200, { [id]: {
        prompt: switches.fault === 'wrong-history' ? [prompt[0], 'other-prompt', ...prompt.slice(2)] : prompt,
        status: { status_str: failed ? 'error' : 'success', completed: !failed, messages: [] },
        outputs: failed ? {} : { [outputNode]: { images: [{
          filename: switches.fault === 'traversal' ? '../unrelated.mp4' : id + '.mp4', subfolder: 'video', type: 'output',
        }], animated: [true] } },
      } });
    }
    if (req.method === 'GET' && path === '/view') {
      const name = url.searchParams.get('filename') ?? '';
      if (!remoteJobs.has(name.replace(/\.mp4$/, '')) || url.searchParams.get('subfolder') !== 'video'
        || url.searchParams.get('type') !== 'output') return json(reply, 404, {});
      if (switches.fault === 'truncated') {
        reply.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': media.length + 1 }); reply.end(media); return;
      }
      const prompt = remoteJobs.get(name.replace(/\.mp4$/, ''))!;
      const bytes = switches.fault === 'large-view' ? Buffer.alloc(12_000) : mediaForPrompt ? mediaForPrompt(prompt[0] - 1) : media;
      if (!bytes) return json(reply, 404, {});
      reply.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': bytes.length }); reply.end(bytes); return;
    }
    return json(reply, 404, {});
  }
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return { origin: 'http://127.0.0.1:' + (server.address() as AddressInfo).port,
    target, modelFolders, token, remoteJobs, uploads, calls, switches, media,
    close: () => new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }) };
}

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
