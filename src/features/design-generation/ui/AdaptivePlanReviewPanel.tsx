import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DesignAdaptiveCampaignPlanDto } from '@/api/design-generation';
import { cn } from '@/lib/utils';
import { CreativePromptInspectorDialog } from './CreativePromptInspectorDialog';

export interface AdaptivePlanReviewPanelProps {
  readonly plan: DesignAdaptiveCampaignPlanDto | null;
  readonly themeDisplayName: string;
  readonly canRunPlanner: boolean;
  readonly configDirty?: boolean;
  readonly planning: boolean;
  readonly confirming: boolean;
  readonly dialogOpen?: boolean;
  readonly onDialogOpenChange?: (open: boolean) => void;
  readonly onRunPlanner: () => void;
  readonly onConfirmPlan: () => void;
}

export function AdaptivePlanReviewPanel({
  plan,
  themeDisplayName,
  canRunPlanner,
  configDirty = false,
  planning,
  confirming,
  dialogOpen: controlledOpen,
  onDialogOpenChange,
  onRunPlanner,
  onConfirmPlan,
}: AdaptivePlanReviewPanelProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const dialogOpen = controlledOpen ?? uncontrolledOpen;
  const setDialogOpen = onDialogOpenChange ?? setUncontrolledOpen;

  if (planning) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="adaptive-planning-loading"
        className="flex items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3.5 text-sm"
      >
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <p className="font-medium text-foreground">
          AI đang xây dựng kế hoạch sáng tạo cho bộ ảnh của bạn…
        </p>
      </div>
    );
  }

  if (!plan || plan.status === 'NOT_PLANNED') {
    return null;
  }

  const isFailed = plan.status === 'PLAN_FAILED';
  if (isFailed) {
    return (
      <div
        role="alert"
        data-testid="adaptive-plan-failed-alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">Không thể hoàn tất lập kế hoạch sáng tạo</p>
            {plan.errorMessage && <p className="mt-0.5 opacity-90">{plan.errorMessage}</p>}
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="rerun-adaptive-planner-button"
          disabled={!canRunPlanner || planning}
          onClick={onRunPlanner}
          className="gap-1.5 border-destructive/40 text-destructive hover:bg-destructive/10"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  }

  if (plan.imagePlans.length === 0) {
    return null;
  }

  const isStale = plan.compatibilityStatus === 'STALE' || configDirty;
  const isConfirmed = plan.status === 'PLAN_CONFIRMED' && !isStale;

  const statusLabel = isConfirmed
    ? 'Đã xác nhận'
    : isStale
      ? 'Cần cập nhật'
      : 'Chờ xác nhận';

  return (
    <>
      <div
        data-testid="adaptive-plan-summary-card"
        className="rounded-xl border border-border bg-surface-raised/60 px-4 py-3.5 sm:px-5 sm:py-4"
      >
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="font-heading text-[15px] font-semibold leading-snug text-foreground">
              Kế hoạch sáng tạo
            </h3>
            <p
              data-testid="adaptive-plan-summary-meta"
              className="mt-0.5 text-[13px] text-muted-foreground"
            >
              {themeDisplayName} · {plan.imagePlans.length} ý tưởng
            </p>
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
          <span
            data-testid="adaptive-plan-status-badge"
            className={cn(
              'inline-flex items-center gap-1.5 text-[13px] font-medium',
              isConfirmed
                ? 'text-emerald-700 dark:text-emerald-400'
                : isStale
                  ? 'text-warning'
                  : 'text-foreground-secondary',
            )}
          >
            {isConfirmed ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : isStale ? (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : null}
            {statusLabel}
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="open-campaign-plan-dialog"
            onClick={() => setDialogOpen(true)}
            className="h-8 px-3.5 text-[13px] font-medium"
          >
            Xem kế hoạch sáng tạo
          </Button>
        </div>
      </div>

      <CreativePromptInspectorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        plan={plan}
        themeDisplayName={themeDisplayName}
        isStaleOverride={isStale}
        canRunPlanner={canRunPlanner}
        planning={planning}
        confirming={confirming}
        onRunPlanner={onRunPlanner}
        onConfirmPlan={onConfirmPlan}
      />
    </>
  );
}
