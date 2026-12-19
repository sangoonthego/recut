import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import type { DesignCampaignDto, DesignJobDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { DerivedGenerationProgress } from '../model/types';
import { deriveLiveReferenceGuidance } from '../services/live/reference-advisories';

const roles = { hero: 'Chủ đạo', packaging: 'Bao bì', lifestyle: 'Đời sống', artistic: 'Nghệ thuật', texture: 'Kết cấu' };
const reasons = {
  PREVIEW_PENDING: 'Chưa xác nhận hồ sơ', NO_IDENTITY_REFERENCE: 'Thiếu ảnh nhận diện',
  MISSING_PACKAGING: 'Chưa xác minh bao bì', MISSING_TEXTURE: 'Thiếu ảnh kết cấu', MISSING_SCALE: 'Thiếu ảnh tỷ lệ',
  WORKER_CAPABILITY: 'Vượt khả năng xử lý',
};
const jobStates = {
  QUEUED: 'Đang đợi', RUNNING: 'Đang xử lý', CANCEL_PENDING: 'Đang chờ hủy', CANCELLED: 'Đã hủy',
  SUCCEEDED: 'Đã xử lý', FAILED_RETRYABLE: 'Có thể thử lại', FAILED_FINAL: 'Không hoàn tất',
};
const stages = {
  ANALYZING: 'Phân tích', PLANNING: 'Lập kế hoạch', COMPILING: 'Chuẩn bị yêu cầu', GENERATING: 'Tạo ảnh',
  VERIFYING: 'Kiểm tra ảnh', WRITING: 'Soạn nội dung',
};

export function LiveProductStatusBar(props: {
  readonly uploadingCount: number;
  readonly uploadErrors: readonly string[];
  readonly confirming: boolean;
  readonly confirmed: boolean;
  readonly onStartNew?: () => void;
  readonly uploadedCount?: number;
  readonly liveError: string | null;
}) {
  return (
    <div className="mb-4 space-y-2 rounded-xl border border-border bg-card p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Info className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
          Chế độ máy chủ
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-testid="live-minimum-input-pill"
            className="inline-flex items-center rounded-full border border-border/80 bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground-secondary"
          >
            Chỉ cần 1 ảnh sản phẩm để bắt đầu
          </span>
          {props.onStartNew && <Button variant="outline" size="sm" onClick={props.onStartNew}>Chiến dịch mới</Button>}
          {props.confirmed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Đã xác nhận danh tính sản phẩm
            </span>
          )}
        </div>
      </div>
      <p className="text-muted-foreground">
        Bạn có thể chọn nhiều ảnh sản phẩm và điền thông tin cơ bản theo bất kỳ thứ tự nào — ảnh chờ sẽ tự động tải lên khi phân tích.
      </p>
      {props.uploadingCount > 0 && (
        <div role="status" className="inline-flex items-center gap-1.5 font-medium text-foreground-secondary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Đang tải lên {props.uploadingCount} ảnh sản phẩm…
        </div>
      )}
      {props.confirming && (
        <div role="status" className="inline-flex items-center gap-1.5 font-medium text-foreground-secondary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Đang xử lý thông tin sản phẩm…
        </div>
      )}
      {props.liveError && (
        <div role="alert" className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{props.liveError}</span>
        </div>
      )}
      {props.uploadErrors.length > 0 && (
        <ul role="alert" data-testid="reference-upload-errors" className="list-disc space-y-1 pl-4 text-destructive">
          {props.uploadErrors.map((err, i) => (
            <li key={i}>{err}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function LiveDirectionEligibilityPanel(props: {
  readonly campaign: DesignCampaignDto | null;
  readonly uploadedCount?: number;
  readonly packagingFallbackAccepted: boolean;
  readonly onPackagingFallbackChange: (accepted: boolean) => void;
  readonly onSelectEligibleOneRole?: () => void;
  readonly onSelectEligibleThreeRoles?: () => void;
  readonly onSelectEligibleFourRoles: () => void;
  readonly liveError: string | null;
}) {
  if (!props.campaign) return null;
  const assignments = props.campaign.eligibility.assignments;
  const guidance = deriveLiveReferenceGuidance(
    props.campaign,
    props.uploadedCount ?? props.campaign.draft.referenceIds.length,
  );
  const hasIneligible = guidance.hardConstraints.length > 0;

  return (
    <div className="mb-5 space-y-3 rounded-xl border border-border bg-card p-4 text-xs shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Điều kiện tạo ảnh
          </h3>
          <span
            data-testid="live-coverage-tier-badge"
            className="rounded-full border border-border bg-muted/70 px-2 py-0.5 text-[11px] font-medium text-foreground-secondary"
          >
            {guidance.coverageLabel}
          </span>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          Bản nháp #{props.campaign.draft.revision}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {assignments.map((item) => (
          <div
            key={item.requestedRole}
            className="flex flex-col gap-1 rounded-lg border border-border/70 bg-background/60 p-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-semibold text-foreground">{roles[item.requestedRole]}</span>
              <span
                className={
                  item.status === 'ELIGIBLE'
                    ? 'text-[10px] font-semibold text-emerald-600 dark:text-emerald-400'
                    : item.status === 'FALLBACK'
                      ? 'text-[10px] font-semibold text-amber-600 dark:text-amber-400'
                      : 'text-[10px] font-semibold text-destructive'
                }
              >
                {{ ELIGIBLE: 'Đủ điều kiện', FALLBACK: 'Cần xác nhận', INELIGIBLE: 'Chưa đủ' }[item.status]}
              </span>
            </div>
            {item.status === 'FALLBACK' && (
              <span className="text-[11px] text-muted-foreground">
                Đề xuất ảnh chủ đạo thay thế
              </span>
            )}
            {item.status === 'INELIGIBLE' && (
              <span className="text-[11px] text-destructive">
                {reasons[item.reason]}
              </span>
            )}
          </div>
        ))}
      </div>

      {/* Hard Constraints (blocking) */}
      {hasIneligible && (
        <div
          role="alert"
          data-testid="live-hard-constraints-alert"
          className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-destructive"
        >
          <div className="flex items-start gap-1.5 font-medium">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p>Cần bổ sung hoặc đổi lựa chọn</p>
              {guidance.hardConstraints.map((item) => (
                <p key={item.role} className="text-[11px] font-normal">
                  {item.message}
                </p>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {props.onSelectEligibleOneRole && (
              <Button type="button" size="sm" className="h-auto whitespace-normal" variant="outline" onClick={props.onSelectEligibleOneRole}>
                Chọn bộ 1 ảnh hợp lệ (Hero)
              </Button>
            )}
            {props.onSelectEligibleThreeRoles && (
              <Button type="button" size="sm" className="h-auto whitespace-normal" variant="outline" onClick={props.onSelectEligibleThreeRoles}>
                Chọn bộ 3 ảnh hợp lệ (Hero, Lifestyle, Artistic)
              </Button>
            )}
            <Button type="button" size="sm" className="h-auto whitespace-normal" variant="outline" onClick={props.onSelectEligibleFourRoles}>
              Chọn bộ 4 ảnh hợp lệ (Hero, Packaging, Lifestyle, Artistic)
            </Button>
          </div>
        </div>
      )}

      {/* Explicit Fallback Acknowledgment (never auto-accepted) */}
      {guidance.hasPackagingFallback && (
        <label
          htmlFor="packaging-fallback-ack"
          className="flex cursor-pointer items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-foreground"
        >
          <Checkbox
            id="packaging-fallback-ack"
            data-testid="packaging-fallback-checkbox"
            aria-label="Tôi xác nhận thay thế Packaging bằng Alternate Hero"
            checked={props.packagingFallbackAccepted}
            onCheckedChange={(checked) => props.onPackagingFallbackChange(checked === true)}
          />
          <span>
            Tôi đồng ý thay ảnh bao bì bằng <strong>ảnh chủ đạo khác</strong> vì chưa có ảnh bao bì được xác minh.
          </span>
        </label>
      )}

      {/* Quality Advisories (non-blocking) */}
      {guidance.advisories.length > 0 && (
        <div
          data-testid="live-quality-advisories"
          className="space-y-1 rounded-lg border border-border/70 bg-muted/40 p-2.5 text-[11px] text-muted-foreground"
        >
          <p className="font-semibold text-foreground-secondary">
            Khuyến nghị chất lượng (không chặn tạo ảnh)
          </p>
          <ul className="list-disc space-y-0.5 pl-4">
            {guidance.advisories.map((adv) => (
              <li key={adv.id}>{adv.message}</li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Bạn có thể bật nội dung quảng cáo trước khi tạo bộ ảnh.
      </p>

      {props.liveError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          {props.liveError}
        </div>
      )}
    </div>
  );
}

export function LiveDeliveryStatusBar(props: {
  readonly job: DesignJobDto | null;
  readonly progress: DerivedGenerationProgress;
  readonly isSimulated: boolean;
  readonly isPollingError: boolean;
  readonly cancelling: boolean;
  readonly liveError: string | null;
  readonly onCancel: () => void;
  readonly outcome?: string | null;
}) {
  const canCancel = props.job && (props.job.state === 'QUEUED' || props.job.state === 'RUNNING');
  const isCancelPending = props.job?.state === 'CANCEL_PENDING';

  return (
    <div className="mb-4 space-y-2 rounded-xl border border-border bg-card p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              props.isSimulated
                ? 'rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-semibold text-amber-700 dark:text-amber-300'
                : 'rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300'
            }
          >
            {props.isSimulated ? 'Mô phỏng · SIMULATED Worker' : props.job ? 'Tạo ảnh trên máy chủ' : 'Đang tải trạng thái'}
          </span>
          <span className="font-medium text-foreground">
            {props.progress.completed} / {props.progress.total} ảnh sẵn sàng xem trước
          </span>
          {props.job && (
            <span className="text-muted-foreground">
              {jobStates[props.job.state]}
              {props.job.stage ? ` · ${stages[props.job.stage]}` : ''}
            </span>
          )}
        </div>

        {canCancel && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={props.cancelling}
            onClick={props.onCancel}
          >
            <XCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {props.cancelling ? 'Đang gửi yêu cầu hủy…' : 'Hủy chiến dịch'}
          </Button>
        )}
      </div>

      {isCancelPending && (
        <p role="status" className="text-amber-600 dark:text-amber-400">
          Đang chờ hủy. Ảnh đã hoàn thành vẫn được giữ lại.
        </p>
      )}

      {props.isPollingError && (
        <p role="status" className="text-amber-600 dark:text-amber-400">
          Chưa cập nhật được tiến độ. Thao tác này không hủy công việc trên máy chủ.
        </p>
      )}

      {props.liveError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          {props.liveError}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Chỉ ảnh đã duyệt mới được xuất. {props.outcome === 'REVIEW_REQUIRED' && 'Có ảnh đang chờ bạn duyệt.'}
        {props.outcome === 'PARTIALLY_COMPLETED' && 'Bộ ảnh đã hoàn thành một phần.'}
      </p>
    </div>
  );
}
