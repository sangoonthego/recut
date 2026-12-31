import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  FileJson,
  FileText,
  Images,
  LayoutGrid,
  Loader2,
  Maximize2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Smartphone,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  computeCampaignInputFingerprint,
  deriveGenerationProgress,
  normalizeProductionViewMode,
} from '../model/planner';
import type {
  AssetGenerationStatus,
  CampaignAsset,
  CampaignInputSnapshot,
  DerivedGenerationProgress,
} from '../model/types';
import {
  copyMarketingContentToClipboard,
  downloadAssetImage,
  downloadCampaignManifestJson,
  downloadMarketingCopyTxt,
  downloadSelectedAssetImages,
  getExportableAssets,
  ZIP_EXPORT_CAPABILITY,
} from '../services/export-service';
import { useStudio as useDesignGenerationStore } from '../store/studio-context';
import { CampaignImageLightbox } from './CampaignImageLightbox';
import { CreativeGenerationPlaceholder } from './CreativeGenerationPlaceholder';
import { SocialPostPreview } from './SocialPostPreview';

import { LiveExportDialog, LiveImageReview, type DeliveryActions } from './LiveDeliveryControls';
import { pending, published } from '../services/live/asset-access';
import type { LiveArtifactViewState } from '../services/live/response-mapper';

export interface CampaignProductionStepLiveMode {
  readonly actions: DeliveryActions | null;
  readonly busy: boolean;
  readonly error: string | null;
  readonly states: Record<string, LiveArtifactViewState>;
  readonly isBackendMode: boolean;
  readonly liveBanner: ReactNode;
  readonly liveAssets: CampaignAsset[];
  readonly liveSnapshot: CampaignInputSnapshot | null;
  readonly liveProgress: DerivedGenerationProgress;
  readonly cancelling: boolean;
  readonly onCancelLiveJob: () => void;
}

export interface CampaignProductionStepProps {
  exportDialogOpen: boolean;
  onExportDialogOpenChange: (open: boolean) => void;
  onBackToDirection: () => void;
  onViewProductProfile?: () => void;
  liveMode?: CampaignProductionStepLiveMode;
}

function AssetStatusBadge({
  status,
  onMedia = false,
}: {
  status: AssetGenerationStatus;
  onMedia?: boolean;
}) {
  if (onMedia) {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 backdrop-blur-xs">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            Hoàn thành
          </span>
        );
      case 'generating':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            Đang tạo ảnh
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-red-400 backdrop-blur-xs">
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
            Tạo ảnh thất bại
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-xs">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {status === 'cancelled' ? 'Đã hủy' : 'Đang chờ'}
          </span>
        );
    }
  }

  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Hoàn thành
        </span>
      );
    case 'generating':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border-selected bg-surface-selected px-2 py-0.5 text-[10px] font-semibold text-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          Đang tạo ảnh
        </span>
      );
    case 'queued':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          <Clock className="h-3 w-3" aria-hidden="true" />
          Đang chờ
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
          Tạo ảnh thất bại
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border-strong bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          <XCircle className="h-3 w-3" aria-hidden="true" />
          Đã hủy
        </span>
      );
    default:
      return (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          Chưa bắt đầu
        </span>
      );
  }
}

