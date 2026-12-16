import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import {
  formatDateTimeVi,
  formatLatencyMs,
  getAiRunStatusLabel,
  getJobStatusLabel,
  getJobTypeLabel,
  isUuid,
  localDateInputToUtcIso,
} from '../model/admin-rules';
import type { AdminAiRunStatus, AdminJobStatus, AdminJobType } from '../model/admin-types';
import { useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { useAdminAiRuns, useAdminJobs } from '../queries/use-admin-queries';
import { AdminPagination } from '../ui/AdminPagination';
import { AdminSelect, type AdminSelectOption } from '../ui/AdminSelect';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '../ui/AdminStates';

const JOB_TYPE_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Tất cả loại' },
  { value: 'PRODUCT_PROFILE', label: 'Hồ sơ sản phẩm' },
  { value: 'CREATIVE_ANGLE', label: 'Creative Angle' },
  { value: 'CONTROL_SCRIPT', label: 'Control Script' },
];

const JOB_STATUS_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'QUEUED', label: 'Đang chờ' },
  { value: 'RUNNING', label: 'Đang chạy' },
  { value: 'SUCCEEDED', label: 'Thành công' },
  { value: 'FAILED_RETRYABLE', label: 'Lỗi (có thể thử lại)' },
  { value: 'FAILED_FINAL', label: 'Lỗi cuối' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

const RUN_STATUS_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Tất cả (gồm trạng thái NULL)' },
  { value: 'succeeded', label: 'Thành công' },
  { value: 'failed', label: 'Thất bại' },
  { value: 'running', label: 'Đang chạy' },
];

