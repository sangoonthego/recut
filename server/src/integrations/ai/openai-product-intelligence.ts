import { createHash } from 'node:crypto';
import OpenAI from 'openai';
import type { components } from '../../../../contracts/generated/internal-ai';
import {
  ProductIntelligenceConfigurationError,
  ProductIntelligenceOutputError,
  type ProductIntelligenceProvider,
} from './product-intelligence';

type Dto = components['schemas'];

const factsSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    name: { type: 'string' }, brand: { type: 'string' }, category: { enum: ['Skincare', 'Cosmetics'] },
    summary: { type: 'string' }, productType: { type: ['string', 'null'] },
    benefits: { type: 'array', items: { type: 'string' } }, usps: { type: 'array', items: { type: 'string' } },
    ingredients: { type: 'array', items: { type: 'string' } }, claims: { type: 'array', items: { type: 'string' } },
    targetAudience: { type: ['string', 'null'] }, useCases: { type: 'array', items: { type: 'string' } },
    evidence: { type: 'array', items: { type: 'object', additionalProperties: false,
      properties: { field: { type: 'string' }, value: { type: 'string' },
        source: { enum: ['product-input', 'user-claim', 'source-url'] } }, required: ['field', 'value', 'source'] } },
    missingFields: { type: 'array', items: { type: 'string' } },
  },
  required: ['name', 'brand', 'category', 'summary', 'productType', 'benefits', 'usps', 'ingredients', 'claims',
    'targetAudience', 'useCases', 'evidence', 'missingFields'],
} as const;

interface OpenAiFacts extends Omit<Dto['ProductIntelligenceResult']['facts'], 'productType' | 'targetAudience'> {
  productType: string | null;
  targetAudience: string | null;
}

export interface OpenAiProductIntelligenceConfig {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export class OpenAiProductIntelligenceProvider implements ProductIntelligenceProvider {
  private readonly client: OpenAI;
  readonly descriptor;

  constructor(private readonly config: OpenAiProductIntelligenceConfig) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      timeout: config.timeoutMs ?? 30_000,
      maxRetries: 0,
      ...(config.fetch ? { fetch: config.fetch } : {}),
    });
    this.descriptor = {
      provider: 'openai', model: config.model, modelVersion: config.model,
      promptVersion: 'product-profile-openai-v1', configurationVersion: 'responses-structured-v1', simulated: false,
    } as const;
  }

  async analyze(input: Dto['ProductIntelligenceInput']): Promise<Dto['ProductIntelligenceResult']> {
    let outputText: string;
    try {
      const response = await this.client.responses.create({
        model: this.config.model,
        store: false,
        input: [
          { role: 'system', content: 'You extract Beauty/Skincare product facts. Use only supplied input. Never invent claims, ingredients, reviews, prices, efficacy, or audiences. Preserve identity exactly. Put unsupported fields in missingFields and leave their arrays empty. Every returned commercial fact must point to supplied evidence.' },
          { role: 'user', content: JSON.stringify(input.input) },
        ],
        text: { format: { type: 'json_schema', name: 'recut_product_facts', strict: true, schema: factsSchema } },
      });
      outputText = response.output_text;
    } catch (error) {
      const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : undefined;
      if (status && status >= 400 && status < 500 && ![408, 409, 429].includes(status)) {
        throw new ProductIntelligenceConfigurationError('OpenAI rejected the configured request.');
      }
      throw error;
    }
    let parsed: OpenAiFacts;
    try {
      if (!outputText) throw new Error('empty output');
      parsed = JSON.parse(outputText) as OpenAiFacts;
    } catch {
      throw new ProductIntelligenceOutputError('OpenAI returned malformed structured output.');
    }
    const { productType, targetAudience, ...requiredFacts } = parsed;
    const facts: Dto['ProductIntelligenceResult']['facts'] = {
      ...requiredFacts,
      ...(productType ? { productType } : {}),
      ...(targetAudience ? { targetAudience } : {}),
    };
    return {
      taskId: input.taskId,
      facts,
      provenance: {
        provider: this.descriptor.provider,
        modelVersion: this.descriptor.modelVersion,
        promptVersion: this.descriptor.promptVersion,
        configurationVersion: this.descriptor.configurationVersion,
        inputDigest: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
        simulated: false,
        createdAt: new Date().toISOString(),
      },
    };
  }
}
