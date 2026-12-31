import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Maximize2,
  MoreHorizontal,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type {
  DesignProfileFieldChangesDto,
  DesignProfileRevisionResultDto,
} from '@/api/design-generation';
import type { PendingUploadPreview } from '../hooks/use-design-draft';
import { validateProductStep } from '../model/planner';
import type { ProductReference, ProductStepValidation } from '../model/types';
import type { ConfirmedProfileMeta } from '../services/live/profile-sync';
import { useStudio as useDesignGenerationStore } from '../store/studio-context';
import { type AddFilesOutcome } from '../store/useDesignGenerationStore';
import { ProductInformationCard } from './product/ProductInformationCard';
import { VisualIntelligenceScanner } from './scanner/VisualIntelligenceScanner';
import type { ScannerJobView } from './scanner/scanner-model';

const EMPTY_PENDING_UPLOADS: readonly PendingUploadPreview[] = [];

const DEMO_SCANNER_JOB: ScannerJobView = {
  id: 'demo-analysis',
  state: 'RUNNING',
  simulated: true,
  updatedAt: '',
};

export interface ProductReferenceStepLiveMode {
  readonly isBackendMode: boolean;
  readonly busy: boolean;
  readonly scanner?: ReactNode;
  readonly review: ReactNode;
  readonly needsReview: boolean;
  readonly reviewIncomplete: boolean;
  readonly confirmed?: boolean;
  readonly confirmedProfileMeta?: ConfirmedProfileMeta | null;
  readonly hasError?: boolean;
  readonly editedSinceConfirm?: boolean;
  readonly revisionSuccessMessage?: string | null;
  readonly reanalysisRequirement?: {
    readonly reason: string;
    readonly pendingChanges: DesignProfileFieldChangesDto;
  } | null;
  readonly actionLabel: string;
  readonly onAnalyze: () => void;
  readonly analyzeLabel?: string;
  readonly onReviseProfile?: (
    changes: DesignProfileFieldChangesDto,
  ) => Promise<DesignProfileRevisionResultDto | undefined>;
  readonly onApplyChangesAndReanalyze?: (changes: DesignProfileFieldChangesDto) => Promise<void> | void;
  readonly onDismissReanalysisRequirement?: () => void;
  readonly onDismissRevisionSuccess?: () => void;
  readonly onEdit: () => void;
  readonly changeReference: (id: string, remove: boolean) => void;
  readonly onUploadFiles: (files: File[]) => Promise<AddFilesOutcome>;
  readonly uploadingCount?: number;
  readonly mutatingReferences?: boolean;
  readonly savingProduct?: boolean;
  readonly productSaveError?: string | null;
  readonly onRetryProductSave?: () => void;
  readonly uploadErrors?: readonly string[];
  readonly pendingUploads?: readonly PendingUploadPreview[];
  readonly onRemovePendingUpload?: (id: string) => void;
  readonly onRetryPendingUpload?: (id: string) => void;
  readonly queuedUploads?: boolean;
}

export interface ProductReferenceStepProps {
  showValidationErrors: boolean;
  onContinueToDirection: () => void;
  onViewProductProfile?: () => void;
  hasAnalyzedProfile?: boolean;
  liveMode?: ProductReferenceStepLiveMode;
}

