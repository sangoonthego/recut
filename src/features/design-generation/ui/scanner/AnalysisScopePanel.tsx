import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ANALYSIS_SCOPE_ITEMS, type ScannerPresentationState } from './scanner-model';

export interface AnalysisScopePanelProps {
  readonly presentation: ScannerPresentationState;
}

/**
 * Displays truthful analysis status and the fixed set of Product Understanding capabilities.
 * Scope items are never falsely marked completed by frontend timers.
 */
export function AnalysisScopePanel({ presentation }: AnalysisScopePanelProps) {
  return (
    <div
      data-testid="scanner-scope-panel"
      className="flex h-full flex-col justify-between rounded-xl border border-primary/20 bg-surface-raised/85 p-3.5"
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/15 text-primary',
              presentation.animateScan && 'recut-core-breathe',
            )}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p
              data-testid="scanner-status-title"
              className="font-heading text-xs font-semibold leading-tight text-foreground sm:text-sm"
            >
              {presentation.statusTitle}
            </p>
            {presentation.isSimulated && (
              <span className="text-[10px] font-medium text-warning">Chế độ mô phỏng</span>
            )}
          </div>
        </div>

        <ul className="space-y-1.5" aria-label="Phạm vi nhận diện sản phẩm">
          {ANALYSIS_SCOPE_ITEMS.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-md px-1.5 py-1 text-xs text-foreground-secondary"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  presentation.animateScan ? 'bg-primary/80' : 'bg-muted-foreground/60',
                )}
              />
              <span className="leading-snug">{item.label}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-3 border-t border-border/60 pt-2 text-[11px] leading-relaxed text-muted-foreground">
        Kết quả thực tế sẽ hiển thị để bạn kiểm tra và xác nhận ngay khi hoàn tất.
      </p>
    </div>
  );
}
