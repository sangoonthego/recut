import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  Loader2,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  DesignAdaptiveGenerationExecutionDto,
  DesignContentHistoryDto,
  DesignContentRewriteIntentDto,
  DesignContentVersionItemDto,
} from '@/api/design-generation';
import { getCreativeThemeById } from '../model/theme-registry';
import type {
  CampaignAsset,
  CampaignInputSnapshot,
  CreativeThemeId,
  DesignProductProfile,
  MarketingContent,
} from '../model/types';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import { copyMarketingContentToClipboard } from '../services/export-service';
import { SocialPostPreview } from './SocialPostPreview';
import { cn } from '@/lib/utils';

type ExecutionItem = DesignAdaptiveGenerationExecutionDto['items'][number];

const REWRITE_INTENT_OPTIONS: readonly {
  readonly value: DesignContentRewriteIntentDto;
  readonly label: string;
}[] = [
  { value: 'SHORTER', label: 'Ngắn gọn hơn' },
  { value: 'MORE_ENGAGING', label: 'Thu hút hơn' },
  { value: 'MORE_PREMIUM', label: 'Cao cấp hơn' },
  { value: 'MORE_NATURAL', label: 'Tự nhiên hơn' },
  { value: 'REGENERATE', label: 'Viết lại toàn bộ' },
];

const REWRITE_INTENT_SHORT_LABELS: Record<DesignContentRewriteIntentDto, string> = {
  SHORTER: 'Ngắn gọn hơn',
  MORE_ENGAGING: 'Thu hút hơn',
  MORE_PREMIUM: 'Cao cấp hơn',
  MORE_NATURAL: 'Tự nhiên hơn',
  REGENERATE: 'Viết lại',
};

export interface AdaptiveMarketingCopyFieldsInput {
  readonly headline: string;
  readonly caption: string;
  readonly cta: string;
  readonly hashtags: string[];
}

export interface AdaptivePostStudioSectionProps {
  readonly campaignTitle: string;
  readonly product: DesignProductProfile;
  readonly execution: DesignAdaptiveGenerationExecutionDto;
  readonly artifactStates: Readonly<Record<string, LiveArtifactViewState>>;
  readonly contentHistory: DesignContentHistoryDto | null;
  readonly contentGenerating: boolean;
  readonly contentSaving: boolean;
  readonly contentError: string | null;
  readonly approvingSlotId: string | null;
  readonly exportingKey: string | null;
  readonly onGenerateContent: (
    rewriteIntent?: DesignContentRewriteIntentDto,
    instruction?: string | null,
  ) => Promise<boolean> | void;
  readonly onSaveContent: (fields: AdaptiveMarketingCopyFieldsInput) => Promise<boolean> | void;
  readonly onSelectContentVersion: (contentVersionId: string) => Promise<boolean> | void;
  readonly onApproveImage: (slotId: string, assetVersionId: string) => Promise<boolean> | void;
  readonly onExportImage: (
    assetVersionId: string,
    artifact: {
      readonly id: string;
      readonly mime: 'image/png' | 'image/webp';
      readonly sizeBytes: number;
      readonly sha256: string;
      readonly width: number;
      readonly height: number;
    },
  ) => Promise<boolean> | void;
  readonly onExportAllApprovedImages: (
    entries: readonly {
      readonly assetVersionId: string;
      readonly artifact: {
        readonly id: string;
        readonly mime: 'image/png' | 'image/webp';
        readonly sizeBytes: number;
        readonly sha256: string;
        readonly width: number;
        readonly height: number;
      };
    }[],
  ) => Promise<boolean> | void;
  readonly onExportContentTxt: (contentVersionId: string) => Promise<boolean> | void;
}

export function parseHashtagInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const token of raw.split(/[\s,]+/u)) {
    const cleaned = token.trim().replace(/[,;:.!?]+$/gu, '');
    if (!cleaned) continue;
    const normalized = cleaned.startsWith('#') ? `#${cleaned.slice(1).replace(/^#+/u, '')}` : `#${cleaned}`;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
    if (result.length >= 15) break;
  }
  return result;
}

