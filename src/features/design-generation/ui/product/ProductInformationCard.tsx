import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Info,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DesignProfileFieldChangesDto,
  DesignProfileRevisionResultDto,
} from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { DesignProductProfile, ProductStepValidation } from '../../model/types';
import {
  CANONICAL_CATEGORY_LABELS,
  CANONICAL_PRODUCT_CATEGORIES,
  deriveProductInfoWorkflowState,
  formatCategoryDisplay,
  inferCanonicalCategory,
  isCanonicalCategory,
  type ConfirmedProfileMeta,
  type ProductInfoWorkflowState,
} from '../../services/live/profile-sync';
import { ConfirmedBenefitsEditor } from './ConfirmedBenefitsEditor';

export interface ProductInformationCardProps {
  readonly product: DesignProductProfile;
  readonly validation: ProductStepValidation;
  readonly showValidationErrors: boolean;
  readonly isBackendMode: boolean;
  readonly isAnalyzing: boolean;
  readonly busy: boolean;
  readonly needsReview: boolean;
  readonly confirmed: boolean;
  readonly confirmedProfileMeta: ConfirmedProfileMeta | null;
  readonly hasError: boolean;
  readonly editedSinceConfirm: boolean;
  readonly analysisNotice: string | null;
  readonly revisionSuccessMessage?: string | null;
  readonly reanalysisRequirement?: {
    readonly reason: string;
    readonly pendingChanges: DesignProfileFieldChangesDto;
  } | null;
  readonly reviewSlot: ReactNode;
  readonly onAnalyze: () => void;
  readonly analyzeLabel?: string;
  readonly onReviseProfile?: (
    changes: DesignProfileFieldChangesDto,
  ) => Promise<DesignProfileRevisionResultDto | undefined>;
  readonly onApplyChangesAndReanalyze?: (changes: DesignProfileFieldChangesDto) => Promise<void> | void;
  readonly onDismissReanalysisRequirement?: () => void;
  readonly onDismissRevisionSuccess?: () => void;
  readonly onDismissAnalysisNotice: () => void;
  readonly onUpdateProduct: (patch: Partial<DesignProductProfile>) => void;
  readonly onAddBenefit: (benefit: string) => void;
  readonly onRemoveBenefit: (index: number) => void;
  readonly onUpdateBenefit: (index: number, value: string) => void;
  readonly onAddVisualAttribute: (attribute: string) => void;
  readonly onRemoveVisualAttribute: (index: number) => void;
  readonly onViewProductProfile?: () => void;
  readonly hasAnalyzedProfile?: boolean;
  readonly savingProduct?: boolean;
  readonly productSaveError?: string | null;
  readonly onRetryProductSave?: () => void;
}

interface LocalRevisionDraft {
  brand: string;
  name: string;
  category: string;
  description: string;
  benefits: string[];
}

const STATE_BADGE_CONFIG: Readonly<
  Record<
    ProductInfoWorkflowState,
    {
      readonly label: string;
      readonly className: string;
    }
  >
> = {
  'before-analysis': {
    label: 'Chờ phân tích AI',
    className: 'border-border bg-surface-interactive text-foreground-secondary',
  },
  analyzing: {
    label: 'Đang phân tích ảnh…',
    className: 'border-primary/35 bg-primary/10 text-primary',
  },
  'review-pending': {
    label: 'Chờ xác nhận',
    className: 'border-warning/40 bg-warning/10 text-warning',
  },
  confirmed: {
    label: 'Đã xác nhận',
    className: 'border-success/40 bg-success/15 text-success',
  },
  'editing-confirmed': {
    label: 'Đang chỉnh sửa',
    className: 'border-primary/35 bg-primary/10 text-primary',
  },
  error: {
    label: 'Cần kiểm tra lại',
    className: 'border-destructive/35 bg-destructive/10 text-destructive',
  },
};

