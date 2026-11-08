import type { QwenChatConfig } from '../../../../ai/providers/qwen-chat';

export function modelRouteConfigs(step: 'product' | 'angle' | 'script', env: NodeJS.ProcessEnv): QwenChatConfig[] {
  const xkiro = env.XKIRO_API_KEY?.trim();
  const groq = env.GROQ_API_KEY?.trim();
  const routes: QwenChatConfig[] = [];
  const primary = step === 'product' ? undefined : 'max';
  if (step === 'script' && groq) routes.push({ apiKey: groq, transport: 'groq' });
  if (xkiro) routes.push({ apiKey: xkiro, transport: primary });
  if (step !== 'script' && groq) routes.push({ apiKey: groq, transport: 'groq' });
  if (xkiro) routes.push({ apiKey: xkiro, transport: primary === 'max' ? undefined : 'max' });
  if (!routes.length) throw new Error('Automatic AI routing requires XKIRO_API_KEY or GROQ_API_KEY.');
  return routes.map(config => ({ ...config, routed: true, timeoutMs: 35000 }));
}
