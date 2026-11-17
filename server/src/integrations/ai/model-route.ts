import type { QwenChatConfig } from '../../../../ai/providers/qwen-chat';

export interface AutoRouteKeys {
  readonly xkiro?: string;
  readonly groq?: string;
}

export function orderedModelRouteConfigs(
  step: 'product' | 'angle' | 'script',
  keys: AutoRouteKeys,
): QwenChatConfig[] {
  const xkiro = keys.xkiro?.trim();
  const groq = keys.groq?.trim();
  const routes: QwenChatConfig[] = [];
  const primary = step === 'product' ? undefined : 'max';
  if (step === 'script' && groq) routes.push({ apiKey: groq, transport: 'groq' });
  if (xkiro) routes.push({ apiKey: xkiro, transport: primary });
  if (step !== 'script' && groq) routes.push({ apiKey: groq, transport: 'groq' });
  if (xkiro) routes.push({ apiKey: xkiro, transport: primary === 'max' ? undefined : 'max' });
  return routes.map(config => ({ ...config, routed: true, timeoutMs: 35000 }));
}

export function modelRouteConfigs(step: 'product' | 'angle' | 'script', env: NodeJS.ProcessEnv): QwenChatConfig[] {
  const routes = orderedModelRouteConfigs(step, {
    xkiro: env.XKIRO_API_KEY,
    groq: env.GROQ_API_KEY,
  });
  if (!routes.length) throw new Error('Automatic AI routing requires XKIRO_API_KEY or GROQ_API_KEY.');
  return routes;
}