export function AdminOperationsPage() {
  const [activeTab, setActiveTab] = useState<'jobs' | 'ai-runs'>('jobs');

  // Jobs filter state
  const [jobType, setJobType] = useState<AdminJobType | undefined>(undefined);
  const [jobStatus, setJobStatus] = useState<AdminJobStatus | undefined>(undefined);
  const [jobUserIdDraft, setJobUserIdDraft] = useState('');
  const [jobUserId, setJobUserId] = useState<string | undefined>(undefined);
  const [jobFromDate, setJobFromDate] = useState('');
  const [jobToDate, setJobToDate] = useState('');
  const [jobPage, setJobPage] = useState(1);
  const [jobPageSize, setJobPageSize] = useState(20);
  const [jobFilterError, setJobFilterError] = useState<string | null>(null);

  // AI Runs filter state
  const [capabilityDraft, setCapabilityDraft] = useState('');
  const [capability, setCapability] = useState<string | undefined>(undefined);
  const [providerDraft, setProviderDraft] = useState('');
  const [provider, setProvider] = useState<string | undefined>(undefined);
  const [runStatus, setRunStatus] = useState<AdminAiRunStatus | undefined>(undefined);
  const [runFromDate, setRunFromDate] = useState('');
  const [runToDate, setRunToDate] = useState('');
  const [runPage, setRunPage] = useState(1);
  const [runPageSize, setRunPageSize] = useState(20);
  const [runFilterError, setRunFilterError] = useState<string | null>(null);

  const jobFromIso = jobFromDate ? localDateInputToUtcIso(jobFromDate, 'start') : undefined;
  const jobToIso = jobToDate ? localDateInputToUtcIso(jobToDate, 'end') : undefined;
  const runFromIso = runFromDate ? localDateInputToUtcIso(runFromDate, 'start') : undefined;
  const runToIso = runToDate ? localDateInputToUtcIso(runToDate, 'end') : undefined;

  const jobsQuery = useAdminJobs({
    type: jobType,
    status: jobStatus,
    userId: jobUserId,
    from: jobFromIso,
    to: jobToIso,
    page: jobPage,
    pageSize: jobPageSize,
  });

  const aiRunsQuery = useAdminAiRuns({
    capability,
    provider,
    status: runStatus,
    from: runFromIso,
    to: runToIso,
    page: runPage,
    pageSize: runPageSize,
  });

  useAdminQueryAuthSync(jobsQuery.error ?? aiRunsQuery.error);

  const applyJobFilters = () => {
    const trimmedUser = jobUserIdDraft.trim();
    if (trimmedUser && !isUuid(trimmedUser)) {
      setJobFilterError('User ID phải đúng định dạng UUID.');
      return;
    }
    if (jobFromIso && jobToIso && jobFromIso >= jobToIso) {
      setJobFilterError('Ngày bắt đầu phải nhỏ hơn ngày kết thúc.');
      return;
    }
    setJobFilterError(null);
    setJobUserId(trimmedUser || undefined);
    setJobPage(1);
  };

  const resetJobFilters = () => {
    setJobType(undefined);
    setJobStatus(undefined);
    setJobUserIdDraft('');
    setJobUserId(undefined);
    setJobFromDate('');
    setJobToDate('');
    setJobFilterError(null);
    setJobPage(1);
  };

  const applyRunFilters = () => {
    if (runFromIso && runToIso && runFromIso >= runToIso) {
      setRunFilterError('Ngày bắt đầu phải nhỏ hơn ngày kết thúc.');
      return;
    }
    setRunFilterError(null);
    setCapability(capabilityDraft.trim() || undefined);
    setProvider(providerDraft.trim() || undefined);
    setRunPage(1);
  };

  const resetRunFilters = () => {
    setCapabilityDraft('');
    setCapability(undefined);
    setProviderDraft('');
    setProvider(undefined);
    setRunStatus(undefined);
    setRunFromDate('');
    setRunToDate('');
    setRunFilterError(null);
    setRunPage(1);
  };

  return (
    <div data-testid="admin-operations-page" className="space-y-4">
      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'jobs' | 'ai-runs')}>
        <TabsList className="h-auto rounded-xl border border-border bg-card p-1">
          <TabsTrigger
            value="jobs"
            className="min-h-[40px] rounded-lg px-4 text-xs font-semibold data-[state=active]:bg-surface-selected data-[state=active]:text-foreground sm:min-h-9"
          >
            Jobs toàn hệ thống
          </TabsTrigger>
          <TabsTrigger
            value="ai-runs"
            className="min-h-[40px] rounded-lg px-4 text-xs font-semibold data-[state=active]:bg-surface-selected data-[state=active]:text-foreground sm:min-h-9"
          >
            AI Runs
          </TabsTrigger>
        </TabsList>

        {/* Jobs Tab */}
        <TabsContent value="jobs" className="mt-4 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
              <div className="space-y-1">
                <label htmlFor="admin-job-type" className="text-xs font-semibold text-text-secondary">Loại job</label>
                <AdminSelect
                  id="admin-job-type"
                  ariaLabel="Loại job"
                  size="sm"
                  value={jobType ?? ''}
                  options={JOB_TYPE_OPTIONS}
                  onChange={(next) => {
                    setJobType((next as AdminJobType) || undefined);
                    setJobPage(1);
                  }}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-job-status" className="text-xs font-semibold text-text-secondary">Trạng thái</label>
                <AdminSelect
                  id="admin-job-status"
                  ariaLabel="Trạng thái job"
                  size="sm"
                  value={jobStatus ?? ''}
                  options={JOB_STATUS_OPTIONS}
                  onChange={(next) => {
                    setJobStatus((next as AdminJobStatus) || undefined);
                    setJobPage(1);
                  }}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-job-userid" className="text-xs font-semibold text-text-secondary">User ID (UUID)</label>
                <Input
                  id="admin-job-userid"
                  value={jobUserIdDraft}
                  onChange={(event) => setJobUserIdDraft(event.target.value)}
                  placeholder="UUID chủ sở hữu"
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive font-mono text-xs sm:min-h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-job-from" className="text-xs font-semibold text-text-secondary">Từ ngày (UTC+7)</label>
                <Input
                  id="admin-job-from"
                  type="date"
                  value={jobFromDate}
                  onChange={(event) => setJobFromDate(event.target.value)}
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-xs sm:min-h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-job-to" className="text-xs font-semibold text-text-secondary">Đến ngày (UTC+7)</label>
                <Input
                  id="admin-job-to"
                  type="date"
                  value={jobToDate}
                  onChange={(event) => setJobToDate(event.target.value)}
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-xs sm:min-h-10"
                />
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={applyJobFilters} className="min-h-[44px] flex-1 sm:min-h-10">
                  Lọc Jobs
                </Button>
                <Button type="button" variant="outline" size="icon" onClick={resetJobFilters} aria-label="Xóa lọc job" className="min-h-[44px] min-w-[44px] sm:min-h-10 sm:min-w-10">
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {jobFilterError ? <p role="alert" className="text-xs text-destructive">{jobFilterError}</p> : null}
            <p className="text-[11px] text-muted-foreground">
              Chỉ hiển thị metadata vận hành (không chứa payload/kết quả, không hỗ trợ retry/cancel job của người dùng khác).
            </p>
          </div>

          {jobsQuery.isPending ? (
            <AdminLoadingState label="Đang tải danh sách Jobs…" rows={5} />
          ) : jobsQuery.isError ? (
            <AdminErrorState error={jobsQuery.error} title="Không thể tải danh sách Jobs" onRetry={() => { void jobsQuery.refetch(); }} />
          ) : jobsQuery.data ? (
            <>
              {jobsQuery.data.items.length === 0 ? (
                <AdminEmptyState title="Chưa có Job nào khớp bộ lọc" />
              ) : (
                <div className="rounded-2xl border border-border bg-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-border bg-surface-raised/60 text-muted-foreground">
                          <th className="px-4 py-3 font-semibold">Loại Job</th>
                          <th className="px-4 py-3 font-semibold">Trạng thái / Giai đoạn</th>
                          <th className="px-4 py-3 font-semibold">Attempt</th>
                          <th className="px-4 py-3 font-semibold">Mã lỗi</th>
                          <th className="px-4 py-3 font-semibold">Project / Chủ sở hữu</th>
                          <th className="px-4 py-3 font-semibold">Tạo lúc</th>
                          <th className="px-4 py-3 font-semibold">Hoàn tất</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {jobsQuery.data.items.map((job) => (
                          <tr key={job.id} className="hover:bg-surface-raised/60">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-foreground">{getJobTypeLabel(job.jobType)}</p>
                              <p className="font-mono text-[10px] text-muted-foreground">{job.id}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                  job.status === 'SUCCEEDED'
                                    ? 'border-success/40 bg-success/10 text-success'
                                    : job.status === 'FAILED_FINAL'
                                      ? 'border-destructive/40 bg-destructive/10 text-destructive'
                                      : job.status === 'FAILED_RETRYABLE' || job.status === 'RUNNING'
                                        ? 'border-warning/40 bg-warning/10 text-warning'
                                        : 'border-border bg-surface-interactive text-text-secondary',
                                )}
                              >
                                {getJobStatusLabel(job.status)}
                              </span>
                              {job.stage ? <p className="mt-0.5 text-[11px] text-muted-foreground">{job.stage}</p> : null}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-foreground">
                              {job.attempt} / {job.maxAttempts}
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-destructive">
                              {job.errorCode ?? '—'}
                            </td>
                            <td className="px-4 py-3 font-mono text-[10px] text-text-secondary">
                              <p>P: {job.projectId}</p>
                              <p>U: {job.ownerUserId}</p>
                            </td>
                            <td className="px-4 py-3 tabular-nums text-text-secondary">{formatDateTimeVi(job.createdAt)}</td>
                            <td className="px-4 py-3 tabular-nums text-text-secondary">{formatDateTimeVi(job.completedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <AdminPagination
                page={jobsQuery.data.page}
                pageSize={jobsQuery.data.pageSize}
                total={jobsQuery.data.total}
                itemCount={jobsQuery.data.items.length}
                onPageChange={setJobPage}
                onPageSizeChange={(size) => { setJobPageSize(size); setJobPage(1); }}
              />
            </>
          ) : null}
        </TabsContent>

        {/* AI Runs Tab */}
        <TabsContent value="ai-runs" className="mt-4 space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
              <div className="space-y-1">
                <label htmlFor="admin-run-capability" className="text-xs font-semibold text-text-secondary">Capability (khớp chính xác)</label>
                <Input
                  id="admin-run-capability"
                  value={capabilityDraft}
                  onChange={(event) => setCapabilityDraft(event.target.value)}
                  placeholder="control-script"
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive font-mono text-xs sm:min-h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-run-provider" className="text-xs font-semibold text-text-secondary">Provider (khớp chính xác)</label>
                <Input
                  id="admin-run-provider"
                  value={providerDraft}
                  onChange={(event) => setProviderDraft(event.target.value)}
                  placeholder="groq, xkiro, fake…"
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive font-mono text-xs sm:min-h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-run-status" className="text-xs font-semibold text-text-secondary">Trạng thái</label>
                <AdminSelect
                  id="admin-run-status"
                  ariaLabel="Trạng thái AI run"
                  size="sm"
                  value={runStatus ?? ''}
                  options={RUN_STATUS_OPTIONS}
                  onChange={(next) => {
                    setRunStatus((next as AdminAiRunStatus) || undefined);
                    setRunPage(1);
                  }}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-run-from" className="text-xs font-semibold text-text-secondary">Từ ngày (UTC+7)</label>
                <Input
                  id="admin-run-from"
                  type="date"
                  value={runFromDate}
                  onChange={(event) => setRunFromDate(event.target.value)}
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-xs sm:min-h-10"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-run-to" className="text-xs font-semibold text-text-secondary">Đến ngày (UTC+7)</label>
                <Input
                  id="admin-run-to"
                  type="date"
                  value={runToDate}
                  onChange={(event) => setRunToDate(event.target.value)}
                  className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-xs sm:min-h-10"
                />
              </div>

              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={applyRunFilters} className="min-h-[44px] flex-1 sm:min-h-10">
                  Lọc AI Runs
                </Button>
                <Button type="button" variant="outline" size="icon" onClick={resetRunFilters} aria-label="Xóa lọc AI run" className="min-h-[44px] min-w-[44px] sm:min-h-10 sm:min-w-10">
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>

            {runFilterError ? <p role="alert" className="text-xs text-destructive">{runFilterError}</p> : null}
            <p className="text-[11px] text-muted-foreground">
              Chỉ hiển thị metadata kỹ thuật — không lộ prompt, kết quả đầu ra hay API key.
            </p>
          </div>

          {aiRunsQuery.isPending ? (
            <AdminLoadingState label="Đang tải danh sách AI Runs…" rows={5} />
          ) : aiRunsQuery.isError ? (
            <AdminErrorState error={aiRunsQuery.error} title="Không thể tải danh sách AI Runs" onRetry={() => { void aiRunsQuery.refetch(); }} />
          ) : aiRunsQuery.data ? (
            <>
              {aiRunsQuery.data.items.length === 0 ? (
                <AdminEmptyState title="Chưa có AI Run nào khớp bộ lọc" />
              ) : (
                <div className="rounded-2xl border border-border bg-card overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[840px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-border bg-surface-raised/60 text-muted-foreground">
                          <th className="px-4 py-3 font-semibold">Capability</th>
                          <th className="px-4 py-3 font-semibold">Provider / Model</th>
                          <th className="px-4 py-3 font-semibold">Nguồn gốc</th>
                          <th className="px-4 py-3 font-semibold">Trạng thái</th>
                          <th className="px-4 py-3 font-semibold">Độ trễ</th>
                          <th className="px-4 py-3 font-semibold">Mã lỗi</th>
                          <th className="px-4 py-3 font-semibold">Thời điểm</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {aiRunsQuery.data.items.map((run) => (
                          <tr key={run.id} className="hover:bg-surface-raised/60">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-foreground">{run.capability ?? 'Chưa xác định'}</p>
                              <p className="font-mono text-[10px] text-muted-foreground">{run.promptVersion ?? '—'}</p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-foreground">{run.provider ?? 'Chưa xác định'}</p>
                              <p className="font-mono text-[11px] text-muted-foreground">{run.model ?? 'Chưa xác định'}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={cn(
                                  'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                                  run.provenance === 'real'
                                    ? 'border-success/40 bg-success/10 text-success'
                                    : run.provenance === 'simulated'
                                      ? 'border-border bg-surface-interactive text-text-secondary'
                                      : 'border-warning/40 bg-warning/10 text-warning',
                                )}
                              >
                                {run.provenance === 'real'
                                  ? 'Thật (real)'
                                  : run.provenance === 'simulated'
                                    ? 'Mô phỏng (simulated)'
                                    : 'Không rõ (unknown)'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-foreground">{getAiRunStatusLabel(run.status)}</td>
                            <td className="px-4 py-3 font-mono tabular-nums text-text-secondary">{formatLatencyMs(run.latencyMs)}</td>
                            <td className="px-4 py-3 font-mono text-[11px] text-destructive">{run.errorCode ?? '—'}</td>
                            <td className="px-4 py-3 tabular-nums text-text-secondary">{formatDateTimeVi(run.createdAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <AdminPagination
                page={aiRunsQuery.data.page}
                pageSize={aiRunsQuery.data.pageSize}
                total={aiRunsQuery.data.total}
                itemCount={aiRunsQuery.data.items.length}
                onPageChange={setRunPage}
                onPageSizeChange={(size) => { setRunPageSize(size); setRunPage(1); }}
              />
            </>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