export function ProductReferenceStep({
  showValidationErrors,
  onContinueToDirection,
  onViewProductProfile,
  hasAnalyzedProfile = false,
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

  const pendingUploads = liveMode?.pendingUploads ?? EMPTY_PENDING_UPLOADS;
  const activePendingUploads = useMemo(
    () => pendingUploads.filter((item) => item.status !== 'failed'),
    [pendingUploads],
  );
  const failedUploads = useMemo(
    () => pendingUploads.filter((item) => item.status === 'failed'),
    [pendingUploads],
  );
  const hasFailedUploads = Boolean(liveMode?.isBackendMode && failedUploads.length > 0);
  const isUploading = Boolean(
    liveMode?.isBackendMode
    && ((liveMode.uploadingCount ?? 0) > 0 || activePendingUploads.some((item) => item.status === 'uploading')),
  );
  const totalSelectedCount = references.length + pendingUploads.length;

  const validation = useMemo<ProductStepValidation>(() => {
    const base = validateProductStep(product, references);
    if (references.length === 0 && activePendingUploads.length > 0) {
      const restErrors: ProductStepValidation['errors'] = { ...base.errors };
      delete restErrors.references;
      return {
        canContinue: Object.keys(restErrors).length === 0,
        errors: restErrors,
      };
    }
    return base;
  }, [product, references, activePendingUploads.length]);

  const handleIncomingFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if ((liveMode?.busy && !liveMode.queuedUploads) || files.length === 0) return;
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
    const selected = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (selected.length > 0) {
      void handleIncomingFiles(selected);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files?.length) {
      handleIncomingFiles(event.dataTransfer.files);
    }
  };

  const handleAddBenefit = (benefit: string) => {
    liveMode?.onEdit();
    addProductBenefit(benefit);
  };

  const handleRemoveBenefit = (index: number) => {
    liveMode?.onEdit();
    removeProductBenefit(index);
  };

  const handleUpdateBenefit = (index: number, value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    const next = product.benefits.map((item, idx) => (idx === index ? trimmed : item));
    updateProduct({ benefits: next });
  };

  const isAnalyzing = analyzingProduct || Boolean(liveMode?.scanner);
  const activeScanner: ReactNode = liveMode?.scanner ?? (!liveMode && analyzingProduct && references.length > 0 ? (
    <VisualIntelligenceScanner
      references={references}
      job={DEMO_SCANNER_JOB}
    />
  ) : null);

  return (
    <div
      data-testid="step-product-studio"
      onDragOver={(event) => {
        event.preventDefault();
        if (!isAnalyzing && !isDragging) setIsDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsDragging(false);
        }
      }}
      onDrop={(event) => {
        if (isAnalyzing) {
          event.preventDefault();
          setIsDragging(false);
          return;
        }
        handleDrop(event);
      }}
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
        disabled={Boolean(liveMode?.busy || isAnalyzing)}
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
              disabled={liveMode?.busy || isAnalyzing}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 rounded-lg text-xs font-semibold"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm ảnh
            </Button>
          </div>
        </div>

        {/* 2. Lightweight Multi-Perspective Upload Guidance (above gallery; hidden while scanner is active) */}
        {!activeScanner && (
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
        )}

        {/* Uploading Status (backend mode) */}
        {liveMode && (liveMode.uploadingCount ?? 0) > 0 && (
          <div role="status" className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-secondary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Đang tải lên {liveMode.uploadingCount} ảnh sản phẩm…
          </div>
        )}

        {/* Upload / Validation Feedback */}
        {((liveMode ? (liveMode.uploadErrors ?? []) : uploadErrors).length > 0) && (
          <div
            role="alert"
            data-testid="reference-upload-errors"
            className="flex items-start justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                {(liveMode ? (liveMode.uploadErrors ?? []) : uploadErrors).map((err, idx) => (
                  <p key={idx}>{err}</p>
                ))}
              </div>
            </div>
            {!liveMode && (
              <button
                type="button"
                onClick={() => setUploadErrors([])}
                aria-label="Đóng thông báo lỗi tải ảnh"
                className="rounded-md p-1 hover:bg-destructive/15 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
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

        {/* 3. Full-Width Product Reference Gallery (replaced in-place by Visual Intelligence Scanner while analyzing) */}
        <section aria-label="Hình ảnh sản phẩm">
          {activeScanner ? (
            activeScanner
          ) : totalSelectedCount === 0 ? (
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

              {/* Client-side selected files awaiting server upload (honestly badged, never claimed persisted) */}
              {pendingUploads.map((item) => (
                <article
                  key={item.id}
                  data-testid={`pending-upload-card-${item.name}`}
                  className="group flex flex-col overflow-hidden rounded-xl border border-dashed border-primary/45 bg-card"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-white dark:bg-[#171717]">
                    <div className="flex h-full w-full items-center justify-center p-2">
                      <img
                        src={item.previewUrl}
                        alt={item.name}
                        className="max-h-full max-w-full rounded-md object-contain"
                      />
                    </div>
                    <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-primary/35 bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                      {item.status === 'uploading' ? 'Đang tải ảnh…' : item.status === 'failed' ? 'Tải ảnh thất bại' : 'Chờ tải lên'}
                    </span>
                    {liveMode?.onRemovePendingUpload && (
                      <button
                        type="button"
                        onClick={() => liveMode.onRemovePendingUpload?.(item.id)}
                        aria-label={`Gỡ ảnh chờ tải lên ${item.name}`}
                        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md border border-white/15 bg-black/70 text-white hover:bg-black/90 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2 text-[11px]">
                    <span className="truncate font-medium text-foreground">{item.name}</span>
                    {item.status === 'failed' && liveMode?.onRetryPendingUpload
                      ? <Button type="button" size="sm" variant="ghost" onClick={() => liveMode.onRetryPendingUpload?.(item.id)}
                          aria-label={'Thử tải lại ' + item.name}>Thử lại</Button>
                      : <span className="shrink-0 text-[10px] text-muted-foreground">Chưa lưu</span>}
                  </div>
                </article>
              ))}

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

          {!activeScanner && totalSelectedCount > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <p
                data-testid="reference-count-badge"
                className="text-xs font-medium tabular-nums text-muted-foreground"
              >
                {(() => {
                  const parts: string[] = [];
                  if (references.length > 0) {
                    parts.push(`Đã tải lên ${references.length} ảnh`);
                  }
                  if (activePendingUploads.length > 0) {
                    parts.push(
                      references.length === 0 && failedUploads.length === 0
                        ? `Đã chọn ${activePendingUploads.length} ảnh · Chưa lưu`
                        : `${activePendingUploads.length} ảnh chờ tải lên`,
                    );
                  }
                  if (failedUploads.length > 0) {
                    parts.push(`${failedUploads.length} ảnh tải thất bại`);
                  }
                  return parts.join(' · ');
                })()}
              </p>
            </div>
          )}
        </section>

        {/* 4. AI-Assisted Product Information & Synchronized Profile Card */}
        <ProductInformationCard
          product={product}
          validation={validation}
          showValidationErrors={showValidationErrors}
          isBackendMode={Boolean(liveMode?.isBackendMode)}
          isAnalyzing={isAnalyzing}
          busy={Boolean(liveMode?.busy)}
          needsReview={Boolean(liveMode?.needsReview)}
          confirmed={Boolean(liveMode?.confirmed)}
          confirmedProfileMeta={liveMode?.confirmedProfileMeta ?? null}
          hasError={Boolean(liveMode?.hasError)}
          editedSinceConfirm={Boolean(liveMode?.editedSinceConfirm)}
          revisionSuccessMessage={liveMode?.revisionSuccessMessage ?? null}
          reanalysisRequirement={liveMode?.reanalysisRequirement ?? null}
          analysisNotice={analysisNotice}
          reviewSlot={liveMode?.review ?? null}
          onAnalyze={() => (liveMode ? liveMode.onAnalyze() : void analyzeProductMock())}
          analyzeLabel={liveMode?.analyzeLabel}
          onReviseProfile={liveMode?.onReviseProfile}
          onApplyChangesAndReanalyze={liveMode?.onApplyChangesAndReanalyze}
          onDismissReanalysisRequirement={liveMode?.onDismissReanalysisRequirement}
          onDismissRevisionSuccess={liveMode?.onDismissRevisionSuccess}
          onDismissAnalysisNotice={dismissAnalysisNotice}
          onUpdateProduct={updateProduct}
          onAddBenefit={handleAddBenefit}
          onRemoveBenefit={handleRemoveBenefit}
          onUpdateBenefit={handleUpdateBenefit}
          onAddVisualAttribute={addVisualAttribute}
          onRemoveVisualAttribute={removeVisualAttribute}
          onViewProductProfile={onViewProductProfile}
          hasAnalyzedProfile={hasAnalyzedProfile}
          savingProduct={Boolean(liveMode?.savingProduct)}
          productSaveError={liveMode?.productSaveError ?? null}
          onRetryProductSave={liveMode?.onRetryProductSave}
        />
      </div>

      {/* 5. Sticky Bottom Action Bar (Single Primary CTA for Step 01) */}
      <div
        data-testid="step-product-action-bar"
        className="sticky bottom-0 z-20 mt-auto border-t border-border/80 bg-card/95 backdrop-blur-md"
      >
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {hasFailedUploads ? (
              <>
                <AlertCircle
                  className="h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <span
                  data-testid="step-product-failed-uploads-warning"
                  className="truncate font-medium text-destructive"
                >
                  Có {failedUploads.length} ảnh tải thất bại — hãy thử tải lại hoặc gỡ ảnh lỗi trước khi phân tích
                </span>
                {references.length > 0 && (
                  <span
                    data-testid="step-product-footer-reference-count"
                    className="hidden sm:inline text-muted-foreground"
                  >
                    · {references.length} ảnh hợp lệ
                  </span>
                )}
              </>
            ) : isUploading ? (
              <>
                <Loader2
                  className="h-4 w-4 shrink-0 animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-foreground-secondary">
                  Đang tải ảnh sản phẩm…
                </span>
                {references.length > 0 && (
                  <span
                    data-testid="step-product-footer-reference-count"
                    className="hidden sm:inline text-muted-foreground"
                  >
                    · {references.length} ảnh đã tải lên
                  </span>
                )}
              </>
            ) : validation.canContinue ? (
              <>
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span className="truncate font-medium text-foreground">
                  {liveMode
                    ? liveMode.confirmed
                      ? 'Thông tin sản phẩm đã được xác nhận'
                      : liveMode.needsReview
                        ? 'Cần kiểm tra thông tin'
                        : 'Đã nhập thông tin bắt buộc'
                    : 'Sản phẩm đã sẵn sàng'}
                </span>
                <span
                  data-testid="step-product-footer-reference-count"
                  className="hidden sm:inline text-muted-foreground"
                >
                  · {references.length > 0 ? `${references.length} ảnh` : `${activePendingUploads.length} ảnh chờ tải lên`} · {product.brand} {product.name}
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
            disabled={Boolean(
              liveMode?.busy
              || liveMode?.reviewIncomplete
              || isUploading
              || hasFailedUploads,
            )}
            onClick={onContinueToDirection}
            className="h-9 rounded-lg bg-primary px-5 text-xs font-bold text-primary-foreground shadow-theme-action hover:bg-primary-hover active:bg-primary-active"
          >
            <span>
              {isUploading
                ? 'Đang tải ảnh…'
                : liveMode?.busy
                  ? 'Đang xử lý…'
                  : liveMode?.actionLabel ?? 'Tiếp tục chọn phong cách'}
            </span>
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
