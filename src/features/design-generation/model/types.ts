/**
 * Pure domain & UI models for ReCut Design Generation.
 * Intentionally free of React, Zustand, TanStack Query, or backend wire DTOs.
 */

export type DesignStep = 'product' | 'direction' | 'campaign';

export type ProductionViewMode = 'gallery' | 'post-preview';

export type ProductReferenceRole =
  | 'unclassified'
  | 'front'
  | 'alternate'
  | 'packaging'
  | 'rear'
  | 'applicator'
  | 'texture'
  | 'human-scale';

export interface ProductReference {
  id: string;
  name: string;
  role: ProductReferenceRole;
  imageUrl: string;
  isPrimary: boolean;
  source: 'demo' | 'upload';
  fileName?: string;
  fileSizeBytes?: number;
  mimeType?: string;
  fileFingerprint?: string;
  addedAt: string;
}

export interface ProductColorSwatch {
  name: string;
  hex: string;
}

/**
 * Editable product identity aligned with ReCut's ProductProfile vocabulary
 * without duplicating or mutating frozen public video-generation DTOs.
 */
export interface DesignProductProfile {
  name: string;
  brand: string;
  category: string;
  description: string;
  benefits: string[];
  visualAttributes: string[];
  colorPalette: ProductColorSwatch[];
  confirmed: boolean;
  confirmedAt?: string;
  analysisSource: 'demo-fixture' | 'user-edited';
}

export type CoverageBucketKey =
  | 'front'
  | 'alternate'
  | 'packaging'
  | 'applicator-texture'
  | 'human-scale';

export interface ReferenceCoverageItem {
  key: CoverageBucketKey;
  label: string;
  covered: boolean;
  count: number;
  recommendation: string;
}

export type CreativeThemeId =
  | 'botanical-editorial'
  | 'sculptural-luxury'
  | 'optical-art'
  | 'abstract-liquid'
  | 'clinical-science'
  | 'modern-bold';

export interface CreativeTheme {
  id: CreativeThemeId;
  displayName: string;
  englishName: string;
  shortTagline: string;
  thumbnailUrl: string;
  /** Natural image dimensions for aspect-ratio-aware Bento moodboard framing. */
  imageDimensions?: {
    width: number;
    height: number;
    orientation: 'portrait' | 'square' | 'landscape';
  };
  description: string;
  mood: string;
  materialKeywords: string[];
  lightingKeywords: string[];
  compositionKeywords: string[];
  illustrativePalette: ProductColorSwatch[];
  /** Preserved technical English art-direction cues for future AI prompt compilation. */
  technicalStyleSpec?: {
    mood: string;
    materials: string[];
    lighting: string[];
    composition: string[];
  };
}

export type CollectionSizePreset = 1 | 3 | 5;

export type OutputAspectRatio = '1:1' | '4:5' | '9:16';

export type HumanPresencePreference =
  | 'AUTO'
  | 'PRODUCT_ONLY'
  | 'INCLUDE_HANDS'
  | 'INCLUDE_MODEL';

export type SemanticAssetRoleId =
  | 'hero'
  | 'packaging'
  | 'lifestyle'
  | 'artistic'
  | 'texture'
  | 'alternate-hero';

export interface AssetSpec {
  id: string;
  roleId: SemanticAssetRoleId;
  title: string;
  shortLabel: string;
  description: string;
  requiresPackagingRef?: boolean;
  isFallback?: boolean;
  fallbackReason?: string;
}

export interface CampaignSpec {
  collectionSize: CollectionSizePreset;
  imageCount: number;
  aspectRatio: '1:1';
  dimensions: {
    width: 1024;
    height: 1024;
  };
  humanPresence: HumanPresencePreference;
  creativeBrief: string;
  includeMarketingContent: boolean;
  customRoleIds: SemanticAssetRoleId[] | null;
}

export interface CampaignInputSnapshot {
  snapshotId: string;
  capturedAt: string;
  fingerprint: string;
  campaignName: string;
  isCustomTitle: boolean;
  product: DesignProductProfile;
  isKnownDemoProduct: boolean;
  primaryReferenceId: string | null;
  primaryReferenceUrl: string | null;
  referenceIds: string[];
  referenceCount: number;
  themeId: CreativeThemeId;
  themeDisplayName: string;
  collectionSize: CollectionSizePreset;
  dimensions: {
    width: number;
    height: number;
  };
  includeMarketingContent: boolean;
  plannedAssets: AssetSpec[];
}

export type AssetGenerationStatus =
  | 'idle'
  | 'queued'
  | 'generating'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type CampaignGenerationStatus =
  | 'idle'
  | 'queued'
  | 'generating'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'cancelled';

export type AssetFixtureOrigin =
  | 'server'
  | 'experiment-botanical-editorial'
  | 'theme-illustrative-placeholder'
  | 'custom-product-placeholder';

export interface CampaignAsset {
  id: string;
  specId: string;
  roleId: SemanticAssetRoleId;
  title: string;
  shortLabel: string;
  description: string;
  status: AssetGenerationStatus;
  imageUrl: string | null;
  fixtureOrigin: AssetFixtureOrigin;
  campaignExperimentId?: string;
  placeholderNote: string;
  width: number;
  height: number;
  format: 'PNG' | 'JPEG' | 'SVG' | 'WebP';
  includedInExport: boolean;
  generationCount: number;
  lastGeneratedAt?: string;
  errorMessage?: string;
  simulationNote?: string;
  isFallback?: boolean;
  fallbackReason?: string;
}

export interface MarketingContent {
  headline: string;
  caption: string;
  cta: string;
  hashtags: string[];
  updatedAt?: string;
  version: number;
  isMockDefault: boolean;
}

export interface ProductStepValidation {
  canContinue: boolean;
  errors: {
    references?: string;
    name?: string;
    brand?: string;
    category?: string;
  };
}

export interface DerivedGenerationProgress {
  total: number;
  completed: number;
  failed: number;
  generating: number;
  queued: number;
  cancelled: number;
  settled: number;
  percent: number;
  status: CampaignGenerationStatus;
}

export interface DesignCampaignDraft {
  /** Null when auto-derived from Brand + active Theme; non-null when user manually edits title. */
  customCampaignTitle: string | null;
  product: DesignProductProfile;
  references: ProductReference[];
  selectedThemeId: CreativeThemeId;
  spec: CampaignSpec;
  snapshot: CampaignInputSnapshot | null;
  generationStatus: CampaignGenerationStatus;
  assets: CampaignAsset[];
  marketingContent: MarketingContent;
  simulatedFailureRole: SemanticAssetRoleId | null;
}

export const PRODUCT_REFERENCE_ROLE_LABELS: Record<ProductReferenceRole, string> = {
  unclassified: 'Chưa phân loại',
  front: 'Mặt trước',
  alternate: 'Góc khác',
  packaging: 'Bao bì',
  rear: 'Mặt sau',
  applicator: 'Đầu lấy sản phẩm',
  texture: 'Kết cấu',
  'human-scale': 'Trên da',
};

export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_REFERENCE_FILE_BYTES = 10 * 1024 * 1024;
