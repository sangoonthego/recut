import { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Layers,
  Loader2,
  Lock,
  Palette,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import type {
  DesignProductIntelligenceDto,
  ProductProfileDto,
} from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import type { DesignProductProfile, ProductReference } from '../model/types';
import type { ConfirmedProfileMeta } from '../services/live/profile-sync';
import type { LiveArtifactViewState } from '../services/live/response-mapper';
import type { DesignAnalysisDto } from './review/product-review-model';
import {
  buildProductProfileViewModel,
  type AttributeProvenance,
  type ProfileDisplayAttribute,
  type ProfileViewerMode,
} from './product-profile-view-model';

export interface ProductProfileDrawerProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly product: DesignProductProfile;
  readonly references: readonly ProductReference[];
  readonly mediaStates?: Readonly<Record<string, LiveArtifactViewState>>;
  readonly intelligence: DesignProductIntelligenceDto | null;
  readonly analysis: DesignAnalysisDto | null;
  readonly approvedProfile: ProductProfileDto | null;
  readonly confirmedProfileMeta: ConfirmedProfileMeta | null;
  readonly viewerMode?: ProfileViewerMode;
  readonly confirmedAnalysisUnavailable?: boolean;
  readonly isLoading?: boolean;
  readonly isError?: boolean;
  readonly onRetry?: () => void;
  readonly isBackendMode?: boolean;
}

function ProvenanceBadge({ provenance }: { readonly provenance: AttributeProvenance }) {
  if (provenance === 'confirmed') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
        <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
        Đã xác nhận
      </span>
    );
  }
  if (provenance === 'observed') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-foreground-secondary">
        <Eye className="h-2.5 w-2.5" aria-hidden="true" />
        AI quan sát
      </span>
    );
  }
  if (provenance === 'inferred') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-surface-raised/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
        Suy luận
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
      Chưa xác định
    </span>
  );
}

