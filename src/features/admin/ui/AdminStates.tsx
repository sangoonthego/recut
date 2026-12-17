import type { ReactNode } from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { normalizeUnknownError } from '@/api/errors';
import { getAdminErrorMessage } from '../model/admin-rules';

export function AdminLoadingState({
  label = 'Đang tải dữ liệu quản trị…',
  rows = 4,
}: {
  label?: string;
  rows?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="admin-loading-state"
      className="space-y-4 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex items-center gap-2 text-sm text-text-secondary">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton key={index} className="h-10 w-full rounded-xl bg-surface-interactive" />
        ))}
      </div>
    </div>
  );
}

export function AdminEmptyState({
  title = 'Chưa có dữ liệu phù hợp',
  description = 'Thử điều chỉnh bộ lọc hoặc khoảng thời gian để xem kết quả khác.',
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div
      data-testid="admin-empty-state"
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-raised text-muted-foreground">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 font-heading text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-text-secondary">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function AdminErrorState({
  error,
  title = 'Không thể tải dữ liệu quản trị',
  fallbackMessage = 'Máy chủ chưa thể hoàn tất yêu cầu. Vui lòng thử lại.',
  onRetry,
}: {
  error: unknown;
  title?: string;
  fallbackMessage?: string;
  onRetry?: () => void;
}) {
  const normalized = normalizeUnknownError(error);
  const message = getAdminErrorMessage(normalized.code, fallbackMessage);

  return (
    <div
      role="alert"
      data-testid="admin-error-state"
      className="rounded-2xl border border-destructive/40 bg-card p-5 text-card-foreground"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <AlertCircle className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="font-heading text-sm font-semibold text-foreground">{title}</h3>
            <p className="text-sm text-text-secondary break-words">{message}</p>
            {normalized.requestId ? (
              <p className="font-mono text-xs text-muted-foreground">
                Mã hỗ trợ: {normalized.requestId}
              </p>
            ) : null}
          </div>
        </div>
        {onRetry ? (
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="min-h-[44px] shrink-0 gap-2 sm:min-h-9"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Thử lại
          </Button>
        ) : null}
      </div>
    </div>
  );
}
