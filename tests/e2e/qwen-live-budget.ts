import { lstat, open, realpath } from 'node:fs/promises';
import path from 'node:path';

type Stage = 'product' | 'angle' | 'script';
type Options = { directory: string; enabled: boolean; transport: typeof fetch; allowedStages?: readonly Stage[] };

function requestStage(input: RequestInfo | URL, init?: RequestInit): Stage {
  const rawUrl = input instanceof Request ? input.url : String(input);
  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'api.xkiro.com' || url.port || url.username || url.password
    || url.pathname !== '/v1/chat/completions' || url.search || url.hash || init?.method !== 'POST'
    || typeof init.body !== 'string') throw new Error('Unexpected live AI request.');
  let body: unknown;
  try { body = JSON.parse(init.body); } catch { throw new Error('Unexpected live AI request.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Unexpected live AI request.');
  const data = body as Record<string, unknown>;
  if (data.model !== 'qwen/qwen3.8-omni-flash:free' || !Array.isArray(data.messages))
    throw new Error('Unexpected live AI request.');
  const system = data.messages[0] as { role?: unknown; content?: unknown } | undefined;
  if (system?.role !== 'system' || typeof system.content !== 'string') throw new Error('Unexpected live AI request.');
  if (system.content.startsWith('You analyze a Beauty/Skincare product brief.')) return 'product';
  if (system.content.startsWith('Select exactly three distinct eligible template types')) return 'angle';
  if (system.content.includes('Return only the ControlScriptContent JSON object.')) return 'script';
  throw new Error('Unexpected live AI request.');
}

/** Atomically consumes an OS-temporary stage claim before the provider receives anything. */
export function createBudgetedQwenFetch({ directory, enabled, transport, allowedStages }: Options): typeof fetch {
  const root = path.resolve(directory);
  return async (input, init) => {
    if (!enabled) throw new Error('Live Qwen calls are not enabled.');
    const stage = requestStage(input, init);
    if (allowedStages && !allowedStages.includes(stage)) throw new Error('This Qwen stage is not authorized.');
    const stat = await lstat(root);
    if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(root) !== root)
      throw new Error('Invalid live Qwen budget directory.');
    const claim = await open(path.join(root, `${stage}.claim`), 'wx', 0o600);
    try { await claim.writeFile(`${stage}\n`); await claim.sync(); }
    finally { await claim.close(); }
    return transport(input, init);
  };
}
