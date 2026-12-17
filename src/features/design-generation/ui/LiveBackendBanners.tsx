import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import type { DesignCampaignDto, DesignJobDto } from '@/api/design-generation';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { DerivedGenerationProgress } from '../model/types';
import { deriveLiveReferenceGuidance } from '../services/live/reference-advisories';

export function LiveProductStatusBar(props: {
  readonly uploadingCount: number;
  readonly uploadErrors: readonly string[];
  readonly confirming: boolean;
  readonly confirmed: boolean;
  readonly uploadedCount?: number;
  readonly liveError: string | null;
}) {
  return (
    <div className="mb-4 space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Info className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Chế độ kết nối Backend (Baseline không dùng VLM · simulated confirmation)
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-testid="live-minimum-input-pill"
            className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground-secondary"
          >
            Chỉ cần 1 ảnh sản phẩm để bắt đầu
          </span>
          {props.confirmed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Đã xác nhận danh tính sản phẩm
            </span>
          )}
        </div>
      </div>
      <p className="text-muted-foreground">
        Một ảnh sản phẩm rõ nét được chọn làm ảnh chính là đủ để tạo chiến dịch. Thêm các góc chụp khác là tùy chọn và có thể giúp cải thiện độ nhất quán; ảnh phụ chưa được phân loại tự động bằng VLM ở phiên bản này.
      </p>
      {props.uploadingCount > 0 && (
        <div role="status" className="inline-flex items-center gap-1.5 font-medium text-primary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Đang tải lên {props.uploadingCount} ảnh sản phẩm…
        </div>
      )}
      {props.confirming && (
        <div role="status" className="inline-flex items-center gap-1.5 font-medium text-primary">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          Đang lưu thông tin và xác nhận hồ sơ sản phẩm trên máy chủ…
        </div>
      )}
      {props.liveError && (
        <div role="alert" className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{props.liveError}</span>
        </div>
      )}
      {props.uploadErrors.length > 0 && (
        <ul role="alert" className="list-disc space-y-1 pl-4 text-destructive">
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
            Điều kiện tạo ảnh từ máy chủ (Server Eligibility)
          </h3>
          <span
            data-testid="live-coverage-tier-badge"
            className="rounded-full border border-border bg-muted/70 px-2 py-0.5 text-[11px] font-medium text-foreground-secondary"
          >
            {guidance.coverageLabel}
          </span>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
          Draft rev #{props.campaign.draft.revision}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {assignments.map((item) => (
          <div
            key={item.requestedRole}
            className="flex flex-col gap-1 rounded-lg border border-border/70 bg-background/60 p-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold capitalize text-foreground">{item.requestedRole}</span>
              <span
                className={
                  item.status === 'ELIGIBLE'
                    ? 'text-[10px] font-semibold text-emerald-600 dark:text-emerald-400'
                    : item.status === 'FALLBACK'
                      ? 'text-[10px] font-semibold text-amber-600 dark:text-amber-400'
                      : 'text-[10px] font-semibold text-destructive'
                }
              >
                {item.status}
              </span>
            </div>
            {item.status === 'FALLBACK' && (
              <span className="text-[11px] text-muted-foreground">
                Yêu cầu: {item.requestedRole} → Đề xuất: alternate-hero ({item.reason})
              </span>
            )}
            {item.status === 'INELIGIBLE' && (
              <span className="text-[11px] text-destructive">
                Ràng buộc thiếu bằng chứng: {item.reason}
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
              <p>Ràng buộc chặn tạo ảnh (Hard Constraint):</p>
              {guidance.hardConstraints.map((item) => (
                <p key={item.role} className="text-[11px] font-normal">
                  {item.message}
                </p>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {props.onSelectEligibleOneRole && (
              <Button type="button" size="sm" variant="outline" onClick={props.onSelectEligibleOneRole}>
                Chọn bộ 1 ảnh hợp lệ (Hero)
              </Button>
            )}
            {props.onSelectEligibleThreeRoles && (
              <Button type="button" size="sm" variant="outline" onClick={props.onSelectEligibleThreeRoles}>
                Chọn bộ 3 ảnh hợp lệ (Hero, Lifestyle, Artistic)
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={props.onSelectEligibleFourRoles}>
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
            Tôi xác nhận thay thế <strong>Packaging</strong> bằng <strong>Alternate Hero</strong> do chưa có ảnh bao bì được xác minh (<code>MISSING_PACKAGING</code>).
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
        Nội dung tiếp thị AI tự động (<code>includeContent</code>) đang tắt ở giai đoạn tích hợp tạm thời này.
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
            {props.isSimulated ? 'SIMULATED Worker (Mock — không phải GPU thực)' : 'Live FLUX Worker'}
          </span>
          <span className="font-medium text-foreground">
            {props.progress.completed} / {props.progress.total} ảnh sẵn sàng xem trước
          </span>
          {props.job && (
            <span className="text-muted-foreground">
              Trạng thái: <code>{props.job.state}</code>
              {props.job.stage ? ` (${props.job.stage})` : ''}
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
          Đang chờ hủy (<code>CANCEL_PENDING</code>): ảnh đang chạy trên GPU không thể ngắt giữa chừng; các ảnh còn lại sẽ được bỏ qua và ảnh hoàn thành vẫn được giữ lại.
        </p>
      )}

      {props.isPollingError && (
        <p role="status" className="text-amber-600 dark:text-amber-400">
          Mất kết nối tạm thời khi kiểm tra tiến độ — công việc trên máy chủ vẫn đang tiếp tục và sẽ tự động đồng bộ lại.
        </p>
      )}

      {props.liveError && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          {props.liveError}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        Ảnh hoàn thành có trạng thái <code>reviewState: PENDING</code> (<code>exportEligible: false</code>). Các thao tác Tạo lại từng ảnh, Duyệt thủ công, Chỉnh sửa nội dung tiếp thị và Xuất bản chính thức sẽ được kích hoạt ở mốc tiếp theo.
      </p>
    </div>
  );
}
