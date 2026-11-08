import { FakeProductIntelligenceProvider, type ProductIntelligenceProvider } from './product-intelligence';
import { OpenAiProductIntelligenceProvider } from './openai-product-intelligence';
import { QwenProductIntelligenceProvider } from './qwen-product-intelligence';

export function productIntelligenceProvider(env: NodeJS.ProcessEnv = process.env): ProductIntelligenceProvider {
  const selected = env.RECUT_AI_PROVIDER?.trim().toLowerCase() || 'fake';
  if (selected === 'fake') return new FakeProductIntelligenceProvider();
  if (selected === 'groq') {
    const apiKey = env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error('GROQ_API_KEY is required when RECUT_AI_PROVIDER=groq.');
    return new QwenProductIntelligenceProvider({ apiKey, transport: 'groq' });
  }
  if (selected === 'qwen') {
    const apiKey = env.XKIRO_API_KEY?.trim();
    if (!apiKey) throw new Error('XKIRO_API_KEY is required when RECUT_AI_PROVIDER=qwen.');
    return new QwenProductIntelligenceProvider({ apiKey });
  }
  if (selected !== 'openai') throw new Error(`Unsupported RECUT_AI_PROVIDER: ${selected}`);
  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.RECUT_OPENAI_MODEL?.trim();
  if (!apiKey) throw new Error('OPENAI_API_KEY is required when RECUT_AI_PROVIDER=openai.');
  if (!model) throw new Error('RECUT_OPENAI_MODEL is required when RECUT_AI_PROVIDER=openai.');
  return new OpenAiProductIntelligenceProvider({ apiKey, model });
}
