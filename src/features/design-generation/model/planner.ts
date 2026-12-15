import type {
  AssetSpec,
  CampaignAsset,
  CampaignGenerationStatus,
  CampaignInputSnapshot,
  CampaignSpec,
  CollectionSizePreset,
  CreativeTheme,
  CreativeThemeId,
  DerivedGenerationProgress,
  DesignProductProfile,
  MarketingContent,
  ProductReference,
  ProductStepValidation,
  ReferenceCoverageItem,
  SemanticAssetRoleId,
} from './types';
import { MAX_REFERENCE_FILE_BYTES, SUPPORTED_IMAGE_MIME_TYPES } from './types';
import {
  DEMO_MARKETING_CONTENT,
  DEMO_PRODUCT_PROFILE,
  MOCK_CAMPAIGN_ASSET_FIXTURES,
  THEME_COPY_OPENERS,
} from './fixtures';

/**
 * Pure planning, validation, coverage, and progress derivations for Design Generation.
 */

export interface SemanticRoleDefinition {
  roleId: SemanticAssetRoleId;
  title: string;
  shortLabel: string;
  description: string;
  requiresPackagingRef?: boolean;
}

export const SEMANTIC_ROLE_CATALOG: Record<SemanticAssetRoleId, SemanticRoleDefinition> = {
  hero: {
    roleId: 'hero',
    title: 'Product Hero',
    shortLabel: 'Hero',
    description: 'Clean studio centerpiece framing bottle silhouette, dropper, and label legibility.',
  },
  packaging: {
    roleId: 'packaging',
    title: 'Product & Packaging',
    shortLabel: 'Packaging',
    description: 'Coordinated bottle and outer carton composition anchored to your packaging reference.',
    requiresPackagingRef: true,
  },
  lifestyle: {
    roleId: 'lifestyle',
    title: 'Human Cameo / Lifestyle',
    shortLabel: 'Lifestyle',
    description: 'Warm human-scale skincare moment showing authentic routine scale and hold.',
  },
  artistic: {
    roleId: 'artistic',
    title: 'Artistic Shot',
    shortLabel: 'Artistic',
    description: 'Editorial concept frame translating theme materials, shadow play, and atmosphere.',
  },
  texture: {
    roleId: 'texture',
    title: 'Product & Texture',
    shortLabel: 'Texture',
    description: 'Macro dropper and serum droplet study emphasizing lightweight viscosity.',
  },
  'alternate-hero': {
    roleId: 'alternate-hero',
    title: 'Alternate Product View',
    shortLabel: 'Alt View',
    description: 'Secondary editorial product angle used when no packaging reference is available.',
  },
};

export const COLLECTION_PRESET_ROLES: Record<CollectionSizePreset, SemanticAssetRoleId[]> = {
  1: ['hero'],
  3: ['hero', 'lifestyle', 'texture'],
  5: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
};

export const CUSTOMIZABLE_ROLES: SemanticAssetRoleId[] = [
  'hero',
  'packaging',
  'lifestyle',
  'artistic',
  'texture',
];

export function computeReferenceCoverage(
  references: readonly ProductReference[],
): ReferenceCoverageItem[] {
  const countBy = (roles: ProductReference['role'][]) =>
    references.filter((ref) => roles.includes(ref.role)).length;

  const frontCount = countBy(['front']);
  const alternateCount = countBy(['alternate', 'rear']);
  const packagingCount = countBy(['packaging']);
  const textureCount = countBy(['applicator', 'texture']);
  const humanCount = countBy(['human-scale']);

  return [
    {
      key: 'front',
      label: 'Front view',
      covered: frontCount > 0,
      count: frontCount,
      recommendation: 'Add a clean front-view reference for strongest label and silhouette fidelity.',
    },
    {
      key: 'alternate',
      label: 'Alternate angle',
      covered: alternateCount > 0,
      count: alternateCount,
      recommendation: 'Add an alternate or rear angle to improve multi-angle depth.',
    },
    {
      key: 'packaging',
      label: 'Packaging',
      covered: packagingCount > 0,
      count: packagingCount,
      recommendation: 'Add a packaging reference to enable packaging photography.',
    },
    {
      key: 'applicator-texture',
      label: 'Applicator or texture',
      covered: textureCount > 0,
      count: textureCount,
      recommendation: 'Add a dropper or serum texture photo to strengthen macro texture shots.',
    },
    {
      key: 'human-scale',
      label: 'Human scale',
      covered: humanCount > 0,
      count: humanCount,
      recommendation: 'Add an on-skin or hand-held reference to anchor lifestyle scale.',
    },
  ];
}

