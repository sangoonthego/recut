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
  ProductionViewMode,
  ReferenceCoverageItem,
  SemanticAssetRoleId,
} from './types';
import { MAX_REFERENCE_FILE_BYTES, SUPPORTED_IMAGE_MIME_TYPES } from './types';
import {
  DEMO_MARKETING_CONTENT,
  DEMO_PRODUCT_PROFILE,
  MOCK_CAMPAIGN_ASSET_FIXTURES,
  THEME_COPY_OPENERS,
  type MockAssetFixtureSpec,
} from './fixtures';
import { getCreativeThemeById } from './theme-registry';

/**
 * Pure planning, validation, coverage, title derivation, and progress rules
 * for Design Generation.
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
    title: 'Ảnh chủ đạo',
    shortLabel: 'Chủ đạo',
    description:
      'Khung hình trung tâm làm nổi bật dáng chai, ống nhỏ giọt và nhãn sản phẩm sắc nét.',
  },
  packaging: {
    roleId: 'packaging',
    title: 'Sản phẩm và bao bì',
    shortLabel: 'Bao bì',
    description:
      'Khung hình kết hợp chai sản phẩm và hộp giấy bán lẻ đồng bộ từ ảnh bao bì.',
    requiresPackagingRef: true,
  },
  lifestyle: {
    roleId: 'lifestyle',
    title: 'Lifestyle',
    shortLabel: 'Lifestyle',
    description: 'Ảnh sản phẩm trong bối cảnh đời sống với tỷ lệ cầm tay tự nhiên.',
  },
  artistic: {
    roleId: 'artistic',
    title: 'Ảnh nghệ thuật',
    shortLabel: 'Nghệ thuật',
    description:
      'Khung hình sáng tạo truyền tải không khí, chất liệu và ánh sáng của phong cách đã chọn.',
  },
  texture: {
    roleId: 'texture',
    title: 'Sản phẩm và kết cấu',
    shortLabel: 'Kết cấu',
    description:
      'Góc cận cảnh chai sản phẩm, ống nhỏ giọt và kết cấu serum mỏng nhẹ.',
  },
  'alternate-hero': {
    roleId: 'alternate-hero',
    title: 'Góc nhìn khác',
    shortLabel: 'Góc khác',
    description:
      'Góc chụp sản phẩm bổ sung thay thế khi chưa có ảnh hộp bao bì.',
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

/**
 * Normalizes persisted or legacy view-mode values safely after removing Focus View.
 * Any legacy 'focus' or unknown mode gracefully falls back to 'gallery'.
 */
export function normalizeProductionViewMode(mode: unknown): ProductionViewMode {
  return mode === 'post-preview' ? 'post-preview' : 'gallery';
}

/**
 * Derives campaign display title cleanly:
 * - Preserves manual user-defined titles verbatim.
 * - Otherwise synchronizes automatically with Brand + active Theme display name.
 */
export function deriveCampaignTitle(
  product: Pick<DesignProductProfile, 'brand' | 'name'>,
  theme: Pick<CreativeTheme, 'displayName'>,
  customCampaignTitle: string | null,
): string {
  const trimmedCustom = customCampaignTitle?.trim();
  if (trimmedCustom) return trimmedCustom;
  const brandOrProduct =
    product.brand.trim() || product.name.trim() || 'Chiến dịch chưa đặt tên';
  return `${brandOrProduct} — ${theme.displayName}`;
}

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
      label: 'Mặt trước',
      covered: frontCount > 0,
      count: frontCount,
      recommendation: 'Thêm ảnh chụp thẳng mặt trước để giữ rõ dáng chai và nhãn sản phẩm.',
    },
    {
      key: 'alternate',
      label: 'Góc khác',
      covered: alternateCount > 0,
      count: alternateCount,
      recommendation: 'Thêm một góc chụp khác để tăng độ nhất quán cho bộ ảnh.',
    },
    {
      key: 'packaging',
      label: 'Bao bì',
      covered: packagingCount > 0,
      count: packagingCount,
      recommendation: 'Thêm ảnh bao bì để mở khóa loại ảnh Sản phẩm và bao bì.',
    },
    {
      key: 'applicator-texture',
      label: 'Kết cấu',
      covered: textureCount > 0,
      count: textureCount,
      recommendation: 'Thêm ảnh cận cảnh kết cấu hoặc ống nhỏ giọt để làm phong phú ảnh chi tiết.',
    },
    {
      key: 'human-scale',
      label: 'Trên da',
      covered: humanCount > 0,
      count: humanCount,
      recommendation: 'Thêm ảnh cầm tay hoặc thử trên da để tự nhiên hơn ở ảnh Lifestyle.',
    },
  ];
}

