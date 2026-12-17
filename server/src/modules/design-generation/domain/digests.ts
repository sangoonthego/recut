import { createHash } from 'node:crypto';
import type {
  DesignBaseProduct,
  DesignCampaignPlan,
  DesignCreativeContext,
  DesignLocale,
  DesignRoleAssignment,
  DesignSettings,
  DesignWorkerRequest,
  ImageGenerationSpec,
} from './model';

/**
 * RFC 8785 / contracts.mjs compatible JSON canonicalization:
 * - Object keys sorted by UTF-16 code unit order (`Object.keys(obj).sort()`).
 * - Undefined object properties omitted (unlike shared/kernel/canonical-json.ts).
 * - Finite numbers normalized (no -0, NaN or Infinity).
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error('Cannot canonicalize non-finite number.');
    }
    return Object.is(value, -0) ? '0' : JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => (item === undefined ? 'null' : canonicalJson(item)));
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries: string[] = [];
    for (const key of Object.keys(record).sort()) {
      const entryValue = record[key];
      if (entryValue === undefined) continue;
      entries.push(`${JSON.stringify(key)}:${canonicalJson(entryValue)}`);
    }
    return `{${entries.join(',')}}`;
  }
  throw new Error(`Unsupported canonical JSON value type: ${typeof value}`);
}

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function canonicalDigest(value: unknown): string {
  return sha256Hex(canonicalJson(value));
}

export function textDigest(text: string): string {
  return sha256Hex(text);
}

export function specDigest(
  spec: Omit<ImageGenerationSpec, 'specDigest'> & { readonly specDigest?: string },
): string {
  const { specDigest: _omitted, ...rest } = spec;
  void _omitted;
  return canonicalDigest(rest);
}

export function workerRequestDigest(
  request: Omit<DesignWorkerRequest, 'requestDigest'> & { readonly requestDigest?: string },
): string {
  const { requestDigest: _omitted, ...rest } = request;
  void _omitted;
  return canonicalDigest(rest);
}

export function planDigest(plan: DesignCampaignPlan): string {
  return canonicalDigest(plan);
}

export function snapshotDigest(
  context: Omit<DesignCreativeContext, 'snapshotDigest'> & { readonly snapshotDigest?: string },
): string {
  const { snapshotDigest: _omitted, ...rest } = context;
  void _omitted;
  return canonicalDigest(rest);
}

export interface IdentityDigestInput {
  readonly product: Pick<
    DesignBaseProduct,
    | 'id'
    | 'name'
    | 'brand'
    | 'category'
    | 'description'
    | 'sourceUrl'
    | 'productType'
    | 'benefits'
    | 'ingredients'
    | 'claims'
    | 'targetAudience'
  >;
  readonly primaryMediaId: string | null;
  readonly references: readonly { readonly mediaId: string; readonly sha256: string }[];
  readonly locale?: DesignLocale;
}

export function identityDigest(input: IdentityDigestInput): string {
  return canonicalDigest({
    locale: input.locale ?? 'vi-VN',
    primaryMediaId: input.primaryMediaId,
    product: {
      id: input.product.id,
      name: input.product.name,
      brand: input.product.brand,
      category: input.product.category,
      description: input.product.description,
      sourceUrl: input.product.sourceUrl ?? null,
      productType: input.product.productType ?? null,
      benefits: [...input.product.benefits],
      ingredients: [...input.product.ingredients],
      claims: [...input.product.claims],
      targetAudience: input.product.targetAudience ?? null,
    },
    references: input.references.map((ref) => ({
      mediaId: ref.mediaId,
      sha256: ref.sha256,
    })),
  });
}

export interface EligibilityDigestPolicy {
  readonly available: boolean;
  readonly supportedRoles: readonly string[];
  readonly maxReferences: number;
  readonly requireTextureRef: boolean;
  readonly requireScaleRef: boolean;
}

export interface EligibilityDigestInput {
  readonly draftRevision: number;
  readonly identityDigest: string;
  readonly analysisId: string | null;
  readonly visualProfileId: string | null;
  readonly settings: DesignSettings;
  readonly workerPolicy: EligibilityDigestPolicy;
  readonly assignments: readonly DesignRoleAssignment[];
}

export function eligibilityDigest(input: EligibilityDigestInput): string {
  return canonicalDigest({
    analysisId: input.analysisId,
    assignments: input.assignments,
    draftRevision: input.draftRevision,
    identityDigest: input.identityDigest,
    settings: input.settings,
    visualProfileId: input.visualProfileId,
    workerPolicy: input.workerPolicy,
  });
}