export function validateProductStep(
  product: DesignProductProfile,
  references: readonly ProductReference[],
): ProductStepValidation {
  const errors: ProductStepValidation['errors'] = {};

  if (references.length === 0) {
    errors.references = 'Add at least one product reference image to continue.';
  }
  if (!product.name.trim()) {
    errors.name = 'Product name is required.';
  }
  if (!product.brand.trim()) {
    errors.brand = 'Brand name is required.';
  }
  if (!product.category.trim()) {
    errors.category = 'Product category is required.';
  }

  return {
    canContinue: Object.keys(errors).length === 0,
    errors,
  };
}

export interface PlannedCampaignResult {
  plannedAssets: AssetSpec[];
  packagingFallbackApplied: boolean;
  coverageWarnings: string[];
}

export function planSemanticAssets(
  spec: CampaignSpec,
  references: readonly ProductReference[],
): PlannedCampaignResult {
  const hasPackagingRef = references.some((ref) => ref.role === 'packaging');
  const hasTextureRef = references.some(
    (ref) => ref.role === 'texture' || ref.role === 'applicator',
  );
  const hasHumanRef = references.some((ref) => ref.role === 'human-scale');

  const baseRoles =
    spec.customRoleIds && spec.customRoleIds.length > 0
      ? spec.customRoleIds
      : COLLECTION_PRESET_ROLES[spec.collectionSize];

  let packagingFallbackApplied = false;
  const coverageWarnings: string[] = [];

  const plannedAssets: AssetSpec[] = baseRoles.map((roleId, index) => {
    if (roleId === 'packaging' && !hasPackagingRef) {
      packagingFallbackApplied = true;
      const fallbackDef = SEMANTIC_ROLE_CATALOG['alternate-hero'];
      return {
        id: `spec-${index + 1}-${fallbackDef.roleId}`,
        roleId: fallbackDef.roleId,
        title: fallbackDef.title,
        shortLabel: fallbackDef.shortLabel,
        description: fallbackDef.description,
        isFallback: true,
        fallbackReason:
          'No packaging reference was supplied — planned as Alternate Product View instead of guessing unseen carton graphics.',
      };
    }

    const def = SEMANTIC_ROLE_CATALOG[roleId];
    return {
      id: `spec-${index + 1}-${def.roleId}`,
      roleId: def.roleId,
      title: def.title,
      shortLabel: def.shortLabel,
      description: def.description,
      requiresPackagingRef: def.requiresPackagingRef,
    };
  });

  if (packagingFallbackApplied) {
    coverageWarnings.push(
      'Packaging reference missing: "Product & Packaging" automatically switched to "Alternate Product View". Add a packaging reference in Step 01 to enable packaging photography.',
    );
  }
  if (plannedAssets.some((item) => item.roleId === 'texture') && !hasTextureRef) {
    coverageWarnings.push(
      'No texture or applicator reference uploaded yet — macro texture styling will rely on your product description.',
    );
  }
  if (plannedAssets.some((item) => item.roleId === 'lifestyle') && !hasHumanRef) {
    coverageWarnings.push(
      'No human-scale reference uploaded yet — lifestyle scale cues will be estimated from standard serum proportions.',
    );
  }

  return {
    plannedAssets,
    packagingFallbackApplied,
    coverageWarnings,
  };
}

export function computeCampaignInputFingerprint(params: {
  campaignName: string;
  product: DesignProductProfile;
  references: readonly ProductReference[];
  themeId: CreativeThemeId;
  spec: CampaignSpec;
}): string {
  const { campaignName, product, references, themeId, spec } = params;
  const planned = planSemanticAssets(spec, references);
  return JSON.stringify({
    campaignName: campaignName.trim(),
    product: {
      name: product.name.trim(),
      brand: product.brand.trim(),
      category: product.category.trim(),
      description: product.description.trim(),
      benefits: product.benefits.map((b) => b.trim()),
      visualAttributes: product.visualAttributes.map((v) => v.trim()),
    },
    references: references.map((ref) => ({
      id: ref.id,
      role: ref.role,
      isPrimary: ref.isPrimary,
    })),
    themeId,
    collectionSize: spec.collectionSize,
    includeMarketingContent: spec.includeMarketingContent,
    roles: planned.plannedAssets.map((a) => a.roleId),
  });
}

