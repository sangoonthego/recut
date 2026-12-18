import { useState } from 'react';
import { Info, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  formatDateTimeVi,
  getAuditActionLabel,
  isUuid,
  localDateInputToUtcIso,
} from '../model/admin-rules';
import type { AuditAction } from '../model/admin-types';
import { useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { useAdminAuditLog } from '../queries/use-admin-queries';
import { AdminPagination } from '../ui/AdminPagination';
import { AdminSelect, type AdminSelectOption } from '../ui/AdminSelect';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '../ui/AdminStates';

const AUDIT_ACTION_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Tất cả hành động' },
  { value: 'user.status_changed', label: 'Đổi trạng thái tài khoản' },
  { value: 'user.role_changed', label: 'Đổi vai trò tài khoản' },
];

export function AdminAuditLogPage() {
  const [action, setAction] = useState<AuditAction | undefined>(undefined);
  const [actorIdDraft, setActorIdDraft] = useState('');
  const [targetUserIdDraft, setTargetUserIdDraft] = useState('');
  const [actorId, setActorId] = useState<string | undefined>(undefined);
  const [targetUserId, setTargetUserId] = useState<string | undefined>(undefined);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [filterError, setFilterError] = useState<string | null>(null);

  const fromIso = fromDate ? localDateInputToUtcIso(fromDate, 'start') : undefined;
  const toIso = toDate ? localDateInputToUtcIso(toDate, 'end') : undefined;

  const auditQuery = useAdminAuditLog({
    action,
    actorId,
    targetUserId,
    from: fromIso,
    to: toIso,
    page,
    pageSize,
  });

  useAdminQueryAuthSync(auditQuery.error);

  const applyFilters = () => {
    const trimmedActor = actorIdDraft.trim();
    const trimmedTarget = targetUserIdDraft.trim();
    if (trimmedActor && !isUuid(trimmedActor)) {
      setFilterError('Actor ID phải đúng định dạng UUID.');
      return;
    }
    if (trimmedTarget && !isUuid(trimmedTarget)) {
      setFilterError('Target User ID phải đúng định dạng UUID.');
      return;
    }
    if (fromIso && toIso && fromIso >= toIso) {
      setFilterError('Ngày bắt đầu phải nhỏ hơn ngày kết thúc.');
      return;
    }
    setFilterError(null);
    setActorId(trimmedActor || undefined);
    setTargetUserId(trimmedTarget || undefined);
    setPage(1);
  };

  const resetFilters = () => {
    setAction(undefined);
    setActorIdDraft('');
    setTargetUserIdDraft('');
    setActorId(undefined);
    setTargetUserId(undefined);
    setFromDate('');
    setToDate('');
    setFilterError(null);
    setPage(1);
  };

  return (
    <div data-testid="admin-audit-page" className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
          <div className="space-y-1">
            <label htmlFor="admin-audit-action" className="text-xs font-semibold text-text-secondary">Hành động</label>
            <AdminSelect
              id="admin-audit-action"
              ariaLabel="Hành động"
              size="sm"
              value={action ?? ''}
              options={AUDIT_ACTION_OPTIONS}
              onChange={(next) => {
                setAction((next as AuditAction) || undefined);
                setPage(1);
              }}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="admin-audit-actor" className="text-xs font-semibold text-text-secondary">Admin ID (UUID)</label>
            <Input
              id="admin-audit-actor"
              value={actorIdDraft}
              onChange={(event) => setActorIdDraft(event.target.value)}
              placeholder="UUID người thực hiện"
              className="min-h-[44px] rounded-xl border-border bg-surface-interactive font-mono text-xs sm:min-h-10"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="admin-audit-target" className="text-xs font-semibold text-text-secondary">Target User ID</label>
            <Input
              id="admin-audit-target"
              value={targetUserIdDraft}
              onChange={(event) => setTargetUserIdDraft(event.target.value)}
              placeholder="UUID tài khoản đích"
              className="min-h-[44px] rounded-xl border-border bg-surface-interactive font-mono text-xs sm:min-h-10"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="admin-audit-from" className="text-xs font-semibold text-text-secondary">Từ ngày (UTC+7)</label>
            <Input
              id="admin-audit-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
              className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-xs sm:min-h-10"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="admin-audit-to" className="text-xs font-semibold text-text-secondary">Đến ngày (UTC+7)</label>
            <Input
              id="admin-audit-to"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
              className="min-h-[44px] rounded-xl border-border bg-surface-interactive text-xs sm:min-h-10"
            />
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={applyFilters} className="min-h-[44px] flex-1 sm:min-h-10">
              Áp dụng lọc
            </Button>
            <Button type="button" variant="outline" size="icon" onClick={resetFilters} aria-label="Xóa bộ lọc nhật ký" className="min-h-[44px] min-w-[44px] sm:min-h-10 sm:min-w-10">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        {filterError ? <p role="alert" className="text-xs text-destructive">{filterError}</p> : null}

        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Nhật ký tài khoản là bảng append-only được bảo vệ tại DB. Sự kiện thay đổi API key AI được ghi ở bảng riêng và chưa có endpoint lịch sử công khai trong Mốc A.
          </span>
        </p>
      </div>

      {auditQuery.isPending ? (
        <AdminLoadingState label="Đang tải nhật ký quản trị…" rows={5} />
      ) : auditQuery.isError ? (
        <AdminErrorState error={auditQuery.error} title="Không thể tải nhật ký quản trị" onRetry={() => { void auditQuery.refetch(); }} />
      ) : auditQuery.data ? (
        <>
          {auditQuery.data.items.length === 0 ? (
            <AdminEmptyState title="Chưa có bản ghi nhật ký nào khớp bộ lọc" />
          ) : (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[840px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-raised/60 text-muted-foreground">
                      <th className="px-4 py-3 font-semibold">Thời điểm</th>
                      <th className="px-4 py-3 font-semibold">Người thực hiện</th>
                      <th className="px-4 py-3 font-semibold">Hành động</th>
                      <th className="px-4 py-3 font-semibold">Tài khoản đích</th>
                      <th className="px-4 py-3 font-semibold">Trước → Sau</th>
                      <th className="px-4 py-3 font-semibold">Lý do</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {auditQuery.data.items.map((entry) => (
                      <tr key={entry.id} className="hover:bg-surface-raised/60">
                        <td className="px-4 py-3 tabular-nums text-text-secondary">
                          {formatDateTimeVi(entry.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          {entry.actorKind === 'system' ? (
                            <span className="inline-flex rounded-md border border-border bg-surface-interactive px-2 py-0.5 text-[11px] font-semibold text-foreground">
                              Hệ thống (CLI)
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-foreground">{entry.actorId ?? '—'}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-foreground">
                          {getAuditActionLabel(entry.action)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-text-secondary">
                          {entry.targetUserId ?? '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-foreground">
                          {JSON.stringify(entry.before)} → {JSON.stringify(entry.after)}
                        </td>
                        <td className="px-4 py-3 max-w-xs break-words text-foreground">
                          <p>{entry.reason}</p>
                          {entry.requestId ? (
                            <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">req: {entry.requestId}</p>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <AdminPagination
            page={auditQuery.data.page}
            pageSize={auditQuery.data.pageSize}
            total={auditQuery.data.total}
            itemCount={auditQuery.data.items.length}
            onPageChange={setPage}
            onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
          />
        </>
      ) : null}
    </div>
  );
}
