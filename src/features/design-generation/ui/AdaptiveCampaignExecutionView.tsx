import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FlaskConical,
  GitCompare,
  Loader2,
  Maximize2,
  RefreshCw,
  Sparkles,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import type {
  DesignAdaptiveAssetRefineInputDto,
  DesignAdaptiveAssetRefinePreviewDto,
  DesignAdaptiveAssetRefinePreviewInputDto,
  DesignAdaptiveCampaignPlanDto,
  DesignAdaptiveGenerationExecutionDto,
  DesignContentHistoryDto,
  DesignContentRewriteIntentDto,
} from '@/api/design-generation';
import type { AdaptiveOneClickStatus } from '../hooks/use-design-live-controller';
import { getCreativeThemeById } from '../model/theme-registry';
import type { CreativeThemeId, DesignProductProfile } from '../model/types';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import {
  AdaptivePostStudioSection,
  type AdaptiveMarketingCopyFieldsInput,
} from './AdaptivePostStudioSection';
import { CreativeGenerationPlaceholder } from './CreativeGenerationPlaceholder';
import { CreativePromptInspectorDialog } from './CreativePromptInspectorDialog';
import { cn } from '@/lib/utils';

type ExecutionItem = DesignAdaptiveGenerationExecutionDto['items'][number];
type ExecutionAssetVersion = NonNullable<ExecutionItem['versions']>[number];
type RefinementIntent = DesignAdaptiveAssetRefineInputDto['refinementIntent'];

export interface ResolvedComparisonVersions {
  readonly sourceVersion: ExecutionAssetVersion | null;
  readonly refinedVersion: ExecutionAssetVersion | null;
  readonly selectedVersion: ExecutionAssetVersion | null;
  readonly isPendingCandidate: boolean;
  readonly sourceIsSelected: boolean;
  readonly refinedIsSelected: boolean;
}

/**
 * Pure provenance-driven comparison role resolver.
 * Keeps source version (left panel), refined version (right panel), and currently
 * selected version as three strictly distinct concepts — never inferring source from
 * `selectedVersionId` or array position.
 */
export function resolveComparisonVersions(item: ExecutionItem): ResolvedComparisonVersions {
  const versions = item.versions ?? [];
  const byId = new Map(versions.map((v) => [v.versionId, v]));
  const selectedVersion =
    (item.selectedVersionId ? byId.get(item.selectedVersionId) : undefined)
    ?? versions.find((v) => v.isSelected)
    ?? null;

  const pendingCandidate = item.candidateVersionId ? byId.get(item.candidateVersionId) ?? null : null;

  let refinedVersion: ExecutionAssetVersion | null = pendingCandidate;
  if (!refinedVersion) {
    const derivedVersions = versions
      .filter((v) => Boolean(v.sourceVersionId) || v.kind !== 'ORIGINAL')
      .sort((a, b) => b.version - a.version);
    refinedVersion = derivedVersions[0] ?? null;
  }
  if (!refinedVersion && versions.length >= 2) {
    const sortedDesc = [...versions].sort((a, b) => b.version - a.version);
    refinedVersion = sortedDesc[0] ?? null;
  }

  let sourceVersion: ExecutionAssetVersion | null = null;
  if (refinedVersion?.sourceVersionId) {
    sourceVersion = byId.get(refinedVersion.sourceVersionId) ?? null;
  }
  if (!sourceVersion) {
    sourceVersion =
      versions.find((v) => v.kind === 'ORIGINAL' && v.versionId !== refinedVersion?.versionId)
      ?? [...versions]
        .filter((v) => v.versionId !== refinedVersion?.versionId)
        .sort((a, b) => a.version - b.version)[0]
      ?? null;
  }

  const isPendingCandidate = Boolean(
    pendingCandidate && refinedVersion && pendingCandidate.versionId === refinedVersion.versionId,
  );
  const selectedId = selectedVersion?.versionId ?? item.selectedVersionId ?? null;
  const sourceIsSelected = Boolean(sourceVersion && selectedId && sourceVersion.versionId === selectedId);
  const refinedIsSelected = Boolean(refinedVersion && selectedId && refinedVersion.versionId === selectedId);

  return {
    sourceVersion,
    refinedVersion,
    selectedVersion,
    isPendingCandidate,
    sourceIsSelected,
    refinedIsSelected,
  };
}

const INTENT_LABELS_VI: Record<RefinementIntent, string> = {
  FEEDBACK_GUIDED_CORRECTION: 'Khắc phục vấn đề cụ thể theo mô tả của bạn',
  ANATOMY_REFINEMENT: 'Bàn tay hoặc tương tác chưa tự nhiên',
  PRODUCT_FIDELITY_REFINEMENT: 'Hình dáng hoặc màu sắc sản phẩm bị sai',
  SAME_CONCEPT_VARIATION: 'Thử phiên bản khác của cùng ý tưởng',
};

const FEEDBACK_DISCLOSURE_VI =
  'Hệ thống sẽ tạo lại ảnh từ cùng seed và ảnh sản phẩm gốc với hướng dẫn có kiểm soát (không phải chỉnh sửa trực tiếp từng điểm ảnh trên ảnh cũ).';