export function createCampaignInputSnapshot(params: {
  campaignName: string;
  product: DesignProductProfile;
  references: readonly ProductReference[];
  themeId: CreativeThemeId;
  spec: CampaignSpec;
  nowIso?: string;
}): CampaignInputSnapshot {
  const { campaignName, product, references, themeId, spec } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const planned = planSemanticAssets(spec, references);
  const primaryRef = references.find((ref) => ref.isPrimary) ?? references[0] ?? null;

  return {
    snapshotId: `snap-${nowIso.replace(/[^0-9]/g, '').slice(0, 14)}-${planned.plannedAssets.length}`,
    capturedAt: nowIso,
    fingerprint: computeCampaignInputFingerprint({
      campaignName,
      product,
      references,
      themeId,
      spec,
    }),
    campaignName: campaignName.trim() || `${product.brand.trim()} — ${product.name.trim()}`,
    product: {
      ...product,
      benefits: [...product.benefits],
      visualAttributes: [...product.visualAttributes],
      colorPalette: product.colorPalette.map((item) => ({ ...item })),
    },
    primaryReferenceId: primaryRef?.id ?? null,
    referenceIds: references.map((ref) => ref.id),
    referenceCount: references.length,
    themeId,
    collectionSize: spec.collectionSize,
    dimensions: { ...spec.dimensions },
    includeMarketingContent: spec.includeMarketingContent,
    plannedAssets: planned.plannedAssets,
  };
}

export function createInitialCampaignAssets(
  snapshot: CampaignInputSnapshot,
): CampaignAsset[] {
  return snapshot.plannedAssets.map((specItem, index) => {
    const fixture = MOCK_CAMPAIGN_ASSET_FIXTURES[specItem.roleId];
    return {
      id: `asset-${snapshot.snapshotId}-${index + 1}`,
      specId: specItem.id,
      roleId: specItem.roleId,
      title: specItem.title,
      shortLabel: specItem.shortLabel,
      description: specItem.description,
      status: 'queued',
      imageUrl: null,
      placeholderNote: fixture.placeholderNote,
      width: snapshot.dimensions.width,
      height: snapshot.dimensions.height,
      format: fixture.format,
      includedInExport: true,
      generationCount: 0,
      isFallback: specItem.isFallback,
      fallbackReason: specItem.fallbackReason,
    };
  });
}

export function deriveGenerationProgress(
  assets: readonly CampaignAsset[],
): DerivedGenerationProgress {
  const total = assets.length;
  if (total === 0) {
    return {
      total: 0,
      completed: 0,
      failed: 0,
      generating: 0,
      queued: 0,
      cancelled: 0,
      settled: 0,
      percent: 0,
      status: 'idle',
    };
  }

  let completed = 0;
  let failed = 0;
  let generating = 0;
  let queued = 0;
  let cancelled = 0;

  for (const asset of assets) {
    if (asset.status === 'completed') completed += 1;
    else if (asset.status === 'failed') failed += 1;
    else if (asset.status === 'generating') generating += 1;
    else if (asset.status === 'queued') queued += 1;
    else if (asset.status === 'cancelled') cancelled += 1;
  }

  const settled = completed + failed + cancelled;
  const percent = Math.round((completed / total) * 100);

  let status: CampaignGenerationStatus;
  if (generating > 0) {
    status = 'generating';
  } else if (queued > 0 && settled === 0) {
    status = 'queued';
  } else if (queued > 0) {
    status = 'generating';
  } else if (completed === total) {
    status = 'completed';
  } else if (cancelled === total) {
    status = 'cancelled';
  } else if (failed === total) {
    status = 'failed';
  } else if (completed > 0 && (failed > 0 || cancelled > 0)) {
    status = 'partial';
  } else if (cancelled > 0) {
    status = 'cancelled';
  } else {
    status = 'idle';
  }

  return {
    total,
    completed,
    failed,
    generating,
    queued,
    cancelled,
    settled,
    percent,
    status,
  };
}

