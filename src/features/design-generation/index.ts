export { DesignGenerationPage } from './pages/DesignGenerationPage';
export {
  CREATIVE_THEME_REGISTRY,
  DEFAULT_CREATIVE_THEME_ID,
  getCreativeThemeById,
} from './model/theme-registry';
export {
  computeReferenceCoverage,
  deriveCampaignTitle,
  deriveGenerationProgress,
  normalizeProductionViewMode,
  planSemanticAssets,
  resolveMockAssetFixture,
  validateProductStep,
} from './model/planner';
export { useDesignGenerationStore } from './store/useDesignGenerationStore';
export type {
  AssetFixtureOrigin,
  AssetGenerationStatus,
  AssetSpec,
  CampaignAsset,
  CampaignGenerationStatus,
  CampaignInputSnapshot,
  CampaignSpec,
  CollectionSizePreset,
  CreativeTheme,
  CreativeThemeId,
  DesignCampaignDraft,
  DesignProductProfile,
  DesignStep,
  MarketingContent,
  ProductReference,
  ProductReferenceRole,
  ProductionViewMode,
  ReferenceCoverageItem,
  SemanticAssetRoleId,
} from './model/types';
