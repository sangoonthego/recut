import { DEMO_PRODUCT_PROFILE } from '../model/fixtures';
import {
  buildGroundedMarketingContent,
  isKnownDemoProduct,
  resolveMockAssetFixture,
} from '../model/planner';
import type {
  AssetFixtureOrigin,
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
 * - runMockProductAnalysis         -> Product Understanding Service
 * - runMockCampaignGeneration      -> Generation Job Service + Campaign/Asset Planner + FLUX Adapter
 * - runMockSingleAssetRegeneration -> Selective Asset Job Retry / Variant Regeneration Service
 * - runMockMarketingRegeneration   -> Grounded Marketing Content Provider
 *
 * No real LLM, FLUX, ComfyUI, GPU, or backend HTTP requests occur here.
 */

export const DEFAULT_MOCK_ASSET_DELAY_MS = 380;
export const DEFAULT_MOCK_ANALYSIS_DELAY_MS = 340;
export const DEFAULT_MOCK_COPY_DELAY_MS = 300;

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
  fixtureOrigin: AssetFixtureOrigin;
  campaignExperimentId?: string;
  placeholderNote: string;
  format: 'PNG' | 'JPEG' | 'SVG';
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
    snapshot,
    assets,
    simulatedFailureRole,
    stepDelayMs = DEFAULT_MOCK_ASSET_DELAY_MS,
    signal,
    onAssetStart,
    onAssetComplete,
    onAssetFail,
    onCancelled,
  } = params;

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index];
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
        `Không thể tạo ảnh "${asset.title}" (mô phỏng lỗi). Bạn có thể thử tạo lại riêng ảnh này.`,
      );
      continue;
    }

    const fixture = resolveMockAssetFixture(snapshot, asset.roleId);
    const simulationNote =
      fixture.fixtureOrigin === 'experiment-botanical-editorial'
        ? `Lần tạo #1 (Bản Demo): đã tải ảnh nghiên cứu ngoại tuyến (${fixture.campaignExperimentId}).`
        : fixture.fixtureOrigin === 'custom-product-placeholder'
          ? 'Lần tạo #1 (Chế độ Demo): hiển thị kết quả minh họa cho sản phẩm tùy chỉnh (chưa tạo ảnh AI trực tiếp).'
          : `Lần tạo #1 (Chế độ Demo): hiển thị kết quả minh họa cho phong cách ${snapshot.themeDisplayName} (chưa tạo ảnh AI trực tiếp).`;

    onAssetComplete(asset.id, {
      imageUrl: fixture.imageUrl,
      fixtureOrigin: fixture.fixtureOrigin,
      campaignExperimentId: fixture.campaignExperimentId,
      placeholderNote: fixture.placeholderNote,
      format: fixture.format,
      generatedAt: new Date().toISOString(),
      simulationNote,
    });
  }
}

export interface RunMockSingleAssetRegenParams {
  snapshot: CampaignInputSnapshot;
  asset: CampaignAsset;
  assetIndex: number;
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
    snapshot,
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
    onFail(`Không thể tạo lại ảnh "${asset.title}". Vui lòng thử lại.`);
    return;
  }

  const nextRunNumber = asset.generationCount + 1;
  const fixture = resolveMockAssetFixture(snapshot, asset.roleId);
  onComplete({
    imageUrl: fixture.imageUrl,
    fixtureOrigin: fixture.fixtureOrigin,
    campaignExperimentId: fixture.campaignExperimentId,
    placeholderNote: fixture.placeholderNote,
    format: fixture.format,
    generatedAt: new Date().toISOString(),
    simulationNote:
      nextRunNumber > 1
        ? `Lần tạo lại mô phỏng #${nextRunNumber} (dùng lại ảnh mẫu Demo cục bộ — chưa tạo ảnh AI trực tiếp).`
        : 'Đã hoàn tất lần tạo #1 bằng ảnh mẫu Demo cục bộ (chưa chạy AI trực tiếp).',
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
        'Phân tích mô phỏng đã nạp đầy đủ thông tin chuẩn của Good Molecules Discoloration Correcting Serum.',
    };
  }

  return {
    recognized: false,
    product: {
      ...currentProduct,
      analysisSource: 'user-edited',
    },
    notice:
      'Giới hạn Chế độ Demo: Tính năng phân tích tự động hiện chỉ nhận diện sản phẩm mẫu Good Molecules. Toàn bộ thông tin bạn đã nhập vẫn được giữ nguyên.',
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
