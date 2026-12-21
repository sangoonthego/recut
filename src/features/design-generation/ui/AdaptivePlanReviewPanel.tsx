import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Hand,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DesignAdaptiveCampaignPlanDto } from '@/api/design-generation';
import type { ProductReference } from '../model/types';
import { cn } from '@/lib/utils';
import {
  CreativePromptInspectorDialog,
  type PromptInspectorTab,
} from './CreativePromptInspectorDialog';

export interface AdaptivePlanReviewPanelProps {
  readonly plan: DesignAdaptiveCampaignPlanDto | null;
  readonly themeDisplayName: string;
  readonly references: readonly ProductReference[];
  readonly canRunPlanner: boolean;
  readonly planning: boolean;
  readonly confirming: boolean;
  readonly onRunPlanner: () => void;
  readonly onConfirmPlan: () => void;
}

function subjectMeta(subjectType: 'PRODUCT_ONLY' | 'HANDS' | 'HUMAN_MODEL') {
  switch (subjectType) {
    case 'HUMAN_MODEL':
      return { label: 'Có người mẫu AI', icon: User, badgeClass: 'border-primary/40 bg-primary/10 text-foreground' };
    case 'HANDS':
      return { label: 'Có tương tác bàn tay', icon: Hand, badgeClass: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300' };
    default:
      return { label: 'Chỉ sản phẩm', icon: Package, badgeClass: 'border-border bg-surface-raised text-foreground-secondary' };
  }
}

export function AdaptivePlanReviewPanel({
  plan,
  themeDisplayName,
  references,
  canRunPlanner,
  planning,
  confirming,
  onRunPlanner,
  onConfirmPlan,
}: AdaptivePlanReviewPanelProps) {
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorIndex, setInspectorIndex] = useState(0);
  const [inspectorTab, setInspectorTab] = useState<PromptInspectorTab>('concept');

  const openInspector = (index: number, tab: PromptInspectorTab) => {
    setInspectorIndex(index);
    setInspectorTab(tab);
    setInspectorOpen(true);
  };

  if (planning) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="adaptive-planning-loading"
        className="flex items-center gap-3 rounded-xl border border-primary/35 bg-primary/5 px-4 py-3.5 text-xs"
      >
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">
            AI đang xây dựng kế hoạch sáng tạo cho bộ ảnh của bạn.
          </p>
          <p className="mt-0.5 text-muted-foreground">
            Hệ thống đang tổng hợp ý tưởng, sắp xếp ảnh tham chiếu và biên dịch prompt — chưa chạy tạo ảnh GPU.
          </p>
        </div>
      </div>
    );
  }

  if (!plan || plan.status === 'NOT_PLANNED') {
    return (
      <div
        data-testid="adaptive-plan-empty-trigger"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-raised/80 px-3.5 py-3 text-xs"
      >
        <div className="min-w-0">
          <p className="font-semibold text-foreground">Kế hoạch bộ ảnh AI</p>
          <p className="mt-0.5 text-muted-foreground">
            Tạo ý tưởng cho từng ảnh và xem trước hướng thiết kế trước khi sử dụng GPU.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="run-adaptive-planner-button"
          disabled={!canRunPlanner || planning}
          onClick={onRunPlanner}
          className="gap-1.5"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Lập kế hoạch bộ ảnh
        </Button>
      </div>
    );
  }

  const isStale = plan.compatibilityStatus === 'STALE';
  const isConfirmed = plan.status === 'PLAN_CONFIRMED' && !isStale;
  const isReviewReady = plan.status === 'PLAN_REVIEW' && !isStale;
  const isFailed = plan.status === 'PLAN_FAILED';
  const compiledById = new Map<string, Record<string, unknown>>(
    (plan.compiledPrompts ?? []).map((item) => [String(item.imageId ?? ''), item]),
  );

  return (
    <div
      data-testid="adaptive-plan-review-panel"
      className="space-y-3 rounded-xl border border-border bg-surface-raised/70 p-4 text-xs"
    >
      {/* Header & Status */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-heading text-sm font-bold text-foreground">
              {plan.artDirection?.concept ?? 'Kế hoạch chiến dịch thích ứng'}
            </h3>
            <span
              data-testid="adaptive-plan-status-badge"
              className={cn(
                'rounded-full border px-2 py-0.5 text-[10.5px] font-semibold',
                isConfirmed
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : isStale
                    ? 'border-warning/40 bg-warning/10 text-warning'
                    : isFailed
                      ? 'border-destructive/40 bg-destructive/10 text-destructive'
                      : 'border-primary/40 bg-primary/10 text-foreground',
              )}
            >
              {isConfirmed
                ? 'Đã xác nhận (PLAN_CONFIRMED)'
                : isStale
                  ? 'Cần lập kế hoạch lại (STALE)'
                  : isFailed
                    ? 'Lập kế hoạch thất bại (PLAN_FAILED)'
                    : 'Chờ xác nhận (PLAN_REVIEW)'}
            </span>
            {plan.planRevision && (
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                plan rev #{plan.planRevision}
              </span>
            )}
          </div>
          {plan.artDirection && (
            <p className="mt-1 text-xs leading-relaxed text-foreground-secondary">
              {plan.artDirection.narrative} {plan.artDirection.visualStrategy}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="rerun-adaptive-planner-button"
            disabled={!canRunPlanner || planning || confirming}
            onClick={onRunPlanner}
            className="gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Lập kế hoạch lại
          </Button>
          {!isFailed && (
            <Button
              type="button"
              size="sm"
              data-testid="confirm-adaptive-plan-button"
              disabled={!isReviewReady || confirming || planning}
              onClick={onConfirmPlan}
              className="gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {confirming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isConfirmed ? 'Đã xác nhận kế hoạch' : 'Xác nhận kế hoạch cho Bước 3'}
            </Button>
          )}
        </div>
      </div>

      {/* Stale Warning */}
      {isStale && (
        <div
          role="status"
          data-testid="adaptive-plan-stale-alert"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-xs text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p className="font-semibold text-warning">
              Kế hoạch hiện tại không còn khớp với cấu hình hoặc hồ sơ sản phẩm mới nhất
            </p>
            <p className="mt-0.5 text-foreground-secondary">
              Hãy bấm &ldquo;Lập kế hoạch lại&rdquo; để tạo kế hoạch mới trước khi xác nhận cho Bước 3.
            </p>
          </div>
        </div>
      )}

      {/* Failure Banner */}
      {isFailed && (
        <div
          role="alert"
          data-testid="adaptive-plan-failed-alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Không thể hoàn tất lập kế hoạch chiến dịch</p>
            {plan.errorMessage && <p className="mt-0.5 opacity-90">{plan.errorMessage}</p>}
          </div>
        </div>
      )}

      {/* Concise Per-Image Plan Cards -> Centered Creative Prompt Inspector */}
      {plan.imagePlans.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-semibold uppercase tracking-wide">
              Ý tưởng cho {plan.imagePlans.length} ảnh quảng cáo
            </span>
            <span>Chưa tạo ảnh · Kiểm tra chi tiết là tùy chọn</span>
          </div>

          <div
            data-testid="adaptive-image-plan-list"
            className="grid grid-cols-1 gap-2.5 md:grid-cols-2"
          >
            {plan.imagePlans.map((item, idx) => {
              const subj = subjectMeta(item.subjectType);
              const SubjIcon = subj.icon;
              const compiled = compiledById.get(item.id);
              const promptBytes = typeof compiled?.promptBytes === 'number' ? compiled.promptBytes : null;
              const bindingsCount = Array.isArray(compiled?.referenceBindings)
                ? compiled.referenceBindings.length
                : 0;

              return (
                <div
                  key={item.id}
                  data-testid={`adaptive-image-plan-card-${item.id}`}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-card p-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] text-muted-foreground">
                          Ảnh 0{idx + 1} · {item.id}
                        </span>
                        <h4 className="text-xs font-bold leading-snug text-foreground">
                          {item.concept}
                        </h4>
                      </div>
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium',
                          subj.badgeClass,
                        )}
                      >
                        <SubjIcon className="h-3 w-3" aria-hidden="true" />
                        {subj.label}
                      </span>
                    </div>

                    <p className="line-clamp-2 text-[11.5px] leading-relaxed text-foreground-secondary">
                      {item.scene}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      <strong className="text-foreground/85">Góc máy:</strong> {item.camera} ·{' '}
                      <strong className="text-foreground/85">Ánh sáng:</strong> {item.lighting}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {promptBytes !== null ? `${promptBytes} B` : 'Prompt sẵn sàng'} · {bindingsCount} ref
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`open-detail-${item.id}`}
                        onClick={() => openInspector(idx, 'concept')}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface-raised px-2 text-[11px] font-medium text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        Xem chi tiết
                      </button>
                      <button
                        type="button"
                        data-testid={`inspect-compiled-prompt-${item.id}`}
                        onClick={() => openInspector(idx, 'prompt')}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface-raised px-2 text-[11px] font-medium text-foreground-secondary transition-colors hover:border-border-strong hover:text-foreground cursor-pointer"
                      >
                        <FileText className="h-3 w-3" aria-hidden="true" />
                        Xem prompt
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {isConfirmed && (
        <div
          role="status"
          data-testid="adaptive-plan-confirmed-banner"
          className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/5 px-3 py-2 text-[11.5px] text-emerald-700 dark:text-emerald-300"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Kế hoạch đã được xác nhận và sẵn sàng cho Bước 3 — chưa gửi tác vụ tạo ảnh GPU.
          </span>
        </div>
      )}

      {plan.imagePlans.length > 0 && (
        <CreativePromptInspectorDialog
          open={inspectorOpen}
          onOpenChange={setInspectorOpen}
          plan={plan}
          themeDisplayName={themeDisplayName}
          references={references}
          initialIndex={inspectorIndex}
          initialTab={inspectorTab}
        />
      )}
    </div>
  );
}
