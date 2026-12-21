import { create, createStore, type StateCreator } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  createInitialDesignDraft,
  DEMO_MARKETING_CONTENT,
  DEMO_PRODUCT_REFERENCES,
} from '../model/fixtures';
import {
  buildGroundedMarketingContent,
  createCampaignInputSnapshot,
  createInitialCampaignAssets,
  deriveGenerationProgress,
  normalizeProductionViewMode,
  validateProductStep,
  validateReferenceFile,
} from '../model/planner';
import { getCreativeThemeById } from '../model/theme-registry';
import type {
  CampaignAsset,
  CampaignGenerationStatus,
  CampaignInputSnapshot,
  CampaignSpec,
  CollectionSizePreset,
  CreativeThemeId,
  DesignProductProfile,
  HumanPresencePreference,
  MarketingContent,
  ProductReference,
  ProductReferenceRole,
  ProductionViewMode,
  SemanticAssetRoleId,
} from '../model/types';
import {
  DEFAULT_MOCK_ANALYSIS_DELAY_MS,
  DEFAULT_MOCK_ASSET_DELAY_MS,
  DEFAULT_MOCK_COPY_DELAY_MS,
  runMockCampaignGeneration,
  runMockMarketingRegeneration,
  runMockProductAnalysis,
  runMockSingleAssetRegeneration,
} from '../services/mock-generation-service';

/**
 * Runtime object-URL registry & AbortController handles kept outside Zustand
 * state so they are never serialized or leaked across resets/unmounts.
 */
const managedObjectUrls = new Set<string>();
let activeCampaignAbort: AbortController | null = null;
const activeAssetRegenAborts = new Map<string, AbortController>();
let activeAnalysisAbort: AbortController | null = null;
let activeCopyAbort: AbortController | null = null;

function revokeManagedUrl(url: string): void {
  if (!managedObjectUrls.has(url)) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Safe no-op in non-browser test shims
  }
  managedObjectUrls.delete(url);
}

export function revokeAllDesignObjectUrls(): void {
  for (const url of Array.from(managedObjectUrls)) {
    revokeManagedUrl(url);
  }
}

function abortAllAsyncWork(): void {
  if (activeCampaignAbort) {
    activeCampaignAbort.abort();
    activeCampaignAbort = null;
  }
  for (const controller of activeAssetRegenAborts.values()) {
    controller.abort();
  }
  activeAssetRegenAborts.clear();
  if (activeAnalysisAbort) {
    activeAnalysisAbort.abort();
    activeAnalysisAbort = null;
  }
  if (activeCopyAbort) {
    activeCopyAbort.abort();
    activeCopyAbort = null;
  }
}

const memoryFallback = new Map<string, string>();
const safeStorage: StateStorage = {
  getItem(name) {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function') {
        return window.localStorage.getItem(name);
      }
    } catch {
      // Fallback below
    }
    return memoryFallback.get(name) ?? null;
  },
  setItem(name, value) {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.setItem === 'function') {
        window.localStorage.setItem(name, value);
        return;
      }
    } catch {
      // Fallback below
    }
    memoryFallback.set(name, value);
  },
  removeItem(name) {
    try {
      if (typeof window !== 'undefined' && typeof window.localStorage?.removeItem === 'function') {
        window.localStorage.removeItem(name);
        return;
      }
    } catch {
      // Fallback below
    }
    memoryFallback.delete(name);
  },
};

export interface AddFilesOutcome {
  added: ProductReference[];
  rejected: string[];
}

export interface DesignGenerationStoreState {
  // Domain campaign draft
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

  // Ephemeral UI & async lifecycle state (never persisted)
  selectedReferenceId: string | null;
  selectedAssetId: string | null;
  productionViewMode: ProductionViewMode;
  inspectorTab: 'asset' | 'marketing';
  analyzingProduct: boolean;
  analysisNotice: string | null;
  regeneratingMarketing: boolean;
  activeRunId: number;
  simulationStepDelayMs: number;

