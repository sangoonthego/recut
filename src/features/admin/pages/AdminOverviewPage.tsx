import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  FolderKanban,
  Info,
  Layers,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  fillTimeseriesGaps,
  formatDateTimeVi,
  formatLatencyMs,
  formatRate,
  getJobStatusLabel,
  getJobTypeLabel,
  getProjectStatusLabel,
  summarizeAiProvenance,
} from '../model/admin-rules';
import type { StatsRange, TimeseriesMetric } from '../model/admin-types';
import { useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { useAdminOverview, useAdminTimeseries } from '../queries/use-admin-queries';
import { AdminErrorState, AdminLoadingState } from '../ui/AdminStates';
import { AdminTimeseriesChart } from '../ui/AdminTimeseriesChart';

const RANGE_OPTIONS: readonly { value: StatsRange; label: string }[] = [
  { value: '24h', label: '24 giờ' },
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
];

const METRIC_OPTIONS: readonly { value: TimeseriesMetric; label: string }[] = [
  { value: 'jobs_created', label: 'Jobs tạo mới' },
  { value: 'jobs_failed', label: 'Jobs lỗi cuối' },
  { value: 'projects_created', label: 'Dự án mới' },
  { value: 'users_created', label: 'Người dùng mới' },
];

export function AdminOverviewPage() {
  const [range, setRange] = useState<StatsRange>('7d');
  const [metric, setMetric] = useState<TimeseriesMetric>('jobs_created');

  const overviewQuery = useAdminOverview(range);
  const timeseriesQuery = useAdminTimeseries(metric, range);

  useAdminQueryAuthSync(overviewQuery.error ?? timeseriesQuery.error);

  const overview = overviewQuery.data;
  const provenanceSummary = useMemo(
    () => (overview ? summarizeAiProvenance(overview.aiRuns) : { real: 0, simulated: 0, unknown: 0 }),
    [overview],
  );

  const chartPoints = useMemo(() => {
    if (!timeseriesQuery.data) return [];
    return fillTimeseriesGaps(
      timeseriesQuery.data.points,
      overview?.from,
      overview?.to,
    );
  }, [overview?.from, overview?.to, timeseriesQuery.data]);

  return (
    <div data-testid="admin-overview-page" className="space-y-5">
      {/* Range toolbar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-foreground">Khoảng thời gian thống kê (kỳ trượt)</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {overview
              ? `Cập nhật ảnh chụp hiện tại lúc ${formatDateTimeVi(overview.generatedAt)} (UTC+7).`
              : 'Gom nhóm theo ngày Asia/Ho_Chi_Minh (UTC+7).'}
          </p>
        </div>
        <div role="group" aria-label="Chọn khoảng thời gian" className="inline-flex rounded-xl border border-border bg-surface-raised p-1">
          {RANGE_OPTIONS.map((option) => {
            const active = range === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setRange(option.value)}
                className={cn(
                  'min-h-[44px] rounded-lg border px-3.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8',
                  active
                    ? 'border-border-selected bg-surface-selected font-semibold text-foreground'
                    : 'border-transparent text-text-secondary hover:bg-surface-hover hover:text-foreground',
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {overviewQuery.isPending ? (
        <AdminLoadingState label="Đang tải thống kê tổng quan…" rows={5} />
      ) : overviewQuery.isError ? (
        <AdminErrorState
          error={overviewQuery.error}
          title="Chưa thể tải thống kê tổng quan"
          onRetry={() => {
            void overviewQuery.refetch();
            void timeseriesQuery.refetch();
          }}
        />
      ) : overview ? (
        <>
          {/* KPI Summary Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <article className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Người dùng</span>
                <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-foreground">
                {overview.users.total}
              </p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-text-secondary">
                <span>Mới trong kỳ: <strong className="text-foreground tabular-nums">{overview.users.newInRange}</strong></span>
                <span>Hoạt động: <strong className="text-foreground tabular-nums">{overview.users.activeInRange}</strong></span>
                <span>Bị khóa: <strong className="text-foreground tabular-nums">{overview.users.disabled}</strong></span>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Tổng & bị khóa là ảnh chụp hiện tại · Admin {overview.users.byRole.admin ?? 0} · Marketer {overview.users.byRole.marketer ?? 0} · Reviewer {overview.users.byRole.reviewer ?? 0}
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Dự án</span>
                <FolderKanban className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-foreground">
                {overview.projects.total}
              </p>
              <p className="mt-2 text-xs text-text-secondary">
                Tạo mới trong kỳ: <strong className="text-foreground tabular-nums">{overview.projects.newInRange}</strong>
              </p>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Tổng dự án là ảnh chụp hiện tại, không thay đổi theo bộ lọc kỳ.
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Hàng đợi & Trạng thái Jobs</span>
                <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <div className="mt-2 flex items-baseline gap-4">
                <div>
                  <span className="font-heading text-2xl font-extrabold tabular-nums text-foreground">{overview.jobs.queued}</span>
                  <span className="ml-1 text-xs text-muted-foreground">chờ</span>
                </div>
                <div>
                  <span className="font-heading text-2xl font-extrabold tabular-nums text-foreground">{overview.jobs.running}</span>
                  <span className="ml-1 text-xs text-muted-foreground">chạy</span>
                </div>
                <div>
                  <span className={cn('font-heading text-2xl font-extrabold tabular-nums', overview.jobs.stuck > 0 ? 'text-warning' : 'text-foreground')}>
                    {overview.jobs.stuck}
                  </span>
                  <span className="ml-1 text-xs text-muted-foreground">kẹt</span>
                </div>
              </div>
              <p className="mt-2 text-xs text-text-secondary">
                Tỷ lệ retry trong kỳ: <strong className="text-foreground">{formatRate(overview.jobs.retryRate)}</strong>
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Kẹt = RUNNING quá 15 phút (ảnh chụp hiện tại).
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Lượt chạy AI trong kỳ</span>
                <Cpu className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-border bg-surface-raised px-2.5 py-2">
                  <p className="text-[11px] text-muted-foreground">Thật (real)</p>
                  <p data-testid="overview-real-ai-total" className="mt-0.5 font-heading text-lg font-bold tabular-nums text-foreground">
                    {provenanceSummary.real}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-raised px-2.5 py-2">
                  <p className="text-[11px] text-muted-foreground">Mô phỏng</p>
                  <p data-testid="overview-simulated-ai-total" className="mt-0.5 font-heading text-lg font-bold tabular-nums text-foreground">
                    {provenanceSummary.simulated}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface-raised px-2.5 py-2">
                  <p className="text-[11px] text-muted-foreground">Không rõ</p>
                  <p data-testid="overview-unknown-ai-total" className="mt-0.5 font-heading text-lg font-bold tabular-nums text-foreground">
                    {provenanceSummary.unknown}
                  </p>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                Nhóm &ldquo;không rõ&rdquo; không bao giờ gộp vào nhóm thật.
              </p>
            </article>
          </div>

          {/* Timeseries Chart + Project Snapshot Funnel */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 xl:col-span-2">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <h2 className="font-heading text-base font-semibold text-foreground">Xu hướng theo ngày</h2>
                  <p className="text-xs text-muted-foreground">
                    Kỳ trượt UTC+7; ngày đầu và cuối gồm một phần ngày.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {METRIC_OPTIONS.map((item) => {
                    const active = metric === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setMetric(item.value)}
                        className={cn(
                          'min-h-[36px] rounded-xl border px-2.5 text-xs whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          active
                            ? 'border-border-selected bg-surface-selected font-semibold text-foreground'
                            : 'border-border bg-surface-raised text-text-secondary hover:bg-surface-hover hover:text-foreground',
                        )}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4">
                {timeseriesQuery.isPending ? (
                  <AdminLoadingState label="Đang tải chuỗi thời gian…" rows={2} />
                ) : timeseriesQuery.isError ? (
                  <AdminErrorState
                    error={timeseriesQuery.error}
                    title="Chưa thể tải biểu đồ xu hướng"
                    onRetry={() => { void timeseriesQuery.refetch(); }}
                  />
                ) : (
                  <AdminTimeseriesChart metric={metric} points={chartPoints} />
                )}
              </div>
            </section>

            {/* Project status snapshot + Top error codes */}
            <div className="space-y-5">
              <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-base font-semibold text-foreground">Dự án theo trạng thái</h2>
                  <Layers className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <p className="mt-1 flex items-start gap-1.5 text-[11px] text-muted-foreground">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Đây là ảnh chụp trạng thái hiện tại, không phải lịch sử chuyển bước.</span>
                </p>

                <div className="mt-3 space-y-2">
                  {Object.keys(overview.projects.byStatus).length === 0 ? (
                    <p className="text-xs text-muted-foreground">Chưa có dự án nào.</p>
                  ) : (
                    Object.entries(overview.projects.byStatus).map(([status, count]) => (
                      <div key={status} className="flex items-center justify-between rounded-xl border border-border bg-surface-raised px-3 py-2 text-xs">
                        <span className="font-medium text-foreground">{getProjectStatusLabel(status)}</span>
                        <span className="font-mono font-semibold tabular-nums text-foreground">{count}</span>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-base font-semibold text-foreground">Top mã lỗi Job</h2>
                  <AlertTriangle className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <div className="mt-3 space-y-2">
                  {overview.jobs.topErrorCodes.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Không có lỗi job nào trong kỳ.</p>
                  ) : (
                    overview.jobs.topErrorCodes.map((item) => (
                      <div key={item.code} className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2 text-xs">
                        <span className="truncate font-mono text-destructive">{item.code}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-foreground">{item.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>

          {/* Jobs by Type Table */}
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-heading text-base font-semibold text-foreground">Hiệu năng Job theo loại</h2>
              <p className="text-xs text-muted-foreground">
                Thời gian chờ chỉ tính attempt = 1; thời gian chạy tính attempt cuối (kèm số mẫu n).
              </p>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2.5 pr-4 font-semibold">Loại Job</th>
                    <th className="py-2.5 pr-4 font-semibold">Phân bổ trạng thái</th>
                    <th className="py-2.5 pr-4 font-semibold">Tỷ lệ thành công</th>
                    <th className="py-2.5 pr-4 font-semibold">Thời gian chờ (p50 / p95)</th>
                    <th className="py-2.5 font-semibold">Thời gian chạy (p50 / p95)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {overview.jobs.byType.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-muted-foreground">
                        Chưa có dữ liệu job trong kỳ này.
                      </td>
                    </tr>
                  ) : (
                    overview.jobs.byType.map((row) => (
                      <tr key={row.jobType} className="hover:bg-surface-raised/60">
                        <td className="py-3 pr-4 font-semibold text-foreground">{getJobTypeLabel(row.jobType)}</td>
                        <td className="py-3 pr-4">
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(row.byStatus).map(([status, count]) => (
                              <span key={status} className="rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] text-text-secondary">
                                {getJobStatusLabel(status as never)}: <strong className="text-foreground tabular-nums">{count}</strong>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 pr-4 font-medium tabular-nums text-foreground">
                          {formatRate(row.successRate)}
                        </td>
                        <td className="py-3 pr-4 tabular-nums text-text-secondary">
                          {row.waitMs
                            ? `${formatLatencyMs(row.waitMs.p50)} / ${formatLatencyMs(row.waitMs.p95)} (n=${row.waitMs.sampleCount})`
                            : 'Chưa có dữ liệu'}
                        </td>
                        <td className="py-3 tabular-nums text-text-secondary">
                          {row.runMs
                            ? `${formatLatencyMs(row.runMs.p50)} / ${formatLatencyMs(row.runMs.p95)} (n=${row.runMs.sampleCount})`
                            : 'Chưa có dữ liệu'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* AI Runs Breakdown Table */}
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="font-heading text-base font-semibold text-foreground">Phân bổ AI Runs theo nguồn gốc (Provenance)</h2>
              <p className="text-xs text-muted-foreground">
                Giữ nguyên nhóm NULL; trạng thái running và không rõ được tách khỏi mẫu số tỷ lệ lỗi.
              </p>
            </div>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <th className="py-2.5 pr-3 font-semibold">Capability</th>
                    <th className="py-2.5 pr-3 font-semibold">Provider / Model</th>
                    <th className="py-2.5 pr-3 font-semibold">Nguồn gốc</th>
                    <th className="py-2.5 pr-3 font-semibold">Tổng / OK / Lỗi</th>
                    <th className="py-2.5 pr-3 font-semibold">Đang chạy / Không rõ</th>
                    <th className="py-2.5 pr-3 font-semibold">Tỷ lệ lỗi</th>
                    <th className="py-2.5 font-semibold">Độ trễ (p50 / p95)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {overview.aiRuns.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-muted-foreground">
                        Chưa có AI run nào trong kỳ này.
                      </td>
                    </tr>
                  ) : (
                    overview.aiRuns.map((row, index) => (
                      <tr key={`${row.capability ?? 'null'}-${row.provider ?? 'null'}-${row.model ?? 'null'}-${row.provenance}-${index}`} className="hover:bg-surface-raised/60">
                        <td className="py-3 pr-3 font-medium text-foreground">{row.capability ?? 'Chưa xác định'}</td>
                        <td className="py-3 pr-3 text-text-secondary">
                          <span className="font-medium text-foreground">{row.provider ?? 'Chưa xác định'}</span>
                          <span className="mx-1 text-muted-foreground">/</span>
                          <span className="font-mono text-[11px]">{row.model ?? 'Chưa xác định'}</span>
                        </td>
                        <td className="py-3 pr-3">
                          <span
                            className={cn(
                              'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                              row.provenance === 'real'
                                ? 'border-success/40 bg-success/10 text-success'
                                : row.provenance === 'simulated'
                                  ? 'border-border bg-surface-interactive text-text-secondary'
                                  : 'border-warning/40 bg-warning/10 text-warning',
                            )}
                          >
                            {row.provenance === 'real' ? 'Thật (real)' : row.provenance === 'simulated' ? 'Mô phỏng' : 'Không rõ'}
                          </span>
                        </td>
                        <td className="py-3 pr-3 tabular-nums text-foreground">
                          {row.count} / <span className="text-success">{row.succeeded}</span> / <span className="text-destructive">{row.failed}</span>
                        </td>
                        <td className="py-3 pr-3 tabular-nums text-text-secondary">
                          {row.running} / {row.unknownStatus}
                        </td>
                        <td className="py-3 pr-3 font-medium tabular-nums text-foreground">
                          {formatRate(row.failureRate)}
                        </td>
                        <td className="py-3 tabular-nums text-text-secondary">
                          {row.latencyMs
                            ? `${formatLatencyMs(row.latencyMs.p50)} / ${formatLatencyMs(row.latencyMs.p95)} (n=${row.latencyMs.sampleCount})`
                            : 'Chưa có dữ liệu'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
