import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  readonly reviewSlot: ReactNode;
  readonly onAnalyze: () => void;
  readonly onDismissAnalysisNotice: () => void;
  readonly onUpdateProduct: (patch: Partial<DesignProductProfile>) => void;
  readonly onAddBenefit: (benefit: string) => void;
  readonly onRemoveBenefit: (index: number) => void;
  readonly onUpdateBenefit: (index: number, value: string) => void;
  readonly onAddVisualAttribute: (attribute: string) => void;
  readonly onRemoveVisualAttribute: (index: number) => void;
}

const STATE_BADGE_CONFIG: Readonly<
  Record<
    ProductInfoWorkflowState,
    {
      readonly label: string;
      readonly subtitle: string;
      readonly className: string;
    }
  >
> = {
  'before-analysis': {
    label: 'Chờ phân tích AI',
    subtitle: 'AI có thể tự động nhận diện thông tin từ ảnh sản phẩm của bạn, hoặc bạn có thể nhập nhanh thủ công.',
    className: 'border-border bg-surface-interactive text-foreground-secondary',
  },
  analyzing: {
    label: 'Đang phân tích ảnh…',
    subtitle: 'Thông tin hiện có được giữ nguyên trong khi ReCut AI phân tích ảnh tham chiếu.',
    className: 'border-primary/35 bg-primary/10 text-primary',
  },
  'review-pending': {
    label: 'Chờ xác nhận',
    subtitle: 'Thông tin đã được AI nhận diện. Vui lòng kiểm tra trước khi tiếp tục.',
    className: 'border-warning/40 bg-warning/10 text-warning',
  },
  confirmed: {
    label: 'Đã xác nhận',
    subtitle: 'Thông tin sản phẩm đã được xác nhận và đồng bộ cho chiến dịch.',
    className: 'border-success/40 bg-success/15 text-success',
  },
  'editing-confirmed': {
    label: 'Đang chỉnh sửa',
    subtitle: 'Chỉnh sửa thông tin đã xác nhận sẽ yêu cầu phân tích và xác nhận lại trước khi tạo ảnh.',
    className: 'border-warning/40 bg-warning/10 text-warning',
  },
  error: {
    label: 'Cần kiểm tra lại',
    subtitle: 'Ảnh và thông tin bạn đã nhập vẫn được giữ nguyên. Kiểm tra thông báo bên dưới để tiếp tục.',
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
  reviewSlot,
  onAnalyze,
  onDismissAnalysisNotice,
  onUpdateProduct,
  onAddBenefit,
  onRemoveBenefit,
  onUpdateBenefit,
  onAddVisualAttribute,
  onRemoveVisualAttribute,
}: ProductInformationCardProps) {
  const [isEditingConfirmed, setIsEditingConfirmed] = useState(false);
  const [showPendingBaseDraft, setShowPendingBaseDraft] = useState(false);
  const [visualDetailsOpen, setVisualDetailsOpen] = useState(true);
  const [attributeDraft, setAttributeDraft] = useState('');

  // Exit edit-confirmed mode automatically when confirmation state resets or analysis begins
  useEffect(() => {
    if (!confirmed || isAnalyzing || needsReview) {
      setIsEditingConfirmed(false);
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

  const handleAttributeSubmit = () => {
    if (!attributeDraft.trim()) return;
    onAddVisualAttribute(attributeDraft);
    setAttributeDraft('');
  };

  return (
    <section
      aria-label="Thông tin sản phẩm"
      data-testid="product-information-card"
      data-product-state={workflowState}
      className="rounded-2xl border border-border bg-card"
    >
      {/* Header: Title + Semantic Status Pill + Context-Appropriate Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading text-sm font-bold text-foreground">
              Thông tin sản phẩm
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
              <span className="text-[11px] text-muted-foreground">
                Phiên bản #{confirmedProfileMeta.version}
              </span>
            )}
          </div>
          <p data-testid="product-info-subtitle" className="text-[11px] leading-relaxed text-muted-foreground">
            {badge.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {workflowState === 'confirmed' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              data-testid="edit-confirmed-profile-button"
              onClick={() => setIsEditingConfirmed(true)}
              className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Chỉnh sửa thông tin
            </Button>
          )}

          {workflowState === 'editing-confirmed' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              data-testid="cancel-edit-confirmed-button"
              onClick={() => setIsEditingConfirmed(false)}
              className="h-8 gap-1.5 rounded-lg px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Đóng chỉnh sửa
            </Button>
          )}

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
              : workflowState === 'confirmed' || workflowState === 'review-pending'
                ? 'Phân tích lại'
                : 'Phân tích sản phẩm'}
          </Button>
        </div>
      </div>

      {/* State D: Confirmed & Automatically Synchronized Canonical Profile Summary */}
      {workflowState === 'confirmed' ? (
        <div
          data-testid="confirmed-product-summary"
          className="space-y-4 p-5"
        >
          {/* Primary Row: Brand / Product Name / Canonical Category */}
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            <div className="rounded-xl border border-border/80 bg-surface-raised/50 px-3.5 py-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Thương hiệu
              </span>
              <p
                data-testid="confirmed-product-brand"
                className="mt-1 break-words text-sm font-semibold text-foreground"
              >
                {product.brand || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-surface-raised/50 px-3.5 py-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Tên sản phẩm
              </span>
              <p
                data-testid="confirmed-product-name"
                className="mt-1 break-words text-sm font-semibold text-foreground"
              >
                {product.name || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-border/80 bg-surface-raised/50 px-3.5 py-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Danh mục
              </span>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="confirmed-product-category"
                  className="text-sm font-semibold text-foreground"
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

          {/* Secondary Row: Confirmed Description / Confirmed Benefits */}
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            <div className="rounded-xl border border-border/80 bg-surface-raised/50 px-3.5 py-2.5">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Mô tả sản phẩm
              </span>
              {product.description.trim() ? (
                <p
                  data-testid="confirmed-product-description"
                  className="mt-1 text-xs leading-relaxed text-foreground-secondary sm:text-sm"
                >
                  {product.description}
                </p>
              ) : (
                <p
                  data-testid="confirmed-product-description-empty"
                  className="mt-1 text-xs italic text-muted-foreground"
                >
                  AI chưa nhận diện được thông tin này. Bạn có thể bổ sung nếu cần.
                </p>
              )}
            </div>

            <div className="flex flex-col">
              <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">
                Công dụng đã xác nhận
              </span>
              <ConfirmedBenefitsEditor
                benefits={product.benefits}
                readOnly
                onAdd={onAddBenefit}
                onRemove={onRemoveBenefit}
              />
            </div>
          </div>
        </div>
      ) : workflowState === 'review-pending' && !showPendingBaseDraft ? (
        /* State C: Review Pending — Avoid duplicate editable form while LiveFactReview is authoritative */
        <div
          data-testid="pending-review-draft-summary"
          className="border-b border-border/70 bg-surface-raised/35 px-5 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Thông tin bản nháp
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
              Sửa bản nháp gốc
            </Button>
          </div>
        </div>
      ) : (
        /* States A, B, F, Editing-Confirmed, or Mock Mode: Clean Two-Row Editable Form */
        <fieldset disabled={isBackendMode && busy} className="min-w-0 space-y-5 p-5">
          {showPendingBaseDraft && needsReview && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
              <span>
                Đang mở bản nháp gốc. Nếu thay đổi trường tại đây, bạn sẽ cần chạy lại Phân tích sản phẩm.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPendingBaseDraft(false)}
                className="h-6 px-2 text-[11px] text-warning hover:text-warning"
              >
                Ẩn bản nháp
              </Button>
            </div>
          )}

          {editedSinceConfirm && isBackendMode && !needsReview && (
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

          {/* Row 1: Brand / Product Name / Category (3-col desktop) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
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
                value={product.brand}
                onChange={(e) => onUpdateProduct({ brand: e.target.value })}
                placeholder="VD: Good Molecules (hoặc để AI đối chiếu từ ảnh)"
                className={cn(
                  'h-9 text-sm',
                  showValidationErrors && validation.errors.brand && 'border-destructive',
                )}
              />
              {showValidationErrors && validation.errors.brand && (
                <p role="alert" className="mt-1 text-[11px] text-destructive">
                  {validation.errors.brand}
                </p>
              )}
            </div>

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
                value={product.name}
                onChange={(e) => onUpdateProduct({ name: e.target.value })}
                placeholder="VD: Discoloration Correcting Serum"
                className={cn(
                  'h-9 text-sm',
                  showValidationErrors && validation.errors.name && 'border-destructive',
                )}
              />
              {showValidationErrors && validation.errors.name && (
                <p role="alert" className="mt-1 text-[11px] text-destructive">
                  {validation.errors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="design-product-category"
                className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
              >
                Danh mục & Loại sản phẩm <span className="text-primary">*</span>
              </label>
              <Input
                id="design-product-category"
                data-testid="design-product-category"
                value={product.category}
                onChange={(e) => onUpdateProduct({ category: e.target.value })}
                placeholder="VD: Serum, Kem dưỡng, Son môi…"
                className={cn(
                  'h-9 text-sm',
                  showValidationErrors && validation.errors.category && 'border-destructive',
                )}
              />
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {CANONICAL_PRODUCT_CATEGORIES.map((canonical) => {
                  const active = product.category.trim() === canonical;
                  return (
                    <button
                      key={canonical}
                      type="button"
                      data-testid={`category-quick-${canonical.toLowerCase()}`}
                      onClick={() => onUpdateProduct({ category: canonical })}
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                        active
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border bg-surface-raised text-muted-foreground hover:border-border-strong hover:text-foreground',
                      )}
                    >
                      {CANONICAL_CATEGORY_LABELS[canonical]} ({canonical})
                    </button>
                  );
                })}
              </div>
              {showValidationErrors && validation.errors.category && (
                <p role="alert" className="mt-1 text-[11px] text-destructive">
                  {validation.errors.category}
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Product Description / Confirmed Benefits (2-col desktop) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="design-product-description"
                  className="text-xs font-semibold text-foreground-secondary"
                >
                  Mô tả sản phẩm
                </label>
                <span className="text-[10px] text-muted-foreground">Tùy chọn</span>
              </div>
              <Textarea
                id="design-product-description"
                data-testid="design-product-description"
                value={product.description}
                onChange={(e) => onUpdateProduct({ description: e.target.value })}
                rows={4}
                className="min-h-[104px] resize-none text-xs leading-relaxed sm:text-sm"
                placeholder="AI chưa nhận diện được thông tin này. Bạn có thể bổ sung đặc điểm chai, dung tích hoặc mô tả thực tế nếu cần…"
              />
            </div>

            <div className="flex flex-col">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground-secondary">
                  Công dụng đã xác nhận
                </span>
                <span className="text-[10px] text-muted-foreground">Tùy chọn</span>
              </div>
              <ConfirmedBenefitsEditor
                benefits={product.benefits}
                disabled={isBackendMode && busy}
                onAdd={onAddBenefit}
                onRemove={onRemoveBenefit}
                onUpdate={onUpdateBenefit}
              />
            </div>
          </div>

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
    </section>
  );
}