  // Step 01 — Product Reference Studio actions
  setCustomCampaignTitle: (title: string | null) => void;
  updateProduct: (patch: Partial<DesignProductProfile>) => void;
  addProductBenefit: (benefit: string) => void;
  removeProductBenefit: (index: number) => void;
  addVisualAttribute: (attribute: string) => void;
  removeVisualAttribute: (index: number) => void;
  confirmProductProfile: () => boolean;
  selectReference: (referenceId: string | null) => void;
  setPrimaryReference: (referenceId: string) => void;
  setReferenceRole: (referenceId: string, role: ProductReferenceRole) => void;
  renameReference: (referenceId: string, name: string) => void;
  removeReference: (referenceId: string) => void;
  addReferenceFiles: (files: File[], defaultRole?: ProductReferenceRole) => AddFilesOutcome;
  replaceServerReferences: (refs: ProductReference[]) => void;
  restoreDemoReferences: () => void;
  analyzeProductMock: () => Promise<void>;
  dismissAnalysisNotice: () => void;

  // Step 02 — Art Direction Studio actions
  selectTheme: (themeId: CreativeThemeId) => void;
  setCollectionSize: (size: CollectionSizePreset) => void;
  setImageCount: (count: number) => void;
  setHumanPresence: (preference: HumanPresencePreference) => void;
  setCreativeBrief: (brief: string) => void;
  toggleCustomAssetRole: (roleId: SemanticAssetRoleId) => void;
  setCustomAssetRoles: (roles: SemanticAssetRoleId[]) => void;
  resetCustomAssetRoles: () => void;
  setIncludeMarketingContent: (include: boolean) => void;
  setSimulatedFailureRole: (role: SemanticAssetRoleId | null) => void;

  // Step 03 — Campaign Production Studio actions
  startCampaignGeneration: () => boolean;
  cancelCampaignGeneration: () => void;
  regenerateAsset: (assetId: string) => Promise<void>;
  retryFailedAssets: () => void;
  selectAsset: (assetId: string | null) => void;
  setProductionViewMode: (mode: ProductionViewMode) => void;
  setInspectorTab: (tab: 'asset' | 'marketing') => void;
  toggleAssetExportInclusion: (assetId: string, included?: boolean) => void;
  updateMarketingContent: (patch: Partial<Omit<MarketingContent, 'version' | 'isMockDefault'>>) => void;
  regenerateMarketingCopy: () => Promise<void>;
  restoreDemoMarketingCopy: () => void;

  // Lifecycle & test utilities
  resetCampaign: () => void;
  setSimulationStepDelayMs: (ms: number) => void;
}

function createInitialStateSnapshot() {
  const draft = createInitialDesignDraft();
  return {
    ...draft,
    selectedReferenceId: draft.references[0]?.id ?? null,
    selectedAssetId: null as string | null,
    productionViewMode: 'gallery' as ProductionViewMode,
    inspectorTab: 'asset' as const,
    analyzingProduct: false,
    analysisNotice: null as string | null,
    regeneratingMarketing: false,
    activeRunId: 0,
    simulationStepDelayMs: DEFAULT_MOCK_ASSET_DELAY_MS,
  };
}