export function CampaignProductionStep({
  exportDialogOpen,
  onExportDialogOpenChange,
  onBackToDirection,
  onViewProductProfile,
  liveMode,
}: CampaignProductionStepProps) {
  const customCampaignTitle = useDesignGenerationStore((s) => s.customCampaignTitle);
  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedThemeId = useDesignGenerationStore((s) => s.selectedThemeId);
  const spec = useDesignGenerationStore((s) => s.spec);
  const storeSnapshot = useDesignGenerationStore((s) => s.snapshot);
  const storeAssets = useDesignGenerationStore((s) => s.assets);
  const isBackendMode = Boolean(liveMode?.isBackendMode);
  const snapshot = isBackendMode ? liveMode!.liveSnapshot : storeSnapshot;
  const assets = isBackendMode ? liveMode!.liveAssets : storeAssets;
  const selectedAssetId = useDesignGenerationStore((s) => s.selectedAssetId);
  const rawViewMode = useDesignGenerationStore((s) => s.productionViewMode);
  const inspectorTab = useDesignGenerationStore((s) => s.inspectorTab);
  const savedMockCopy = useDesignGenerationStore((s) => s.marketingContent);
  const actions = liveMode?.actions;
  const serverCopy = actions?.delivery.content;
  const marketingContent = useMemo(() => serverCopy
    ? { ...serverCopy, isMockDefault: false } : savedMockCopy, [savedMockCopy, serverCopy]);
  const copyEnabled = snapshot?.includeMarketingContent ?? spec.includeMarketingContent;
  const [editingVersion, setEditingVersion] = useState(0);
  const currentVersion = (id: string) => {
    const slot = actions?.delivery.assets.find(item => item.id === id);
    return slot ? published(slot) : null;
  };
  const canDownload = (asset: CampaignAsset) => !liveMode || Boolean(currentVersion(asset.id));
  const isSelectedForExport = (asset: CampaignAsset) => {
    const version = currentVersion(asset.id);
    return actions ? !!version && !actions.excluded.has(version.id) : asset.includedInExport;
  };
  const toggleExport = (id: string, checked: boolean) => {
    if (!liveMode) return toggleAssetExportInclusion(id, checked);
    const version = currentVersion(id);
    if (version) actions?.choose(version.id, checked);
  };
  const regeneratingMarketing = useDesignGenerationStore(
    (s) => s.regeneratingMarketing,
  );

  const selectAsset = useDesignGenerationStore((s) => s.selectAsset);
  const setProductionViewMode = useDesignGenerationStore(
    (s) => s.setProductionViewMode,
  );
  const setInspectorTab = useDesignGenerationStore((s) => s.setInspectorTab);
  const toggleAssetExportInclusion = useDesignGenerationStore(
    (s) => s.toggleAssetExportInclusion,
  );
  const startCampaignGeneration = useDesignGenerationStore(
    (s) => s.startCampaignGeneration,
  );
  const cancelCampaignGeneration = useDesignGenerationStore(
    (s) => s.cancelCampaignGeneration,
  );
  const regenerateAsset = useDesignGenerationStore((s) => s.regenerateAsset);
  const retryFailedAssets = useDesignGenerationStore((s) => s.retryFailedAssets);
  const updateMarketingContent = useDesignGenerationStore(
    (s) => s.updateMarketingContent,
  );
  const regenerateMarketingCopy = useDesignGenerationStore(
    (s) => s.regenerateMarketingCopy,
  );
  const restoreDemoMarketingCopy = useDesignGenerationStore(
    (s) => s.restoreDemoMarketingCopy,
  );
  const setIncludeMarketingContent = useDesignGenerationStore(
    (s) => s.setIncludeMarketingContent,
  );

  const productionViewMode = normalizeProductionViewMode(rawViewMode);

  // Minimal presentation state for on-demand Image Lightbox Modal
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const lastLightboxTriggerRef = useRef<HTMLElement | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [editingMarketing, setEditingMarketing] = useState(false);

  const [headlineDraft, setHeadlineDraft] = useState(marketingContent.headline);
  const [captionDraft, setCaptionDraft] = useState(marketingContent.caption);
  const [ctaDraft, setCtaDraft] = useState(marketingContent.cta);
  const [hashtagsDraft, setHashtagsDraft] = useState(
    marketingContent.hashtags.join(' '),
  );

  useEffect(() => {
    if (editingMarketing) return;
    setHeadlineDraft(marketingContent.headline);
    setCaptionDraft(marketingContent.caption);
    setCtaDraft(marketingContent.cta);
    setHashtagsDraft(marketingContent.hashtags.join(' '));
  }, [
    marketingContent.headline,
    marketingContent.caption,
    marketingContent.cta,
    marketingContent.hashtags,
    marketingContent.version,
    editingMarketing,
  ]);

  const storeProgress = useMemo(() => deriveGenerationProgress(storeAssets), [storeAssets]);
  const progress = isBackendMode ? liveMode!.liveProgress : storeProgress;
  const exportableAssets = useMemo(
    () => actions ? assets.filter(asset => actions.delivery.assets.some(slot =>
      slot.id === asset.id && slot.current && actions.selection.assetVersionIds.includes(slot.current.id))) : getExportableAssets(assets),
    [assets, actions],
  );

  const previewableAssets = useMemo(
    () =>
      assets.filter(
        (asset) => asset.status === 'completed' && Boolean(asset.imageUrl),
      ),
    [assets],
  );

  // Close lightbox safely if view switches away from Gallery or the previewed asset becomes unavailable
  useEffect(() => {
    if (productionViewMode !== 'gallery' && previewAssetId !== null) {
      setPreviewAssetId(null);
      return;
    }
    if (
      previewAssetId !== null &&
      !previewableAssets.some((asset) => asset.id === previewAssetId)
    ) {
      setPreviewAssetId(null);
    }
  }, [productionViewMode, previewAssetId, previewableAssets]);

  const activeAsset: CampaignAsset | null = useMemo(() => {
    if (assets.length === 0) return null;
    return assets.find((item) => item.id === selectedAssetId) ?? assets[0];
  }, [assets, selectedAssetId]);

  const currentFingerprint = useMemo(
    () =>
      computeCampaignInputFingerprint({
        customCampaignTitle,
        product,
        references,
        themeId: selectedThemeId,
        spec,
      }),
    [customCampaignTitle, product, references, selectedThemeId, spec],
  );

  const inputsAreStale = Boolean(
    snapshot && snapshot.fingerprint !== currentFingerprint,
  );

  const isGeneratingCampaign =
    progress.status === 'generating' || progress.status === 'queued';

  const parsedHashtagsDraft = useMemo(
    () =>
      hashtagsDraft
        .split(/[\s,]+/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .map((tag) => (tag.startsWith('#') ? tag : `#${tag}`)),
    [hashtagsDraft],
  );

  const marketingDirty =
    headlineDraft !== marketingContent.headline ||
    captionDraft !== marketingContent.caption ||
    ctaDraft !== marketingContent.cta ||
    parsedHashtagsDraft.join(' ') !== marketingContent.hashtags.join(' ');

  const liveMarketingPreview = useMemo(
    () =>
      editingMarketing
        ? {
            ...marketingContent,
            headline: headlineDraft,
            caption: captionDraft,
            cta: ctaDraft,
            hashtags: parsedHashtagsDraft,
          }
        : marketingContent,
    [
      editingMarketing,
      marketingContent,
      headlineDraft,
      captionDraft,
      ctaDraft,
      parsedHashtagsDraft,
    ],
  );

  const handleSaveMarketingContent = () => {
    if (isBackendMode) {
      const fields = { headline: headlineDraft.trim(), caption: captionDraft.trim(), cta: ctaDraft.trim(), hashtags: parsedHashtagsDraft };
      if (!fields.headline || !fields.caption || !fields.cta || fields.headline.length > 120 || fields.caption.length > 2200
        || fields.cta.length > 160 || fields.hashtags.length > 15 || new Set(fields.hashtags).size !== fields.hashtags.length
        || fields.hashtags.some(tag => tag.length > 40 || !/^#[\p{L}\p{M}0-9_]+$/u.test(tag))) {
        toast.error('Kiểm tra tiêu đề, nội dung, CTA và tối đa 15 hashtag khác nhau.');
        return;
      }
      void actions?.saveCopy(fields, editingVersion).then(ok => {
        if (ok) { setEditingMarketing(false); toast.success('Đã lưu nội dung quảng cáo.'); }
      });
      return;
    }
    updateMarketingContent({
      headline: headlineDraft.trim(),
      caption: captionDraft.trim(),
      cta: ctaDraft.trim(),
      hashtags: parsedHashtagsDraft,
    });
    setEditingMarketing(false);
    toast.success('Đã lưu nội dung quảng cáo.');
  };

  const handleCancelMarketingEdit = () => {
    setHeadlineDraft(marketingContent.headline);
    setCaptionDraft(marketingContent.caption);
    setCtaDraft(marketingContent.cta);
    setHashtagsDraft(marketingContent.hashtags.join(' '));
    setEditingMarketing(false);
  };

  const handleCopyMarketing = async () => {
    const ok = await copyMarketingContentToClipboard(liveMarketingPreview);
    if (ok) {
      setCopiedJustNow(true);
      toast.success('Đã sao chép nội dung.');
      globalThis.setTimeout(() => setCopiedJustNow(false), 1800);
    } else {
      toast.error('Trình duyệt không hỗ trợ sao chép vào bộ nhớ tạm.');
    }
  };

  const handleSingleAssetDownload = (asset: CampaignAsset) => {
    if (!snapshot) return;
    if (liveMode) {
      const version = currentVersion(asset.id);
      if (version) void actions?.download(version.id, 'image');
      return;
    }
    const result = downloadAssetImage(asset, snapshot.campaignName);
    if (result.ok) {
      toast.success(`Đã tải ảnh xuống: ${result.filename}`);
    } else {
      toast.error(result.reason ?? 'Ảnh chưa sẵn sàng để tải xuống.');
    }
  };

  const handleOpenLightbox = (
    asset: CampaignAsset,
    triggerEl?: HTMLElement | null,
  ) => {
    if (asset.status !== 'completed' || !asset.imageUrl) return;
    lastLightboxTriggerRef.current =
      triggerEl ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    selectAsset(asset.id);
    setPreviewAssetId(asset.id);
  };

  const handleRestoreLightboxFocus = useCallback(() => {
    const trigger = lastLightboxTriggerRef.current;
    if (trigger && trigger.isConnected) {
      trigger.focus();
    }
  }, []);

  if (isBackendMode && !snapshot) {
    return <div className="p-5" role="status">{liveMode?.liveBanner}Đang đồng bộ bộ ảnh trên máy chủ…</div>;
  }
  if (!snapshot || (!isBackendMode && assets.length === 0)) {
    return (
      <div
        data-testid="step-campaign-empty"
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-raised text-foreground">
          <Images className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-heading text-lg font-bold text-foreground">
          Chưa có bộ ảnh quảng cáo
        </h1>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
          Chọn phong cách thiết kế và bộ ảnh mong muốn ở bước Phong cách sáng tạo để bắt đầu tạo ảnh mô phỏng.
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onBackToDirection}
          className="mt-5 h-9 rounded-lg px-4 text-xs font-semibold"
        >
          Đi tới Phong cách sáng tạo
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="step-campaign-studio"
      className="flex min-h-0 flex-1 flex-col lg:flex-row"
    >
      {/* LEFT / CENTER WORKSPACE: Gallery | Post Preview */}
      <section
        aria-label="Không gian bộ ảnh quảng cáo"
        className="flex min-w-0 flex-1 flex-col p-4 sm:p-5"
      >
        {liveMode?.liveBanner}
        {/* Top Studio Toolbar: Gallery | Post Preview + Live Derived Progress */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 pb-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Chế độ xem chiến dịch"
              className="inline-flex rounded-lg border border-border bg-surface-raised p-0.5"
            >
              <button
                type="button"
                data-testid="view-mode-gallery"
                aria-pressed={productionViewMode === 'gallery'}
                onClick={() => setProductionViewMode('gallery')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  productionViewMode === 'gallery'
                    ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Bộ ảnh
              </button>
              <button
                type="button"
                data-testid="view-mode-post-preview"
                aria-pressed={productionViewMode === 'post-preview'}
                onClick={() => setProductionViewMode('post-preview')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                  productionViewMode === 'post-preview'
                    ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                Xem trước bài đăng
              </button>
            </div>

            <div className="hidden xl:flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                data-testid="campaign-snapshot-theme"
                className="font-semibold text-foreground"
              >
                {snapshot.themeDisplayName}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {snapshot.dimensions.width} × {snapshot.dimensions.height} px
              </span>
            </div>

            {onViewProductProfile && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="step3-open-profile-viewer"
                onClick={onViewProductProfile}
                className="h-7 gap-1.5 rounded-lg px-2.5 text-xs"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Xem hồ sơ sản phẩm
              </Button>
            )}
          </div>

          {/* Derived Generation Status & Progress */}
          <div
            data-testid="generation-progress-bar"
            data-status={progress.status}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
              <div className="w-16 sm:w-20">
                <Progress value={progress.percent} className="h-1.5 bg-surface-interactive" />
              </div>
              <span
                data-testid="generation-progress-text"
                className="text-xs font-semibold tabular-nums text-foreground whitespace-nowrap"
              >
                {progress.completed}/{progress.total} ảnh ({progress.percent}%)
              </span>
              <span className="hidden sm:inline text-[11px] font-medium text-muted-foreground whitespace-nowrap">
                {progress.status === 'generating' || progress.status === 'queued'
                  ? 'Đang tạo ảnh…'
                  : progress.status === 'completed'
                    ? isBackendMode && actions?.delivery.outcome !== 'COMPLETED' ? 'Đã xử lý ảnh' : 'Hoàn thành chiến dịch'
                    : progress.status === 'partial'
                      ? 'Hoàn thành một phần'
                      : progress.status === 'failed'
                        ? 'Tạo ảnh thất bại'
                        : progress.status === 'cancelled'
                          ? 'Đã hủy'
                          : 'Sẵn sàng'}
              </span>
            </div>

            {isGeneratingCampaign && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="cancel-generation-button"
                disabled={liveMode?.cancelling}
                onClick={() => {
                  if (isBackendMode) {
                    liveMode!.onCancelLiveJob();
                    return;
                  }
                  cancelCampaignGeneration();
                  toast('Đã hủy các ảnh đang chờ trong hàng đợi mô phỏng.');
                }}
                className="h-8 rounded-lg px-2.5 text-xs"
              >
                Hủy
              </Button>
            )}

            {!isBackendMode && !isGeneratingCampaign && (progress.failed > 0 || progress.cancelled > 0) && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="retry-failed-button"
                onClick={() => retryFailedAssets()}
                className="h-8 gap-1.5 rounded-lg px-2.5 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Thử lại ảnh lỗi
              </Button>
            )}
          </div>
        </div>

        {/* Stale Inputs Disclosure Banner */}
        {!isBackendMode && inputsAreStale && (
          <div
            role="status"
            data-testid="stale-campaign-banner"
            className="mb-3 flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-xl border border-warning/35 bg-warning/10 px-3.5 py-2 text-xs"
          >
            <div className="flex min-w-0 items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  Thông tin sản phẩm hoặc phong cách đã thay đổi
                </p>
                <p className="text-[11px] text-foreground-secondary">
                  Bộ ảnh hiện tại vẫn giữ nguyên theo phong cách {snapshot.themeDisplayName} cho đến khi bạn tạo lại.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="regenerate-updated-campaign"
              disabled={isGeneratingCampaign}
              onClick={() => {
                startCampaignGeneration();
                toast.success('Đã bắt đầu tạo lại bộ ảnh mô phỏng mới.');
              }}
              className="h-8 shrink-0 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Tạo lại bộ ảnh mới
            </Button>
          </div>
        )}

        {/* GALLERY VIEW (Primary Campaign Production Workspace) */}
        {productionViewMode === 'gallery' && (
          <div className="flex flex-1 flex-col gap-4">
            {/* Cohesive Campaign Media Grid */}
            <div
              data-testid="campaign-gallery-grid"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              {assets.map((asset, index) => {
                const isSelected = activeAsset?.id === asset.id;
                const canPreview =
                  asset.status === 'completed' && Boolean(asset.imageUrl);

                return (
                  <article
                    key={asset.id}
                    data-testid={`gallery-card-${asset.roleId}`}
                    data-asset-status={asset.status}
                    className={cn(
                      'group flex flex-col overflow-hidden rounded-2xl border bg-card transition-colors',
                      isSelected
                        ? 'border-border-selected ring-1 ring-border-selected'
                        : 'border-border hover:border-border-strong',
                    )}
                  >
                    {/* Aspect-Preserved 1:1 Media Stage with Top-Right Expand Action */}
                    <div className="relative aspect-square w-full overflow-hidden bg-surface-raised">
                      <button
                        type="button"
                        data-testid={`gallery-select-${asset.roleId}`}
                        onClick={(event) => {
                          selectAsset(asset.id);
                          if (canPreview) {
                            handleOpenLightbox(asset, event.currentTarget);
                          }
                        }}
                        aria-label={
                          canPreview
                            ? `Chọn và xem ảnh đầy đủ: ${asset.title}`
                            : `Chọn ${asset.title}`
                        }
                        className="block h-full w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                      >
                        {canPreview && asset.imageUrl ? (
                          <img
                            src={asset.imageUrl}
                            alt={`${asset.title} — ${snapshot.product.name}`}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02] recut-artwork-reveal"
                          />
                        ) : asset.status === 'completed' ? (
                          <CreativeGenerationPlaceholder status="loading-result" compact />
                        ) : asset.status === 'generating' ? (
                          <CreativeGenerationPlaceholder status="generating" compact />
                        ) : asset.status === 'failed' ? (
                          <div
                            data-testid={`gallery-failed-state-${asset.roleId}`}
                            className="flex h-full w-full flex-col items-center justify-center gap-2 bg-destructive/5 p-4 text-center"
                          >
                            <AlertCircle className="h-6 w-6 text-destructive" />
                            <span className="text-xs font-semibold text-destructive">
                              Tạo ảnh thất bại
                            </span>
                          </div>
                        ) : asset.status === 'queued' ? (
                          <CreativeGenerationPlaceholder status="queued" compact />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
                            <Clock className="h-6 w-6" />
                            <span className="text-xs">
                              {asset.status === 'cancelled'
                                ? 'Đã hủy'
                                : 'Chưa bắt đầu'}
                            </span>
                          </div>
                        )}
                      </button>

                      {/* Top-Left Index & Short Role Pill */}
                      <span className="pointer-events-none absolute left-2.5 top-2.5 shrink-0 whitespace-nowrap rounded-md bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-xs">
                        0{index + 1} · {asset.shortLabel}
                      </span>

                      {/* Top-Right: Expand Icon Button when ready, or Status Badge when not ready */}
                      {canPreview ? (
                        <button
                          type="button"
                          data-testid={`gallery-expand-${asset.roleId}`}
                          onClick={(event) =>
                            handleOpenLightbox(asset, event.currentTarget)
                          }
                          aria-label={`Xem ảnh đầy đủ: ${asset.title}`}
                          title="Xem ảnh đầy đủ"
                          className="absolute right-2.5 top-2.5 z-10 flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/70 text-white backdrop-blur-xs transition-colors hover:bg-black/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : (
                        <div className="pointer-events-none absolute right-2.5 top-2.5">
                          <AssetStatusBadge status={asset.status} onMedia />
                        </div>
                      )}
                    </div>

                    {/* Compact Media Asset Card Footer */}
                    <div className="flex flex-col gap-2.5 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              data-testid={`gallery-inspect-${asset.roleId}`}
                              onClick={() => selectAsset(asset.id)}
                              className="truncate text-left text-xs font-bold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xs cursor-pointer"
                            >
                              {asset.title}
                            </button>
                            {asset.status === 'completed' && (
                              <CheckCircle2
                                className="h-3.5 w-3.5 shrink-0 text-success"
                                aria-label="Hoàn thành"
                              />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                            {asset.width} × {asset.height} px · {asset.format}
                            {asset.generationCount > 1
                              ? ` · Lần #${asset.generationCount}`
                              : ''}
                          </p>
                        </div>
                        <Switch
                          data-testid={`gallery-export-switch-${asset.roleId}`}
                          disabled={!canDownload(asset)}
                          checked={isSelectedForExport(asset)}
                          onCheckedChange={(checked) =>
                            toggleExport(asset.id, checked)
                          }
                          aria-label={`Chọn ${asset.title} để xuất`}
                          className="data-[state=checked]:bg-foreground data-[state=unchecked]:bg-surface-interactive"
                        />
                      </div>

                      {actions?.delivery.assets.some(slot => slot.id === asset.id && pending(slot)) && (
                        <Button variant="outline" size="sm" onClick={() => { selectAsset(asset.id); setInspectorTab('asset');
                          document.getElementById('design-review-area')?.scrollIntoView({ block: 'nearest' }); }}>
                          Chờ duyệt · Xem phiên bản
                        </Button>
                      )}
                      <div className="flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`gallery-regenerate-${asset.roleId}`}
                          disabled={!!liveMode?.busy || isGeneratingCampaign || asset.status === 'generating'}
                          onClick={() => {
                            selectAsset(asset.id);
                            if (liveMode) void actions?.regenerate(asset.id);
                            else void regenerateAsset(asset.id);
                          }}
                          className="h-7 flex-1 gap-1.5 rounded-lg px-2.5 text-[11px] font-medium"
                        >
                          {asset.status === 'generating' ? (
                            <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
                          ) : (
                            <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {asset.status === 'failed' || asset.status === 'cancelled'
                              ? 'Thử lại'
                              : 'Tạo lại'}
                          </span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid={`gallery-download-${asset.roleId}`}
                          disabled={!canPreview || !canDownload(asset)}
                          onClick={() => handleSingleAssetDownload(asset)}
                          aria-label={`Tải ảnh xuống: ${asset.title}`}
                          title={`Tải ảnh xuống: ${asset.title}`}
                          className="h-7 w-7 shrink-0 rounded-lg p-0"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* SOCIAL POST PREVIEW MODE */}
        {productionViewMode === 'post-preview' && (
          <SocialPostPreview
            snapshot={snapshot}
            assets={isBackendMode ? assets.filter(canDownload) : assets}
            marketingContent={liveMarketingPreview}
            includeMarketingContent={copyEnabled && (!isBackendMode || Boolean(actions?.copy) || editingMarketing)}
            canEdit={!isBackendMode || copyEnabled}
            onCopyCaption={() => void handleCopyMarketing()}
            copiedJustNow={copiedJustNow}
            onEditCopy={() => {
              setInspectorTab('marketing');
              setEditingVersion(marketingContent.version);
              setEditingMarketing(true);
            }}
          />
        )}
      </section>

      {/* RIGHT PANEL: Asset Inspector & Editorial Marketing Copy */}
      <aside
        id="design-review-area"
        aria-label="Chi tiết ảnh và nội dung quảng cáo"
        className="w-full shrink-0 border-t border-border/80 bg-card lg:w-[310px] lg:border-l lg:border-t-0 xl:w-[350px]"
      >
        {/* Neutral Tab Switcher */}
        <div className="sticky top-0 z-10 border-b border-border/70 bg-card p-3">
          <div
            role="tablist"
            aria-label="Mục chi tiết chiến dịch"
            className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-raised p-0.5"
          >
            <button
              type="button"
              role="tab"
              data-testid="inspector-tab-asset"
              aria-selected={inspectorTab === 'asset'}
              onClick={() => setInspectorTab('asset')}
              className={cn(
                'h-8 rounded-md px-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap xl:text-xs',
                inspectorTab === 'asset'
                  ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Chi tiết ảnh
            </button>
            <button
              type="button"
              role="tab"
              data-testid="inspector-tab-marketing"
              aria-selected={inspectorTab === 'marketing'}
              onClick={() => setInspectorTab('marketing')}
              className={cn(
                'h-8 rounded-md px-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap xl:text-xs',
                inspectorTab === 'marketing'
                  ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Nội dung quảng cáo
            </button>
          </div>
        </div>

        {/* TAB 1: ASSET INSPECTOR */}
        {inspectorTab === 'asset' && activeAsset && (
          <div
            role="tabpanel"
            data-testid="asset-inspector-panel"
            className="flex flex-col divide-y divide-border/70"
          >
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Loại ảnh đang chọn
                  </p>
                  <h2
                    data-testid="inspector-asset-title"
                    className="mt-0.5 font-heading text-base font-bold text-foreground"
                  >
                    {activeAsset.title}
                  </h2>
                </div>
                <AssetStatusBadge status={activeAsset.status} />
              </div>

              <p className="text-xs leading-relaxed text-foreground-secondary">
                {activeAsset.description}
              </p>

              {activeAsset.isFallback && (
                <div
                  data-testid="inspector-fallback-notice"
                  className="space-y-0.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-[11px] text-foreground"
                >
                  <p className="font-semibold text-amber-700 dark:text-amber-300">
                    Vai trò đã được thay thế có xác nhận
                  </p>
                  <p>
                    <span className="text-muted-foreground">Yêu cầu:</span>{' '}
                    <strong>{activeAsset.roleId === 'alternate-hero' ? 'Packaging' : activeAsset.shortLabel}</strong>
                    {' · '}
                    <span className="text-muted-foreground">Đã tạo:</span>{' '}
                    <strong>{activeAsset.title}</strong> (<code>{activeAsset.roleId}</code>)
                  </p>
                  {activeAsset.fallbackReason && (
                    <p className="text-muted-foreground">Lý do: {activeAsset.fallbackReason}</p>
                  )}
                </div>
              )}

              {activeAsset.status === 'failed' && (
                <div
                  role="alert"
                  data-testid="inspector-asset-failed-state"
                  className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
                >
                  <p className="font-semibold">Không thể tạo ảnh này</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed">
                    {activeAsset.errorMessage ??
                      'Không thể tạo ảnh này. Bạn có thể thử tạo lại.'}
                  </p>
                </div>
              )}

              {actions && liveMode && <LiveImageReview key={activeAsset.id} actions={actions} slotId={activeAsset.id}
                states={liveMode.states} busy={liveMode.busy} />}
              {/* Essential Technical Specs */}
              <dl className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface-raised p-3 text-xs">
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Kích thước
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                    {activeAsset.width} × {activeAsset.height} px
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Định dạng
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {activeAsset.format}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Xuất tệp
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {activeAsset.status !== 'completed'
                      ? 'Đang chờ'
                      : isSelectedForExport(activeAsset)
                        ? 'Đã chọn'
                        : 'Bỏ chọn'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Lần tạo
                  </dt>
                  <dd
                    data-testid="asset-generation-count"
                    className="mt-0.5 font-mono font-semibold tabular-nums text-foreground"
                  >
                    #{activeAsset.generationCount}
                  </dd>
                </div>
              </dl>

              {/* Honest Provenance & Simulation Note */}
              <div className="rounded-lg border border-border/70 bg-surface-raised px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                <p>{activeAsset.placeholderNote}</p>
                {activeAsset.simulationNote && (
                  <p
                    data-testid="asset-simulation-note"
                    className="mt-1 font-medium text-foreground-secondary"
                  >
                    {activeAsset.simulationNote}
                  </p>
                )}
              </div>
            </div>

            {/* Export Inclusion Control */}
            <div className="p-4">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5">
                <div className="min-w-0">
                  <label
                    htmlFor="asset-export-toggle"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Chọn để xuất
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    Đã chọn {exportableAssets.length}/{assets.length} ảnh
                  </p>
                </div>
                <Switch
                  id="asset-export-toggle"
                  data-testid="asset-export-toggle"
                  disabled={!canDownload(activeAsset)}
                  checked={isSelectedForExport(activeAsset)}
                  onCheckedChange={(checked) =>
                    toggleExport(activeAsset.id, checked)
                  }
                  className="data-[state=checked]:bg-foreground data-[state=unchecked]:bg-surface-interactive"
                />
              </div>
            </div>

            {/* Snapshot Context Summary */}
            <div className="space-y-1.5 p-4 text-xs">
              <p className="font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Thông tin chiến dịch
              </p>
              <div className="space-y-1 text-foreground-secondary">
                <p>
                  <span className="text-muted-foreground">{isBackendMode ? 'Chiến dịch:' : 'Sản phẩm:'}</span>{' '}
                  <strong className="font-semibold text-foreground">
                    {isBackendMode ? snapshot.campaignName : snapshot.product.brand + ' ' + snapshot.product.name}
                  </strong>
                </p>
                <p>
                  <span className="text-muted-foreground">Phong cách:</span>{' '}
                  <strong className="font-semibold text-foreground">
                    {snapshot.themeDisplayName}
                  </strong>
                </p>
                <p>
                  <span className="text-muted-foreground">Hình ảnh sản phẩm:</span>{' '}
                  <span className="tabular-nums font-medium text-foreground">
                    {isBackendMode ? 'Theo hồ sơ khi tạo' : snapshot.referenceCount + ' ảnh'}
                  </span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: EDITORIAL MARKETING CONTENT PANEL */}
        {inspectorTab === 'marketing' && (
          <div
            role="tabpanel"
            data-testid="marketing-content-panel"
            className="flex flex-col space-y-4 p-4"
          >
            {isBackendMode && !copyEnabled ? (
              <p className="text-sm text-muted-foreground">Chiến dịch này không yêu cầu nội dung quảng cáo.</p>
            ) : isBackendMode && !serverCopy && !editingMarketing ? (
              <div className="space-y-3 text-sm">
                <p>{['RUNNING', 'QUEUED'].includes(actions?.delivery.contentStatus ?? '') ?
                  'Đang soạn nội dung…' : 'Chưa có nội dung. Các ảnh đã duyệt vẫn có thể xuất riêng.'}</p>
                <Button disabled={liveMode?.busy} onClick={() => void actions?.regenerateCopy()}>Tạo lại nội dung</Button>
                <Button variant="outline" disabled={liveMode?.busy} onClick={() => { setEditingVersion(0); setEditingMarketing(true); }}>Viết nội dung</Button>
              </div>
            ) : !copyEnabled ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-raised p-4 text-center">
                <p className="text-xs font-semibold text-foreground">
                  Nội dung quảng cáo đang tắt
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Bật tính năng này để xem, chỉnh sửa, sao chép và xem trước tiêu đề, nội dung bài viết, CTA và hashtag tách biệt với hình ảnh.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isBackendMode}
                  title={
                    isBackendMode
                      ? 'Nội dung tiếp thị AI chưa bật ở giai đoạn tích hợp tạm thời.'
                      : undefined
                  }
                  onClick={() => setIncludeMarketingContent(true)}
                  className="mt-3 h-8 rounded-lg text-xs font-semibold"
                >
                  Bật nội dung quảng cáo
                </Button>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Nội dung quảng cáo
                    </h2>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      Nội dung được tạo riêng cho chiến dịch và đồng bộ với bản xem trước bài đăng.
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border border-border bg-surface-raised px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                    v{marketingContent.version}
                  </span>
                </div>

                {isBackendMode && editingMarketing && editingVersion !== marketingContent.version &&
                  <p role="alert">Đã có phiên bản mới. Bản sửa của bạn vẫn còn ở đây. Hãy sao chép trước khi hủy chỉnh sửa.</p>}
                {!editingMarketing ? (
                  <div className="space-y-3.5">
                    <div className="space-y-3 rounded-xl border border-border bg-surface-raised p-4">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Tiêu đề
                        </span>
                        <h3
                          data-testid="marketing-headline-display"
                          className="mt-1 font-heading text-sm font-bold leading-snug text-foreground"
                        >
                          {marketingContent.headline}
                        </h3>
                      </div>

                      <div className="border-t border-border/60 pt-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Nội dung bài viết
                        </span>
                        <p
                          data-testid="marketing-caption-display"
                          className="mt-1 text-xs leading-relaxed text-foreground-secondary sm:text-[13px]"
                        >
                          {marketingContent.caption}
                        </p>
                      </div>

                      <div className="border-t border-border/60 pt-3">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Lời kêu gọi hành động (CTA)
                        </span>
                        <p className="mt-1 text-xs font-semibold text-foreground">
                          {marketingContent.cta}
                        </p>
                      </div>

                      {marketingContent.hashtags.length > 0 && (
                        <div className="flex flex-wrap gap-1 border-t border-border/60 pt-3">
                          {marketingContent.hashtags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md border border-border bg-card px-2 py-0.5 text-[10px] font-medium text-foreground-secondary"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid="marketing-edit-button"
                        onClick={() => { setEditingVersion(marketingContent.version); setEditingMarketing(true); }}
                        title="Chỉnh sửa nội dung"
                        className="h-8 gap-1.5 rounded-lg px-2 text-xs font-semibold"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Chỉnh sửa</span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="marketing-copy-button"
                        onClick={() => void handleCopyMarketing()}
                        title="Sao chép nội dung"
                        className="h-8 gap-1.5 rounded-lg px-2 text-xs font-semibold"
                      >
                        {copiedJustNow ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {copiedJustNow ? 'Đã sao chép' : 'Sao chép'}
                        </span>
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="marketing-regenerate-button"
                        disabled={regeneratingMarketing || liveMode?.busy}
                        title="Tạo lại nội dung"
                        onClick={() => {
                          if (liveMode) { void actions?.regenerateCopy(); return; }
                          void regenerateMarketingCopy().then(() => {
                            toast.success('Đã tạo phiên bản nội dung quảng cáo mới.');
                          });
                        }}
                        className="h-8 gap-1.5 rounded-lg px-2 text-xs"
                      >
                        {regeneratingMarketing ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                        )}
                        <span className="truncate">Tạo lại</span>
                      </Button>

                      {!isBackendMode && <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid="marketing-restore-button"
                        title="Khôi phục nội dung mẫu"
                        onClick={() => {
                          restoreDemoMarketingCopy();
                          toast('Đã khôi phục nội dung quảng cáo mẫu cho Good Molecules.');
                        }}
                        className="h-8 gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
                      >
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Khôi phục mẫu</span>
                      </Button>}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="marketing-headline"
                        className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                      >
                        Tiêu đề
                      </label>
                      <Input
                        id="marketing-headline"
                        data-testid="marketing-headline-input"
                        value={headlineDraft}
                        onChange={(e) => setHeadlineDraft(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="marketing-caption"
                        className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                      >
                        Nội dung bài viết
                      </label>
                      <Textarea
                        id="marketing-caption"
                        data-testid="marketing-caption-input"
                        value={captionDraft}
                        onChange={(e) => setCaptionDraft(e.target.value)}
                        rows={5}
                        className="min-h-[104px] resize-none text-xs leading-relaxed"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="marketing-cta"
                        className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                      >
                        Lời kêu gọi hành động (CTA)
                      </label>
                      <Input
                        id="marketing-cta"
                        data-testid="marketing-cta-input"
                        value={ctaDraft}
                        onChange={(e) => setCtaDraft(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="marketing-hashtags"
                        className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                      >
                        Hashtag
                      </label>
                      <Input
                        id="marketing-hashtags"
                        data-testid="marketing-hashtags-input"
                        value={hashtagsDraft}
                        onChange={(e) => setHashtagsDraft(e.target.value)}
                        placeholder="#GoodMolecules #Skincare"
                        className="h-8 text-xs"
                      />
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid="marketing-save-button"
                        disabled={!marketingDirty || liveMode?.busy || (isBackendMode && editingVersion !== marketingContent.version)}
                        onClick={handleSaveMarketingContent}
                        className="h-8 flex-1 gap-1.5 rounded-lg text-xs font-semibold"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        Lưu thay đổi
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleCancelMarketingEdit}
                        className="h-8 gap-1 rounded-lg px-2.5 text-xs text-muted-foreground"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Hủy
                      </Button>
                    </div>
                  </div>
                )}

                <p className="rounded-lg border border-border/60 bg-surface-raised px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  Nội dung luôn bám sát thông tin sản phẩm đã xác nhận. Hệ thống không tự thêm tuyên bố lâm sàng hay đánh giá chưa được kiểm chứng.
                </p>
              </>
            )}
          </div>
        )}
      </aside>

      {/* ON-DEMAND CENTERED IMAGE LIGHTBOX MODAL */}
      <CampaignImageLightbox
        assets={previewableAssets}
        previewAssetId={previewAssetId}
        productName={`${snapshot.product.brand} ${snapshot.product.name}`.trim()}
        themeDisplayName={snapshot.themeDisplayName}
        onChangePreviewAsset={setPreviewAssetId}
        canDownload={canDownload}
        onDownloadAsset={handleSingleAssetDownload}
        onRestoreFocus={handleRestoreLightboxFocus}
      />

      {/* EXPORT CAMPAIGN DIALOG */}
      {liveMode ? actions && <LiveExportDialog open={exportDialogOpen} onOpenChange={onExportDialogOpenChange}
        actions={actions} assets={assets} busy={liveMode.busy} error={liveMode.error} /> :
      <Dialog open={exportDialogOpen} onOpenChange={onExportDialogOpenChange}>
        <DialogContent
          data-testid="export-campaign-dialog"
          className="max-w-lg border-border bg-card p-5 sm:p-6"
        >
          <DialogHeader className="text-left">
            <DialogTitle className="font-heading text-lg font-bold text-foreground">
              Xuất chiến dịch
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {snapshot.campaignName} · {snapshot.themeDisplayName}. Chỉ các ảnh đã hoàn thành và được chọn mới có trong danh sách xuất.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Đã chọn để xuất ({exportableAssets.length}/{assets.length} ảnh)
                </span>
                {exportableAssets.length > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="export-download-all-images"
                    onClick={() => {
                      const result = downloadSelectedAssetImages(
                        assets,
                        snapshot.campaignName,
                      );
                      toast.success(
                        `Đã tải xuống ${result.exportedCount} ảnh đã chọn.`,
                      );
                    }}
                    className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    Tải ảnh đã chọn ({exportableAssets.length})
                  </Button>
                )}
              </div>

              {exportableAssets.length === 0 ? (
                <p className="mt-2 rounded-lg border border-dashed border-border bg-surface-raised p-3 text-xs text-muted-foreground">
                  Chưa có ảnh hoàn thành nào được chọn để xuất.
                </p>
              ) : (
                <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto pr-1 scrollbar-thin">
                  {exportableAssets.map((asset) => (
                    <li
                      key={asset.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-raised px-2.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <img
                          src={asset.imageUrl!}
                          alt={asset.title}
                          className="h-9 w-9 shrink-0 rounded-md border border-border/60 object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {asset.title}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {asset.width} × {asset.height} px · {asset.format}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSingleAssetDownload(asset)}
                        className="h-7 shrink-0 gap-1 rounded-md px-2 text-[11px]"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        Tải xuống
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="export-caption-txt"
                disabled={!spec.includeMarketingContent}
                onClick={() => {
                  const filename = downloadMarketingCopyTxt(
                    snapshot.campaignName,
                    snapshot.product,
                    marketingContent,
                    snapshot.themeDisplayName,
                  );
                  toast.success(`Đã xuất tệp ${filename}`);
                }}
                className="h-9 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <FileText className="h-4 w-4 text-foreground-secondary" aria-hidden="true" />
                Nội dung quảng cáo (.txt)
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="export-manifest-json"
                onClick={() => {
                  const filename = downloadCampaignManifestJson({
                    snapshot,
                    campaignName: snapshot.campaignName,
                    product: snapshot.product,
                    assets,
                    marketingContent,
                    includeMarketingContent: spec.includeMarketingContent,
                  });
                  toast.success(`Đã xuất tệp ${filename}`);
                }}
                className="h-9 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <FileJson className="h-4 w-4 text-foreground-secondary" aria-hidden="true" />
                Thông tin chiến dịch (.json)
              </Button>
            </div>

            {/* Honest Deferred ZIP Export Notice */}
            <div
              data-testid="export-zip-deferred-notice"
              className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-raised p-3 text-xs"
            >
              <Archive
                className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">
                    {ZIP_EXPORT_CAPABILITY.label}
                  </span>
                  <span className="rounded bg-surface-interactive px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Chưa hỗ trợ
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {ZIP_EXPORT_CAPABILITY.reason}
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onExportDialogOpenChange(false)}
            >
              Đóng
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
    </div>
  );
}
