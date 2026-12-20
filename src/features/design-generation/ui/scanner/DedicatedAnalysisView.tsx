import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Pencil, RotateCcw } from 'lucide-react';
import type { DesignJobDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import type { ProductReference } from '../../model/types';
import { VisualIntelligenceScanner } from './VisualIntelligenceScanner';

export interface DedicatedAnalysisViewProps {
  readonly mode: 'active' | 'failed';
  readonly productName: string;
  readonly productBrand: string;
  readonly references: readonly ProductReference[];
  readonly job?: DesignJobDto | null;
  readonly isPollingError?: boolean;
  readonly busy?: boolean;
  readonly errorMessage?: string | null;
  readonly showWorkspaceLink?: boolean;
  readonly onCancel?: () => void;
  readonly onRetry?: () => void;
  readonly onEditInput?: () => void;
}

function resolveFriendlyFailureCopy(job?: DesignJobDto | null, fallback?: string | null): string {
  const code = job?.error?.code;
  if (code === 'DESIGN_WORKER_OUTCOME_UNKNOWN') {
    return 'Chưa xác định được kết quả xử lý. Thông tin sản phẩm và ảnh tham chiếu của bạn vẫn an toàn — hãy liên hệ người vận hành kiểm tra trước khi thử lại.';
  }
  if (job?.state === 'FAILED_FINAL') {
    return 'Thông tin sản phẩm và ảnh tham chiếu của bạn vẫn được lưu. Tác vụ phân tích đã kết thúc. Hãy kiểm tra thông tin và ảnh trước khi phân tích lại.';
  }
  if (code === 'RATE_LIMITED' || code === 'DESIGN_BUDGET_EXHAUSTED' || code === 'SERVICE_UNAVAILABLE') {
    return 'Dịch vụ phân tích đang tạm thời bận hoặc chạm giới hạn tốc độ. Thông tin sản phẩm và ảnh tham chiếu của bạn vẫn được lưu — hãy thử lại sau ít phút.';
  }
  if (code === 'DESIGN_CAPABILITY_INVALID_OUTPUT' || code === 'VALIDATION_ERROR' || code === 'DESIGN_REFERENCE_REQUIRED') {
    return 'Thông tin sản phẩm và ảnh tham chiếu của bạn vẫn được lưu. Một số ảnh tham chiếu hoặc phản hồi phân tích chưa hợp lệ — bạn có thể thử lại hoặc kiểm tra lại ảnh rõ nét hơn.';
  }
  if (fallback && !/HTTP\s*\d{3}|stack|Error:|AI_|DESIGN_/i.test(fallback)) {
    return fallback;
  }
  return 'Thông tin sản phẩm và ảnh tham chiếu của bạn vẫn được lưu. Bạn có thể thử phân tích lại hoặc quay lại chỉnh sửa thông tin.';
}

function resetScrollContainers(element: HTMLElement | null) {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    try {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } catch {
      // jsdom does not implement window.scrollTo
    }
  }
  let current: HTMLElement | null = element?.parentElement ?? null;
  while (current) {
    if (current.scrollTop > 0) {
      current.scrollTop = 0;
    }
    current = current.parentElement;
  }
}

/**
 * Dedicated Step 1 Analysis View (STATE B — PRODUCT ANALYSIS).
 * Replaces the Step 1 input form cleanly during submission, queued/running analysis,
 * and contextual failure recovery so the user never has to scroll to discover status or errors.
 */
export function DedicatedAnalysisView({
  mode,
  productName,
  productBrand,
  references,
  job,
  isPollingError = false,
  busy = false,
  errorMessage,
  showWorkspaceLink = false,
  onCancel,
  onRetry,
  onEditInput,
}: DedicatedAnalysisViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    resetScrollContainers(containerRef.current);
    headingRef.current?.focus({ preventScroll: true });
  }, [mode, job?.id]);

  const productLabel = [productBrand.trim(), productName.trim()].filter(Boolean).join(' · ');
  const hold = job?.error?.code === 'DESIGN_WORKER_OUTCOME_UNKNOWN';
  const canRetry = mode === 'failed' && !hold && Boolean(onRetry);

  const retryActionLabel =
    job?.state === 'FAILED_FINAL' ? 'Phân tích sản phẩm' : 'Thử lại phân tích';

  return (
    <div
      ref={containerRef}
      data-testid="dedicated-analysis-view"
      data-analysis-view-mode={mode}
      className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8"
    >
      {/* Compact Context Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1
            ref={headingRef}
            tabIndex={-1}
            data-testid="dedicated-analysis-heading"
            className="font-heading text-xl font-bold tracking-tight text-foreground outline-none sm:text-2xl"
          >
            {mode === 'active' ? 'Đang khám phá sản phẩm của bạn' : 'Chưa thể hoàn tất phân tích'}
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {productLabel ? `${productLabel} · ` : ''}
            {references.length} ảnh tham chiếu
          </p>
        </div>

        {showWorkspaceLink && (
          <div className="flex flex-col items-end gap-1">
            <Button asChild variant="ghost" size="sm" data-testid="analysis-back-workspace-link" className="gap-1.5">
              <Link to="/app/design-generation">
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Quay lại chiến dịch
              </Link>
            </Button>
            {mode === 'active' && (
              <p className="text-[11px] text-muted-foreground">
                Phân tích vẫn tiếp tục ở chế độ nền nếu bạn rời trang.
              </p>
            )}
          </div>
        )}
      </div>

      {mode === 'active' ? (
        <VisualIntelligenceScanner
          references={references}
          job={job}
          isPollingError={isPollingError}
          busy={busy}
          onCancel={onCancel}
        />
      ) : (
        <section
          role="alert"
          data-testid="analysis-failure-panel"
          className="space-y-5 rounded-2xl border border-destructive/35 bg-card p-5 shadow-sm sm:p-6"
        >
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <h2 className="font-heading text-base font-semibold text-foreground sm:text-lg">
                Chưa thể hoàn tất phân tích
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {resolveFriendlyFailureCopy(job, errorMessage)}
              </p>
            </div>
          </div>

          {references.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                Ảnh tham chiếu đã lưu ({references.length} ảnh)
              </p>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8">
                {references.map((ref) => (
                  <div
                    key={ref.id}
                    className="overflow-hidden rounded-lg border border-border bg-white p-1.5 dark:bg-[#171717]"
                  >
                    <div className="aspect-square w-full overflow-hidden">
                      {ref.imageUrl ? (
                        <img
                          src={ref.imageUrl}
                          alt={ref.name}
                          className="h-full w-full rounded object-contain"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-muted-foreground">
                          Ảnh
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 border-t border-border/70 pt-4">
            {canRetry && (
              <Button
                type="button"
                size="sm"
                disabled={busy}
                data-testid="design-primary-action"
                onClick={onRetry}
                className="h-9 gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {retryActionLabel}
              </Button>
            )}
            {onEditInput && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                data-testid="analysis-edit-input-button"
                onClick={onEditInput}
                className="h-9 gap-1.5 rounded-lg px-4 text-xs font-medium"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Chỉnh sửa thông tin
              </Button>
            )}
            {showWorkspaceLink && (
              <Button asChild size="sm" variant="ghost" className="h-9 rounded-lg px-3 text-xs">
                <Link to="/app/design-generation">Quay lại chiến dịch</Link>
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