const studioState: StateCreator<DesignGenerationStoreState> = (set, get) => ({
      ...createInitialStateSnapshot(),

      setCustomCampaignTitle: (title) => {
        const cleaned = title?.trim() ?? '';
        set({ customCampaignTitle: cleaned ? cleaned : null });
      },

      updateProduct: (patch) =>
        set((state) => ({
          product: {
            ...state.product,
            ...patch,
            analysisSource: patch.analysisSource ?? 'user-edited',
          },
        })),

      addProductBenefit: (benefit) =>
        set((state) => {
          const trimmed = benefit.trim();
          if (!trimmed || state.product.benefits.includes(trimmed)) return state;
          return {
            product: {
              ...state.product,
              benefits: [...state.product.benefits, trimmed],
              analysisSource: 'user-edited',
            },
          };
        }),

      removeProductBenefit: (index) =>
        set((state) => ({
          product: {
            ...state.product,
            benefits: state.product.benefits.filter((_, i) => i !== index),
            analysisSource: 'user-edited',
          },
        })),

      addVisualAttribute: (attribute) =>
        set((state) => {
          const trimmed = attribute.trim();
          if (!trimmed || state.product.visualAttributes.includes(trimmed)) return state;
          return {
            product: {
              ...state.product,
              visualAttributes: [...state.product.visualAttributes, trimmed],
              analysisSource: 'user-edited',
            },
          };
        }),

      removeVisualAttribute: (index) =>
        set((state) => ({
          product: {
            ...state.product,
            visualAttributes: state.product.visualAttributes.filter((_, i) => i !== index),
            analysisSource: 'user-edited',
          },
        })),

      confirmProductProfile: () => {
        const state = get();
        const validation = validateProductStep(state.product, state.references);
        if (!validation.canContinue) return false;
        set({
          product: {
            ...state.product,
            confirmed: true,
            confirmedAt: new Date().toISOString(),
          },
        });
        return true;
      },

      selectReference: (selectedReferenceId) => set({ selectedReferenceId }),

      setPrimaryReference: (referenceId) =>
        set((state) => {
          if (!state.references.some((ref) => ref.id === referenceId)) return state;
          return {
            references: state.references.map((ref) => ({
              ...ref,
              isPrimary: ref.id === referenceId,
            })),
            selectedReferenceId: referenceId,
          };
        }),

      setReferenceRole: (referenceId, role) =>
        set((state) => ({
          references: state.references.map((ref) =>
            ref.id === referenceId ? { ...ref, role } : ref,
          ),
        })),

      renameReference: (referenceId, name) =>
        set((state) => ({
          references: state.references.map((ref) =>
            ref.id === referenceId ? { ...ref, name } : ref,
          ),
        })),

      removeReference: (referenceId) =>
        set((state) => {
          const target = state.references.find((ref) => ref.id === referenceId);
          if (!target) return state;
          if (target.source === 'upload') {
            revokeManagedUrl(target.imageUrl);
          }

          const remaining = state.references.filter((ref) => ref.id !== referenceId);
          const needsNewPrimary = target.isPrimary && remaining.length > 0;
          const normalized = needsNewPrimary
            ? remaining.map((ref, idx) => ({ ...ref, isPrimary: idx === 0 }))
            : remaining;

          const nextSelected =
            state.selectedReferenceId === referenceId
              ? normalized[0]?.id ?? null
              : state.selectedReferenceId;

          return {
            references: normalized,
            selectedReferenceId: nextSelected,
          };
        }),

      addReferenceFiles: (files, defaultRole = 'unclassified') => {
        const state = get();
        const added: ProductReference[] = [];
        const rejected: string[] = [];
        const currentList = [...state.references];

        for (const file of files) {
          const check = validateReferenceFile(file, currentList);
          if (!check.valid) {
            rejected.push(check.reason ?? `Không thể thêm ảnh "${file.name}".`);
            continue;
          }

          const objectUrl = URL.createObjectURL(file);
          managedObjectUrls.add(objectUrl);

          const hasPrimary = currentList.some((ref) => ref.isPrimary);

          const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
          const item: ProductReference = {
            id: `ref-upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: baseName || file.name,
            // Never falsely assign a verified role to new uploads before real AI classification exists.
            role: defaultRole,
            imageUrl: objectUrl,
            isPrimary: !hasPrimary,
            source: 'upload',
            fileName: file.name,
            fileSizeBytes: file.size,
            mimeType: file.type,
            fileFingerprint: check.fingerprint,
            addedAt: new Date().toISOString(),
          };
          currentList.push(item);
          added.push(item);
        }

        if (added.length > 0) {
          set({
            references: currentList,
            selectedReferenceId: added[added.length - 1].id,
          });
        }

        return { added, rejected };
      },

      replaceServerReferences: (refs) => {
        const state = get();
        for (const ref of state.references) {
          if (ref.source === 'upload') revokeManagedUrl(ref.imageUrl);
        }
        const selectedStillExists = refs.some((ref) => ref.id === state.selectedReferenceId);
        set({
          references: refs,
          selectedReferenceId: selectedStillExists ? state.selectedReferenceId : (refs[0]?.id ?? null),
        });
      },

      restoreDemoReferences: () => {
        const state = get();
        for (const ref of state.references) {
          if (ref.source === 'upload') revokeManagedUrl(ref.imageUrl);
        }
        const fresh = DEMO_PRODUCT_REFERENCES.map((ref) => ({ ...ref }));
        set({
          references: fresh,
          selectedReferenceId: fresh[0]?.id ?? null,
        });
      },

      analyzeProductMock: async () => {
        if (get().analyzingProduct) return;
        if (activeAnalysisAbort) activeAnalysisAbort.abort();
        const controller = new AbortController();
        activeAnalysisAbort = controller;
        const delayMs = Math.min(get().simulationStepDelayMs, DEFAULT_MOCK_ANALYSIS_DELAY_MS);

        set({ analyzingProduct: true, analysisNotice: null });

        const result = await runMockProductAnalysis(
          get().product,
          delayMs,
          controller.signal,
        );

        if (controller.signal.aborted || activeAnalysisAbort !== controller) {
          return;
        }
        activeAnalysisAbort = null;

        if (!result) {
          set({ analyzingProduct: false });
          return;
        }

        set({
          product: result.product,
          analyzingProduct: false,
          analysisNotice: result.notice,
        });
      },

      dismissAnalysisNotice: () => set({ analysisNotice: null }),

      selectTheme: (selectedThemeId) => {
        // Pure client-side art direction selection; never triggers AI generation.
        set({ selectedThemeId });
      },

      setCollectionSize: (collectionSize) =>
        set((state) => ({
          spec: {
            ...state.spec,
            collectionSize,
            customRoleIds: null,
          },
        })),

      toggleCustomAssetRole: (roleId) =>
        set((state) => {
          const fallbackDefault =
            state.spec.collectionSize === 1
              ? (['hero'] as SemanticAssetRoleId[])
              : state.spec.collectionSize === 3
                ? (['hero', 'lifestyle', 'texture'] as SemanticAssetRoleId[])
                : (['hero', 'packaging', 'lifestyle', 'artistic', 'texture'] as SemanticAssetRoleId[]);

          const current = state.spec.customRoleIds ?? fallbackDefault;
          const exists = current.includes(roleId);

          if (exists && current.length <= 1) {
            return state;
          }

          const nextRoles = exists
            ? current.filter((item) => item !== roleId)
            : [...current, roleId];

          const nextSize: CollectionSizePreset =
            nextRoles.length === 1 ? 1 : nextRoles.length <= 3 ? 3 : 5;

          return {
            spec: {
              ...state.spec,
              collectionSize: nextSize,
              customRoleIds: nextRoles,
            },
          };
        }),

      setCustomAssetRoles: (roles) =>
        set((state) => {
          if (roles.length === 0) return state;
          const nextSize: CollectionSizePreset =
            roles.length === 1 ? 1 : roles.length <= 3 ? 3 : 5;
          return {
            spec: {
              ...state.spec,
              collectionSize: nextSize,
              customRoleIds: [...roles],
            },
          };
        }),

      resetCustomAssetRoles: () =>
        set((state) => ({
          spec: {
            ...state.spec,
            customRoleIds: null,
          },
        })),

      setIncludeMarketingContent: (includeMarketingContent) =>
        set((state) => ({
          spec: {
            ...state.spec,
            includeMarketingContent,
          },
        })),

      setImageCount: (count) =>
        set((state) => {
          const clamped = Math.min(5, Math.max(1, Math.round(count)));
          const roleSlices: Record<number, SemanticAssetRoleId[]> = {
            1: ['hero'],
            2: ['hero', 'lifestyle'],
            3: ['hero', 'lifestyle', 'artistic'],
            4: ['hero', 'packaging', 'lifestyle', 'artistic'],
            5: ['hero', 'packaging', 'lifestyle', 'artistic', 'texture'],
          };
          const preset: CollectionSizePreset = clamped === 1 ? 1 : clamped <= 3 ? 3 : 5;
          return {
            spec: {
              ...state.spec,
              imageCount: clamped,
              collectionSize: preset,
              customRoleIds: clamped === 1 || clamped === 5 ? null : roleSlices[clamped],
            },
          };
        }),

      setHumanPresence: (humanPresence) =>
        set((state) => ({
          spec: {
            ...state.spec,
            humanPresence,
          },
        })),

      setCreativeBrief: (creativeBrief) =>
        set((state) => ({
          spec: {
            ...state.spec,
            creativeBrief,
          },
        })),

      setSimulatedFailureRole: (simulatedFailureRole) => set({ simulatedFailureRole }),

      startCampaignGeneration: () => {
        const state = get();
        if (state.generationStatus === 'generating' || state.generationStatus === 'queued') {
          return false;
        }

        const validation = validateProductStep(state.product, state.references);
        if (!validation.canContinue) return false;

        if (activeCampaignAbort) activeCampaignAbort.abort();
        for (const controller of activeAssetRegenAborts.values()) {
          controller.abort();
        }
        activeAssetRegenAborts.clear();

        const controller = new AbortController();
        activeCampaignAbort = controller;

        const nextRunId = state.activeRunId + 1;
        const confirmedProduct: DesignProductProfile = {
          ...state.product,
          confirmed: true,
          confirmedAt: state.product.confirmedAt ?? new Date().toISOString(),
        };

        const snapshot = createCampaignInputSnapshot({
          customCampaignTitle: state.customCampaignTitle,
          product: confirmedProduct,
          references: state.references,
          themeId: state.selectedThemeId,
          spec: state.spec,
        });

        const initialAssets = createInitialCampaignAssets(snapshot);
        const theme = getCreativeThemeById(snapshot.themeId);
        const nextMarketing = snapshot.includeMarketingContent
          ? buildGroundedMarketingContent(confirmedProduct, theme, 1)
          : state.marketingContent;

        const failureRoleForRun = state.simulatedFailureRole;

        // Default to Gallery-first view when initiating a new campaign;
        // never override if user switches to Focus View while assets render.
        set({
          product: confirmedProduct,
          snapshot,
          assets: initialAssets,
          generationStatus: 'queued',
          selectedAssetId: initialAssets[0]?.id ?? null,
          productionViewMode: 'gallery',
          activeRunId: nextRunId,
          marketingContent: nextMarketing,
          simulatedFailureRole: null,
        });

        void runMockCampaignGeneration({
          snapshot,
          assets: initialAssets,
          simulatedFailureRole: failureRoleForRun,
          stepDelayMs: state.simulationStepDelayMs,
          signal: controller.signal,
          onAssetStart: (assetId) => {
            if (get().activeRunId !== nextRunId) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId
                  ? { ...asset, status: 'generating' as const, errorMessage: undefined }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
          onAssetComplete: (assetId, payload) => {
            if (get().activeRunId !== nextRunId) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId
                  ? {
                      ...asset,
                      status: 'completed' as const,
                      imageUrl: payload.imageUrl,
                      fixtureOrigin: payload.fixtureOrigin,
                      campaignExperimentId: payload.campaignExperimentId,
                      placeholderNote: payload.placeholderNote,
                      format: payload.format,
                      generationCount: asset.generationCount + 1,
                      lastGeneratedAt: payload.generatedAt,
                      simulationNote: payload.simulationNote,
                      errorMessage: undefined,
                    }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
          onAssetFail: (assetId, errorMessage) => {
            if (get().activeRunId !== nextRunId) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId
                  ? {
                      ...asset,
                      status: 'failed' as const,
                      errorMessage,
                    }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
          onCancelled: () => {
            if (get().activeRunId !== nextRunId) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.status === 'queued' || asset.status === 'generating'
                  ? { ...asset, status: 'cancelled' as const }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
        }).finally(() => {
          if (activeCampaignAbort === controller) {
            activeCampaignAbort = null;
          }
        });

        return true;
      },

      cancelCampaignGeneration: () => {
        if (activeCampaignAbort) {
          activeCampaignAbort.abort();
          activeCampaignAbort = null;
        }
        set((state) => {
          const updatedAssets = state.assets.map((asset) =>
            asset.status === 'queued' || asset.status === 'generating'
              ? { ...asset, status: 'cancelled' as const }
              : asset,
          );
          return {
            assets: updatedAssets,
            generationStatus: deriveGenerationProgress(updatedAssets).status,
          };
        });
      },

      regenerateAsset: async (assetId) => {
        const state = get();
        const assetIndex = state.assets.findIndex((asset) => asset.id === assetId);
        const target = assetIndex >= 0 ? state.assets[assetIndex] : undefined;
        if (!target || !state.snapshot || target.status === 'generating') return;
        if (state.generationStatus === 'generating' || state.generationStatus === 'queued') {
          return;
        }

        const runIdAtStart = state.activeRunId;
        const previous = activeAssetRegenAborts.get(assetId);
        if (previous) previous.abort();

        const controller = new AbortController();
        activeAssetRegenAborts.set(assetId, controller);

        await runMockSingleAssetRegeneration({
          snapshot: state.snapshot,
          asset: target,
          assetIndex,
          stepDelayMs: state.simulationStepDelayMs,
          signal: controller.signal,
          forceFailure: false,
          onStart: () => {
            if (get().activeRunId !== runIdAtStart) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId
                  ? { ...asset, status: 'generating' as const, errorMessage: undefined }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
          onComplete: (payload) => {
            if (get().activeRunId !== runIdAtStart) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId
                  ? {
                      ...asset,
                      status: 'completed' as const,
                      imageUrl: payload.imageUrl,
                      fixtureOrigin: payload.fixtureOrigin,
                      campaignExperimentId: payload.campaignExperimentId,
                      placeholderNote: payload.placeholderNote,
                      format: payload.format,
                      generationCount: asset.generationCount + 1,
                      lastGeneratedAt: payload.generatedAt,
                      simulationNote: payload.simulationNote,
                      errorMessage: undefined,
                    }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
          onFail: (errorMessage) => {
            if (get().activeRunId !== runIdAtStart) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId
                  ? { ...asset, status: 'failed' as const, errorMessage }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
          onCancelled: () => {
            if (get().activeRunId !== runIdAtStart) return;
            set((current) => {
              const updatedAssets = current.assets.map((asset) =>
                asset.id === assetId && asset.status === 'generating'
                  ? { ...asset, status: 'cancelled' as const }
                  : asset,
              );
              return {
                assets: updatedAssets,
                generationStatus: deriveGenerationProgress(updatedAssets).status,
              };
            });
          },
        });

        if (activeAssetRegenAborts.get(assetId) === controller) {
          activeAssetRegenAborts.delete(assetId);
        }
      },

      retryFailedAssets: () => {
        const runIdAtStart = get().activeRunId;
        const failedIds = get()
          .assets.filter((asset) => asset.status === 'failed' || asset.status === 'cancelled')
          .map((asset) => asset.id);
        void (async () => {
          for (const id of failedIds) {
            if (get().activeRunId !== runIdAtStart) break;
            await get().regenerateAsset(id);
          }
        })();
      },

      selectAsset: (selectedAssetId) => set({ selectedAssetId }),

      setProductionViewMode: (productionViewMode) =>
        set({ productionViewMode: normalizeProductionViewMode(productionViewMode) }),

      setInspectorTab: (inspectorTab) => set({ inspectorTab }),

      toggleAssetExportInclusion: (assetId, included) =>
        set((state) => ({
          assets: state.assets.map((asset) =>
            asset.id === assetId
              ? {
                  ...asset,
                  includedInExport:
                    typeof included === 'boolean' ? included : !asset.includedInExport,
                }
              : asset,
          ),
        })),

      updateMarketingContent: (patch) =>
        set((state) => ({
          marketingContent: {
            ...state.marketingContent,
            ...patch,
            isMockDefault: false,
            updatedAt: new Date().toISOString(),
          },
        })),

      regenerateMarketingCopy: async () => {
        const state = get();
        if (state.regeneratingMarketing) return;
        if (activeCopyAbort) activeCopyAbort.abort();

        const controller = new AbortController();
        activeCopyAbort = controller;
        const runIdAtStart = state.activeRunId;
        const activeProduct = state.snapshot?.product ?? state.product;
        const activeTheme = getCreativeThemeById(
          state.snapshot?.themeId ?? state.selectedThemeId,
        );
        const nextVersion = state.marketingContent.version + 1;
        const delayMs = Math.min(state.simulationStepDelayMs, DEFAULT_MOCK_COPY_DELAY_MS);

        set({ regeneratingMarketing: true });

        const regenerated = await runMockMarketingRegeneration(
          activeProduct,
          activeTheme,
          nextVersion,
          delayMs,
          controller.signal,
        );

        if (
          controller.signal.aborted ||
          activeCopyAbort !== controller ||
          get().activeRunId !== runIdAtStart
        ) {
          return;
        }
        activeCopyAbort = null;

        if (!regenerated) {
          set({ regeneratingMarketing: false });
          return;
        }

        set({
          marketingContent: regenerated,
          regeneratingMarketing: false,
        });
      },

      restoreDemoMarketingCopy: () =>
        set({
          marketingContent: {
            ...DEMO_MARKETING_CONTENT,
            hashtags: [...DEMO_MARKETING_CONTENT.hashtags],
            updatedAt: new Date().toISOString(),
          },
        }),

      resetCampaign: () => {
        abortAllAsyncWork();
        revokeAllDesignObjectUrls();
        const nextRunId = get().activeRunId + 1;
        set({
          ...createInitialStateSnapshot(),
          activeRunId: nextRunId,
          simulationStepDelayMs: get().simulationStepDelayMs,
        });
      },

      setSimulationStepDelayMs: (simulationStepDelayMs) =>
        set({ simulationStepDelayMs: Math.max(0, simulationStepDelayMs) }),
    });

// Live forms and view controls are ephemeral. Never hydrate server work from a demo draft.
export function createLiveStudio() {
  const store = createStore(studioState);
  store.setState({
    references: [], selectedReferenceId: null,
    product: {
      name: '', brand: '', category: '', description: '', benefits: [],
      visualAttributes: [], colorPalette: [], confirmed: false, analysisSource: 'user-edited',
    },
    marketingContent: { headline: '', caption: '', cta: '', hashtags: [], version: 0, isMockDefault: false },
    spec: { ...store.getState().spec, includeMarketingContent: false },
  });
  return store;
}

export const useDesignGenerationStore = create<DesignGenerationStoreState>()(
  persist(
    studioState,
    {
      name: 'recut-design-generation-draft',
      version: 4,
      storage: createJSONStorage(() => safeStorage),
      migrate: (persistedState, version) => {
        if (version >= 4 && persistedState && typeof persistedState === 'object') {
          const record = persistedState as Record<string, unknown>;
          return {
            ...record,
            productionViewMode: normalizeProductionViewMode(record.productionViewMode),
          };
        }
        // Upgrade older drafts (< v4) cleanly to localized Vietnamese demo defaults
        // while keeping any user-edited custom campaign title or selected theme.
        const fresh = createInitialDesignDraft();
        const prev =
          persistedState && typeof persistedState === 'object'
            ? (persistedState as Record<string, unknown>)
            : {};
        return {
          customCampaignTitle:
            typeof prev.customCampaignTitle === 'string'
              ? prev.customCampaignTitle
              : fresh.customCampaignTitle,
          product: fresh.product,
          references: fresh.references,
          selectedThemeId:
            typeof prev.selectedThemeId === 'string'
              ? prev.selectedThemeId
              : fresh.selectedThemeId,
          spec: fresh.spec,
          marketingContent: fresh.marketingContent,
        };
      },
      partialize: (state) => ({
        customCampaignTitle: state.customCampaignTitle,
        product: state.product,
        // Never persist ephemeral blob: URLs across browser reloads.
        references: state.references.filter((ref) => ref.source === 'demo'),
        selectedThemeId: state.selectedThemeId,
        spec: state.spec,
        marketingContent: state.marketingContent,
      }),
    },
  ),
);
