import {
  DEMO_PRODUCT_PROFILE,
  MOCK_CAMPAIGN_ASSET_FIXTURES,
} from '../model/fixtures';
import {
  buildGroundedMarketingContent,
  isKnownDemoProduct,
} from '../model/planner';
import type {
  CampaignAsset,
  CampaignInputSnapshot,
  CreativeTheme,
  DesignProductProfile,
  MarketingContent,
  SemanticAssetRoleId,
} from '../model/types';

/**
 * Replaceable mock async service boundary for Design Generation.
 *
 * Future production integration mapping:
 * - runMockProductAnalysis        -> Product Understanding Service
 * - runMockCampaignGeneration     -> Generation Job Service + Campaign/Asset Planner + FLUX Adapter
 * - runMockSingleAssetRegeneration -> Selective Asset Job Retry / Variant Regeneration Service
 * - runMockMarketingRegeneration  -> Grounded Marketing Content Provider
 *
 * No real LLM, FLUX, ComfyUI, GPU, or backend HTTP requests occur here.
 */

export const DEFAULT_MOCK_ASSET_DELAY_MS = 420;
export const DEFAULT_MOCK_ANALYSIS_DELAY_MS = 380;
export const DEFAULT_MOCK_COPY_DELAY_MS = 320;

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  if (ms <= 0) return Promise.resolve(true);

  return new Promise<boolean>((resolve) => {
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);

    const onAbort = () => {
      globalThis.clearTimeout(timer);
      resolve(false);
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface MockAssetGenerationPayload {
  imageUrl: string;
  placeholderNote: string;
  format: 'JPEG' | 'PNG';
  generatedAt: string;
  simulationNote: string;
}

export interface RunMockCampaignParams {
  snapshot: CampaignInputSnapshot;
  assets: readonly CampaignAsset[];
  simulatedFailureRole: SemanticAssetRoleId | null;
  stepDelayMs?: number;
  signal: AbortSignal;
  onAssetStart: (assetId: string) => void;
  onAssetComplete: (assetId: string, payload: MockAssetGenerationPayload) => void;
  onAssetFail: (assetId: string, errorMessage: string) => void;
  onCancelled: () => void;
}

export async function runMockCampaignGeneration(
  params: RunMockCampaignParams,
): Promise<void> {
  const {
    assets,
    simulatedFailureRole,
    stepDelayMs = DEFAULT_MOCK_ASSET_DELAY_MS,
    signal,
    onAssetStart,
    onAssetComplete,
    onAssetFail,
    onCancelled,
  } = params;

  for (const asset of assets) {
    if (signal.aborted) {
      onCancelled();
      return;
    }

    onAssetStart(asset.id);
    const proceeded = await sleepWithAbort(stepDelayMs, signal);

    if (!proceeded || signal.aborted) {
      onCancelled();
      return;
    }

    if (simulatedFailureRole && asset.roleId === simulatedFailureRole) {
      onAssetFail(
        asset.id,
        `Simulated generation failure for "${asset.title}" (deterministic failure test enabled). Use selective regeneration to retry only this asset.`,
      );
      continue;
    }

    const fixture = MOCK_CAMPAIGN_ASSET_FIXTURES[asset.roleId];
    onAssetComplete(asset.id, {
      imageUrl: fixture.imageUrl,
      placeholderNote: fixture.placeholderNote,
      format: fixture.format,
      generatedAt: new Date().toISOString(),
      simulationNote:
        'Simulated render #1 using local demonstration fixture (Mock Mode — no FLUX inference).',
    });
  }
}

export interface RunMockSingleAssetRegenParams {
  asset: CampaignAsset;
  stepDelayMs?: number;
  signal: AbortSignal;
  forceFailure?: boolean;
  onStart: () => void;
  onComplete: (payload: MockAssetGenerationPayload) => void;
  onFail: (errorMessage: string) => void;
  onCancelled: () => void;
}

export async function runMockSingleAssetRegeneration(
  params: RunMockSingleAssetRegenParams,
): Promise<void> {
  const {
    asset,
    stepDelayMs = DEFAULT_MOCK_ASSET_DELAY_MS,
    signal,
    forceFailure = false,
    onStart,
    onComplete,
    onFail,
    onCancelled,
  } = params;

  if (signal.aborted) {
    onCancelled();
    return;
  }

  onStart();
  const proceeded = await sleepWithAbort(stepDelayMs, signal);

  if (!proceeded || signal.aborted) {
    onCancelled();
    return;
  }

  if (forceFailure) {
    onFail(
      `Simulated selective regeneration error for "${asset.title}". Try again or reset failure simulation.`,
    );
    return;
  }

  const nextRunNumber = asset.generationCount + 1;
  const fixture = MOCK_CAMPAIGN_ASSET_FIXTURES[asset.roleId];
  onComplete({
    imageUrl: fixture.imageUrl,
    placeholderNote: fixture.placeholderNote,
    format: fixture.format,
    generatedAt: new Date().toISOString(),
    simulationNote:
      nextRunNumber > 1
        ? `Simulated regeneration pass #${nextRunNumber} (local demo fixture reused — no visually distinct AI image rendered).`
        : 'Simulated render #1 using local demonstration fixture (Mock Mode — no FLUX inference).',
  });
}

export interface MockProductAnalysisResult {
  recognized: boolean;
  product: DesignProductProfile;
  notice: string;
}

export async function runMockProductAnalysis(
  currentProduct: DesignProductProfile,
  delayMs = DEFAULT_MOCK_ANALYSIS_DELAY_MS,
  signal?: AbortSignal,
): Promise<MockProductAnalysisResult | null> {
  const proceeded = await sleepWithAbort(delayMs, signal);
  if (!proceeded || signal?.aborted) return null;

  if (isKnownDemoProduct(currentProduct)) {
    return {
      recognized: true,
      product: {
        ...DEMO_PRODUCT_PROFILE,
        benefits: [...DEMO_PRODUCT_PROFILE.benefits],
        visualAttributes: [...DEMO_PRODUCT_PROFILE.visualAttributes],
        colorPalette: DEMO_PRODUCT_PROFILE.colorPalette.map((item) => ({ ...item })),
        confirmed: currentProduct.confirmed,
        confirmedAt: currentProduct.confirmedAt,
        analysisSource: 'demo-fixture',
      },
      notice:
        'Demo analysis loaded deterministic profile facts for Good Molecules Discoloration Correcting Serum.',
    };
  }

  return {
    recognized: false,
    product: {
      ...currentProduct,
      analysisSource: 'user-edited',
    },
    notice:
      'Mock Mode limitation: Automatic recognition only supports the Good Molecules demo serum. Your custom product details were kept intact for manual review.',
  };
}

export async function runMockMarketingRegeneration(
  product: DesignProductProfile,
  theme: CreativeTheme,
  nextVersion: number,
  delayMs = DEFAULT_MOCK_COPY_DELAY_MS,
  signal?: AbortSignal,
): Promise<MarketingContent | null> {
  const proceeded = await sleepWithAbort(delayMs, signal);
  if (!proceeded || signal?.aborted) return null;
  return buildGroundedMarketingContent(product, theme, nextVersion);
}
