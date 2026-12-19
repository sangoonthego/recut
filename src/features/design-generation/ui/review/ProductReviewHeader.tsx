import { CheckCircle2, Sparkles } from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import type { ReviewProgressSummary } from './product-review-model';

export interface ProductReviewHeaderProps {
  readonly progress: ReviewProgressSummary;
  readonly hasFacts: boolean;
}

export function ProductReviewHeader({ progress, hasFacts }: ProductReviewHeaderProps) {
  return (
    <div
      data-testid="product-review-header"
      className="flex flex-col gap-3 border-b border-border/80 pb-3.5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <h3 className="font-heading text-sm font-semibold tracking-tight text-foreground sm:text-base">
            Kết quả nhận diện sản phẩm
          </h3>
        </div>
        <p className="text-xs text-muted-foreground">
          {hasFacts
            ? 'Kiểm tra và hoàn thiện thông tin AI nhận diện trước khi tiếp tục.'
            : 'Không có đề xuất mới. Kiểm tra thông tin bạn đã nhập trước khi xác nhận.'}
        </p>
      </div>

      {hasFacts && (
        <div
          data-testid="product-review-progress"
          role="status"
          aria-live="polite"
          className="flex shrink-0 flex-col gap-1.5 sm:min-w-[168px] sm:items-end"
        >
          <div className="flex items-center gap-1.5 text-xs font-medium">
            {progress.complete ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : null}
            <span
              className={cn(
                'tabular-nums',
                progress.complete ? 'text-success' : 'text-foreground',
              )}
            >
              {progress.reviewed}/{progress.total} mục
            </span>
            <span className="text-muted-foreground">
              {progress.complete ? '· Hoàn tất' : 'đã kiểm tra'}
            </span>
          </div>
          <Progress
            value={progress.percent}
            aria-label={`Tiến độ kiểm tra ${progress.reviewed} trên ${progress.total} mục`}
            className="h-1.5 w-full bg-surface-interactive sm:w-40"
          />
        </div>
      )}
    </div>
  );
}