export function formatCompleteInstagramPostText(fields: {
  readonly headline: string;
  readonly caption: string;
  readonly cta: string;
  readonly hashtags: readonly string[];
}): string {
  const blocks = [
    fields.headline.trim(),
    fields.caption.trim(),
    fields.cta.trim(),
    fields.hashtags.join(' ').trim(),
  ].filter(Boolean);
  return blocks.join('\n\n');
}

function getSelectedVersion(item: ExecutionItem) {
  const versions = item.versions ?? [];
  if (item.selectedVersionId) {
    const matched = versions.find((v) => v.versionId === item.selectedVersionId);
    if (matched) return matched;
  }
  return versions.find((v) => v.isSelected) ?? versions[0] ?? null;
}

function formatVersionPillLabel(v: DesignContentVersionItemDto): string {
  if (v.restoredFromVersion) {
    return `v${v.version} · Khôi phục v${v.restoredFromVersion}`;
  }
  if (v.source === 'USER') {
    return `v${v.version} · Đã sửa`;
  }
  if (v.rewriteIntent) {
    return `v${v.version} · AI (${REWRITE_INTENT_SHORT_LABELS[v.rewriteIntent]})`;
  }
  return `v${v.version} · AI`;
}

export function AdaptivePostStudioSection({
  campaignTitle,
  product,
  execution,
  artifactStates,
  contentHistory,
  contentGenerating,
  contentSaving,
  contentError,
  approvingSlotId,
  exportingKey,
  onGenerateContent,
  onSaveContent,
  onSelectContentVersion,
  onApproveImage,
  onExportImage,
  onExportAllApprovedImages,
  onExportContentTxt,
}: AdaptivePostStudioSectionProps) {
  const versions = contentHistory?.versions ?? [];
  const latestContentVersion = versions.length > 0 ? versions[versions.length - 1]! : null;
  const activeVersionId = latestContentVersion?.id ?? null;

  const [headline, setHeadline] = useState('');
  const [caption, setCaption] = useState('');
  const [cta, setCta] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [rewriteIntent, setRewriteIntent] = useState<DesignContentRewriteIntentDto>('SHORTER');
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const captionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const hydratedVersionIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!latestContentVersion) return;
    if (hydratedVersionIdRef.current === latestContentVersion.id) return;
    hydratedVersionIdRef.current = latestContentVersion.id;
    setHeadline(latestContentVersion.fields.headline);
    setCaption(latestContentVersion.fields.caption);
    setCta(latestContentVersion.fields.cta);
    setHashtagsText(latestContentVersion.fields.hashtags.join(' '));
  }, [latestContentVersion]);

  const parsedHashtags = useMemo(() => parseHashtagInput(hashtagsText), [hashtagsText]);

  const isDirty = useMemo(() => {
    if (!latestContentVersion) {
      return Boolean(headline.trim() || caption.trim() || cta.trim() || parsedHashtags.length > 0);
    }
    const base = latestContentVersion.fields;
    return (
      headline.trim() !== base.headline.trim()
      || caption.trim() !== base.caption.trim()
      || cta.trim() !== base.cta.trim()
      || parsedHashtags.join(' ').toLowerCase() !== base.hashtags.join(' ').toLowerCase()
    );
  }, [latestContentVersion, headline, caption, cta, parsedHashtags]);

  const canSave = Boolean(
    !contentGenerating
    && !contentSaving
    && headline.trim().length > 0
    && caption.trim().length > 0
    && cta.trim().length > 0
    && isDirty,
  );

  // Build preview slides strictly from currently SELECTED non-rejected completed image versions.
  const selectedRows = useMemo(() => {
    return execution.items.map((item) => {
      const selectedVersion = getSelectedVersion(item);
      const artifact = selectedVersion?.artifact ?? item.artifact;
      const artState = artifact ? artifactStates[artifact.id] : undefined;
      const imageUrl = artState?.objectUrl ?? null;
      const isCompleted = item.jobState === 'READY' || item.jobState === 'REVIEW_REQUIRED';
      const isRejected = selectedVersion?.reviewState === 'REJECTED';
      const isApproved = selectedVersion?.reviewState === 'APPROVED';
      const previewEligible = Boolean(isCompleted && !isRejected && artifact && imageUrl);
      const exportEligible = Boolean(isCompleted && isApproved && selectedVersion && artifact);
      return {
        item,
        selectedVersion,
        artifact,
        imageUrl,
        isCompleted,
        isApproved,
        isRejected,
        previewEligible,
        exportEligible,
      };
    });
  }, [execution.items, artifactStates]);

  const previewAssets: CampaignAsset[] = useMemo(() => {
    const fallbackRoles: readonly CampaignAsset['roleId'][] = [
      'hero',
      'packaging',
      'lifestyle',
      'artistic',
      'texture',
    ];
    return selectedRows
      .filter((row) => row.previewEligible && row.artifact && row.imageUrl)
      .map((row, idx) => ({
        id: row.selectedVersion?.versionId ?? row.item.slotId,
        specId: row.item.imagePlanId,
        roleId: fallbackRoles[idx % fallbackRoles.length] ?? 'hero',
        title: row.item.title,
        shortLabel: `Ảnh ${String(row.item.ordinal).padStart(2, '0')}`,
        description: row.item.concept,
        width: row.artifact!.width,
        height: row.artifact!.height,
        format: row.artifact!.mime === 'image/webp' ? 'WebP' : 'PNG',
        status: 'completed',
        includedInExport: true,
        imageUrl: row.imageUrl!,
        placeholderNote: '',
        generationCount: row.selectedVersion?.version ?? 1,
        fixtureOrigin: 'server',
      }));
  }, [selectedRows]);

  const approvedExportEntries = useMemo(() => {
    return selectedRows
      .filter((row) => row.exportEligible && row.selectedVersion && row.artifact)
      .map((row) => ({
        assetVersionId: row.selectedVersion!.versionId,
        artifact: row.artifact!,
      }));
  }, [selectedRows]);

  const theme = getCreativeThemeById(execution.themeId as CreativeThemeId);

  const previewSnapshot: CampaignInputSnapshot = useMemo(
    () => ({
      snapshotId: execution.generationId,
      capturedAt: execution.admittedAt,
      fingerprint: execution.planDigest,
      campaignName: campaignTitle,
      isCustomTitle: true,
      product,
      isKnownDemoProduct: false,
      primaryReferenceId: previewAssets[0]?.id ?? null,
      primaryReferenceUrl: previewAssets[0]?.imageUrl ?? null,
      referenceIds: previewAssets.map((a) => a.id),
      referenceCount: previewAssets.length,
      themeId: execution.themeId as CreativeThemeId,
      themeDisplayName: theme?.displayName ?? execution.themeId,
      collectionSize: execution.items.length <= 1 ? 1 : execution.items.length <= 3 ? 3 : 5,
      dimensions: { width: execution.width, height: execution.height },
      includeMarketingContent: true,
      plannedAssets: previewAssets.map((a) => ({
        id: a.specId,
        roleId: a.roleId,
        title: a.title,
        shortLabel: a.shortLabel,
        description: a.description,
      })),
    }),
    [
      execution.generationId,
      execution.admittedAt,
      execution.planDigest,
      execution.themeId,
      execution.items.length,
      execution.width,
      execution.height,
      campaignTitle,
      theme,
      previewAssets,
      product,
    ],
  );

  const livePreviewMarketingContent: MarketingContent = useMemo(
    () => ({
      headline: headline || latestContentVersion?.fields.headline || '',
      caption: caption || latestContentVersion?.fields.caption || '',
      cta: cta || latestContentVersion?.fields.cta || '',
      hashtags: parsedHashtags.length > 0 ? parsedHashtags : [...(latestContentVersion?.fields.hashtags ?? [])],
      version: latestContentVersion?.version ?? 0,
      isMockDefault: false,
    }),
    [headline, caption, cta, parsedHashtags, latestContentVersion],
  );

  const hasVisibleCopy = Boolean(
    livePreviewMarketingContent.headline.trim()
    || livePreviewMarketingContent.caption.trim()
    || livePreviewMarketingContent.cta.trim()
    || livePreviewMarketingContent.hashtags.length > 0,
  );

  const handleCopyAll = async () => {
    const text = formatCompleteInstagramPostText(livePreviewMarketingContent);
    if (!text) return;
    const ok = await copyMarketingContentToClipboard(livePreviewMarketingContent);
    if (ok) {
      setCopiedJustNow(true);
      globalThis.setTimeout(() => setCopiedJustNow(false), 2000);
    }
  };

  const handleSave = async () => {
    if (!canSave) return;
    await onSaveContent({
      headline: headline.trim(),
      caption: caption.trim(),
      cta: cta.trim(),
      hashtags: parsedHashtags,
    });
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (versionId === activeVersionId || contentGenerating || contentSaving) return;
    setRestoringVersionId(versionId);
    try {
      await onSelectContentVersion(versionId);
    } finally {
      setRestoringVersionId(null);
    }
  };

  const isStatusRunning =
    contentGenerating
    || contentHistory?.contentStatus === 'QUEUED'
    || contentHistory?.contentStatus === 'RUNNING';

  return (
    <section
      data-testid="adaptive-post-studio"
      aria-label="Nội dung bài đăng, xem trước Instagram và xuất kết quả"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      {/* Left Column: Marketing Copy Editor + Rewrite + Version History + Export */}
      <div className="flex flex-col gap-5 lg:col-span-7">
        {/* Marketing Content Card */}
        <div
          data-testid="adaptive-marketing-content-panel"
          className="rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-base font-semibold tracking-tight text-foreground">
                  Nội dung bài đăng
                </h2>
                {isStatusRunning ? (
                  <span
                    data-testid="adaptive-content-status-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary"
                  >
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    Đang viết nội dung...
                  </span>
                ) : latestContentVersion ? (
                  <span
                    data-testid="adaptive-content-status-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Sẵn sàng · v{latestContentVersion.version}
                  </span>
                ) : (
                  <span
                    data-testid="adaptive-content-status-badge"
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                  >
                    Chưa tạo nội dung
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Caption, hashtag và lời kêu gọi hành động tiếng Việt dựa trên hồ sơ sản phẩm đã xác nhận.
              </p>
            </div>

            {!latestContentVersion ? (
              <Button
                type="button"
                size="sm"
                data-testid="adaptive-generate-content-button"
                disabled={isStatusRunning}
                onClick={() => void onGenerateContent('REGENERATE')}
                className="h-9 gap-1.5 bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
              >
                {isStatusRunning ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Đang tạo bằng AI...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Tạo nội dung bằng AI
                  </>
                )}
              </Button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  {/* Synchronized native select preserves unit test fireEvent.change compatibility */}
                  <select
                    data-testid="adaptive-rewrite-select"
                    tabIndex={-1}
                    aria-hidden="true"
                    value={rewriteIntent}
                    disabled={isStatusRunning}
                    onChange={(event) => setRewriteIntent(event.target.value as DesignContentRewriteIntentDto)}
                    className="sr-only"
                  >
                    {REWRITE_INTENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <Select
                    value={rewriteIntent}
                    disabled={isStatusRunning}
                    onValueChange={(value) => setRewriteIntent(value as DesignContentRewriteIntentDto)}
                  >
                    <SelectTrigger
                      aria-label="Chọn phong cách viết lại"
                      className="h-8 min-w-[152px] rounded-lg border-border bg-input px-3 text-xs font-medium text-foreground"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent align="end">
                      {REWRITE_INTENT_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-xs">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="adaptive-rewrite-content-button"
                  disabled={isStatusRunning || contentSaving}
                  onClick={() => void onGenerateContent(rewriteIntent)}
                  className="h-8 gap-1.5 px-3 text-xs font-medium"
                >
                  {isStatusRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Viết lại bằng AI
                </Button>
              </div>
            )}
          </div>

          {contentError && (
            <div
              role="alert"
              data-testid="adaptive-content-error"
              className="mt-3.5 flex items-start gap-2 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{contentError}</span>
            </div>
          )}

          {/* Immutable Content Version History Strip */}
          {versions.length > 0 && (
            <div
              data-testid="adaptive-content-version-history"
              className="mt-3.5 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3"
            >
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <History className="h-3 w-3" aria-hidden="true" />
                Phiên bản:
              </span>
              {versions.map((v) => {
                const isActive = v.id === activeVersionId;
                const isRestoring = restoringVersionId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    data-testid={`adaptive-content-version-v${v.version}`}
                    disabled={isActive || isStatusRunning || contentSaving || Boolean(restoringVersionId)}
                    onClick={() => void handleRestoreVersion(v.id)}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors',
                      isActive
                        ? 'border-primary/40 bg-primary/15 text-primary'
                        : 'border-border bg-surface-raised text-muted-foreground hover:border-border-strong hover:text-foreground cursor-pointer',
                    )}
                  >
                    {isRestoring && <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />}
                    {formatVersionPillLabel(v)}
                  </button>
                );
              })}
              {latestContentVersion?.model && latestContentVersion.source === 'MODEL' && (
                <span className="ml-auto text-[11px] text-muted-foreground">
                  {latestContentVersion.simulated ? 'Mô phỏng' : `AI · ${latestContentVersion.model}`}
                </span>
              )}
            </div>
          )}

          {/* Editor Fields OR Empty State */}
          {!latestContentVersion && !isStatusRunning && !isDirty ? (
            <div className="mt-4 rounded-xl border border-dashed border-border/80 bg-surface-raised/50 p-5 text-center">
              <Sparkles className="mx-auto mb-2 h-5 w-5 text-primary/80" aria-hidden="true" />
              <p className="text-xs font-medium text-foreground">
                Sẵn sàng viết nội dung bài đăng Instagram từ bộ ảnh và thông tin sản phẩm đã xác nhận
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                AI sẽ tạo tiêu đề, caption tiếng Việt, lời kêu gọi hành động và bộ hashtag phù hợp mà không bịa công dụng chưa được duyệt.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              {/* Headline */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="adaptive-copy-headline" className="font-medium text-foreground">
                    Tiêu đề mở đầu
                  </label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {headline.length}/120
                  </span>
                </div>
                <input
                  id="adaptive-copy-headline"
                  data-testid="adaptive-copy-headline-input"
                  type="text"
                  maxLength={120}
                  disabled={isStatusRunning}
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Tiêu đề mở đầu ngắn gọn, thu hút..."
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              {/* Caption */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="adaptive-copy-caption" className="font-medium text-foreground">
                    Nội dung bài viết (Caption)
                  </label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {caption.length}/2200
                  </span>
                </div>
                <textarea
                  ref={captionInputRef}
                  id="adaptive-copy-caption"
                  data-testid="adaptive-copy-caption-input"
                  rows={5}
                  maxLength={2200}
                  disabled={isStatusRunning}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Nội dung chính của bài đăng Instagram..."
                  className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              {/* CTA */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="adaptive-copy-cta" className="font-medium text-foreground">
                    Lời kêu gọi hành động (CTA)
                  </label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {cta.length}/160
                  </span>
                </div>
                <input
                  id="adaptive-copy-cta"
                  data-testid="adaptive-copy-cta-input"
                  type="text"
                  maxLength={160}
                  disabled={isStatusRunning}
                  value={cta}
                  onChange={(e) => setCta(e.target.value)}
                  placeholder="Ví dụ: Lưu bài viết và chia sẻ chu trình dưỡng da của bạn..."
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              {/* Hashtags */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="adaptive-copy-hashtags" className="font-medium text-foreground">
                    Hashtag
                  </label>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {parsedHashtags.length}/15 hashtag
                  </span>
                </div>
                <input
                  id="adaptive-copy-hashtags"
                  data-testid="adaptive-copy-hashtags-input"
                  type="text"
                  disabled={isStatusRunning}
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  placeholder="#GoodMolecules #ChamSocDa #SkincareRoutine"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              {/* Editor Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    data-testid="adaptive-save-content-button"
                    disabled={!canSave}
                    onClick={() => void handleSave()}
                    className="h-8 gap-1.5 px-3 text-xs font-semibold"
                  >
                    {contentSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {isDirty ? 'Lưu chỉnh sửa' : 'Đã lưu'}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="adaptive-copy-all-button"
                    disabled={!hasVisibleCopy}
                    onClick={() => void handleCopyAll()}
                    className="h-8 gap-1.5 px-3 text-xs font-medium"
                  >
                    {copiedJustNow ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copiedJustNow ? 'Đã sao chép' : 'Sao chép nội dung'}
                  </Button>
                </div>

                {latestContentVersion && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="adaptive-export-txt-button"
                    disabled={exportingKey !== null || isStatusRunning}
                    onClick={() => void onExportContentTxt(latestContentVersion.id)}
                    className="h-8 gap-1.5 px-3 text-xs font-medium"
                  >
                    {exportingKey === `copy:${latestContentVersion.id}` ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Xuất nội dung (.txt)
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Export Package Panel */}
        <div
          data-testid="adaptive-export-section"
          className="rounded-2xl border border-border bg-card p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-heading text-base font-semibold tracking-tight text-foreground">
                Xuất bộ kết quả chiến dịch
              </h2>
              <p className="text-xs text-muted-foreground">
                Chỉ các phiên bản ảnh bạn đã chọn và xác nhận duyệt mới được tải xuống; ảnh và nội dung luôn xuất riêng biệt.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              data-testid="adaptive-export-all-images-button"
              disabled={approvedExportEntries.length === 0 || exportingKey !== null}
              onClick={() => void onExportAllApprovedImages(approvedExportEntries)}
              className="h-8 gap-1.5 px-3 text-xs font-semibold"
            >
              {exportingKey === 'all-images' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Tải tất cả ảnh đã duyệt ({approvedExportEntries.length})
            </Button>
          </div>

          <div className="mt-3.5 divide-y divide-border/60 rounded-xl border border-border/70 bg-surface-raised/35">
            {selectedRows.map((row) => {
              const versionLabel = row.selectedVersion ? `v${row.selectedVersion.version}` : '—';
              const isApproving = approvingSlotId === row.item.slotId;
              const isExporting = row.selectedVersion
                ? exportingKey === `image:${row.selectedVersion.versionId}`
                : false;

              return (
                <div
                  key={row.item.slotId}
                  data-testid={`adaptive-export-row-${row.item.imagePlanId}`}
                  className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {row.imageUrl ? (
                      <img
                        src={row.imageUrl}
                        alt={row.item.title}
                        className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <div className="h-10 w-10 shrink-0 rounded-lg border border-border bg-surface-raised" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-foreground">
                          Ảnh {String(row.item.ordinal).padStart(2, '0')}
                        </span>
                        <span className="rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                          {versionLabel}
                        </span>
                        {row.isApproved ? (
                          <span
                            data-testid={`adaptive-export-status-${row.item.imagePlanId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400"
                          >
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Đã duyệt
                          </span>
                        ) : row.isRejected ? (
                          <span
                            data-testid={`adaptive-export-status-${row.item.imagePlanId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive"
                          >
                            Đã loại bỏ
                          </span>
                        ) : (
                          <span
                            data-testid={`adaptive-export-status-${row.item.imagePlanId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400"
                          >
                            Chờ duyệt xuất
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {row.item.title}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {row.isCompleted && row.selectedVersion && !row.isApproved && !row.isRejected && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`adaptive-approve-image-${row.item.imagePlanId}`}
                        disabled={isApproving || approvingSlotId !== null}
                        onClick={() => void onApproveImage(row.item.slotId, row.selectedVersion!.versionId)}
                        className="h-7 gap-1 px-2.5 text-[11px] font-medium"
                      >
                        {isApproving ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        )}
                        Duyệt ảnh
                      </Button>
                    )}

                    {row.exportEligible && row.selectedVersion && row.artifact && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid={`adaptive-export-image-${row.item.imagePlanId}`}
                        disabled={exportingKey !== null}
                        onClick={() => void onExportImage(row.selectedVersion!.versionId, row.artifact!)}
                        className="h-7 gap-1 px-2.5 text-[11px] font-medium"
                      >
                        {isExporting ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="h-3 w-3" aria-hidden="true" />
                        )}
                        Tải ảnh ({versionLabel})
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Column: Native Instagram Post Preview (Reusing Existing SocialPostPreview) */}
      <div className="flex flex-col lg:col-span-5">
        <div
          data-testid="adaptive-instagram-preview-wrapper"
          className="rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-6"
        >
          <SocialPostPreview
            snapshot={previewSnapshot}
            assets={previewAssets}
            marketingContent={livePreviewMarketingContent}
            includeMarketingContent={hasVisibleCopy}
            onCopyCaption={() => void handleCopyAll()}
            copiedJustNow={copiedJustNow}
            onEditCopy={() => captionInputRef.current?.focus()}
            canEdit={Boolean(latestContentVersion || isDirty)}
          />
          <p className="mt-3 text-center text-[11px] text-muted-foreground">
            Bản xem trước cục bộ mô phỏng bố cục bài đăng Instagram — không đăng tự động lên Instagram và không hiển thị số liệu tương tác giả lập.
          </p>
        </div>
      </div>
    </section>
  );
}