export function ProductInformationCard({
  product,
  validation,
  showValidationErrors,
  isBackendMode,
  isAnalyzing,
  busy,
  needsReview,
  confirmed,
  confirmedProfileMeta,
  hasError,
  editedSinceConfirm,
  analysisNotice,
  revisionSuccessMessage,
  reanalysisRequirement,
  reviewSlot,
  onAnalyze,
  analyzeLabel,
  onReviseProfile,
  onApplyChangesAndReanalyze,
  onDismissReanalysisRequirement,
  onDismissRevisionSuccess,
  onDismissAnalysisNotice,
  onUpdateProduct,
  onAddBenefit,
  onRemoveBenefit,
  onUpdateBenefit,
  onAddVisualAttribute,
  onRemoveVisualAttribute,
  onViewProductProfile,
  hasAnalyzedProfile = false,
  savingProduct = false,
  productSaveError = null,
  onRetryProductSave,
}: ProductInformationCardProps) {
  const [isEditingConfirmed, setIsEditingConfirmed] = useState(false);
  const [revisionDraft, setRevisionDraft] = useState<LocalRevisionDraft | null>(null);
  const [revisionValidationError, setRevisionValidationError] = useState<string | null>(null);
  const [showPendingBaseDraft, setShowPendingBaseDraft] = useState(false);
  const [visualDetailsOpen, setVisualDetailsOpen] = useState(true);
  const [attributeDraft, setAttributeDraft] = useState('');

  // Exit edit-confirmed mode automatically when confirmation state resets or analysis begins
  useEffect(() => {
    if (!confirmed || isAnalyzing || needsReview) {
      setIsEditingConfirmed(false);
      setRevisionDraft(null);
      setRevisionValidationError(null);
    }
  }, [confirmed, isAnalyzing, needsReview]);

  useEffect(() => {
    if (!needsReview) {
      setShowPendingBaseDraft(false);
    }
  }, [needsReview]);

  const workflowState = deriveProductInfoWorkflowState({
    isAnalyzing,
    needsReview,
    confirmed: isBackendMode ? confirmed : false,
    isEditingConfirmed,
    hasError,
  });

  const badge = STATE_BADGE_CONFIG[workflowState];
  const categoryInfo = formatCategoryDisplay(
    confirmedProfileMeta?.canonicalCategory ?? product.category,
    confirmedProfileMeta?.productType ?? null,
  );

  const handleStartEditingConfirmed = () => {
    onDismissRevisionSuccess?.();
    onDismissReanalysisRequirement?.();
    setRevisionValidationError(null);
    const canonicalCategory = confirmedProfileMeta?.canonicalCategory
      ?? (product.category.trim() ? inferCanonicalCategory(product.category) : '');
    setRevisionDraft({
      brand: product.brand,
      name: product.name,
      category: canonicalCategory,
      description: product.description,
      benefits: [...product.benefits],
    });
    setIsEditingConfirmed(true);
  };

  const handleCancelEditingConfirmed = () => {
    setIsEditingConfirmed(false);
    setRevisionDraft(null);
    setRevisionValidationError(null);
    onDismissReanalysisRequirement?.();
  };

  const handleSaveConfirmedRevision = async () => {
    if (!revisionDraft) return;
    const brand = revisionDraft.brand.trim();
    const name = revisionDraft.name.trim();
    const rawCategory = revisionDraft.category.trim();
    if (!brand || !name || !isCanonicalCategory(rawCategory)) {
      setRevisionValidationError('Vui lòng nhập đầy đủ Thương hiệu, Tên sản phẩm và chọn Danh mục hợp lệ.');
      return;
    }
    setRevisionValidationError(null);

    if (!onReviseProfile) {
      onUpdateProduct({
        brand,
        name,
        category: rawCategory,
        description: revisionDraft.description.trim(),
        benefits: revisionDraft.benefits,
      });
      setIsEditingConfirmed(false);
      setRevisionDraft(null);
      return;
    }

    const changes: DesignProfileFieldChangesDto = {
      brand,
      name,
      category: rawCategory,
      summary: revisionDraft.description.trim(),
      benefits: revisionDraft.benefits.map((b) => b.trim()).filter(Boolean),
    };
    const result = await onReviseProfile(changes);
    if (result && (result.outcome === 'REVISED' || result.outcome === 'NO_CHANGE')) {
      setIsEditingConfirmed(false);
      setRevisionDraft(null);
    }
  };

  const handleAttributeSubmit = () => {
    if (!attributeDraft.trim()) return;
    onAddVisualAttribute(attributeDraft);
    setAttributeDraft('');
  };

  // Active form values: isolated local draft when revising confirmed profile, otherwise store product
  const isLocalRevisionMode = workflowState === 'editing-confirmed' && revisionDraft !== null;
  const activeBrand = isLocalRevisionMode ? revisionDraft.brand : product.brand;
  const activeName = isLocalRevisionMode ? revisionDraft.name : product.name;
  const activeCategory = isLocalRevisionMode ? revisionDraft.category : product.category;
  const activeDescription = isLocalRevisionMode ? revisionDraft.description : product.description;
  const activeBenefits = isLocalRevisionMode ? revisionDraft.benefits : product.benefits;

  const trimmedActiveCategory = activeCategory.trim();
  const hasLegacyCustomCategory =
    trimmedActiveCategory.length > 0 && !isCanonicalCategory(trimmedActiveCategory);

  const handleFieldChange = (patch: Partial<LocalRevisionDraft>) => {
    if (isLocalRevisionMode) {
      setRevisionValidationError(null);
      onDismissReanalysisRequirement?.();
      setRevisionDraft((prev) => (prev ? { ...prev, ...patch } : prev));
      return;
    }
    onUpdateProduct(patch);
  };

  const handleFormAddBenefit = (benefit: string) => {
    const trimmed = benefit.trim();
    if (!trimmed) return;
    if (isLocalRevisionMode) {
      setRevisionDraft((prev) =>
        prev
          ? {
              ...prev,
              benefits: prev.benefits.some((b) => b.toLowerCase() === trimmed.toLowerCase())
                ? prev.benefits
                : [...prev.benefits, trimmed],
            }
          : prev,
      );
      return;
    }
    onAddBenefit(trimmed);
  };

  const handleFormRemoveBenefit = (index: number) => {
    if (isLocalRevisionMode) {
      setRevisionDraft((prev) =>
        prev ? { ...prev, benefits: prev.benefits.filter((_, i) => i !== index) } : prev,
      );
      return;
    }
    onRemoveBenefit(index);
  };

  const handleFormUpdateBenefit = (index: number, value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (isLocalRevisionMode) {
      setRevisionDraft((prev) =>
        prev
          ? { ...prev, benefits: prev.benefits.map((b, i) => (i === index ? trimmed : b)) }
          : prev,
      );
      return;
    }
    onUpdateBenefit(index, trimmed);
  };

  return (
    <section
      aria-label="Thông tin cơ bản"
      data-testid="product-information-card"
      data-product-state={workflowState}
      className="overflow-hidden rounded-2xl border border-border bg-card"
    >
      {/* Header: Product Icon Badge + Title ("Thông tin cơ bản") + Subtitle + Status + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary"
          >
            <Package className="h-4 w-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-heading text-sm font-bold text-foreground sm:text-[15px]">
                Thông tin cơ bản
              </h2>
              <span
                data-testid="product-info-status-badge"
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                  badge.className,
                )}
              >
                {workflowState === 'confirmed' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                {workflowState === 'analyzing' && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                {workflowState === 'review-pending' && <Clock className="h-3 w-3" aria-hidden="true" />}
                {workflowState === 'editing-confirmed' && <Pencil className="h-3 w-3" aria-hidden="true" />}
                {workflowState === 'error' && <AlertCircle className="h-3 w-3" aria-hidden="true" />}
                {workflowState === 'before-analysis' && <Sparkles className="h-3 w-3" aria-hidden="true" />}
                <span>{badge.label}</span>
              </span>
              {workflowState === 'confirmed' && confirmedProfileMeta && (
                <span
                  data-testid="confirmed-profile-version"
                  className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                >
                  Phiên bản #{confirmedProfileMeta.version}
                </span>
              )}
              {isBackendMode && savingProduct && workflowState !== 'confirmed' && (
                <span
                  data-testid="product-autosave-indicator"
                  role="status"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground"
                >
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Đang lưu nháp…
                </span>
              )}
            </div>
            <p data-testid="product-info-subtitle" className="text-xs text-muted-foreground">
              Giúp AI hiểu chính xác sản phẩm của bạn.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onViewProductProfile
            && workflowState !== 'analyzing'
            && (workflowState === 'confirmed' || hasAnalyzedProfile) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="step1-open-profile-viewer"
                onClick={onViewProductProfile}
                className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Xem hồ sơ sản phẩm
              </Button>
            )}

          {workflowState === 'confirmed' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              data-testid="edit-confirmed-profile-button"
              onClick={handleStartEditingConfirmed}
              className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Chỉnh sửa thông tin
            </Button>
          )}

          {/* FIX-04: Avoid duplicate "Phân tích sản phẩm" button in backend pre-analysis/error states (canonical CTA lives in sticky footer) */}
          {workflowState !== 'editing-confirmed'
            && (!isBackendMode || workflowState === 'confirmed' || workflowState === 'review-pending' || isAnalyzing) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="analyze-product-button"
              disabled={isAnalyzing || Boolean(isBackendMode && (busy || !validation.canContinue))}
              onClick={onAnalyze}
              className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              {isAnalyzing
                ? 'Đang phân tích…'
                : analyzeLabel ?? (workflowState === 'confirmed' || workflowState === 'review-pending'
                  ? 'Phân tích lại'
                  : 'Phân tích sản phẩm')}
            </Button>
          )}
        </div>
      </div>

      {/* State D: Confirmed & Authoritative Canonical Profile Summary */}
      {workflowState === 'confirmed' ? (
        <div
          data-testid="confirmed-product-summary"
          className="space-y-4 p-5"
        >
          {revisionSuccessMessage && (
            <div
              role="status"
              data-testid="profile-revision-success"
              className="flex items-center justify-between gap-2 rounded-xl border border-success/35 bg-success/10 px-3.5 py-2.5 text-xs font-medium text-success"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{revisionSuccessMessage}</span>
              </div>
              {onDismissRevisionSuccess && (
                <button
                  type="button"
                  onClick={onDismissRevisionSuccess}
                  aria-label="Đóng thông báo cập nhật"
                  className="rounded p-0.5 hover:bg-success/15 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Row 1: Brand + Category */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
                Thương hiệu
              </span>
              <div className="flex min-h-10 items-center rounded-lg border border-border/60 bg-surface-raised/50 px-3 py-2">
                <p
                  data-testid="confirmed-product-brand"
                  className="break-words text-sm font-medium text-foreground"
                >
                  {product.brand || '—'}
                </p>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
                Danh mục
              </span>
              <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-border/60 bg-surface-raised/50 px-3 py-2">
                <span
                  data-testid="confirmed-product-category"
                  className="text-sm font-medium text-foreground"
                >
                  {categoryInfo.localizedLabel}
                </span>
                <span
                  data-testid="confirmed-product-canonical-category"
                  className="inline-flex items-center rounded border border-border-strong/80 bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground-secondary"
                >
                  {categoryInfo.canonical}
                </span>
                {categoryInfo.productTypeLabel && (
                  <span
                    data-testid="confirmed-product-type"
                    className="inline-flex items-center rounded border border-primary/25 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary"
                  >
                    {categoryInfo.productTypeLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Product Name */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
              Tên sản phẩm
            </span>
            <div className="flex min-h-10 items-center rounded-lg border border-border/60 bg-surface-raised/50 px-3 py-2">
              <p
                data-testid="confirmed-product-name"
                className="break-words text-sm font-medium text-foreground"
              >
                {product.name || '—'}
              </p>
            </div>
          </div>

          {/* Row 3 & 4: Confirmed Benefits + Additional Info */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex flex-col">
              <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
                Công dụng sản phẩm
              </span>
              <ConfirmedBenefitsEditor
                benefits={product.benefits}
                readOnly
                onAdd={onAddBenefit}
                onRemove={onRemoveBenefit}
              />
            </div>

            <div className="flex flex-col">
              <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
                Thông tin bổ sung
              </span>
              <div className="flex-1 rounded-lg border border-border/60 bg-surface-raised/50 px-3 py-2.5">
                {product.description.trim() ? (
                  <p
                    data-testid="confirmed-product-description"
                    className="text-xs leading-relaxed text-foreground-secondary sm:text-sm"
                  >
                    {product.description}
                  </p>
                ) : (
                  <p
                    data-testid="confirmed-product-description-empty"
                    className="text-xs italic text-muted-foreground"
                  >
                    Chưa có thông tin bổ sung.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : workflowState === 'review-pending' && !showPendingBaseDraft ? (
        /* State C: Review Pending — Compact User Input Bar above Authoritative LiveFactReview */
        <div
          data-testid="pending-review-draft-summary"
          className="border-b border-border/70 bg-surface-raised/35 px-5 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Thông tin bạn đã nhập
              </span>
              <span data-testid="pending-draft-brand" className="font-medium text-foreground">
                {product.brand || 'Chưa có thương hiệu'}
              </span>
              <span className="text-muted-foreground">·</span>
              <span data-testid="pending-draft-name" className="font-medium text-foreground">
                {product.name || 'Chưa có tên sản phẩm'}
              </span>
              <span className="text-muted-foreground">·</span>
              <span data-testid="pending-draft-category" className="text-foreground-secondary">
                {categoryInfo.summaryText}
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              data-testid="toggle-edit-base-draft-button"
              onClick={() => setShowPendingBaseDraft(true)}
              className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              Sửa thông tin gốc
            </Button>
          </div>
        </div>
      ) : (
        /* States A, B, F, Editing-Confirmed, or Mock Mode: Approved 4-Row Basic Product Information Form */
        <fieldset disabled={isBackendMode && busy} className="min-w-0 space-y-4 p-5">
          {showPendingBaseDraft && needsReview && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
              <span>
                Đang mở thông tin gốc. Nếu thay đổi trường tại đây, bạn sẽ cần chạy lại Phân tích sản phẩm.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPendingBaseDraft(false)}
                className="h-6 px-2 text-[11px] text-warning hover:text-warning"
              >
                Ẩn biểu mẫu
              </Button>
            </div>
          )}

          {editedSinceConfirm && isBackendMode && !needsReview && !isLocalRevisionMode && (
            <div
              role="status"
              data-testid="reconfirm-required-notice"
              className="flex items-start gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Bạn vừa chỉnh sửa thông tin sản phẩm. Hãy bấm <strong>Phân tích sản phẩm</strong> để xác nhận lại hồ sơ trước khi sang bước Phong cách.
              </span>
            </div>
          )}

          {productSaveError && !isLocalRevisionMode && (
            <div
              role="alert"
              data-testid="product-autosave-error"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{productSaveError}</span>
              </div>
              {onRetryProductSave && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="retry-product-autosave-button"
                  onClick={onRetryProductSave}
                  className="h-7 px-2.5 text-[11px]"
                >
                  Thử lưu lại
                </Button>
              )}
            </div>
          )}

          {revisionValidationError && (
            <div
              role="alert"
              data-testid="revision-validation-error"
              className="flex items-start gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{revisionValidationError}</span>
            </div>
          )}

          {isLocalRevisionMode && reanalysisRequirement && (
            <div
              role="alert"
              data-testid="revision-reanalysis-required"
              className="space-y-2.5 rounded-xl border border-warning/45 bg-warning/10 p-3.5 text-xs"
            >
              <div className="flex items-start gap-2 text-warning">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Thay đổi này ảnh hưởng đến thông tin nhận diện sản phẩm. Cần phân tích lại ảnh để tiếp tục.
                  </p>
                  {reanalysisRequirement.reason && (
                    <p className="text-foreground-secondary">{reanalysisRequirement.reason}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={handleCancelEditingConfirmed}
                  className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  Hủy thay đổi (giữ bản đã xác nhận)
                </Button>
                {onApplyChangesAndReanalyze && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    data-testid="confirm-reanalysis-button"
                    onClick={() => void onApplyChangesAndReanalyze(reanalysisRequirement.pendingChanges)}
                    className="h-7 gap-1.5 px-3 text-xs font-semibold"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Cập nhật & Phân tích lại
                  </Button>
                )}
              </div>
            </div>
          )}

          {analysisNotice && (
            <div
              role="status"
              data-testid="product-analysis-notice"
              className="flex items-start justify-between gap-2 rounded-xl border border-border-strong bg-surface-raised px-3.5 py-2.5 text-xs text-foreground-secondary"
            >
              <span>{analysisNotice}</span>
              <button
                type="button"
                onClick={onDismissAnalysisNotice}
                aria-label="Đóng thông báo phân tích"
                className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Row 1: Brand (left) + Category selector (right), equal-width 2 columns on desktop */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="design-product-brand"
                className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
              >
                Thương hiệu <span className="text-primary">*</span>
              </label>
              <Input
                id="design-product-brand"
                data-testid="design-product-brand"
                value={activeBrand}
                onChange={(e) => handleFieldChange({ brand: e.target.value })}
                placeholder="VD: Good Molecules"
                className={cn(
                  'h-10 text-sm',
                  showValidationErrors && !isLocalRevisionMode && validation.errors.brand && 'border-destructive',
                )}
              />
              {showValidationErrors && !isLocalRevisionMode && validation.errors.brand && (
                <p role="alert" className="mt-1 text-[11px] text-destructive">
                  {validation.errors.brand}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="design-product-category"
                className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
              >
                Danh mục <span className="text-primary">*</span>
              </label>
              <div className="relative">
                {/* Synchronized native select preserves Playwright selectOption and unit test compatibility */}
                <select
                  data-testid="design-product-category"
                  tabIndex={-1}
                  aria-hidden="true"
                  value={activeCategory}
                  onChange={(e) => handleFieldChange({ category: e.target.value })}
                  className="sr-only"
                >
                  <option value="">Chọn danh mục sản phẩm…</option>
                  {CANONICAL_PRODUCT_CATEGORIES.map((canonical) => (
                    <option key={canonical} value={canonical}>
                      {CANONICAL_CATEGORY_LABELS[canonical]} ({canonical})
                    </option>
                  ))}
                  {hasLegacyCustomCategory && (
                    <option value={activeCategory}>
                      {CANONICAL_CATEGORY_LABELS[inferCanonicalCategory(activeCategory)]} · {activeCategory}
                    </option>
                  )}
                </select>
                <Select
                  value={trimmedActiveCategory ? activeCategory : ''}
                  onValueChange={(value) => handleFieldChange({ category: value })}
                >
                  <SelectTrigger
                    id="design-product-category"
                    aria-label="Danh mục sản phẩm"
                    className={cn(
                      'h-10 w-full rounded-lg border-border/60 bg-input px-3 text-sm font-normal',
                      !trimmedActiveCategory && 'text-muted-foreground',
                      showValidationErrors && !isLocalRevisionMode && validation.errors.category && 'border-destructive',
                    )}
                  >
                    <SelectValue placeholder="Chọn danh mục sản phẩm…" />
                  </SelectTrigger>
                  <SelectContent>
                    {CANONICAL_PRODUCT_CATEGORIES.map((canonical) => (
                      <SelectItem key={canonical} value={canonical}>
                        {CANONICAL_CATEGORY_LABELS[canonical]} ({canonical})
                      </SelectItem>
                    ))}
                    {hasLegacyCustomCategory && (
                      <SelectItem value={activeCategory}>
                        {CANONICAL_CATEGORY_LABELS[inferCanonicalCategory(activeCategory)]} · {activeCategory}
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              {showValidationErrors && !isLocalRevisionMode && validation.errors.category && (
                <p role="alert" className="mt-1 text-[11px] text-destructive">
                  {validation.errors.category}
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Full-width Product Name */}
          <div>
            <label
              htmlFor="design-product-name"
              className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
            >
              Tên sản phẩm <span className="text-primary">*</span>
            </label>
            <Input
              id="design-product-name"
              data-testid="design-product-name"
              value={activeName}
              onChange={(e) => handleFieldChange({ name: e.target.value })}
              placeholder="VD: Discoloration Correcting Serum"
              className={cn(
                'h-10 text-sm',
                showValidationErrors && !isLocalRevisionMode && validation.errors.name && 'border-destructive',
              )}
            />
            {showValidationErrors && !isLocalRevisionMode && validation.errors.name && (
              <p role="alert" className="mt-1 text-[11px] text-destructive">
                {validation.errors.name}
              </p>
            )}
          </div>

          {/* Row 3: Full-width Optional Product Benefits Editor */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <span className="text-xs font-semibold text-foreground-secondary">
                Công dụng sản phẩm
              </span>
              <span className="text-[11px] text-muted-foreground">· Không bắt buộc</span>
            </div>
            <ConfirmedBenefitsEditor
              benefits={activeBenefits}
              disabled={isBackendMode && busy}
              onAdd={handleFormAddBenefit}
              onRemove={handleFormRemoveBenefit}
              onUpdate={handleFormUpdateBenefit}
            />
          </div>

          {/* Row 4: Full-width Optional Additional Product Information */}
          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <label
                htmlFor="design-product-description"
                className="text-xs font-semibold text-foreground-secondary"
              >
                Thông tin bổ sung
              </label>
              <span className="text-[11px] text-muted-foreground">· Không bắt buộc</span>
            </div>
            <Textarea
              id="design-product-description"
              data-testid="design-product-description"
              value={activeDescription}
              onChange={(e) => handleFieldChange({ description: e.target.value })}
              rows={3}
              className="min-h-[84px] resize-y text-xs leading-relaxed sm:text-sm"
              placeholder="Thành phần nổi bật hoặc thông tin chính thức khác về sản phẩm..."
            />
          </div>

          {/* Lightweight Revision Explicit Confirmation Action Bar */}
          {isLocalRevisionMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3.5">
              <p className="text-[11px] text-muted-foreground">
                Các chỉnh sửa mô tả, công dụng hoặc lỗi chính tả sẽ cập nhật phiên bản hồ sơ mà không cần phân tích ảnh lại.
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  data-testid="cancel-edit-confirmed-button"
                  onClick={handleCancelEditingConfirmed}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Hủy
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  data-testid="save-confirmed-revision-button"
                  onClick={() => void handleSaveConfirmedRevision()}
                  className="h-8 gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Lưu và xác nhận
                </Button>
              </div>
            </div>
          )}

          {/* Additional Visual Attributes & Product Palette (Mock / Demo Mode only) */}
          {!isBackendMode && (
            <Collapsible
              open={visualDetailsOpen}
              onOpenChange={setVisualDetailsOpen}
              className="border-t border-border/70 pt-4"
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  data-testid="toggle-visual-attributes"
                  className="flex w-full items-center justify-between text-left text-xs font-semibold text-foreground-secondary hover:text-foreground cursor-pointer"
                >
                  <span>Đặc điểm nhận diện & Bảng màu sản phẩm</span>
                  {visualDetailsOpen ? (
                    <ChevronUp className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  )}
                </button>
              </CollapsibleTrigger>

              <CollapsibleContent className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <span className="block text-[11px] font-semibold text-muted-foreground">
                    Đặc điểm chai & bao bì
                  </span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {product.visualAttributes.map((attr, index) => (
                      <span
                        key={`${attr}-${index}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-interactive px-2.5 py-1 text-xs font-medium text-foreground"
                      >
                        <span>{attr}</span>
                        <button
                          type="button"
                          onClick={() => onRemoveVisualAttribute(index)}
                          aria-label={`Xóa đặc điểm ${attr}`}
                          className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-2.5 flex max-w-md gap-1.5">
                    <Input
                      value={attributeDraft}
                      onChange={(e) => setAttributeDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAttributeSubmit();
                        }
                      }}
                      placeholder="Thêm chi tiết thiết kế chai hoặc bao bì…"
                      aria-label="Thêm đặc điểm nhận diện"
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAttributeSubmit}
                      aria-label="Xác nhận thêm đặc điểm nhận diện"
                      className="h-8 w-8 shrink-0 p-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <span className="block text-[11px] font-semibold text-muted-foreground">
                    Bảng màu sản phẩm
                  </span>
                  <div className="mt-2 grid grid-cols-5 gap-2">
                    {product.colorPalette.map((swatch) => (
                      <div
                        key={swatch.name}
                        className="min-w-0"
                        title={`${swatch.name} (${swatch.hex})`}
                      >
                        <div
                          className="h-8 w-full rounded-lg border border-border-strong/70"
                          style={{ backgroundColor: swatch.hex }}
                        />
                        <p className="mt-1 truncate text-[10px] font-medium text-foreground">
                          {swatch.name}
                        </p>
                        <p className="truncate font-mono text-[9px] text-muted-foreground">
                          {swatch.hex}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}
        </fieldset>
      )}

      {/* Review / Recovery Slot always rendered outside disabled fieldset */}
      {reviewSlot && <div className="px-5 pb-5">{reviewSlot}</div>}

      {/* Card Footer: AI Visual Responsibility Notice */}
      <div
        data-testid="product-info-ai-footer"
        className="flex items-center gap-2 border-t border-border/70 bg-surface-raised/40 px-5 py-3 text-xs text-muted-foreground"
      >
        <Info className="h-3.5 w-3.5 shrink-0 text-primary/80" aria-hidden="true" />
        <span>
          AI sẽ tự phân tích bao bì, màu sắc, hình dáng và các đặc trưng thị giác từ ảnh tham chiếu.
        </span>
      </div>
    </section>
  );
}
