import { useEffect, useRef, useState } from 'react';
import { WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ProductReference } from '../../model/types';
import { AnalysisScopePanel } from './AnalysisScopePanel';
import { IntelligenceCore } from './IntelligenceCore';
import { ReferenceScanCard } from './ReferenceScanCard';
import { deriveScannerPresentation, type ScannerJobView } from './scanner-model';

export interface VisualIntelligenceScannerProps {
  readonly references: readonly ProductReference[];
  readonly job?: ScannerJobView | null;
  readonly isPollingError?: boolean;
  readonly busy?: boolean;
  readonly onCancel?: () => void;
}

/**
 * Three-region Visual Intelligence Scanner workspace shown only while Product Understanding is active.
 * Reuses existing authorized reference preview URLs and real job lifecycle states with zero fabricated telemetry.
 */
export function VisualIntelligenceScanner({
  references,
  job,
  isPollingError = false,
  busy = false,
  onCancel,
}: VisualIntelligenceScannerProps) {
  const presentation = deriveScannerPresentation({
    job,
    referenceCount: references.length,
    isPollingError,
  });

  // Honest monotonic in-session elapsed time keyed per active job ID (never derived from job.updatedAt,
  // which updates on state transitions and can jump backward or inherit prior job timestamps).
  const activeKey = job?.id ?? 'preparing';
  const startByKeyRef = useRef<Map<string, number>>(new Map());
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    const map = startByKeyRef.current;
    if (!map.has(activeKey)) {
      map.set(activeKey, Date.now());
    }
    const baseMs = map.get(activeKey)!;
    setElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    const timer = window.setInterval(() => {
      const computed = Math.max(0, Math.floor((Date.now() - baseMs) / 1000));
      setElapsedSec((prev) => Math.max(prev, computed));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeKey]);

  const count = references.length;
  const gridColsClass =
    count <= 1
      ? 'mx-auto max-w-[240px] grid-cols-1'
      : count === 2
        ? 'mx-auto max-w-[440px] grid-cols-2'
        : count === 3
          ? 'grid-cols-2 sm:grid-cols-3'
          : count === 4
            ? 'grid-cols-2 sm:grid-cols-4'
            : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-5';

  return (
    <section
      data-testid="visual-intelligence-scanner"
      data-scanner-mode={presentation.mode}
      aria-label="Trình quét nhận diện hình ảnh sản phẩm"
      className="relative overflow-hidden rounded-2xl border border-primary/25 bg-card p-4 shadow-sm sm:p-5"
    >
      {/* Subtle ambient pink studio lighting behind Region A */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-primary/[0.09] blur-3xl dark:bg-primary/[0.14]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-12 h-56 w-56 rounded-full bg-primary/[0.06] blur-3xl dark:bg-primary/[0.09]"
      />

      {/* Three-Region Desktop Layout: ~26% Intro / ~47% Reference Scanner / ~27% Scope */}
      <div className="relative grid grid-cols-1 items-center gap-5 xl:grid-cols-12">
        {/* Region A: AI Intelligence Introduction */}
        <div className="flex flex-col items-start gap-2.5 xl:col-span-3">
          <IntelligenceCore animate={presentation.animateScan} />
          <div className="space-y-1.5">
            <h2 className="font-heading text-base font-bold leading-snug tracking-tight text-foreground sm:text-lg">
              ReCut AI đang hiểu hình ảnh{' '}
              <span className="whitespace-nowrap text-primary">sản phẩm</span>
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Phân tích ảnh tham chiếu để nhận diện sản phẩm và các đặc điểm hình ảnh quan trọng cho thiết kế quảng cáo.
            </p>
          </div>
        </div>

        {/* Region B: Reference Image Scanner */}
        <div
          data-testid="scanner-reference-strip"
          className="min-w-0 xl:col-span-6"
        >
          <div className={cn('grid gap-3', gridColsClass)}>
            {references.map((ref, index) => (
              <ReferenceScanCard
                key={ref.id}
                id={ref.id}
                name={ref.name}
                imageUrl={ref.imageUrl}
                index={index}
                animateScan={presentation.animateScan}
                compact={count > 3}
              />
            ))}
          </div>
        </div>

        {/* Region C: Analysis Scope & Truthful Status */}
        <div className="h-full min-w-0 xl:col-span-3">
          <AnalysisScopePanel presentation={presentation} />
        </div>
      </div>

      {/* Bottom Truthful Status Bar (Indeterminate Progress + Honest Elapsed Time + Cancel) */}
      <div className="relative mt-5 flex flex-col gap-3 rounded-xl border border-border/80 bg-surface-raised/80 px-3.5 py-2.5 sm:flex-row sm:items-center">
        {/* Screen-reader live region ONLY for semantic status changes (not elapsed ticks) */}
        <div
          role="status"
          aria-live="polite"
          data-testid="scanner-status-text"
          className="shrink-0 text-xs font-medium text-foreground"
        >
          {presentation.statusBarText}
        </div>

        {/* Indeterminate progress track (never fabricated %) */}
        <div
          role="progressbar"
          aria-label={presentation.statusBarText}
          aria-valuetext={presentation.statusBarText}
          className="relative h-1.5 min-w-[120px] flex-1 overflow-hidden rounded-full bg-surface-interactive"
        >
          <div
            className={cn(
              'h-full w-1/3 rounded-full bg-gradient-to-r from-primary/40 via-primary to-primary/40',
              presentation.mode === 'QUEUED' || presentation.mode === 'CANCEL_PENDING'
                ? 'mx-auto opacity-55'
                : 'recut-indeterminate-sweep',
            )}
          />
        </div>

        {/* Right controls: honest elapsed timer (aria-hidden from live region) + real Cancel action */}
        <div className="flex shrink-0 items-center justify-between gap-2.5 sm:justify-end">
          <span
            data-testid="scanner-elapsed-time"
            aria-label={`Thời gian đã trôi qua ${elapsedSec} giây`}
            className="text-[11px] tabular-nums text-muted-foreground"
          >
            Đã chạy {elapsedSec}s
          </span>

          {presentation.canCancel && onCancel && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              data-testid="scanner-cancel-button"
              onClick={onCancel}
              className="h-7 gap-1 px-2.5 text-xs"
            >
              <X className="h-3 w-3" aria-hidden="true" />
              <span>Hủy phân tích</span>
            </Button>
          )}
        </div>
      </div>

      {/* Truthful Sub-notice (Queued wait or transient connection loss) */}
      {presentation.subNotice && (
        <div
          role={isPollingError ? 'alert' : 'status'}
          data-testid="scanner-sub-notice"
          className={cn(
            'relative mt-2.5 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs',
            isPollingError
              ? 'border-warning/35 bg-warning/10 text-warning'
              : 'border-border/70 bg-background/40 text-muted-foreground',
          )}
        >
          {isPollingError && <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
          <span>{presentation.subNotice}</span>
        </div>
      )}
    </section>
  );
}