export function isKnownDemoProduct(product: DesignProductProfile): boolean {
  const normalizedName = product.name.trim().toLowerCase();
  const normalizedBrand = product.brand.trim().toLowerCase();
  return (
    (normalizedBrand === '' || normalizedBrand.includes('good molecules')) &&
    (normalizedName === '' ||
      normalizedName.includes('discoloration') ||
      normalizedName.includes('good molecules'))
  );
}

export function buildGroundedMarketingContent(
  product: DesignProductProfile,
  theme: CreativeTheme,
  version: number,
): MarketingContent {
  const isDefaultDemo =
    product.brand.trim().toLowerCase() === DEMO_PRODUCT_PROFILE.brand.toLowerCase() &&
    product.name.trim().toLowerCase() === DEMO_PRODUCT_PROFILE.name.toLowerCase() &&
    theme.id === 'botanical-editorial' &&
    version === 1;

  if (isDefaultDemo) {
    return {
      ...DEMO_MARKETING_CONTENT,
      hashtags: [...DEMO_MARKETING_CONTENT.hashtags],
    };
  }

  const openers = THEME_COPY_OPENERS[theme.id];
  const headline = openers[(Math.max(1, version) - 1) % openers.length];
  const brand = product.brand.trim() || 'Your Brand';
  const productName = product.name.trim() || 'Skincare Essential';
  const category = product.category.trim().toLowerCase() || 'skincare product';
  const confirmedBenefits = product.benefits
    .map((item) => item.trim())
    .filter(Boolean);

  const benefitSentence =
    confirmedBenefits.length >= 2
      ? `${confirmedBenefits[0]}. ${confirmedBenefits[1]}.`
      : confirmedBenefits.length === 1
        ? `${confirmedBenefits[0]}.`
        : product.description.trim() ||
          `A focused ${category} presented in ${theme.displayName} art direction.`;

  const captionTemplates = [
    `Introducing ${brand} ${productName} — framed in a ${theme.displayName} campaign aesthetic. ${benefitSentence}`,
    `Discover ${brand} ${productName} in our ${theme.displayName} collection. ${benefitSentence}`,
    `Built for everyday routines: ${brand} ${productName}. ${benefitSentence}`,
  ];

  const caption = captionTemplates[(Math.max(1, version) - 1) % captionTemplates.length];
  const ctaOptions = [
    `Explore ${productName}`,
    `Shop ${brand} ${productName}`,
    `Learn more about ${productName}`,
  ];
  const cta = ctaOptions[(Math.max(1, version) - 1) % ctaOptions.length];

  const slugTag = (value: string) =>
    `#${value.replace(/[^a-zA-Z0-9]+/g, '').slice(0, 28)}`;

  const hashtags = Array.from(
    new Set(
      [
        slugTag(brand),
        slugTag(productName),
        slugTag(theme.displayName),
        '#SkincareCampaign',
        '#BeautyPhotography',
      ].filter((tag) => tag.length > 1),
    ),
  );

  return {
    headline,
    caption,
    cta,
    hashtags,
    version,
    isMockDefault: false,
    updatedAt: new Date().toISOString(),
  };
}

export interface FileValidationResult {
  valid: boolean;
  reason?: string;
  fingerprint: string;
}

export function validateReferenceFile(
  file: { name: string; type: string; size: number },
  existingReferences: readonly ProductReference[],
): FileValidationResult {
  const fingerprint = `${file.name.toLowerCase()}::${file.size}`;

  if (
    !SUPPORTED_IMAGE_MIME_TYPES.includes(
      file.type as (typeof SUPPORTED_IMAGE_MIME_TYPES)[number],
    )
  ) {
    return {
      valid: false,
      reason: `"${file.name}" is not a supported image format. Use JPG, PNG, or WebP.`,
      fingerprint,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      reason: `"${file.name}" appears to be empty.`,
      fingerprint,
    };
  }

  if (file.size > MAX_REFERENCE_FILE_BYTES) {
    return {
      valid: false,
      reason: `"${file.name}" exceeds the 10 MB reference limit.`,
      fingerprint,
    };
  }

  const duplicate = existingReferences.some(
    (ref) =>
      ref.fileFingerprint === fingerprint ||
      (ref.fileName && ref.fileName.toLowerCase() === file.name.toLowerCase()),
  );

  if (duplicate) {
    return {
      valid: false,
      reason: `"${file.name}" is already in your Reference Library.`,
      fingerprint,
    };
  }

  return { valid: true, fingerprint };
}

export function formatFileSlug(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'recut-design-campaign';
}