function DrawerSection({
  testId,
  icon,
  title,
  count,
  children,
}: {
  readonly testId: string;
  readonly icon: React.ReactNode;
  readonly title: string;
  readonly count?: number;
  readonly children: React.ReactNode;
}) {
  return (
    <section
      data-testid={testId}
      className="rounded-xl border border-border bg-card p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-surface-raised text-foreground-secondary">
            {icon}
          </span>
          <h3 className="font-heading text-xs font-bold uppercase tracking-[0.06em] text-foreground">
            {title}
          </h3>
        </div>
        {typeof count === 'number' && count > 0 && (
          <span className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums text-muted-foreground">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function AttributeList({ items }: { readonly items: readonly ProfileDisplayAttribute[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.key}
          className="rounded-lg border border-border/70 bg-surface-raised/55 px-3 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="break-words text-xs font-semibold text-foreground">{item.label}</span>
              {item.groupLabel && (
                <span className="text-[10.5px] text-muted-foreground">· {item.groupLabel}</span>
              )}
            </div>
            <ProvenanceBadge provenance={item.provenance} />
          </div>
          <p className="mt-1 break-words text-xs leading-relaxed text-foreground-secondary">
            {item.value}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function ProductProfileDrawer({
  open,
  onOpenChange,
  product,
  references,
  mediaStates,
  intelligence,
  analysis,
  approvedProfile,
  confirmedProfileMeta,
  viewerMode,
  confirmedAnalysisUnavailable = false,
  isLoading = false,
  isError = false,
  onRetry,
  isBackendMode = false,
}: ProductProfileDrawerProps) {
  const viewModel = useMemo(
    () =>
      buildProductProfileViewModel({
        product,
        intelligence,
        analysis,
        approvedProfile,
        confirmedProfileMeta,
        viewerMode,
        confirmedAnalysisUnavailable,
      }),
    [
      product,
      intelligence,
      analysis,
      approvedProfile,
      confirmedProfileMeta,
      viewerMode,
      confirmedAnalysisUnavailable,
    ],
  );

  const orderedReferences = useMemo(() => {
    return [...references].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  }, [references]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="product-profile-drawer"
        data-viewer-mode={viewModel.viewerMode}
        className="flex h-full w-full flex-col gap-0 border-l border-border bg-background p-0 sm:max-w-xl md:max-w-2xl"
      >
        {/* Sticky Drawer Header */}
        <SheetHeader className="shrink-0 space-y-1.5 border-b border-border bg-card/85 px-5 py-4 pr-12 text-left backdrop-blur">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="font-heading text-base font-bold text-foreground">
              Hồ sơ phân tích sản phẩm
            </SheetTitle>
            {viewModel.viewerMode === 'draft' ? (
              <span
                data-testid="drawer-profile-draft-badge"
                className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[11px] font-semibold text-warning"
              >
                <Clock className="h-3 w-3" aria-hidden="true" />
                Bản phân tích nháp
              </span>
            ) : viewModel.isConfirmed ? (
              <span
                data-testid="drawer-profile-confirmed-badge"
                className="inline-flex items-center gap-1 rounded-full border border-success/35 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success"
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Đã xác nhận
              </span>
            ) : null}
            {viewModel.profileVersion !== null && (
              <span
                data-testid="drawer-profile-version-badge"
                className="rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground"
              >
                Phiên bản v{viewModel.profileVersion}
              </span>
            )}
          </div>
          <SheetDescription className="text-xs leading-relaxed text-muted-foreground">
            {viewModel.viewerMode === 'draft'
              ? 'Chế độ chỉ đọc — đang xem kết quả AI phân tích mới chưa được xác nhận. Hồ sơ đã xác nhận trước đó không bị ghi đè.'
              : 'Chế độ chỉ đọc — kết quả AI nhận diện gắn với phiên bản hồ sơ đã xác nhận của chiến dịch này.'}
          </SheetDescription>
        </SheetHeader>

        {/* Scrollable Content */}
        <div
          data-testid="product-profile-drawer-body"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {isLoading ? (
            <div
              role="status"
              data-testid="product-profile-drawer-loading"
              className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card px-6 py-14 text-center"
            >
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Đang tải hồ sơ phân tích sản phẩm…
                </p>
                <p className="text-xs text-muted-foreground">
                  Đang lấy dữ liệu phân tích đã lưu của chiến dịch hiện tại.
                </p>
              </div>
            </div>
          ) : isError ? (
            <div
              role="alert"
              data-testid="product-profile-drawer-error"
              className="flex flex-col items-center justify-center gap-3 rounded-xl border border-destructive/35 bg-destructive/5 px-6 py-12 text-center"
            >
              <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Không thể tải chi tiết phân tích sản phẩm
                </p>
                <p className="text-xs text-muted-foreground">
                  Dữ liệu chiến dịch hiện tại không bị ảnh hưởng. Bạn có thể thử tải lại.
                </p>
              </div>
              {onRetry && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="product-profile-drawer-retry"
                  onClick={onRetry}
                  className="mt-1 h-8 gap-1.5 text-xs"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Tải lại hồ sơ
                </Button>
              )}
            </div>
          ) : !viewModel.hasAnalysisData ? (
            <div
              data-testid="product-profile-drawer-empty"
              className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border-strong bg-card/60 px-6 py-12 text-center"
            >
              <ScanLine className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Chưa có kết quả phân tích sản phẩm
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                  Hãy tải ảnh sản phẩm và chạy Phân tích sản phẩm ở Bước 1 để xem đầy đủ đặc điểm hình ảnh, chất liệu, nhãn và quy tắc bảo toàn.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* 1. Tổng quan sản phẩm */}
              <DrawerSection
                testId="drawer-section-overview"
                icon={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
                title="Tổng quan sản phẩm"
              >
                {/* Reference Images Strip */}
                {orderedReferences.length > 0 && (
                  <div className="mb-3.5">
                    <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                      Ảnh tham chiếu ({orderedReferences.length} ảnh)
                    </p>
                    <div
                      data-testid="drawer-reference-gallery"
                      className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                    >
                      {orderedReferences.map((ref) => {
                        const resolvedUrl =
                          mediaStates?.[ref.id]?.objectUrl || ref.imageUrl || '';
                        return (
                          <div
                            key={ref.id}
                            data-testid={`drawer-ref-${ref.id}`}
                            className="relative aspect-square overflow-hidden rounded-lg border border-border bg-white p-1 dark:bg-[#171717]"
                          >
                            {resolvedUrl ? (
                              <img
                                src={resolvedUrl}
                                alt={ref.fileName || 'Ảnh tham chiếu sản phẩm'}
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                <ImageIcon className="h-5 w-5" aria-hidden="true" />
                              </div>
                            )}
                            {ref.isPrimary && (
                              <span className="absolute left-1.5 top-1.5 rounded-full border border-foreground/20 bg-card/90 px-1.5 py-0.5 text-[9.5px] font-semibold text-foreground backdrop-blur-sm">
                                Ảnh chính
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Product Core Identity Grid */}
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-lg border border-border/70 bg-surface-raised/55 px-3 py-2">
                    <dt className="text-[10.5px] font-medium text-muted-foreground">Thương hiệu</dt>
                    <dd
                      data-testid="drawer-product-brand"
                      className="mt-0.5 break-words text-xs font-semibold text-foreground"
                    >
                      {viewModel.brand || 'Chưa cập nhật'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-surface-raised/55 px-3 py-2">
                    <dt className="text-[10.5px] font-medium text-muted-foreground">Tên sản phẩm</dt>
                    <dd
                      data-testid="drawer-product-name"
                      className="mt-0.5 break-words text-xs font-semibold text-foreground"
                    >
                      {viewModel.name || 'Chưa cập nhật'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-border/70 bg-surface-raised/55 px-3 py-2">
                    <dt className="text-[10.5px] font-medium text-muted-foreground">Danh mục</dt>
                    <dd
                      data-testid="drawer-product-category"
                      className="mt-0.5 break-words text-xs font-semibold text-foreground"
                    >
                      {viewModel.categoryDisplay}
                    </dd>
                  </div>
                </dl>

                {viewModel.summary && (
                  <div className="mt-2.5 rounded-lg border border-border/70 bg-surface-raised/45 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-medium text-muted-foreground">
                        Mô tả sản phẩm
                      </span>
                      <ProvenanceBadge provenance={viewModel.isConfirmed ? 'confirmed' : 'observed'} />
                    </div>
                    <p className="mt-1 break-words text-xs leading-relaxed text-foreground-secondary">
                      {viewModel.summary}
                    </p>
                  </div>
                )}

                {viewModel.benefits.length > 0 && (
                  <div className="mt-2.5">
                    <p className="mb-1.5 text-[10.5px] font-medium text-muted-foreground">
                      Công dụng nổi bật
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {viewModel.benefits.map((benefit) => (
                        <span
                          key={benefit}
                          className="rounded-full border border-border bg-surface-raised px-2.5 py-0.5 text-[11px] text-foreground-secondary"
                        >
                          {benefit}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Identity Consistency Banner from CELR V2.1 */}
                {viewModel.identityConsistency && (
                  <div
                    data-testid="drawer-identity-consistency"
                    className={cn(
                      'mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs',
                      viewModel.identityConsistency.status === 'CONFLICT'
                        ? 'border-warning/45 bg-warning/10 text-warning'
                        : viewModel.identityConsistency.status === 'MATCH'
                          ? 'border-success/35 bg-success/10 text-foreground'
                          : 'border-border bg-surface-raised/60 text-foreground-secondary',
                    )}
                  >
                    {viewModel.identityConsistency.status === 'CONFLICT' ? (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : viewModel.identityConsistency.status === 'MATCH' ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                    ) : (
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <p className="break-words font-medium leading-snug">
                        {viewModel.identityConsistency.note}
                      </p>
                      {viewModel.identityConsistency.mismatchDetails && (
                        <p className="break-words text-[11px] opacity-90">
                          {viewModel.identityConsistency.mismatchDetails}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {viewModel.confirmedAtLabel && (
                  <p className="mt-2.5 text-[11px] text-muted-foreground">
                    Xác nhận lần cuối: {viewModel.confirmedAtLabel}
                  </p>
                )}
              </DrawerSection>

              {/* Explicit Unavailable Notice when confirmed profile has no linked persisted analysis */}
              {viewModel.confirmedAnalysisUnavailable && (
                <div
                  role="status"
                  data-testid="drawer-confirmed-analysis-unavailable"
                  className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold">
                      Không tìm thấy dữ liệu phân tích hình ảnh gắn với phiên bản hồ sơ này
                    </p>
                    <p className="leading-relaxed opacity-90">
                      Hệ thống không tự ý thay thế bằng bản phân tích khác để tránh sai lệch dữ liệu giữa các phiên bản.
                    </p>
                  </div>
                </div>
              )}

              {/* 2. Nhận diện sản phẩm */}
              {viewModel.identityAttributes.length > 0 && (
                <DrawerSection
                  testId="drawer-section-identity"
                  icon={<ScanLine className="h-3.5 w-3.5" aria-hidden="true" />}
                  title="Nhận diện sản phẩm"
                  count={viewModel.identityAttributes.length}
                >
                  <AttributeList items={viewModel.identityAttributes} />
                </DrawerSection>
              )}

              {/* 3. Chất liệu và màu sắc */}
              {(viewModel.materialColorAttributes.length > 0 || viewModel.colorSwatches.length > 0) && (
                <DrawerSection
                  testId="drawer-section-materials-colors"
                  icon={<Palette className="h-3.5 w-3.5" aria-hidden="true" />}
                  title="Chất liệu và màu sắc"
                  count={viewModel.materialColorAttributes.length + viewModel.colorSwatches.length}
                >
                  {viewModel.colorSwatches.length > 0 && (
                    <div className="mb-3">
                      <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                        Bảng màu nhận diện
                      </p>
                      <ul
                        data-testid="drawer-color-swatches"
                        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
                      >
                        {viewModel.colorSwatches.map((swatch) => (
                          <li
                            key={swatch.hex}
                            className="flex items-center gap-2 rounded-lg border border-border/70 bg-surface-raised/60 px-2.5 py-1.5"
                          >
                            <span
                              aria-hidden="true"
                              className="h-5 w-5 shrink-0 rounded-md border border-border-strong/60"
                              style={{ backgroundColor: swatch.hex }}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-[11px] font-medium text-foreground">
                                {swatch.label}
                              </p>
                              <p className="font-mono text-[10px] text-muted-foreground">
                                {swatch.hex}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {viewModel.materialColorAttributes.length > 0 && (
                    <AttributeList items={viewModel.materialColorAttributes} />
                  )}
                </DrawerSection>
              )}

              {/* 4. Nhãn và bao bì */}
              {viewModel.labelPackagingAttributes.length > 0 && (
                <DrawerSection
                  testId="drawer-section-label-packaging"
                  icon={<Tag className="h-3.5 w-3.5" aria-hidden="true" />}
                  title="Nhãn và bao bì"
                  count={viewModel.labelPackagingAttributes.length}
                >
                  <AttributeList items={viewModel.labelPackagingAttributes} />
                </DrawerSection>
              )}

              {/* 5. Đặc trưng cần bảo toàn */}
              {(viewModel.lockedConstraints.length > 0 || viewModel.flexibleConstraints.length > 0) && (
                <DrawerSection
                  testId="drawer-section-preservation"
                  icon={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                  title="Đặc trưng cần bảo toàn"
                  count={viewModel.lockedConstraints.length + viewModel.flexibleConstraints.length}
                >
                  <div className="space-y-3">
                    {viewModel.lockedConstraints.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-foreground-secondary">
                          Bắt buộc giữ nguyên khi tạo ảnh
                        </p>
                        <ul className="space-y-2">
                          {viewModel.lockedConstraints.map((constraint) => (
                            <li
                              key={constraint.key}
                              className="rounded-lg border border-border/80 bg-surface-raised/65 px-3 py-2.5"
                            >
                              <p className="break-words text-xs font-semibold text-foreground">
                                {constraint.attribute}
                              </p>
                              <p className="mt-1 break-words text-xs leading-relaxed text-foreground-secondary">
                                {constraint.requirement}
                              </p>
                              {constraint.avoid && (
                                <p className="mt-1 break-words text-[11px] text-muted-foreground">
                                  <span className="font-medium text-foreground-secondary">Tránh:</span>{' '}
                                  {constraint.avoid}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {viewModel.flexibleConstraints.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold text-foreground-secondary">
                          Có thể điều chỉnh linh hoạt theo bối cảnh
                        </p>
                        <ul className="space-y-2">
                          {viewModel.flexibleConstraints.map((constraint) => (
                            <li
                              key={constraint.key}
                              className="rounded-lg border border-border/60 bg-surface-raised/40 px-3 py-2"
                            >
                              <p className="break-words text-xs font-semibold text-foreground">
                                {constraint.attribute}
                              </p>
                              <p className="mt-0.5 break-words text-xs leading-relaxed text-foreground-secondary">
                                {constraint.guidance}
                              </p>
                              {constraint.condition && (
                                <p className="mt-0.5 break-words text-[11px] text-muted-foreground">
                                  Điều kiện: {constraint.condition}
                                </p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </DrawerSection>
              )}

              {/* 6. Thông tin chưa xác định */}
              {viewModel.unknownItems.length > 0 && (
                <DrawerSection
                  testId="drawer-section-unknowns"
                  icon={<HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                  title="Thông tin chưa xác định"
                  count={viewModel.unknownItems.length}
                >
                  <p className="mb-2.5 text-xs leading-relaxed text-muted-foreground">
                    Các chi tiết dưới đây chưa quan sát rõ từ ảnh tham chiếu hiện tại và sẽ không bị suy diễn tùy tiện khi tạo ảnh.
                  </p>
                  <ul className="flex flex-wrap gap-1.5">
                    {viewModel.unknownItems.map((item) => (
                      <li
                        key={item}
                        className="rounded-lg border border-border bg-surface-raised/70 px-2.5 py-1 text-xs text-foreground-secondary"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                </DrawerSection>
              )}

              {!isBackendMode && (
                <p className="text-center text-[11px] text-muted-foreground">
                  Đang hiển thị hồ sơ sản phẩm từ dữ liệu mô phỏng cục bộ.
                </p>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