export function validateProductStep(
  product: DesignProductProfile,
  references: readonly ProductReference[],
): ProductStepValidation {
  const errors: ProductStepValidation['errors'] = {};

  if (references.length === 0) {
    errors.references = 'Vui lòng thêm ít nhất một hình ảnh sản phẩm để tiếp tục.';
  }
  if (!product.name.trim()) {
    errors.name = 'Vui lòng nhập tên sản phẩm.';
  }
  if (!product.brand.trim()) {
    errors.brand = 'Vui lòng nhập tên thương hiệu.';
  }
  if (!product.category.trim()) {
    errors.category = 'Vui lòng nhập danh mục sản phẩm.';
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
          'Chưa có ảnh bao bì — hệ thống tự chuyển sang Góc nhìn khác để không suy đoán thiết kế hộp.',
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
      'Chưa có ảnh bao bì: "Sản phẩm và bao bì" được chuyển sang "Góc nhìn khác". Thêm ảnh bao bì ở bước 01 nếu muốn tạo ảnh hộp sản phẩm.',
    );
  }
  if (plannedAssets.some((item) => item.roleId === 'texture') && !hasTextureRef) {
    coverageWarnings.push(
      'Chưa có ảnh kết cấu hoặc đầu lấy sản phẩm — ảnh chi tiết sẽ dựa trên mô tả sản phẩm của bạn.',
    );
  }
  if (plannedAssets.some((item) => item.roleId === 'lifestyle') && !hasHumanRef) {
    coverageWarnings.push(
      'Chưa có ảnh thử trên da — ảnh Lifestyle sẽ sử dụng tỷ lệ chai tiêu chuẩn.',
    );
  }

  return {
    plannedAssets,
    packagingFallbackApplied,
    coverageWarnings,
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

/**
 * Deterministic mock fixture resolver for Demo Mode:
 * - Always displays bundled 1024x1024 Good Molecules campaign photography (Cell 13 · 7103a042274d)
 *   so Gallery, Lightbox, and Post Preview show real product campaign shots instead of empty text boxes.
 * - Preserves truthful provenance (`fixtureOrigin` + `placeholderNote`) distinguishing exact
 *   Botanical Editorial offline renders from Demo Mode theme/custom-product previews.
 */
export function resolveMockAssetFixture(
  snapshot: CampaignInputSnapshot,
  roleId: SemanticAssetRoleId,
): MockAssetFixtureSpec {
  const theme = getCreativeThemeById(snapshot.themeId);
  const baseFixture = MOCK_CAMPAIGN_ASSET_FIXTURES[roleId];

  if (snapshot.isKnownDemoProduct && snapshot.themeId === 'botanical-editorial') {
    return baseFixture;
  }

  if (!snapshot.isKnownDemoProduct) {
    return {
      imageUrl: baseFixture.imageUrl,
      fixtureOrigin: 'custom-product-placeholder',
      campaignExperimentId: baseFixture.campaignExperimentId,
      placeholderNote: `Kết quả minh họa ở Chế độ Demo cho ${snapshot.product.brand || 'sản phẩm của bạn'}: đang hiển thị bộ ảnh mẫu Good Molecules (Cell 13 · 7103a042274d) vì chưa kết nối tạo ảnh AI trực tiếp.`,
      format: baseFixture.format,
    };
  }

  return {
    imageUrl: baseFixture.imageUrl,
    fixtureOrigin: 'theme-illustrative-placeholder',
    campaignExperimentId: baseFixture.campaignExperimentId,
    placeholderNote: `Kết quả minh họa ở Chế độ Demo cho phong cách ${theme.displayName}: đang sử dụng bộ ảnh nghiên cứu ngoại tuyến Good Molecules (Cell 13 · 7103a042274d) khi chưa kết nối tạo ảnh theo từng phong cách.`,
    format: baseFixture.format,
  };
}

export function computeCampaignInputFingerprint(params: {
  customCampaignTitle: string | null;
  product: DesignProductProfile;
  references: readonly ProductReference[];
  themeId: CreativeThemeId;
  spec: CampaignSpec;
}): string {
  const { customCampaignTitle, product, references, themeId, spec } = params;
  const theme = getCreativeThemeById(themeId);
  const resolvedTitle = deriveCampaignTitle(product, theme, customCampaignTitle);
  const planned = planSemanticAssets(spec, references);

  return JSON.stringify({
    campaignName: resolvedTitle,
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
  customCampaignTitle: string | null;
  product: DesignProductProfile;
  references: readonly ProductReference[];
  themeId: CreativeThemeId;
  spec: CampaignSpec;
  nowIso?: string;
}): CampaignInputSnapshot {
  const { customCampaignTitle, product, references, themeId, spec } = params;
  const nowIso = params.nowIso ?? new Date().toISOString();
  const theme = getCreativeThemeById(themeId);
  const resolvedTitle = deriveCampaignTitle(product, theme, customCampaignTitle);
  const planned = planSemanticAssets(spec, references);
  const primaryRef = references.find((ref) => ref.isPrimary) ?? references[0] ?? null;

  return {
    snapshotId: `snap-${nowIso.replace(/[^0-9]/g, '').slice(0, 14)}-${planned.plannedAssets.length}`,
    capturedAt: nowIso,
    fingerprint: computeCampaignInputFingerprint({
      customCampaignTitle,
      product,
      references,
      themeId,
      spec,
    }),
    campaignName: resolvedTitle,
    isCustomTitle: Boolean(customCampaignTitle?.trim()),
    product: {
      ...product,
      benefits: [...product.benefits],
      visualAttributes: [...product.visualAttributes],
      colorPalette: product.colorPalette.map((item) => ({ ...item })),
    },
    isKnownDemoProduct: isKnownDemoProduct(product),
    primaryReferenceId: primaryRef?.id ?? null,
    primaryReferenceUrl: primaryRef?.imageUrl ?? null,
    referenceIds: references.map((ref) => ref.id),
    referenceCount: references.length,
    themeId,
    themeDisplayName: theme.displayName,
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
    const fixture = resolveMockAssetFixture(snapshot, specItem.roleId);
    return {
      id: `asset-${snapshot.snapshotId}-${index + 1}`,
      specId: specItem.id,
      roleId: specItem.roleId,
      title: specItem.title,
      shortLabel: specItem.shortLabel,
      description: specItem.description,
      status: 'queued',
      imageUrl: null,
      fixtureOrigin: fixture.fixtureOrigin,
      campaignExperimentId: fixture.campaignExperimentId,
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
  const brand = product.brand.trim() || 'Thương hiệu của bạn';
  const productName = product.name.trim() || 'Sản phẩm Skincare';
  const category = product.category.trim().toLowerCase() || 'sản phẩm chăm sóc da';
  const confirmedBenefits = product.benefits
    .map((item) => item.trim())
    .filter(Boolean);

  const benefitSentence =
    confirmedBenefits.length >= 2
      ? `${confirmedBenefits[0]}. ${confirmedBenefits[1]}.`
      : confirmedBenefits.length === 1
        ? `${confirmedBenefits[0]}.`
        : product.description.trim() ||
          `Dòng ${category} được thể hiện theo phong cách ${theme.displayName}.`;

  const captionTemplates = [
    `Giới thiệu ${brand} ${productName} theo phong cách ${theme.displayName}. ${benefitSentence}`,
    `Khám phá ${brand} ${productName} trong bộ ảnh ${theme.displayName}. ${benefitSentence}`,
    `Đồng hành cùng chu trình skincare mỗi ngày với ${brand} ${productName}. ${benefitSentence}`,
  ];

  const caption = captionTemplates[(Math.max(1, version) - 1) % captionTemplates.length];
  const ctaOptions = [
    `Khám phá ngay ${productName}`,
    `Tìm hiểu thêm về ${brand} ${productName}`,
    `Xem chi tiết ${productName}`,
  ];
  const cta = ctaOptions[(Math.max(1, version) - 1) % ctaOptions.length];

  const slugTag = (value: string) => {
    const ascii = value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D');
    return `#${ascii.replace(/[^a-zA-Z0-9]+/g, '').slice(0, 28)}`;
  };

  const hashtags = Array.from(
    new Set(
      [
        slugTag(brand),
        slugTag(productName),
        slugTag(theme.displayName),
        '#SkincareHangNgay',
        '#ChienDichQuangCao',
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
      reason: `Định dạng ảnh "${file.name}" chưa được hỗ trợ. Vui lòng chọn JPG, PNG hoặc WebP.`,
      fingerprint,
    };
  }

  if (file.size <= 0) {
    return {
      valid: false,
      reason: `Tệp "${file.name}" không có dữ liệu.`,
      fingerprint,
    };
  }

  if (file.size > MAX_REFERENCE_FILE_BYTES) {
    return {
      valid: false,
      reason: `Ảnh "${file.name}" vượt quá giới hạn dung lượng 10 MB.`,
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
      reason: `Ảnh "${file.name}" đã có trong thư viện hình ảnh sản phẩm.`,
      fingerprint,
    };
  }

  return { valid: true, fingerprint };
}

export function formatFileSlug(value: string): string {
  const ascii = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
  const slug = ascii
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'recut-design-campaign';
}
