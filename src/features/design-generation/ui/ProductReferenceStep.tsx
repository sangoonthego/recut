import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { validateProductStep } from '../model/planner';
import type { ProductReference } from '../model/types';
import { useStudio as useDesignGenerationStore } from '../store/studio-context';
import { type AddFilesOutcome } from '../store/useDesignGenerationStore';

export interface ProductReferenceStepLiveMode {
  readonly isBackendMode: boolean;
  readonly busy: boolean;
  readonly liveBanner: ReactNode;
  readonly review: ReactNode;
  readonly needsReview: boolean;
  readonly reviewIncomplete: boolean;
  readonly actionLabel: string;
  readonly onAnalyze: () => void;
  readonly onEdit: () => void;
  readonly changeReference: (id: string, remove: boolean) => void;
  readonly onUploadFiles: (files: File[]) => Promise<AddFilesOutcome>;
}

export interface ProductReferenceStepProps {
  showValidationErrors: boolean;
  onContinueToDirection: () => void;
  liveMode?: ProductReferenceStepLiveMode;
}

export function ProductReferenceStep({
  showValidationErrors,
  onContinueToDirection,
  liveMode,
}: ProductReferenceStepProps) {
  const product = useDesignGenerationStore((s) => s.product);
  const references = useDesignGenerationStore((s) => s.references);
  const selectedReferenceId = useDesignGenerationStore((s) => s.selectedReferenceId);
  const analyzingProduct = useDesignGenerationStore((s) => s.analyzingProduct);
  const analysisNotice = useDesignGenerationStore((s) => s.analysisNotice);

  const editProduct = useDesignGenerationStore((s) => s.updateProduct);
  const updateProduct: typeof editProduct = patch => { liveMode?.onEdit(); editProduct(patch); };
  const addProductBenefit = useDesignGenerationStore((s) => s.addProductBenefit);
  const removeProductBenefit = useDesignGenerationStore((s) => s.removeProductBenefit);
  const addVisualAttribute = useDesignGenerationStore((s) => s.addVisualAttribute);
  const removeVisualAttribute = useDesignGenerationStore((s) => s.removeVisualAttribute);
  const selectReference = useDesignGenerationStore((s) => s.selectReference);
  const setPrimaryReference = useDesignGenerationStore((s) => s.setPrimaryReference);
  const removeReference = useDesignGenerationStore((s) => s.removeReference);
  const addReferenceFiles = useDesignGenerationStore((s) => s.addReferenceFiles);
  const restoreDemoReferences = useDesignGenerationStore((s) => s.restoreDemoReferences);
  const analyzeProductMock = useDesignGenerationStore((s) => s.analyzeProductMock);
  const dismissAnalysisNotice = useDesignGenerationStore((s) => s.dismissAnalysisNotice);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [previewRef, setPreviewRef] = useState<ProductReference | null>(null);
  const [benefitDraft, setBenefitDraft] = useState('');
  const [attributeDraft, setAttributeDraft] = useState('');
  const [visualDetailsOpen, setVisualDetailsOpen] = useState(true);

  const validation = useMemo(
    () => validateProductStep(product, references),
    [product, references],
  );

  const handleIncomingFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (liveMode?.busy || files.length === 0) return;
    const outcome = liveMode?.isBackendMode
      ? await liveMode.onUploadFiles(files)
      : addReferenceFiles(files);
    if (liveMode) return;
    setUploadErrors(outcome.rejected);

    if (outcome.added.length > 0) {
      toast.success(
        outcome.added.length === 1
          ? `Đã thêm "${outcome.added[0].name}" vào hình ảnh sản phẩm.`
          : `Đã thêm ${outcome.added.length} hình ảnh sản phẩm.`,
      );
    }
    if (outcome.rejected.length > 0) {
      toast.error(outcome.rejected[0]);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      handleIncomingFiles(event.target.files);
    }
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files?.length) {
      handleIncomingFiles(event.dataTransfer.files);
    }
  };

  const handleBenefitSubmit = () => {
    if (!benefitDraft.trim()) return;
    liveMode?.onEdit();
    addProductBenefit(benefitDraft);
    setBenefitDraft('');
  };

  const handleAttributeSubmit = () => {
    if (!attributeDraft.trim()) return;
    addVisualAttribute(attributeDraft);
    setAttributeDraft('');
  };

  return (
    <div
      data-testid="step-product-studio"
      onDragOver={(event) => {
        event.preventDefault();
        if (!isDragging) setIsDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
      className={cn(
        'relative flex min-h-0 flex-1 flex-col transition-colors',
        isDragging && 'bg-surface-selected/40',
      )}
    >
      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        data-testid="reference-file-input"
        disabled={liveMode?.busy}
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={handleFileChange}
        className="sr-only"
        aria-label="Tải lên hình ảnh sản phẩm"
      />

      {/* Full-area Drag Overlay */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-6 z-30 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border-selected bg-card/92 backdrop-blur-xs">
          <Upload className="h-8 w-8 text-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-foreground">
            Thả ảnh sản phẩm vào đây để thêm vào thư viện
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Hỗ trợ JPG, PNG hoặc WebP (tối đa 10 MB mỗi ảnh)
          </p>
        </div>
      )}

      {/* Full-Width Vertical Preparation Workspace (No right-hand inspector) */}
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-5 px-4 py-5 sm:px-6 lg:px-8">
        {/* 1. Compact Page Heading + Reference Library Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-heading text-lg font-bold tracking-tight text-foreground sm:text-xl">
              Thông tin sản phẩm
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tải lên hình ảnh sản phẩm và xác nhận thông tin cơ bản trước khi chọn phong cách sáng tạo.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="add-reference-button"
              disabled={liveMode?.busy}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm ảnh
            </Button>
          </div>
        </div>

        {/* 2. Lightweight Multi-Perspective Upload Guidance (above gallery) */}
        {liveMode?.liveBanner}
        <div
          data-testid="reference-guidance-banner"
          className="flex items-start gap-3 rounded-xl border border-border/70 bg-surface-raised/60 px-4 py-3"
        >
          <Camera
            className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <div className="min-w-0 max-w-4xl">
            <p className="text-xs font-semibold text-foreground">
              Chỉ cần 1 ảnh sản phẩm để bắt đầu — Nhiều góc chụp, hình ảnh chất lượng hơn.
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              Một ảnh sản phẩm rõ nét là đủ để tạo chiến dịch. Bổ sung thêm nhiều góc chụp, ảnh bao bì hoặc kết cấu là tùy chọn và có thể giúp tăng độ nhất quán về dáng chai và nhãn.
            </p>
          </div>
        </div>

        {/* Upload / Validation Feedback */}
        {!liveMode && uploadErrors.length > 0 && (
          <div
            role="alert"
            data-testid="reference-upload-errors"
            className="flex items-start justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                {uploadErrors.map((err, idx) => (
                  <p key={idx}>{err}</p>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setUploadErrors([])}
              aria-label="Đóng thông báo lỗi tải ảnh"
              className="rounded-md p-1 hover:bg-destructive/15 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {showValidationErrors && validation.errors.references && (
          <div
            role="alert"
            data-testid="product-references-error"
            className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{validation.errors.references}</span>
          </div>
        )}

        {/* 3. Full-Width Product Reference Gallery (4 × n grid on desktop) */}
        <section aria-label="Hình ảnh sản phẩm">
          {references.length === 0 ? (
            <div
              data-testid="reference-empty-state"
              className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-border-strong bg-card px-6 py-10 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-raised text-foreground">
                <Upload className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="mt-4 font-heading text-base font-semibold text-foreground">
                Chưa có hình ảnh sản phẩm
              </h2>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
                Thêm hình ảnh sản phẩm để bắt đầu thiết kế chiến dịch. Bổ sung thêm nhiều góc chụp, bao bì và kết cấu sẽ giúp bộ ảnh nhất quán hơn.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 gap-1.5 rounded-lg text-xs font-semibold"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Tải ảnh lên
                </Button>
                {!liveMode?.isBackendMode && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="restore-demo-references"
                    onClick={() => {
                      restoreDemoReferences();
                      toast.success('Đã khôi phục bộ ảnh mẫu Good Molecules.');
                    }}
                    className="h-9 gap-1.5 rounded-lg text-xs font-medium"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Dùng bộ ảnh mẫu Good Molecules
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div
              data-testid="reference-gallery-grid"
              className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4"
            >
              {references.map((ref) => {
                const isSelected = selectedReferenceId === ref.id;
                return (
                  <article
                    key={ref.id}
                    data-testid={`reference-card-${ref.id}`}
                    data-primary={ref.isPrimary ? 'true' : 'false'}
                    className={cn(
                      'group flex flex-col overflow-hidden rounded-xl border bg-card transition-colors',
                      isSelected
                        ? 'border-border-selected ring-1 ring-border-selected'
                        : 'border-border hover:border-border-strong',
                    )}
                  >
                    {/* Aspect-Preserved Product Photo Stage */}
                    <div className="relative aspect-square w-full overflow-hidden bg-white dark:bg-[#171717]">
                      <button
                        type="button"
                        onClick={() => selectReference(ref.id)}
                        aria-pressed={isSelected}
                        aria-label={`Chọn ảnh ${ref.name}`}
                        className="flex h-full w-full items-center justify-center p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer"
                      >
                        {ref.imageUrl ? <img
                          src={ref.imageUrl}
                          alt={ref.name}
                          className="max-h-full max-w-full rounded-md object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                        /> : <span className="text-xs text-muted-foreground">Đang tải ảnh…</span>}
                      </button>

                      {/* Main Photo Indicator */}
                      {ref.isPrimary && (
                        <span
                          data-testid="primary-reference-badge"
                          className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-white/15 bg-black/75 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs backdrop-blur-xs"
                        >
                          <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                          Ảnh chính
                        </span>
                      )}

                      {/* Compact Keyboard & Touch-Accessible Actions Menu */}
                      <div className="absolute right-2 top-2 flex items-center gap-1">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              data-testid={`reference-menu-${ref.id}`}
                              aria-label={`Thao tác cho ${ref.name}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-black/10 bg-black/65 text-white backdrop-blur-xs transition-colors hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                            >
                              <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48 rounded-xl p-1">
                            {!ref.isPrimary && (
                              <DropdownMenuItem
                                disabled={liveMode?.busy}
                                data-testid={`set-primary-${ref.id}`}
                                onClick={() => {
                                  if (liveMode) return liveMode.changeReference(ref.id, false);
                                  setPrimaryReference(ref.id);
                                  toast.success(`Đã đặt "${ref.name}" làm ảnh chính.`);
                                }}
                                className="cursor-pointer gap-2 rounded-lg text-xs"
                              >
                                <Star className="h-3.5 w-3.5" aria-hidden="true" />
                                Đặt làm ảnh chính
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              disabled={!ref.imageUrl}
                              data-testid={`preview-reference-${ref.id}`}
                              onClick={() => {
                                // Open after DropdownMenu completes its close & focus-return cycle
                                globalThis.setTimeout(() => setPreviewRef(ref), 0);
                              }}
                              className="cursor-pointer gap-2 rounded-lg text-xs"
                            >
                              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Xem ảnh đầy đủ
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              disabled={liveMode?.busy}
                              data-testid={`remove-reference-${ref.id}`}
                              onClick={() => {
                                if (liveMode) return liveMode.changeReference(ref.id, true);
                                removeReference(ref.id);
                                toast('Đã xóa ảnh sản phẩm.');
                              }}
                              className="cursor-pointer gap-2 rounded-lg text-xs text-destructive focus:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {liveMode ? 'Gỡ khỏi chiến dịch' : 'Xóa ảnh'}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>

                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute bottom-2 right-2 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xs"
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    {/* Unobtrusive Single-Line Photo Name */}
                    <div className="border-t border-border/60 px-2.5 py-2">
                      <p
                        className="truncate text-xs font-medium text-foreground-secondary"
                        title={ref.name}
                      >
                        {ref.name}
                      </p>
                    </div>
                  </article>
                );
              })}

              {/* Matching Gallery Upload Tile */}
              <button
                type="button"
                data-testid="gallery-dropzone-tile"
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-[210px] flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface-raised/60 p-4 text-center transition-colors hover:border-border-selected hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground-secondary">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="mt-2.5 text-xs font-semibold text-foreground">
                  Thêm hình ảnh
                </span>
                <span className="mt-0.5 text-[10px] text-muted-foreground">
                  JPG, PNG, WebP · ≤10 MB
                </span>
              </button>
            </div>
          )}

          {references.length > 0 && (
            <p
              data-testid="reference-count-badge"
              className="mt-2.5 text-xs font-medium tabular-nums text-muted-foreground"
            >
              Đã tải lên {references.length} ảnh
            </p>
          )}
        </section>

        {/* 4. Full-Width Horizontal Product Information Card */}
        <section
          aria-label="Thông tin sản phẩm"
          data-testid="product-information-card"
          className="rounded-2xl border border-border bg-card"
        >
          {/* Card Header with Analyze Product */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
            <div>
              <h2 className="font-heading text-sm font-bold text-foreground">
                Thông tin sản phẩm
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Thông tin đã xác nhận giúp định hướng hình ảnh và đảm bảo nội dung quảng cáo chính xác.
              </p>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="analyze-product-button"
              disabled={analyzingProduct || Boolean(liveMode && (liveMode.busy || !validation.canContinue))}
              onClick={() => liveMode ? liveMode.onAnalyze() : void analyzeProductMock()}
              className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
            >
              {analyzingProduct ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              {analyzingProduct ? 'Đang phân tích…' : 'Phân tích sản phẩm'}
            </Button>
          </div>

          <fieldset disabled={liveMode?.busy} className="min-w-0 space-y-5 p-5">
            {analysisNotice && (
              <div
                role="status"
                data-testid="product-analysis-notice"
                className="flex items-start justify-between gap-2 rounded-xl border border-border-strong bg-surface-raised px-3.5 py-2.5 text-xs text-foreground-secondary"
              >
                <span>{analysisNotice}</span>
                <button
                  type="button"
                  onClick={dismissAnalysisNotice}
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
                  onChange={(e) => updateProduct({ brand: e.target.value })}
                  placeholder="VD: Good Molecules"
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
                  onChange={(e) => updateProduct({ name: e.target.value })}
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
                  Danh mục <span className="text-primary">*</span>
                </label>
                <Input
                  id="design-product-category"
                  data-testid="design-product-category"
                  value={product.category}
                  onChange={(e) => updateProduct({ category: e.target.value })}
                  placeholder="VD: Serum"
                  className={cn(
                    'h-9 text-sm',
                    showValidationErrors && validation.errors.category && 'border-destructive',
                  )}
                />
                {showValidationErrors && validation.errors.category && (
                  <p role="alert" className="mt-1 text-[11px] text-destructive">
                    {validation.errors.category}
                  </p>
                )}
              </div>
            </div>

            {/* Row 2: Product Description / Approved Benefits (2-col desktop) */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div>
                <label
                  htmlFor="design-product-description"
                  className="mb-1.5 block text-xs font-semibold text-foreground-secondary"
                >
                  Mô tả sản phẩm
                </label>
                <Textarea
                  id="design-product-description"
                  data-testid="design-product-description"
                  value={product.description}
                  onChange={(e) => updateProduct({ description: e.target.value })}
                  rows={4}
                  className="min-h-[104px] resize-none text-xs leading-relaxed sm:text-sm"
                  placeholder="Mô tả ngắn gọn về công thức, cách dùng hàng ngày và thiết kế chai…"
                />
              </div>

              <div className="flex flex-col">
                <span className="mb-1.5 block text-xs font-semibold text-foreground-secondary">
                  Công dụng đã xác nhận
                </span>
                <div className="flex flex-1 flex-col justify-between rounded-xl border border-border bg-surface-raised/60 p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {product.benefits.map((benefit, index) => (
                      <span
                        key={`${benefit}-${index}`}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-foreground"
                      >
                        <span className="truncate">{benefit}</span>
                        <button
                          type="button"
                          onClick={() => { liveMode?.onEdit(); removeProductBenefit(index); }}
                          aria-label={`Xóa công dụng ${benefit}`}
                          className="shrink-0 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex gap-1.5">
                    <Input
                      value={benefitDraft}
                      onChange={(e) => setBenefitDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleBenefitSubmit();
                        }
                      }}
                      placeholder="Thêm công dụng nổi bật của sản phẩm…"
                      aria-label="Thêm công dụng sản phẩm"
                      className="h-8 text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleBenefitSubmit}
                      aria-label="Xác nhận thêm công dụng"
                      className="h-8 w-8 shrink-0 p-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            {liveMode?.review}
            {/* Additional Visual Attributes & Product Palette (Collapsible) */}
            {!liveMode && <Collapsible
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
                {/* Visual Attributes */}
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
                          onClick={() => removeVisualAttribute(index)}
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

                {/* Product Color Palette */}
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
            </Collapsible>}
          </fieldset>
        </section>
      </div>

      {/* 5. Sticky Bottom Action Bar (Single Primary CTA for Step 01) */}
      <div
        data-testid="step-product-action-bar"
        className="sticky bottom-0 z-20 mt-auto border-t border-border/80 bg-card/95 backdrop-blur-md"
      >
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {validation.canContinue ? (
              <>
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-foreground">
                  {liveMode ? liveMode.needsReview ? 'Cần kiểm tra thông tin' : 'Đã nhập thông tin bắt buộc' : 'Sản phẩm đã sẵn sàng'}
                </span>
                <span className="hidden sm:inline text-muted-foreground">
                  · {references.length} ảnh · {product.brand} {product.name}
                </span>
              </>
            ) : (
              <>
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-warning"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-foreground-secondary">
                  {validation.errors.references ??
                    validation.errors.brand ??
                    validation.errors.name ??
                    validation.errors.category}
                </span>
              </>
            )}
          </div>

          <Button
            type="button"
            size="sm"
            data-testid="design-primary-action"
            disabled={Boolean(liveMode?.busy || liveMode?.reviewIncomplete)}
            onClick={onContinueToDirection}
            className="h-9 rounded-lg bg-primary px-5 text-xs font-bold text-primary-foreground shadow-theme-action hover:bg-primary-hover active:bg-primary-active"
          >
            <span>{liveMode?.busy ? 'Đang xử lý…' : liveMode?.actionLabel ?? 'Tiếp tục chọn phong cách'}</span>
            <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Full-Size Photo Lightbox Dialog */}
      <Dialog
        open={previewRef !== null}
        onOpenChange={(open) => !open && setPreviewRef(null)}
      >
        {previewRef && (
          <DialogContent className="max-w-2xl border-border bg-card p-4 sm:p-5">
            <DialogHeader className="text-left">
              <DialogTitle className="text-base font-bold text-foreground">
                {previewRef.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {previewRef.isPrimary ? 'Ảnh chính của sản phẩm' : 'Hình ảnh sản phẩm'}
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[68vh] items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-3 dark:bg-[#171717]">
              <img
                src={previewRef.imageUrl}
                alt={previewRef.name}
                className="max-h-[62vh] w-auto max-w-full rounded-lg object-contain"
              />
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