export interface AdaptiveCampaignExecutionViewProps {
  readonly campaignTitle: string;
  readonly product: DesignProductProfile;
  readonly plan: DesignAdaptiveCampaignPlanDto | null;
  readonly execution: DesignAdaptiveGenerationExecutionDto | null;
  readonly configuredImageCount?: number;
  readonly oneClickStatus?: AdaptiveOneClickStatus;
  readonly executionPending?: boolean;
  readonly artifactStates: Readonly<Record<string, LiveArtifactViewState>>;
  readonly submitting: boolean;
  readonly busy: boolean;
  readonly cancelling: boolean;
  readonly error: string | null;
  readonly onGenerate: () => void;
  readonly onRetryItem: (slotId: string) => void;
  readonly onPreviewRefineItem?: (
    slotId: string,
    payload: DesignAdaptiveAssetRefinePreviewInputDto,
    signal?: AbortSignal,
  ) => Promise<DesignAdaptiveAssetRefinePreviewDto | null>;
  readonly onRefineItem?: (
    slotId: string,
    payload: Omit<DesignAdaptiveAssetRefineInputDto, 'expectedSlotRevision'>,
  ) => Promise<boolean> | void;
  readonly onSelectVersion?: (
    slotId: string,
    assetVersionId: string,
    decision: 'KEEP_CURRENT' | 'USE_VERSION',
  ) => Promise<boolean> | void;
  readonly onCancelJob: () => void;
  readonly onBackToDirection: () => void;
  readonly onViewProductProfile?: () => void;
  readonly contentHistory?: DesignContentHistoryDto | null;
  readonly contentGenerating?: boolean;
  readonly contentSaving?: boolean;
  readonly contentError?: string | null;
  readonly approvingSlotId?: string | null;
  readonly exportingKey?: string | null;
  readonly onGenerateContent?: (
    rewriteIntent?: DesignContentRewriteIntentDto,
    instruction?: string | null,
  ) => Promise<boolean> | void;
  readonly onSaveContent?: (fields: AdaptiveMarketingCopyFieldsInput) => Promise<boolean> | void;
  readonly onSelectContentVersion?: (contentVersionId: string) => Promise<boolean> | void;
  readonly onApproveImage?: (slotId: string, assetVersionId: string) => Promise<boolean> | void;
  readonly onExportImage?: (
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
  readonly onExportAllApprovedImages?: (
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
  readonly onExportContentTxt?: (contentVersionId: string) => Promise<boolean> | void;
}

function StatusBadge({ state }: { readonly state: ExecutionItem['jobState'] | 'READY_TO_GENERATE' }) {
  switch (state) {
    case 'READY':
    case 'REVIEW_REQUIRED':
      return (
        <span
          data-testid="adaptive-item-status-badge"
          className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
        >
          <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
          Hoàn thành
        </span>
      );
    case 'RUNNING':
    case 'VERIFYING':
      return (
        <span
          data-testid="adaptive-item-status-badge"
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
          Đang tạo ảnh
        </span>
      );
    case 'QUEUED':
      return (
        <span
          data-testid="adaptive-item-status-badge"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
        >
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          Đang chờ
        </span>
      );
    case 'FAILED_RETRYABLE':
    case 'FAILED_FINAL':
      return (
        <span
          data-testid="adaptive-item-status-badge"
          className="inline-flex items-center gap-1 rounded-full border border-destructive/35 bg-destructive/10 px-2.5 py-0.5 text-[11px] font-medium text-destructive"
        >
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          Tạo ảnh thất bại
        </span>
      );
    case 'CANCELLED':
      return (
        <span
          data-testid="adaptive-item-status-badge"
          className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-raised px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
        >
          <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          Đã hủy
        </span>
      );
    default:
      return (
        <span
          data-testid="adaptive-item-status-badge"
          className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground"
        >
          Sẵn sàng tạo ảnh
        </span>
      );
  }
}

function triggerDownload(objectUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function AdaptiveCampaignExecutionView({
  campaignTitle,
  product,
  plan,
  execution,
  configuredImageCount,
  executionPending = false,
  artifactStates,
  submitting,
  busy,
  cancelling,
  error,
  onRetryItem,
  onPreviewRefineItem,
  onRefineItem,
  onSelectVersion,
  onCancelJob,
  onBackToDirection,
  onViewProductProfile,
  contentHistory = null,
  contentGenerating = false,
  contentSaving = false,
  contentError = null,
  approvingSlotId = null,
  exportingKey = null,
  onGenerateContent,
  onSaveContent,
  onSelectContentVersion,
  onApproveImage,
  onExportImage,
  onExportAllApprovedImages,
  onExportContentTxt,
}: AdaptiveCampaignExecutionViewProps) {
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<{ title: string; imageUrl: string; filename: string } | null>(null);
  const [retryingSlotId, setRetryingSlotId] = useState<string | null>(null);
  const [refineSlotId, setRefineSlotId] = useState<string | null>(null);
  const [selectedIntent, setSelectedIntent] = useState<RefinementIntent>('SAME_CONCEPT_VARIATION');
  const [userReportedIssue, setUserReportedIssue] = useState('');
  const [feedbackPreview, setFeedbackPreview] = useState<DesignAdaptiveAssetRefinePreviewDto | null>(null);
  const [feedbackPreviewLoading, setFeedbackPreviewLoading] = useState(false);
  const [feedbackPreviewError, setFeedbackPreviewError] = useState<string | null>(null);
  const [refiningSubmitting, setRefiningSubmitting] = useState(false);
  const [compareSlotId, setCompareSlotId] = useState<string | null>(null);
  const [selectingVersion, setSelectingVersion] = useState(false);

  const refineTargetItem = useMemo(
    () => execution?.items.find((item) => item.slotId === refineSlotId) ?? null,
    [execution, refineSlotId],
  );
  const compareTargetItem = useMemo(
    () => execution?.items.find((item) => item.slotId === compareSlotId) ?? null,
    [execution, compareSlotId],
  );

  const openRefineDialog = (item: ExecutionItem) => {
    const supported = (item.refinementOptions ?? []).filter((opt) => opt.supported);
    const defaultIntent: RefinementIntent = supported[0]?.intent ?? 'SAME_CONCEPT_VARIATION';
    setSelectedIntent(defaultIntent);
    setUserReportedIssue('');
    setFeedbackPreview(null);
    setFeedbackPreviewLoading(false);
    setFeedbackPreviewError(null);
    setRefineSlotId(item.slotId);
  };

  // Live debounced preview for FEEDBACK_GUIDED_CORRECTION (read-only, zero inference)
  useEffect(() => {
    if (!refineTargetItem || selectedIntent !== 'FEEDBACK_GUIDED_CORRECTION' || !onPreviewRefineItem) {
      setFeedbackPreview(null);
      setFeedbackPreviewLoading(false);
      setFeedbackPreviewError(null);
      return;
    }

    const trimmed = userReportedIssue.trim();
    if (!trimmed) {
      setFeedbackPreview(null);
      setFeedbackPreviewLoading(false);
      setFeedbackPreviewError(null);
      return;
    }

    const controller = new AbortController();
    setFeedbackPreviewLoading(true);
    setFeedbackPreviewError(null);
    const timer = window.setTimeout(() => {
      void onPreviewRefineItem(
        refineTargetItem.slotId,
        {
          sourceOutputAssetVersionId:
            refineTargetItem.selectedVersionId ?? refineTargetItem.outputAssetVersionId ?? null,
          userReportedIssue: trimmed,
        },
        controller.signal,
      )
        .then((res) => {
          if (controller.signal.aborted) return;
          setFeedbackPreview(res);
          setFeedbackPreviewLoading(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setFeedbackPreview(null);
          setFeedbackPreviewLoading(false);
          setFeedbackPreviewError('Không thể phân tích mô tả vấn đề lúc này. Vui lòng thử lại.');
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [refineTargetItem, selectedIntent, userReportedIssue, onPreviewRefineItem]);

  const handleSubmitRefinement = async () => {
    if (!refineTargetItem || !onRefineItem || refiningSubmitting) return;
    if (selectedIntent === 'FEEDBACK_GUIDED_CORRECTION') {
      if (!userReportedIssue.trim()) return;
      if (onPreviewRefineItem && (!feedbackPreview || !feedbackPreview.supported)) return;
    }
    setRefiningSubmitting(true);
    try {
      const ok = await onRefineItem(refineTargetItem.slotId, {
        refinementIntent: selectedIntent,
        sourceOutputAssetVersionId: refineTargetItem.selectedVersionId ?? refineTargetItem.outputAssetVersionId ?? null,
        userReportedIssue:
          selectedIntent === 'SAME_CONCEPT_VARIATION'
            ? null
            : (userReportedIssue.trim() || null),
      });
      if (ok !== false) {
        setRefineSlotId(null);
      }
    } finally {
      setRefiningSubmitting(false);
    }
  };

  const handleSelectComparisonVersion = async (
    slotId: string,
    assetVersionId: string,
    decision: 'KEEP_CURRENT' | 'USE_VERSION',
  ) => {
    if (!onSelectVersion || selectingVersion) return;
    setSelectingVersion(true);
    try {
      const ok = await onSelectVersion(slotId, assetVersionId, decision);
      if (ok !== false) {
        setCompareSlotId(null);
      }
    } finally {
      setSelectingVersion(false);
    }
  };

  const rawThemeId =
    execution?.themeId
    ?? (plan?.configurationSnapshot as { themeId?: string } | undefined)?.themeId
    ?? 'botanical-editorial';
  const themeId = (typeof rawThemeId === 'string' ? rawThemeId : 'botanical-editorial') as CreativeThemeId;
  const theme = useMemo(() => getCreativeThemeById(themeId), [themeId]);

  const isJobRunning = Boolean(
    execution
    && (execution.jobState === 'QUEUED'
      || execution.jobState === 'RUNNING'
      || execution.jobState === 'CANCEL_PENDING'
      || execution.items.some((item) => item.jobState === 'QUEUED' || item.jobState === 'RUNNING' || item.jobState === 'VERIFYING')),
  );

  const preparationStatusLabel = executionPending
    ? 'Đang kết nối tiến độ tạo ảnh từ kế hoạch đã xác nhận...'
    : null;

  const showActiveExecution = Boolean(execution);
  const plannedCount = showActiveExecution && execution
    ? execution.items.length
    : (plan?.imagePlans.length ?? configuredImageCount ?? 0);
  const productSummary = [product.brand.trim(), product.name.trim()].filter(Boolean).join(' · ');

  const plannedPreviewCards = useMemo(() => {
    if (plan && plan.imagePlans.length > 0) {
      const compiledById = new Map(
        (plan.compiledPrompts ?? []).map((item) => [item.imageId, item]),
      );
      return plan.imagePlans.map((img, idx) => {
        const compiled = compiledById.get(img.id) as { presentation?: { title?: string; description?: string } } | undefined;
        return {
          imagePlanId: img.id,
          ordinal: idx + 1,
          title: compiled?.presentation?.title ?? img.concept,
          description: compiled?.presentation?.description ?? img.creativeIntent,
        };
      });
    }
    if (executionPending) {
      const count = Math.max(1, configuredImageCount ?? 3);
      return Array.from({ length: count }, (_, idx) => ({
        imagePlanId: `preparing-${idx + 1}`,
        ordinal: idx + 1,
        title: `Ảnh quảng cáo ${String(idx + 1).padStart(2, '0')}`,
        description: preparationStatusLabel ?? 'Đang khôi phục tiến độ tạo ảnh quảng cáo...',
      }));
    }
    return [];
  }, [plan, executionPending, configuredImageCount, preparationStatusLabel]);

  const handleRetryClick = (slotId: string) => {
    setRetryingSlotId(slotId);
    onRetryItem(slotId);
    globalThis.setTimeout(() => {
      setRetryingSlotId((cur) => (cur === slotId ? null : cur));
    }, 1500);
  };

  return (
    <div
      data-testid="adaptive-step3-workspace"
      className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6 lg:py-6"
    >
      {/* Campaign Summary & Primary Action Header */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                Bước 3 · Tạo bộ ảnh quảng cáo
              </span>
              {execution?.simulated && (
                <span
                  data-testid="simulated-worker-badge"
                  className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300"
                >
                  <FlaskConical className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Chế độ kiểm thử — ảnh mô phỏng
                </span>
              )}
            </div>

            <h1
              data-testid="adaptive-step3-title"
              className="font-heading text-lg font-bold tracking-tight text-foreground sm:text-xl"
            >
              {campaignTitle}
            </h1>

            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              {productSummary && (
                <span data-testid="adaptive-step3-product" className="font-medium text-foreground-secondary">
                  {productSummary}
                </span>
              )}
              {productSummary && <span aria-hidden="true">·</span>}
              <span data-testid="adaptive-step3-theme">{theme.displayName}</span>
              <span aria-hidden="true">·</span>
              <span data-testid="adaptive-step3-count" className="tabular-nums">
                {plannedCount} ảnh
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {execution ? `${execution.width} × ${execution.height} px` : '1024 × 1024 px'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBackToDirection}
              disabled={submitting}
              className="h-9 gap-1.5 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Quay lại phong cách
            </Button>

            {onViewProductProfile && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="step3-open-profile-viewer"
                onClick={onViewProductProfile}
                className="h-9 gap-1.5 text-xs"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Xem hồ sơ sản phẩm
              </Button>
            )}

            {plan && plan.imagePlans.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="adaptive-step3-open-inspector"
                onClick={() => setInspectorOpen(true)}
                className="h-9 gap-1.5 text-xs"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Xem kế hoạch
              </Button>
            )}

            {isJobRunning && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="adaptive-cancel-job-button"
                disabled={cancelling}
                onClick={onCancelJob}
                className="h-9 gap-1.5 text-xs"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Hủy tạo ảnh
              </Button>
            )}
          </div>
        </div>

        {/* Truthful Execution Restoration Banner (Step 3 monitors submitted generations only) */}
        {executionPending && !showActiveExecution && preparationStatusLabel && (
          <div
            role="status"
            data-testid="adaptive-step3-preparing-banner"
            className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border/60 pt-3.5 text-xs"
          >
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
            <span className="font-semibold text-foreground">{preparationStatusLabel}</span>
            <span className="text-muted-foreground">
              · Đang đồng bộ tiến độ tạo {plannedCount} ảnh.
            </span>
          </div>
        )}

        {/* Truthful Authoritative Execution Status Bar */}
        {showActiveExecution && execution && (
          <div
            data-testid="adaptive-execution-status-bar"
            className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-border/60 pt-3.5 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              {isJobRunning ? (
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              ) : execution.progress.failed > 0 ? (
                <AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
              ) : execution.progress.completed === execution.progress.total ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              )}
              <span
                data-testid="adaptive-execution-progress"
                className="font-semibold tabular-nums text-foreground"
              >
                Đã hoàn thành {execution.progress.completed}/{execution.progress.total} ảnh
              </span>
              {isJobRunning && (
                <span className="text-muted-foreground">· Đang tạo ảnh theo kế hoạch đã xác nhận…</span>
              )}
              {!isJobRunning && execution.progress.failed > 0 && (
                <span className="text-destructive">
                  · {execution.progress.failed} ảnh chưa thành công — bạn có thể thử lại riêng ảnh lỗi.
                </span>
              )}
              {!isJobRunning && execution.progress.cancelled > 0 && (
                <span className="text-muted-foreground">
                  · {execution.progress.cancelled} ảnh đã hủy.
                </span>
              )}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            data-testid="adaptive-step3-error"
            className="mt-3.5 rounded-xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            {error}
          </div>
        )}
      </section>

      {/* Execution Gallery OR Initial Pre-Generation Planned Cards */}
      {showActiveExecution && execution ? (
        <section aria-label="Danh sách ảnh đang và đã tạo" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {execution.items.map((item) => {
            const artState = item.artifact ? artifactStates[item.artifact.id] : undefined;
            const imageUrl = artState?.objectUrl ?? null;
            const isCompleted = item.jobState === 'READY' || item.jobState === 'REVIEW_REQUIRED';
            const isRunningItem = item.jobState === 'RUNNING' || item.jobState === 'VERIFYING';
            const isQueuedItem = item.jobState === 'QUEUED';
            const isFailedItem = item.jobState === 'FAILED_RETRYABLE' || item.jobState === 'FAILED_FINAL';
            const isRegeneratingOverExisting = Boolean((isRunningItem || isQueuedItem) && item.artifact && imageUrl);
            const hasVisibleOutput = Boolean(item.artifact && imageUrl && (isCompleted || isRegeneratingOverExisting || Boolean(item.lastRegenerationError)));
            const versions = item.versions ?? [];
            const hasPendingCandidate = Boolean(item.candidateVersionId && versions.length >= 2);
            const hasVersionHistory = versions.length > 1;

            return (
              <article
                key={item.slotId}
                data-testid={`adaptive-execution-card-${item.imagePlanId}`}
                className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card"
              >
                {/* Visual Output Frame — preserves existing image during regeneration or regeneration failure */}
                <div className="relative aspect-square w-full overflow-hidden bg-surface-raised">
                  {hasVisibleOutput && imageUrl ? (
                    <>
                      <img
                        src={imageUrl}
                        alt={item.title}
                        data-testid={`adaptive-output-image-${item.imagePlanId}`}
                        className="h-full w-full object-cover recut-artwork-reveal"
                      />
                      {isRegeneratingOverExisting && (
                        <div
                          data-testid={`adaptive-regenerating-badge-${item.imagePlanId}`}
                          className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs"
                        >
                          <Loader2 className="h-3 w-3 animate-spin text-primary" aria-hidden="true" />
                          Đang tạo phiên bản mới…
                        </div>
                      )}
                      {hasPendingCandidate && !isRegeneratingOverExisting && (
                        <div
                          data-testid={`adaptive-candidate-ready-badge-${item.imagePlanId}`}
                          className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-black/75 px-2.5 py-1 text-[11px] font-medium text-emerald-300 backdrop-blur-xs"
                        >
                          <GitCompare className="h-3 w-3 shrink-0" aria-hidden="true" />
                          Có phiên bản mới
                        </div>
                      )}
                      <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label={`Phóng to ${item.title}`}
                          onClick={() =>
                            setPreviewItem({
                              title: item.title,
                              imageUrl,
                              filename: `${item.imagePlanId}.png`,
                            })
                          }
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/65 text-white backdrop-blur-xs transition-colors hover:bg-black/80 cursor-pointer"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {(() => {
                          const selectedVer =
                            versions.find((v) => v.versionId === item.selectedVersionId)
                            ?? versions.find((v) => v.isSelected)
                            ?? versions[0]
                            ?? null;
                          const isApprovedForExport = selectedVer?.reviewState === 'APPROVED';
                          if (!isApprovedForExport && onExportImage) return null;
                          return (
                            <button
                              type="button"
                              aria-label={`Tải xuống ${item.title}`}
                              onClick={() => {
                                if (onExportImage && selectedVer) {
                                  void onExportImage(selectedVer.versionId, selectedVer.artifact);
                                } else {
                                  triggerDownload(imageUrl, `${item.imagePlanId}.png`);
                                }
                              }}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/65 text-white backdrop-blur-xs transition-colors hover:bg-black/80 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          );
                        })()}
                      </div>
                    </>
                  ) : isCompleted && artState?.loading ? (
                    <CreativeGenerationPlaceholder status="loading-result" />
                  ) : isRunningItem ? (
                    <CreativeGenerationPlaceholder status="generating" />
                  ) : isFailedItem ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2.5 p-5 text-center">
                      <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
                      <p className="text-xs font-medium text-destructive">Tạo ảnh thất bại</p>
                      {item.error?.message && (
                        <p className="max-w-[240px] text-[11px] text-muted-foreground">
                          {item.error.message}
                        </p>
                      )}
                    </div>
                  ) : item.jobState === 'CANCELLED' ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 p-5 text-center text-muted-foreground">
                      <XCircle className="h-5 w-5" aria-hidden="true" />
                      <p className="text-xs">Đã hủy</p>
                    </div>
                  ) : (
                    <CreativeGenerationPlaceholder status="queued" />
                  )}
                </div>

                {/* Compact Card Metadata */}
                <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                        Ảnh {String(item.ordinal).padStart(2, '0')}
                        {versions.length > 1 ? ` · ${versions.length} phiên bản` : ''}
                      </span>
                      <StatusBadge state={item.jobState} />
                    </div>
                    <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                      {item.title}
                    </h2>
                    {item.lastRegenerationError && !isRegeneratingOverExisting && (
                      <div
                        role="alert"
                        data-testid={`adaptive-regen-error-${item.imagePlanId}`}
                        className="rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive"
                      >
                        {item.lastRegenerationError.message}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.canRetry && !isRunningItem && !isQueuedItem && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`adaptive-retry-item-${item.imagePlanId}`}
                          disabled={busy || retryingSlotId === item.slotId}
                          onClick={() => handleRetryClick(item.slotId)}
                          className="h-8 gap-1.5 border-destructive/40 text-xs font-medium text-destructive hover:bg-destructive/10"
                        >
                          <RefreshCw
                            className={cn('h-3.5 w-3.5', retryingSlotId === item.slotId && 'animate-spin')}
                            aria-hidden="true"
                          />
                          {item.lastRegenerationError?.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN'
                            ? 'Kiểm tra & thử lại'
                            : item.lastRegenerationError
                              ? 'Thử lại'
                              : 'Thử lại ảnh này'}
                        </Button>
                      )}

                      {hasPendingCandidate && (
                        <Button
                          type="button"
                          size="sm"
                          data-testid={`adaptive-compare-button-${item.imagePlanId}`}
                          onClick={() => setCompareSlotId(item.slotId)}
                          className="h-8 gap-1.5 bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                          So sánh phiên bản mới
                        </Button>
                      )}

                      {item.canRefine && onRefineItem && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`adaptive-refine-button-${item.imagePlanId}`}
                          disabled={busy}
                          onClick={() => openRefineDialog(item)}
                          className="h-8 gap-1.5 px-2.5 text-xs font-medium"
                        >
                          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Tạo phiên bản mới
                        </Button>
                      )}

                      {!hasPendingCandidate && hasVersionHistory && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          data-testid={`adaptive-history-button-${item.imagePlanId}`}
                          onClick={() => setCompareSlotId(item.slotId)}
                          className="h-8 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                          <GitCompare className="h-3 w-3" aria-hidden="true" />
                          So sánh ({versions.length})
                        </Button>
                      )}

                      {!item.canRetry && !item.canRefine && !hasPendingCandidate && (
                        <span className="text-[11px] text-muted-foreground">
                          {execution.simulated ? 'Ảnh mô phỏng' : 'Từ kế hoạch đã xác nhận'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section
          aria-label="Các ảnh đang khởi chạy"
          data-testid="adaptive-step3-initial-grid"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {plannedPreviewCards.map((card) => (
            <article
              key={card.imagePlanId}
              data-testid={`adaptive-planned-card-${card.imagePlanId}`}
              className={cn(
                'flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card',
                !executionPending && 'gap-3 p-4',
              )}
            >
              {executionPending && (
                <div className="relative aspect-square w-full overflow-hidden bg-surface-raised">
                  <CreativeGenerationPlaceholder status="queued" />
                </div>
              )}
              <div className={cn('space-y-2', executionPending && 'p-3.5')}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                    Ảnh {String(card.ordinal).padStart(2, '0')}
                  </span>
                  <StatusBadge state={executionPending ? 'QUEUED' : 'READY_TO_GENERATE'} />
                </div>
                <h2 className="text-sm font-semibold leading-snug text-foreground">{card.title}</h2>
                <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                  {card.description}
                </p>
              </div>
              {plan && plan.imagePlans.length > 0 && (
                <div
                  className={cn(
                    'flex items-center justify-end border-t border-border/50 pt-2.5',
                    executionPending && 'px-3.5 pb-3.5',
                  )}
                >
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setInspectorOpen(true)}
                    className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                  >
                    Xem ý tưởng &amp; prompt
                  </Button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {/* Step 3 Integrated Marketing Content, Instagram Post Preview & Export Studio */}
      {showActiveExecution && execution && execution.progress.completed > 0 && onGenerateContent && onSaveContent && onSelectContentVersion && onApproveImage && onExportImage && onExportAllApprovedImages && onExportContentTxt && (
        <AdaptivePostStudioSection
          campaignTitle={campaignTitle}
          product={product}
          execution={execution}
          artifactStates={artifactStates}
          contentHistory={contentHistory}
          contentGenerating={contentGenerating}
          contentSaving={contentSaving}
          contentError={contentError}
          approvingSlotId={approvingSlotId}
          exportingKey={exportingKey}
          onGenerateContent={onGenerateContent}
          onSaveContent={onSaveContent}
          onSelectContentVersion={onSelectContentVersion}
          onApproveImage={onApproveImage}
          onExportImage={onExportImage}
          onExportAllApprovedImages={onExportAllApprovedImages}
          onExportContentTxt={onExportContentTxt}
        />
      )}

      {/* Reused Prompt Inspector Dialog (no duplicate modal implementation) */}
      {plan && plan.imagePlans.length > 0 && (
        <CreativePromptInspectorDialog
          open={inspectorOpen}
          onOpenChange={setInspectorOpen}
          plan={plan}
          themeDisplayName={theme.displayName}
          canRunPlanner={false}
          planning={false}
          confirming={false}
          onRunPlanner={() => {}}
          onConfirmPlan={() => {}}
        />
      )}

      {/* Targeted Regeneration Intent Dialog (UX01–UX03) */}
      <Dialog open={Boolean(refineTargetItem)} onOpenChange={(open) => !open && setRefineSlotId(null)}>
        <DialogContent
          data-testid="adaptive-refine-dialog"
          className="max-w-lg p-5"
        >
          <DialogTitle className="text-base font-semibold text-foreground">
            Tạo phiên bản mới
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Chỉ tạo lại riêng ảnh này với một điều chỉnh duy nhất. Ảnh gốc và các ảnh khác trong chiến dịch được giữ nguyên.
          </DialogDescription>

          {refineTargetItem && (() => {
            const sourceImgUrl = refineTargetItem.artifact
              ? artifactStates[refineTargetItem.artifact.id]?.objectUrl ?? null
              : null;
            const supportedOptions = (refineTargetItem.refinementOptions ?? []).filter((o) => o.supported);
            const fallbackOptions: NonNullable<ExecutionItem['refinementOptions']> =
              supportedOptions.length > 0
                ? supportedOptions
                : [
                    {
                      intent: 'SAME_CONCEPT_VARIATION',
                      supported: true,
                      applicabilityStatus: 'APPLICABLE',
                      label: INTENT_LABELS_VI.SAME_CONCEPT_VARIATION,
                      proposedChangeSummary: '',
                      reason: 'Khả dụng cho mọi ảnh đã hoàn thành.',
                    },
                  ];
            const correctionOptions = fallbackOptions.filter((o) => o.intent !== 'SAME_CONCEPT_VARIATION');
            const variationOptions = fallbackOptions.filter((o) => o.intent === 'SAME_CONCEPT_VARIATION');
            const activeOption =
              fallbackOptions.find((o) => o.intent === selectedIntent) ?? fallbackOptions[0]!;
            const isFeedbackGuided = activeOption.intent === 'FEEDBACK_GUIDED_CORRECTION';
            const isSameConceptVariation = activeOption.intent === 'SAME_CONCEPT_VARIATION';
            const feedbackSubmitBlocked =
              isFeedbackGuided
              && (
                !userReportedIssue.trim()
                || feedbackPreviewLoading
                || Boolean(feedbackPreviewError)
                || Boolean(onPreviewRefineItem && (!feedbackPreview || !feedbackPreview.supported))
              );

            const renderOptionCard = (opt: NonNullable<ExecutionItem['refinementOptions']>[number]) => {
              const checked = activeOption.intent === opt.intent;
              return (
                <label
                  key={opt.intent}
                  data-testid={`refine-option-${opt.intent}`}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors',
                    checked
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border bg-card text-foreground hover:border-border-strong',
                  )}
                >
                  <input
                    type="radio"
                    name="refinement-intent"
                    value={opt.intent}
                    checked={checked}
                    onChange={() => setSelectedIntent(opt.intent)}
                    className="mt-0.5 accent-primary"
                  />
                  <span className="space-y-0.5">
                    <span className="block font-semibold text-foreground">
                      {INTENT_LABELS_VI[opt.intent] ?? opt.label}
                    </span>
                    {opt.proposedChangeSummary
                      && opt.intent !== 'SAME_CONCEPT_VARIATION'
                      && !/^Giữ nguyên (?:100%\s+)?prompt/i.test(opt.proposedChangeSummary.trim()) && (
                        <span className="block text-[11px] text-muted-foreground">
                          {opt.proposedChangeSummary}
                        </span>
                      )}
                  </span>
                </label>
              );
            };

            return (
              <div className="mt-2 space-y-4">
                <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-raised p-2.5">
                  {sourceImgUrl ? (
                    <img
                      src={sourceImgUrl}
                      alt={refineTargetItem.title}
                      className="h-14 w-14 shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
                      #{refineTargetItem.ordinal}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-muted-foreground">Ảnh nguồn đang chỉnh</p>
                    <p className="truncate text-sm font-semibold text-foreground">{refineTargetItem.title}</p>
                  </div>
                </div>

                <fieldset className="space-y-3">
                  <legend className="text-xs font-semibold text-foreground">
                    Chọn 1 phương thức tạo lại
                  </legend>

                  {correctionOptions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Khắc phục vấn đề cụ thể
                      </p>
                      <div className="space-y-2">
                        {correctionOptions.map(renderOptionCard)}
                      </div>
                    </div>
                  )}

                  {variationOptions.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Thử một phiên bản khác
                      </p>
                      <div className="space-y-2">
                        {variationOptions.map(renderOptionCard)}
                      </div>
                    </div>
                  )}
                </fieldset>

                {isFeedbackGuided ? (
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <label htmlFor="user-reported-issue" className="text-xs font-medium text-foreground">
                        Mô tả vấn đề cụ thể cần khắc phục
                      </label>
                      <textarea
                        id="user-reported-issue"
                        rows={2}
                        maxLength={240}
                        value={userReportedIssue}
                        onChange={(e) => setUserReportedIssue(e.target.value)}
                        placeholder="Ví dụ: Ảnh hiện tại bị dư nắp serum (ống dropper)..."
                        className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Hỗ trợ 1 điều chỉnh mỗi lần: dư nắp/ống dropper, dư chai sản phẩm, sai màu/chất liệu sản phẩm, tư thế tay chưa tự nhiên, nhãn bị che/méo, hoặc vật thể thừa ở nền.
                      </p>
                    </div>

                    {feedbackPreviewLoading && (
                      <div
                        data-testid="refine-feedback-preview-loading"
                        className="flex items-center gap-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-xs text-muted-foreground"
                      >
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Đang phân tích mô tả và kiểm tra ràng buộc sản phẩm…
                      </div>
                    )}

                    {!feedbackPreviewLoading && feedbackPreviewError && (
                      <div
                        data-testid="refine-feedback-unsupported"
                        className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                      >
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{feedbackPreviewError}</span>
                      </div>
                    )}

                    {!feedbackPreviewLoading && feedbackPreview && feedbackPreview.supported && (
                      <div
                        data-testid="refine-feedback-preview"
                        className="space-y-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Điều chỉnh sẽ được áp dụng
                          </span>
                          {feedbackPreview.defectCategoryLabelVi && (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-800 dark:text-emerald-200">
                              {feedbackPreview.defectCategoryLabelVi}
                            </span>
                          )}
                        </div>
                        {feedbackPreview.interpretedSummaryVi && (
                          <p className="text-foreground">{feedbackPreview.interpretedSummaryVi}</p>
                        )}
                        <p
                          data-testid="refine-feedback-disclosure"
                          className="text-[11px] text-muted-foreground"
                        >
                          {feedbackPreview.executionDisclosure}
                        </p>
                      </div>
                    )}

                    {!feedbackPreviewLoading && feedbackPreview && !feedbackPreview.supported && (
                      <div
                        data-testid="refine-feedback-unsupported"
                        className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200"
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Mô tả chưa được hỗ trợ để áp dụng tự động
                        </div>
                        {feedbackPreview.rejectionReason && (
                          <p>{feedbackPreview.rejectionReason}</p>
                        )}
                      </div>
                    )}

                    {!onPreviewRefineItem && userReportedIssue.trim().length > 0 && (
                      <p
                        data-testid="refine-feedback-disclosure"
                        className="rounded-lg border border-border bg-surface-raised px-3 py-2 text-[11px] text-muted-foreground"
                      >
                        {FEEDBACK_DISCLOSURE_VI}
                      </p>
                    )}
                  </div>
                ) : isSameConceptVariation ? (
                  <p
                    data-testid="refine-variation-disclosure"
                    className="rounded-lg border border-border bg-surface-raised px-3 py-2 text-[11px] text-muted-foreground"
                  >
                    Tạo một biến thể mới của cùng ý tưởng bằng seed khác mà không áp dụng hướng dẫn sửa lỗi cụ thể. Để khắc phục một lỗi nhất định, hãy chọn mục &ldquo;Khắc phục vấn đề cụ thể&rdquo;.
                  </p>
                ) : (
                  <div className="space-y-1">
                    <label htmlFor="user-reported-issue" className="text-xs font-medium text-foreground">
                      Vấn đề quan sát được (tùy chọn)
                    </label>
                    <input
                      id="user-reported-issue"
                      type="text"
                      maxLength={240}
                      value={userReportedIssue}
                      onChange={(e) => setUserReportedIssue(e.target.value)}
                      placeholder="Ghi chú ngắn lưu trong lịch sử phiên bản..."
                      className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={refiningSubmitting}
                    onClick={() => setRefineSlotId(null)}
                    className="text-xs"
                  >
                    Hủy
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    data-testid="refine-submit-button"
                    disabled={refiningSubmitting || busy || feedbackSubmitBlocked}
                    onClick={() => void handleSubmitRefinement()}
                    className="gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    {refiningSubmitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Đang gửi…
                      </>
                    ) : (
                      <>
                        <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Tạo phiên bản mới
                      </>
                    )}
                  </Button>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Original vs. Refined Version Comparison Dialog (UX05–UX07) */}
      <Dialog open={Boolean(compareTargetItem)} onOpenChange={(open) => !open && setCompareSlotId(null)}>
        <DialogContent
          data-testid="adaptive-compare-dialog"
          className="max-w-3xl p-5"
        >
          <DialogTitle className="text-base font-semibold text-foreground">
            So sánh phiên bản ảnh
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            So sánh trực tiếp Ảnh gốc và Phiên bản mới. Phiên bản mới sẽ không tự thay thế cho đến khi bạn xác nhận.
          </DialogDescription>

          {compareTargetItem && (() => {
            const {
              sourceVersion,
              refinedVersion,
              isPendingCandidate,
              sourceIsSelected,
              refinedIsSelected,
            } = resolveComparisonVersions(compareTargetItem);
            const origUrl = sourceVersion ? artifactStates[sourceVersion.artifact.id]?.objectUrl ?? null : null;
            const candUrl = refinedVersion ? artifactStates[refinedVersion.artifact.id]?.objectUrl ?? null : null;
            const sourcePanelLabel =
              sourceVersion && sourceVersion.kind !== 'ORIGINAL' ? 'Ảnh nguồn' : 'Ảnh gốc';

            return (
              <div className="mt-2 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Source / Parent Version (always derived from provenance, never from current selection) */}
                  <div
                    data-testid="compare-original-panel"
                    data-version-id={sourceVersion?.versionId ?? ''}
                    data-version-number={sourceVersion?.version ?? ''}
                    className={`flex flex-col overflow-hidden rounded-xl border bg-card ${
                      sourceIsSelected ? 'border-primary/40' : 'border-border'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-foreground">{sourcePanelLabel}</span>
                        {sourceIsSelected && (
                          <span
                            data-testid="compare-original-selected-badge"
                            className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
                          >
                            Đang sử dụng
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="aspect-square w-full bg-surface-raised">
                      {origUrl ? (
                        <img
                          src={origUrl}
                          alt={sourcePanelLabel}
                          data-testid="compare-original-image"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          Đang tải ảnh gốc…
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Refined / Newly Generated Version */}
                  <div
                    data-testid="compare-candidate-panel"
                    data-version-id={refinedVersion?.versionId ?? ''}
                    data-version-number={refinedVersion?.version ?? ''}
                    className={`flex flex-col overflow-hidden rounded-xl border bg-card ${
                      refinedIsSelected || isPendingCandidate ? 'border-primary/40' : 'border-border'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-foreground">Phiên bản mới</span>
                        {refinedIsSelected && (
                          <span
                            data-testid="compare-candidate-selected-badge"
                            className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
                          >
                            Đang sử dụng
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="aspect-square w-full bg-surface-raised">
                      {candUrl ? (
                        <img
                          src={candUrl}
                          alt="Phiên bản mới"
                          data-testid="compare-candidate-image"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                          Đang tải phiên bản mới…
                        </div>
                      )}
                    </div>
                    {refinedVersion && (
                      <div className="space-y-0.5 border-t border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
                        {refinedVersion.refinementIntent && (
                          <p className="font-medium text-foreground">
                            {INTENT_LABELS_VI[refinedVersion.refinementIntent]}
                          </p>
                        )}
                        {refinedVersion.userReportedIssue && (
                          <p>Người dùng báo cáo: {refinedVersion.userReportedIssue}</p>
                        )}
                        {refinedVersion.appliedFeedbackSummary && (
                          <p data-testid="compare-applied-feedback-summary" className="text-foreground/85">
                            Điều chỉnh đã áp dụng: {refinedVersion.appliedFeedbackSummary}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {refinedVersion && onSelectVersion && (
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
                    {isPendingCandidate ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="compare-keep-current-button"
                          disabled={selectingVersion || busy}
                          onClick={() =>
                            void handleSelectComparisonVersion(
                              compareTargetItem.slotId,
                              refinedVersion.versionId,
                              'KEEP_CURRENT',
                            )
                          }
                          className="text-xs"
                        >
                          Giữ ảnh hiện tại
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          data-testid="compare-use-new-button"
                          disabled={selectingVersion || busy}
                          onClick={() =>
                            void handleSelectComparisonVersion(
                              compareTargetItem.slotId,
                              refinedVersion.versionId,
                              'USE_VERSION',
                            )
                          }
                          className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                        >
                          Sử dụng phiên bản mới
                        </Button>
                      </>
                    ) : refinedIsSelected ? (
                      <>
                        {sourceVersion && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid="compare-revert-source-button"
                            disabled={selectingVersion || busy}
                            onClick={() =>
                              void handleSelectComparisonVersion(
                                compareTargetItem.slotId,
                                sourceVersion.versionId,
                                'USE_VERSION',
                              )
                            }
                            className="text-xs"
                          >
                            {sourceVersion.kind === 'ORIGINAL' ? 'Quay lại ảnh gốc' : 'Quay lại ảnh nguồn'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          data-testid="compare-use-new-button"
                          disabled
                          className="bg-primary text-xs font-semibold text-primary-foreground"
                        >
                          Đang sử dụng phiên bản mới
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid="compare-keep-current-button"
                          disabled={selectingVersion || busy}
                          onClick={() => setCompareSlotId(null)}
                          className="text-xs"
                        >
                          Giữ ảnh hiện tại
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          data-testid="compare-use-new-button"
                          disabled={selectingVersion || busy}
                          onClick={() =>
                            void handleSelectComparisonVersion(
                              compareTargetItem.slotId,
                              refinedVersion.versionId,
                              'USE_VERSION',
                            )
                          }
                          className="bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                        >
                          Sử dụng phiên bản mới
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Lightweight Output Image Preview Lightbox */}
      <Dialog open={Boolean(previewItem)} onOpenChange={(open) => !open && setPreviewItem(null)}>
        <DialogContent className="max-w-2xl p-4">
          <DialogTitle className="text-sm font-semibold text-foreground">
            {previewItem?.title ?? 'Xem ảnh kết quả'}
          </DialogTitle>
          {previewItem && (
            <div className="space-y-3">
              <img
                src={previewItem.imageUrl}
                alt={previewItem.title}
                className="max-h-[70vh] w-full rounded-xl object-contain bg-surface-raised"
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => triggerDownload(previewItem.imageUrl, previewItem.filename)}
                  className="gap-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Tải ảnh xuống
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
