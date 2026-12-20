/**
 * Immutable reproducible baseline for Product Understanding V1 prior to the
 * Product Intelligence V2 upgrade (RECUT-DG-STEP1-PRODUCT-INTELLIGENCE-V2-03).
 *
 * Preserved solely for isolated V1-vs-V2 comparative evaluation in Prompt 04.
 * Not exposed as a user-facing mode selector and never used to rewrite historical records.
 */

import { sha256Hex } from './digests';

export const PRODUCT_UNDERSTANDING_V1_SYSTEM_PROMPT = [
  'Inspect the supplied representative product photo(s) in order. Use concise Vietnamese values (except canonical category) and brief observations (under 15 words each). No invented claims, ingredients, or benefits.',
  'Return {facts:[{factId,field,value,origin,evidence:[{mediaId,observation}]}],references:[{mediaId,roles,identityMatch,quality,evidence:[{mediaId,observation}]}],missingFields:[]}.',
  'Origin OBSERVED or INFERRED. Allowed fields: name, brand, category, summary, productType, container, label, packaging, cap, materials, colors.',
  'If emitting category, use ONLY "Skincare" or "Cosmetics". Never overwrite user product identity with unsupported guesses.',
  'Return exactly one references entry per supplied mediaId in mediaIds. Use the exact supplied mediaId string (such as IMG_1, IMG_2) in every mediaId and evidence[].mediaId field—never filenames or invented IDs.',
  'Roles: FRONT, ALTERNATE, PACKAGING, HUMAN_SCALE, APPLICATOR, TEXTURE or UNCLASSIFIED. Use PACKAGING only when an outer retail box or carton is visibly shown, not for a standalone bottle.',
  'identityMatch: MATCH, MISMATCH or UNKNOWN. quality: USABLE, LIMITED or UNUSABLE. missingFields must use only allowed fields.',
].join(' ');

export interface V1ProductUnderstandingUserPayload {
  readonly name: string;
  readonly brand: string;
  readonly category: 'Skincare' | 'Cosmetics';
  readonly description: string;
  readonly primaryMediaId: string | null;
  readonly mediaIds: readonly string[];
}

export interface V1HistoricalBenchmarkSample {
  readonly caseId: string;
  readonly submittedReferences: number;
  readonly selectedReferences: number;
  readonly transmittedImages: number;
  readonly httpStatus: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
  readonly providerInferenceDurationMs: number;
  readonly endToEndDurationMs: number;
  readonly factCount: number;
  readonly notes: string;
}

/**
 * Builds the exact V1 user-message JSON payload for an isolated V1 vs V2 comparison
 * using the same selected representative references.
 */
export function buildV1ProductUnderstandingUserPayload(input: {
  readonly product: {
    readonly name: string;
    readonly brand: string;
    readonly category: 'Skincare' | 'Cosmetics';
    readonly description: string;
  };
  readonly primaryMediaId: string;
  readonly references: readonly { readonly mediaId: string }[];
}): V1ProductUnderstandingUserPayload {
  const aliases = input.references.map((_r, idx) => `IMG_${idx + 1}`);
  const primaryIdx = input.references.findIndex((r) => r.mediaId === input.primaryMediaId);
  return {
    name: input.product.name,
    brand: input.product.brand,
    category: input.product.category,
    description: input.product.description,
    primaryMediaId: primaryIdx >= 0 ? aliases[primaryIdx]! : aliases[0] ?? null,
    mediaIds: aliases,
  };
}

export const PRODUCT_UNDERSTANDING_V1_BASELINE = {
  version: 'product-understanding.v1',
  sourceCommitHead: 'c14b787f247524339567c2de7a7f0018966b9975',
  systemPrompt: PRODUCT_UNDERSTANDING_V1_SYSTEM_PROMPT,
  systemPromptSha256: sha256Hex(PRODUCT_UNDERSTANDING_V1_SYSTEM_PROMPT),
  schemaContractPath: 'contracts/schemas/design-generation-ai-v1.json#/$defs/ProductUnderstandingResult',
  normalizationModulePath: 'server/src/app/composition/product-understanding-batching.ts',
  referenceSelectionVersion: 'lightweight-ref-select.v1',
  providerConfig: {
    provider: 'groq',
    protocol: 'openai_chat_completions',
    model: 'qwen/qwen3.8-27b',
    maxSelectedImages: 2,
    twoImageMaxSidePx: 768,
    jpegQuality: 84,
    maxOutputTokens: 2800,
    normalProviderRequests: 1,
  },
  userPromptProjectionRules: [
    'Fields sent: { name, brand, category, description, primaryMediaId, mediaIds }',
    'mediaIds use deterministic positional aliases IMG_1..IMG_k matching transmitted image order',
    'Normalization remaps IMG_k aliases back to canonical mediaIds without fabricating multi-image provenance',
  ],
  historicalHostedMeasurements: [
    {
      caseId: 'E2E-01 (1 ref)',
      submittedReferences: 1,
      selectedReferences: 1,
      transmittedImages: 1,
      httpStatus: 200,
      inputTokens: 1652,
      outputTokens: 852,
      totalTokens: 2504,
      providerInferenceDurationMs: 2412,
      endToEndDurationMs: 3407,
      factCount: 8,
      notes: 'Good Molecules Discoloration Correcting Serum; serum036.jpg; 8 grounded Vietnamese facts.',
    },
    {
      caseId: 'E2E-02 (2 distinct refs)',
      submittedReferences: 2,
      selectedReferences: 2,
      transmittedImages: 2,
      httpStatus: 200,
      inputTokens: 2938,
      outputTokens: 1289,
      totalTokens: 4227,
      providerInferenceDurationMs: 3822,
      endToEndDurationMs: 4777,
      factCount: 9,
      notes: 'serum036.jpg + serum035.jpg; 9 grounded Vietnamese facts; missingFields=[materials, colors].',
    },
    {
      caseId: 'E2E-03+05 (5 refs incl. exact dup)',
      submittedReferences: 5,
      selectedReferences: 2,
      transmittedImages: 2,
      httpStatus: 200,
      inputTokens: 2938,
      outputTokens: 1118,
      totalTokens: 4056,
      providerInferenceDurationMs: 3081,
      endToEndDurationMs: 5283,
      factCount: 9,
      notes: 'Exact duplicate excluded as EXACT_DUPLICATE; observed French locale drift on 6 visual fact values.',
    },
    {
      caseId: 'E2E-04 (10 refs, attempt 2)',
      submittedReferences: 10,
      selectedReferences: 2,
      transmittedImages: 2,
      httpStatus: 200,
      inputTokens: 2938,
      outputTokens: 1309,
      totalTokens: 4247,
      providerInferenceDurationMs: 4093,
      endToEndDurationMs: 6971,
      factCount: 9,
      notes: 'Selected serum036.jpg + 05_texture.png; 9 grounded Vietnamese facts; unlocked Step 2 TEXTURE.',
    },
  ] satisfies readonly V1HistoricalBenchmarkSample[],
} as const;
