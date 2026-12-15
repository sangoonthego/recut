import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileJson,
  FileText,
  Images,
  LayoutGrid,
  Loader2,
  Maximize2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  XCircle,
  ZoomIn,
  ZoomOut,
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
} from '../model/planner';
import { getCreativeThemeById } from '../model/theme-registry';
import type { AssetGenerationStatus, CampaignAsset } from '../model/types';
import {
  copyMarketingContentToClipboard,
  downloadAssetImage,
  downloadCampaignManifestJson,
  downloadMarketingCopyTxt,
  downloadSelectedAssetImages,
  getExportableAssets,
  ZIP_EXPORT_CAPABILITY,
} from '../services/export-service';
import { useDesignGenerationStore } from '../store/useDesignGenerationStore';

const ZOOM_LEVELS = [1, 1.5, 2] as const;

export interface CampaignProductionStepProps {
  exportDialogOpen: boolean;
  onExportDialogOpenChange: (open: boolean) => void;
  onBackToDirection: () => void;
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
            Completed
          </span>
        );
      case 'generating':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            Generating
          </span>
        );
      case 'failed':
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-red-400/30 bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-red-400 backdrop-blur-xs">
            <AlertCircle className="h-3 w-3" aria-hidden="true" />
            Failed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur-xs">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {status === 'cancelled' ? 'Cancelled' : 'Queued'}
          </span>
        );
    }
  }

  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Completed
        </span>
      );
    case 'generating':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border-selected bg-surface-selected px-2 py-0.5 text-[10px] font-semibold text-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          Generating
        </span>
      );
    case 'queued':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          <Clock className="h-3 w-3" aria-hidden="true" />
          Queued
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
          Failed
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          <XCircle className="h-3 w-3" aria-hidden="true" />
          Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          Idle
        </span>
      );
  }
}

export function CampaignProductionStep({
  exportDialogOpen,
  onExportDialogOpenChange,
  onBackToDirection,
}: CampaignProductionStepProps) {
  const campaignName = useDesignGenerationStore((s) => s.campaignName);
  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedThemeId = useDesignGenerationStore((s) => s.selectedThemeId);
  const spec = useDesignGenerationStore((s) => s.spec);
  const snapshot = useDesignGenerationStore((s) => s.snapshot);
  const assets = useDesignGenerationStore((s) => s.assets);
  const selectedAssetId = useDesignGenerationStore((s) => s.selectedAssetId);
  const productionViewMode = useDesignGenerationStore((s) => s.productionViewMode);
  const inspectorTab = useDesignGenerationStore((s) => s.inspectorTab);
  const marketingContent = useDesignGenerationStore((s) => s.marketingContent);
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

  const [zoomIndex, setZoomIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [copiedJustNow, setCopiedJustNow] = useState(false);

  // Local editable form state for Marketing Content so explicit Save works cleanly
  const [headlineDraft, setHeadlineDraft] = useState(marketingContent.headline);
  const [captionDraft, setCaptionDraft] = useState(marketingContent.caption);
  const [ctaDraft, setCtaDraft] = useState(marketingContent.cta);
  const [hashtagsDraft, setHashtagsDraft] = useState(
    marketingContent.hashtags.join(' '),
  );

  useEffect(() => {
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
  ]);

  const progress = useMemo(() => deriveGenerationProgress(assets), [assets]);
  const exportableAssets = useMemo(() => getExportableAssets(assets), [assets]);

  const activeAsset: CampaignAsset | null = useMemo(() => {
    if (assets.length === 0) return null;
    return assets.find((item) => item.id === selectedAssetId) ?? assets[0];
  }, [assets, selectedAssetId]);

  const activeAssetIndex = useMemo(() => {
    if (!activeAsset) return -1;
    return assets.findIndex((item) => item.id === activeAsset.id);
  }, [assets, activeAsset]);

  const snapshotTheme = useMemo(
    () => getCreativeThemeById(snapshot?.themeId ?? selectedThemeId),
    [snapshot?.themeId, selectedThemeId],
  );

  const currentFingerprint = useMemo(
    () =>
      computeCampaignInputFingerprint({
        campaignName,
        product,
        references,
        themeId: selectedThemeId,
        spec,
      }),
    [campaignName, product, references, selectedThemeId, spec],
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

  const goPreviousAsset = () => {
    if (assets.length <= 1 || activeAssetIndex < 0) return;
    const prevIdx = (activeAssetIndex - 1 + assets.length) % assets.length;
    selectAsset(assets[prevIdx].id);
    setZoomIndex(0);
  };

  const goNextAsset = () => {
    if (assets.length <= 1 || activeAssetIndex < 0) return;
    const nextIdx = (activeAssetIndex + 1) % assets.length;
    selectAsset(assets[nextIdx].id);
    setZoomIndex(0);
  };

  // Keyboard navigation in Focus View (only when user is not typing in inputs)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (productionViewMode !== 'focus' || assets.length <= 1) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const prevIdx =
          (Math.max(0, activeAssetIndex) - 1 + assets.length) % assets.length;
        selectAsset(assets[prevIdx].id);
        setZoomIndex(0);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        const nextIdx = (Math.max(0, activeAssetIndex) + 1) % assets.length;
        selectAsset(assets[nextIdx].id);
        setZoomIndex(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [productionViewMode, assets, activeAssetIndex, selectAsset]);

  const handleSaveMarketingContent = () => {
    updateMarketingContent({
      headline: headlineDraft.trim(),
      caption: captionDraft.trim(),
      cta: ctaDraft.trim(),
      hashtags: parsedHashtagsDraft,
    });
    toast.success('Marketing content changes saved.');
  };

  const handleCopyMarketing = async () => {
    const contentToCopy = marketingDirty
      ? {
          ...marketingContent,
          headline: headlineDraft,
          caption: captionDraft,
          cta: ctaDraft,
          hashtags: parsedHashtagsDraft,
        }
      : marketingContent;

    const ok = await copyMarketingContentToClipboard(contentToCopy);
    if (ok) {
      setCopiedJustNow(true);
      toast.success('Marketing copy copied to clipboard.');
      globalThis.setTimeout(() => setCopiedJustNow(false), 1800);
    } else {
      toast.error('Clipboard access is unavailable in this browser context.');
    }
  };

  const handleSingleAssetDownload = (asset: CampaignAsset) => {
    const result = downloadAssetImage(
      asset,
      snapshot?.campaignName ?? campaignName,
    );
    if (result.ok) {
      toast.success(`Downloaded ${result.filename}`);
    } else {
      toast.error(result.reason ?? 'Asset is not ready for download.');
    }
  };

  const zoomScale = ZOOM_LEVELS[zoomIndex];

  if (!snapshot || assets.length === 0) {
    return (
      <div
        data-testid="step-campaign-empty"
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-raised text-foreground">
          <Images className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-heading text-lg font-bold text-foreground">
          No campaign generated yet
        </h1>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
          Choose a static visual theme and planned semantic asset collection in Art Direction Studio to start simulated campaign production.
        </p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onBackToDirection}
          className="mt-5 h-9 rounded-lg px-4 text-xs font-semibold"
        >
          Go to Art Direction Studio
        </Button>
      </div>
    );
  }

  return (
    <div
      data-testid="step-campaign-studio"
      className="flex min-h-0 flex-1 flex-col lg:flex-row"
    >
      {/* LEFT / CENTER WORKSPACE: Media Production Stage + Filmstrip / Gallery */}
      <section
        aria-label="Campaign Production Workspace"
        className="flex min-w-0 flex-1 flex-col p-4 sm:p-6"
      >
        {/* Top Studio Toolbar: View Toggle + Live Derived Progress */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex flex-wrap items-center gap-3">
            {/* Focus / Gallery Switcher (Neutral selection — NOT pink) */}
            <div
              role="group"
              aria-label="Workspace view mode"
              className="inline-flex rounded-lg border border-border bg-surface-raised p-0.5"
            >
              <button
                type="button"
                data-testid="view-mode-focus"
                aria-pressed={productionViewMode === 'focus'}
                onClick={() => setProductionViewMode('focus')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer',
                  productionViewMode === 'focus'
                    ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                Focus View
              </button>
              <button
                type="button"
                data-testid="view-mode-gallery"
                aria-pressed={productionViewMode === 'gallery'}
                onClick={() => setProductionViewMode('gallery')}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors cursor-pointer',
                  productionViewMode === 'gallery'
                    ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                Gallery View
              </button>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">
                {snapshotTheme.displayName}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                {snapshot.dimensions.width} × {snapshot.dimensions.height}
              </span>
            </div>
          </div>

          {/* Derived Generation Status & Progress */}
          <div
            data-testid="generation-progress-bar"
            data-status={progress.status}
            className="flex flex-wrap items-center gap-2.5"
          >
            <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5">
              <div className="w-24 sm:w-28">
                <Progress value={progress.percent} className="h-1.5 bg-surface-interactive" />
              </div>
              <span
                data-testid="generation-progress-text"
                className="text-xs font-semibold tabular-nums text-foreground"
              >
                {progress.completed} / {progress.total} ({progress.percent}%)
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">
                {progress.status === 'generating' || progress.status === 'queued'
                  ? 'Generating…'
                  : progress.status === 'completed'
                    ? 'Campaign complete'
                    : progress.status === 'partial'
                      ? 'Partial completion'
                      : progress.status === 'failed'
                        ? 'Failed'
                        : progress.status === 'cancelled'
                          ? 'Cancelled'
                          : 'Ready'}
              </span>
            </div>

            {isGeneratingCampaign && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="cancel-generation-button"
                onClick={() => {
                  cancelCampaignGeneration();
                  toast('Cancelled remaining queued mock assets.');
                }}
                className="h-8 rounded-lg px-2.5 text-xs"
              >
                Cancel
              </Button>
            )}

            {!isGeneratingCampaign && (progress.failed > 0 || progress.cancelled > 0) && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                data-testid="retry-failed-button"
                onClick={() => retryFailedAssets()}
                className="h-8 gap-1.5 rounded-lg px-2.5 text-xs font-semibold"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry unfinished
              </Button>
            )}
          </div>
        </div>

        {/* Stale Inputs Disclosure Banner */}
        {inputsAreStale && (
          <div
            role="status"
            data-testid="stale-campaign-banner"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/35 bg-warning/10 px-3.5 py-2.5 text-xs"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  Product or direction inputs changed since this campaign was generated
                </p>
                <p className="mt-0.5 text-foreground-secondary">
                  Current mock assets remain bound to your previous snapshot until you confirm a fresh campaign run.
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
                toast.success('Started updated simulated campaign generation.');
              }}
              className="h-8 shrink-0 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Generate Updated Campaign
            </Button>
          </div>
        )}

        {/* FOCUS VIEW */}
        {productionViewMode === 'focus' && activeAsset && (
          <div className="flex flex-1 flex-col gap-3">
            {/* Large Square Media Stage */}
            <div className="relative flex flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-card">
              {/* Stage Sub-Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-mono text-[11px] font-bold text-muted-foreground">
                    0{activeAssetIndex + 1}
                  </span>
                  <h1
                    data-testid="focus-asset-title"
                    className="truncate font-heading text-sm font-bold text-foreground"
                  >
                    {activeAsset.title}
                  </h1>
                  <AssetStatusBadge status={activeAsset.status} />
                </div>

                {/* Zoom, Lightbox & Prev/Next Controls */}
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={activeAsset.status !== 'completed' || zoomIndex === 0}
                    onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
                    aria-label="Zoom out"
                    className="h-7 w-7 p-0"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </Button>
                  <span className="w-10 text-center font-mono text-[11px] tabular-nums text-muted-foreground">
                    {Math.round(zoomScale * 100)}%
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={
                      activeAsset.status !== 'completed' ||
                      zoomIndex === ZOOM_LEVELS.length - 1
                    }
                    onClick={() =>
                      setZoomIndex((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))
                    }
                    aria-label="Zoom in"
                    className="h-7 w-7 p-0"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </Button>

                  <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="focus-prev-asset"
                    disabled={assets.length <= 1}
                    onClick={goPreviousAsset}
                    aria-label="Previous campaign asset"
                    className="h-7 w-7 p-0"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="focus-next-asset"
                    disabled={assets.length <= 1}
                    onClick={goNextAsset}
                    aria-label="Next campaign asset"
                    className="h-7 w-7 p-0"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="focus-fullscreen-button"
                    disabled={activeAsset.status !== 'completed' || !activeAsset.imageUrl}
                    onClick={() => setLightboxOpen(true)}
                    aria-label="Open full-resolution preview"
                    className="h-7 w-7 p-0"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Aspect-Preserved 1:1 Stage Canvas */}
              <div className="relative flex min-h-[290px] flex-1 items-center justify-center overflow-hidden bg-surface-raised p-3 sm:min-h-[340px] sm:p-4">
                <div
                  data-testid="focus-stage-frame"
                  className="relative aspect-square w-full max-w-[390px] xl:max-w-[420px] overflow-hidden rounded-xl border border-border-strong/70 bg-background shadow-theme-soft"
                >
                  {activeAsset.status === 'completed' && activeAsset.imageUrl ? (
                    <div className="h-full w-full overflow-auto">
                      <img
                        data-testid="focus-preview-image"
                        src={activeAsset.imageUrl}
                        alt={`${activeAsset.title} — ${snapshot.product.name} (${snapshotTheme.displayName})`}
                        style={{
                          transform: `scale(${zoomScale})`,
                          transformOrigin: 'center center',
                        }}
                        className="h-full w-full object-cover transition-transform duration-200"
                      />
                    </div>
                  ) : activeAsset.status === 'generating' ? (
                    <div
                      role="status"
                      className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"
                    >
                      <Loader2 className="h-8 w-8 animate-spin text-foreground" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Simulating {activeAsset.title}…
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Mock render pass in progress (1024 × 1024 square frame)
                        </p>
                      </div>
                    </div>
                  ) : activeAsset.status === 'queued' ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 p-6 text-center">
                      <Clock className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Queued in sequence
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Waiting for preceding semantic asset to finish.
                        </p>
                      </div>
                    </div>
                  ) : activeAsset.status === 'failed' ? (
                    <div
                      role="alert"
                      data-testid="focus-asset-failed-state"
                      className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center"
                    >
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
                        <AlertCircle className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-foreground">
                          Asset generation failed
                        </p>
                        <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted-foreground">
                          {activeAsset.errorMessage ??
                            'Simulated error occurred for this asset.'}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        data-testid="focus-retry-asset-button"
                        disabled={isGeneratingCampaign}
                        onClick={() => void regenerateAsset(activeAsset.id)}
                        className="mt-1 h-8 gap-1.5 rounded-lg text-xs font-semibold"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Regenerate This Asset
                      </Button>
                    </div>
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
                      <XCircle className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Generation cancelled
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          You can regenerate this shot individually without affecting completed assets.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isGeneratingCampaign}
                        onClick={() => void regenerateAsset(activeAsset.id)}
                        className="h-8 gap-1.5 rounded-lg text-xs font-semibold"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Generate This Asset
                      </Button>
                    </div>
                  )}

                  {/* Subtle Demo Placeholder Disclosure Corner Pill */}
                  {activeAsset.status === 'completed' && (
                    <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5">
                      <span className="rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                        Demo placeholder · 1024×1024
                      </span>
                      {activeAsset.generationCount > 1 && (
                        <span
                          data-testid="focus-simulation-pass-badge"
                          className="rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs"
                        >
                          Simulated pass #{activeAsset.generationCount}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Campaign Filmstrip (Semantic asset review strip — NOT a video timeline) */}
            <div
              aria-label="Campaign asset filmstrip"
              data-testid="campaign-filmstrip"
              className="rounded-2xl border border-border bg-card px-3 py-2.5"
            >
              <div className="mb-1.5 flex items-center justify-between px-1">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                  Campaign Filmstrip
                </span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {activeAssetIndex + 1} of {assets.length} selected
                </span>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-0.5 scrollbar-thin">
                {assets.map((asset, index) => {
                  const isSelected = asset.id === activeAsset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      data-testid={`filmstrip-item-${asset.roleId}`}
                      data-asset-status={asset.status}
                      aria-pressed={isSelected}
                      onClick={() => {
                        selectAsset(asset.id);
                        setZoomIndex(0);
                      }}
                      className={cn(
                        'group relative flex w-[98px] shrink-0 flex-col overflow-hidden rounded-xl border p-1.5 text-left transition-colors',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                        isSelected
                          ? 'border-border-selected bg-surface-selected text-foreground ring-1 ring-border-selected'
                          : 'border-border bg-surface-raised text-foreground-secondary hover:border-border-strong hover:bg-surface-hover',
                      )}
                    >
                      <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-background">
                        {asset.status === 'completed' && asset.imageUrl ? (
                          <img
                            src={asset.imageUrl}
                            alt={asset.title}
                            className="h-full w-full object-cover"
                          />
                        ) : asset.status === 'generating' ? (
                          <div className="flex h-full w-full items-center justify-center bg-surface-interactive">
                            <Loader2
                              className="h-5 w-5 animate-spin text-foreground"
                              aria-hidden="true"
                            />
                          </div>
                        ) : asset.status === 'failed' ? (
                          <div className="flex h-full w-full items-center justify-center bg-destructive/10">
                            <AlertCircle
                              className="h-5 w-5 text-destructive"
                              aria-hidden="true"
                            />
                          </div>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-surface-interactive">
                            <Clock
                              className="h-4 w-4 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </div>
                        )}

                        <span className="absolute left-1 top-1 rounded bg-black/65 px-1 py-0.2 font-mono text-[9px] font-bold text-white">
                          0{index + 1}
                        </span>

                        {!asset.includedInExport && (
                          <span
                            title="Excluded from export"
                            className="absolute right-1 top-1 rounded bg-black/75 px-1 py-0.2 text-[8px] font-semibold uppercase text-white"
                          >
                            Skip
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                        <span className="truncate text-[11px] font-semibold text-foreground">
                          {asset.shortLabel}
                        </span>
                        {asset.status === 'completed' ? (
                          <CheckCircle2
                            className="h-3 w-3 shrink-0 text-success"
                            aria-label="Completed"
                          />
                        ) : asset.status === 'failed' ? (
                          <AlertCircle
                            className="h-3 w-3 shrink-0 text-destructive"
                            aria-label="Failed"
                          />
                        ) : asset.status === 'generating' ? (
                          <Loader2
                            className="h-3 w-3 shrink-0 animate-spin text-foreground"
                            aria-label="Generating"
                          />
                        ) : (
                          <Clock
                            className="h-3 w-3 shrink-0 text-muted-foreground"
                            aria-label={asset.status}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* GALLERY VIEW */}
        {productionViewMode === 'gallery' && (
          <div
            data-testid="campaign-gallery-grid"
            className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
          >
            {assets.map((asset, index) => {
              const isSelected = activeAsset?.id === asset.id;
              return (
                <article
                  key={asset.id}
                  data-testid={`gallery-card-${asset.roleId}`}
                  className={cn(
                    'flex flex-col overflow-hidden rounded-2xl border bg-card transition-colors',
                    isSelected
                      ? 'border-border-selected ring-1 ring-border-selected'
                      : 'border-border hover:border-border-strong',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      selectAsset(asset.id);
                      setProductionViewMode('focus');
                      setZoomIndex(0);
                    }}
                    aria-label={`Open ${asset.title} in Focus View`}
                    className="relative aspect-square w-full overflow-hidden bg-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                  >
                    {asset.status === 'completed' && asset.imageUrl ? (
                      <img
                        src={asset.imageUrl}
                        alt={asset.title}
                        className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]"
                      />
                    ) : asset.status === 'generating' ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
                        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
                        <span className="text-xs font-medium">Simulating…</span>
                      </div>
                    ) : asset.status === 'failed' ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-destructive/5 p-4 text-center">
                        <AlertCircle className="h-6 w-6 text-destructive" />
                        <span className="text-xs font-semibold text-destructive">
                          Generation failed
                        </span>
                      </div>
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
                        <Clock className="h-6 w-6" />
                        <span className="text-xs capitalize">{asset.status}</span>
                      </div>
                    )}

                    <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2">
                      <span className="rounded-md bg-black/70 px-2 py-0.5 font-mono text-[10px] font-bold text-white backdrop-blur-xs">
                        0{index + 1} · {asset.shortLabel}
                      </span>
                      <AssetStatusBadge status={asset.status} onMedia />
                    </div>
                  </button>

                  <div className="flex flex-col gap-2.5 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-xs font-bold text-foreground">
                          {asset.title}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                          {asset.width} × {asset.height} · {asset.format}
                          {asset.generationCount > 1
                            ? ` · Pass #${asset.generationCount}`
                            : ''}
                        </p>
                      </div>
                      <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Switch
                          checked={asset.includedInExport}
                          onCheckedChange={(checked) =>
                            toggleAssetExportInclusion(asset.id, checked)
                          }
                          aria-label={`Include ${asset.title} in export`}
                          className="data-[state=checked]:bg-foreground data-[state=unchecked]:bg-surface-interactive"
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-1.5 border-t border-border/60 pt-2.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          selectAsset(asset.id);
                          setProductionViewMode('focus');
                        }}
                        className="h-7 flex-1 rounded-lg text-[11px]"
                      >
                        Focus
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isGeneratingCampaign || asset.status === 'generating'}
                        onClick={() => void regenerateAsset(asset.id)}
                        className="h-7 flex-1 gap-1 rounded-lg text-[11px]"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Regenerate
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={asset.status !== 'completed' || !asset.imageUrl}
                        onClick={() => handleSingleAssetDownload(asset)}
                        aria-label={`Download ${asset.title}`}
                        className="h-7 w-7 shrink-0 p-0"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* RIGHT PANEL: Asset Inspector & Marketing Content */}
      <aside
        aria-label="Asset and Marketing Inspector"
        className="w-full shrink-0 border-t border-border/80 bg-card lg:w-[340px] lg:border-l lg:border-t-0 xl:w-[360px]"
      >
        {/* Neutral Tab Switcher */}
        <div className="border-b border-border/70 p-3">
          <div
            role="tablist"
            aria-label="Production inspector sections"
            className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-raised p-0.5"
          >
            <button
              type="button"
              role="tab"
              data-testid="inspector-tab-asset"
              aria-selected={inspectorTab === 'asset'}
              onClick={() => setInspectorTab('asset')}
              className={cn(
                'h-8 rounded-md text-xs font-medium transition-colors cursor-pointer',
                inspectorTab === 'asset'
                  ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Asset Inspector
            </button>
            <button
              type="button"
              role="tab"
              data-testid="inspector-tab-marketing"
              aria-selected={inspectorTab === 'marketing'}
              onClick={() => setInspectorTab('marketing')}
              className={cn(
                'h-8 rounded-md text-xs font-medium transition-colors cursor-pointer',
                inspectorTab === 'marketing'
                  ? 'bg-surface-selected text-foreground font-semibold shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Marketing Copy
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
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                    Selected Semantic Asset
                  </p>
                  <h2 className="mt-0.5 font-heading text-base font-bold text-foreground">
                    {activeAsset.title}
                  </h2>
                </div>
                <AssetStatusBadge status={activeAsset.status} />
              </div>

              <p className="text-xs leading-relaxed text-foreground-secondary">
                {activeAsset.description}
              </p>

              {/* Technical Spec Grid */}
              <dl className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-surface-raised p-3 text-xs">
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Dimensions
                  </dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
                    {activeAsset.width} × {activeAsset.height}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Format
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {activeAsset.format}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Export Status
                  </dt>
                  <dd className="mt-0.5 font-semibold text-foreground">
                    {activeAsset.status !== 'completed'
                      ? 'Pending'
                      : activeAsset.includedInExport
                        ? 'Included'
                        : 'Excluded'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    Mock Passes
                  </dt>
                  <dd
                    data-testid="asset-generation-count"
                    className="mt-0.5 font-mono font-semibold tabular-nums text-foreground"
                  >
                    #{activeAsset.generationCount}
                  </dd>
                </div>
              </dl>

              {/* Honest Placeholder & Simulation Note */}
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

            {/* Selective Actions */}
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised px-3 py-2.5">
                <div className="min-w-0">
                  <label
                    htmlFor="asset-export-toggle"
                    className="block text-xs font-semibold text-foreground"
                  >
                    Include in Campaign Export
                  </label>
                  <p className="text-[11px] text-muted-foreground">
                    {exportableAssets.length} of {assets.length} ready for export
                  </p>
                </div>
                <Switch
                  id="asset-export-toggle"
                  data-testid="asset-export-toggle"
                  checked={activeAsset.includedInExport}
                  onCheckedChange={(checked) =>
                    toggleAssetExportInclusion(activeAsset.id, checked)
                  }
                  className="data-[state=checked]:bg-foreground data-[state=unchecked]:bg-surface-interactive"
                />
              </div>

              <div className="grid grid-cols-1 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="regenerate-selected-asset"
                  disabled={
                    isGeneratingCampaign || activeAsset.status === 'generating'
                  }
                  onClick={() => {
                    void regenerateAsset(activeAsset.id).then(() => {
                      toast.success(
                        `Simulated regeneration finished for ${activeAsset.title}.`,
                      );
                    });
                  }}
                  className="h-9 w-full gap-1.5 rounded-lg text-xs font-semibold"
                >
                  {activeAsset.status === 'generating' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Regenerate Selected Asset
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="download-selected-asset"
                  disabled={
                    activeAsset.status !== 'completed' || !activeAsset.imageUrl
                  }
                  onClick={() => handleSingleAssetDownload(activeAsset)}
                  className="h-9 w-full gap-1.5 rounded-lg text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download Selected Image
                </Button>
              </div>
            </div>

            {/* Snapshot Context Summary */}
            <div className="space-y-2 p-4 sm:p-5 text-xs">
              <p className="font-heading text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Campaign Snapshot
              </p>
              <div className="space-y-1 text-foreground-secondary">
                <p>
                  <span className="text-muted-foreground">Product:</span>{' '}
                  <strong className="font-semibold text-foreground">
                    {snapshot.product.brand} {snapshot.product.name}
                  </strong>
                </p>
                <p>
                  <span className="text-muted-foreground">Theme:</span>{' '}
                  <strong className="font-semibold text-foreground">
                    {snapshotTheme.displayName}
                  </strong>
                </p>
                <p>
                  <span className="text-muted-foreground">References used:</span>{' '}
                  <span className="tabular-nums font-medium text-foreground">
                    {snapshot.referenceCount}
                  </span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MARKETING CONTENT PANEL */}
        {inspectorTab === 'marketing' && (
          <div
            role="tabpanel"
            data-testid="marketing-content-panel"
            className="flex flex-col space-y-4 p-4 sm:p-5"
          >
            {!spec.includeMarketingContent ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-raised p-4 text-center">
                <p className="text-xs font-semibold text-foreground">
                  Marketing content is currently disabled
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  Enable separate marketing copy to draft and export headline, caption, CTA, and hashtags alongside your campaign images.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setIncludeMarketingContent(true)}
                  className="mt-3 h-8 rounded-lg text-xs font-semibold"
                >
                  Enable Marketing Copy
                </Button>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-heading text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                      Marketing Content
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Separate from photography · never burned onto images.
                    </p>
                  </div>
                  <span className="rounded-md border border-border bg-surface-raised px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                    v{marketingContent.version}
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="marketing-headline"
                      className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                    >
                      Headline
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
                      Caption
                    </label>
                    <Textarea
                      id="marketing-caption"
                      data-testid="marketing-caption-input"
                      value={captionDraft}
                      onChange={(e) => setCaptionDraft(e.target.value)}
                      rows={5}
                      className="min-h-[108px] resize-none text-xs leading-relaxed"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="marketing-cta"
                      className="mb-1 block text-[11px] font-semibold text-foreground-secondary"
                    >
                      CTA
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
                      Hashtags
                    </label>
                    <Input
                      id="marketing-hashtags"
                      data-testid="marketing-hashtags-input"
                      value={hashtagsDraft}
                      onChange={(e) => setHashtagsDraft(e.target.value)}
                      placeholder="#GoodMolecules #Skincare"
                      className="h-8 text-xs"
                    />
                    {parsedHashtagsDraft.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {parsedHashtagsDraft.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-foreground-secondary"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Marketing Copy Actions */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="marketing-save-button"
                    disabled={!marketingDirty}
                    onClick={handleSaveMarketingContent}
                    className="h-8 gap-1.5 rounded-lg text-xs font-semibold"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    {marketingDirty ? 'Save Changes' : 'Saved'}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="marketing-copy-button"
                    onClick={() => void handleCopyMarketing()}
                    className="h-8 gap-1.5 rounded-lg text-xs font-semibold"
                  >
                    {copiedJustNow ? (
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copiedJustNow ? 'Copied' : 'Copy Caption'}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="marketing-regenerate-button"
                    disabled={regeneratingMarketing}
                    onClick={() => {
                      void regenerateMarketingCopy().then(() => {
                        toast.success('Generated grounded mock copy variation.');
                      });
                    }}
                    className="h-8 gap-1.5 rounded-lg text-xs"
                  >
                    {regeneratingMarketing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    )}
                    Regenerate Copy
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="marketing-restore-button"
                    onClick={() => {
                      restoreDemoMarketingCopy();
                      toast('Restored Good Molecules demonstration copy.');
                    }}
                    className="h-8 gap-1.5 rounded-lg text-xs text-muted-foreground hover:text-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restore Demo
                  </Button>
                </div>

                <p className="rounded-lg border border-border/60 bg-surface-raised px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                  Copy stays strictly grounded in your confirmed product profile. No unverified clinical results, ratings, or testimonials are fabricated.
                </p>
              </>
            )}
          </div>
        )}
      </aside>

      {/* FULL-RESOLUTION LIGHTBOX MODAL */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        {activeAsset && activeAsset.imageUrl && (
          <DialogContent className="max-w-3xl border-border bg-card p-4 sm:p-5">
            <DialogHeader className="text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                {activeAsset.title}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {snapshot.product.brand} {snapshot.product.name} ·{' '}
                {snapshotTheme.displayName} · {activeAsset.width} × {activeAsset.height}{' '}
                {activeAsset.format} (Local demo placeholder)
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[68vh] items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-raised p-3">
              <img
                src={activeAsset.imageUrl}
                alt={activeAsset.title}
                className="aspect-square max-h-[62vh] w-auto max-w-full rounded-lg object-cover"
              />
            </div>
            <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={assets.length <= 1}
                  onClick={goPreviousAsset}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" />
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={assets.length <= 1}
                  onClick={goNextAsset}
                >
                  Next
                  <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleSingleAssetDownload(activeAsset)}
                className="gap-1.5"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download Image
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* EXPORT CAMPAIGN DIALOG */}
      <Dialog open={exportDialogOpen} onOpenChange={onExportDialogOpenChange}>
        <DialogContent
          data-testid="export-campaign-dialog"
          className="max-w-lg border-border bg-card p-5 sm:p-6"
        >
          <DialogHeader className="text-left">
            <DialogTitle className="font-heading text-lg font-bold text-foreground">
              Export Campaign Assets
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Only completed assets marked for export are included. Marketing copy and metadata export separately.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            {/* Exportable Image Assets List */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-foreground">
                  Selected Images ({exportableAssets.length} of {assets.length})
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
                        `Triggered download for ${result.exportedCount} selected image${result.exportedCount === 1 ? '' : 's'}.`,
                      );
                    }}
                    className="h-7 gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    Download Selected ({exportableAssets.length})
                  </Button>
                )}
              </div>

              {exportableAssets.length === 0 ? (
                <p className="mt-2 rounded-lg border border-dashed border-border bg-surface-raised p-3 text-xs text-muted-foreground">
                  No completed assets are currently selected for export. Wait for generation to finish or include at least one completed shot.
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
                          className="h-9 w-9 shrink-0 rounded-md object-cover border border-border/60"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {asset.title}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums">
                            {asset.width}×{asset.height} · {asset.format}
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
                        Save
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Caption & Metadata Exports */}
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
                  );
                  toast.success(`Exported ${filename}`);
                }}
                className="h-9 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <FileText className="h-4 w-4 text-foreground-secondary" aria-hidden="true" />
                Marketing Copy (.txt)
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
                  toast.success(`Exported ${filename}`);
                }}
                className="h-9 justify-start gap-2 rounded-lg text-xs font-semibold"
              >
                <FileJson className="h-4 w-4 text-foreground-secondary" aria-hidden="true" />
                Campaign Metadata (.json)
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
                  <span className="rounded bg-surface-interactive px-1.5 py-0.2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Deferred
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
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
