import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Info, Lock, Shield, Unlock, UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { normalizeUnknownError } from '@/api/errors';
import { cn } from '@/lib/utils';
import {
  formatDateTimeVi,
  getAuditActionLabel,
  getProjectStatusLabel,
  getRoleLabel,
  getUserStatusLabel,
} from '../model/admin-rules';
import { useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { useAdminAuditLog, useAdminUserDetail } from '../queries/use-admin-queries';
import { useMe } from '../queries/use-me';
import { AdminErrorState, AdminLoadingState } from '../ui/AdminStates';
import { AdminUserRoleDialog, AdminUserStatusDialog } from '../ui/AdminUserDialogs';

export function AdminUserDetailPage() {
  const { userId = '' } = useParams<{ userId: string }>();
  const meQuery = useMe({ enabled: true });
  const detailQuery = useAdminUserDetail(userId);
  const auditQuery = useAdminAuditLog(
    { targetUserId: userId, page: 1, pageSize: 20 },
    { enabled: Boolean(detailQuery.data) },
  );

  useAdminQueryAuthSync(detailQuery.error ?? auditQuery.error);

  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);

  const normalizedError = detailQuery.error ? normalizeUnknownError(detailQuery.error) : null;

  return (
    <div data-testid="admin-user-detail-page" className="space-y-5">
      <div>
        <Link
          to="/app/admin/users"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-surface-hover sm:min-h-9"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Quay lại danh sách người dùng
        </Link>
      </div>

      {detailQuery.isPending ? (
        <AdminLoadingState label="Đang tải chi tiết người dùng…" rows={4} />
      ) : detailQuery.isError ? (
        normalizedError?.status === 404 || normalizedError?.code === 'NOT_FOUND' ? (
          <div
            data-testid="admin-user-not-found"
            className="flex flex-col items-center justify-center rounded-2xl border border-border bg-card px-6 py-12 text-center"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-raised text-muted-foreground">
              <UserX className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 font-heading text-base font-semibold text-foreground">
              Không tìm thấy người dùng
            </h2>
            <p className="mt-1 max-w-md text-xs text-text-secondary">
              Tài khoản với ID <span className="font-mono">{userId}</span> không tồn tại trong hệ thống.
            </p>
          </div>
        ) : normalizedError?.status === 422 || normalizedError?.code === 'VALIDATION_ERROR' ? (
          <div
            data-testid="admin-user-invalid-id"
            role="alert"
            className="rounded-2xl border border-warning/40 bg-card p-5 text-sm text-foreground"
          >
            <p className="font-semibold">ID người dùng không hợp lệ</p>
            <p className="mt-1 text-xs text-text-secondary">
              Giá trị <span className="font-mono">{userId}</span> không đúng định dạng UUID hợp lệ.
            </p>
          </div>
        ) : (
          <AdminErrorState
            error={detailQuery.error}
            title="Không thể tải chi tiết người dùng"
            onRetry={() => { void detailQuery.refetch(); }}
          />
        )
      ) : detailQuery.data ? (
        (() => {
          const user = detailQuery.data;
          const isSelf = meQuery.data?.id === user.id;

          return (
            <>
              {/* Profile & Actions Card */}
              <section className="rounded-2xl border border-border bg-card p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-heading text-xl font-bold text-foreground break-all">{user.email}</h2>
                      <span
                        className={cn(
                          'inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold',
                          user.role === 'admin'
                            ? 'border-primary/40 bg-primary/10 text-primary'
                            : 'border-border bg-surface-interactive text-foreground',
                        )}
                      >
                        {getRoleLabel(user.role)}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold',
                          user.status === 'active'
                            ? 'border-success/40 bg-success/10 text-success'
                            : 'border-destructive/40 bg-destructive/10 text-destructive',
                        )}
                      >
                        {getUserStatusLabel(user.status)}
                      </span>
                    </div>

                    <p className="text-sm text-text-secondary">
                      {user.fullName || 'Chưa cập nhật họ tên'} · ID: <span className="font-mono text-xs">{user.id}</span>
                    </p>

                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-text-secondary">
                      <span>Ngày tạo: <strong className="text-foreground">{formatDateTimeVi(user.createdAt)}</strong></span>
                      <span>Hoạt động gần nhất: <strong className="text-foreground">{formatDateTimeVi(user.lastActivityAt)}</strong></span>
                    </div>

                    <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Hoạt động gần nhất là lần tạo job gần nhất, không phải lần đăng nhập cuối.</span>
                    </p>
                  </div>

                  {/* Admin write actions */}
                  <div className="flex flex-col gap-2 lg:items-end">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={user.status === 'active' ? 'destructive' : 'secondary'}
                        disabled={isSelf}
                        onClick={() => setStatusDialogOpen(true)}
                        className="min-h-[44px] gap-1.5 sm:min-h-9"
                      >
                        {user.status === 'active' ? (
                          <>
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            Khóa tài khoản
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                            Mở khóa tài khoản
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        disabled={isSelf}
                        onClick={() => setRoleDialogOpen(true)}
                        className="min-h-[44px] gap-1.5 sm:min-h-9"
                      >
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                        Đổi quyền
                      </Button>
                    </div>
                    {isSelf ? (
                      <p className="text-xs text-muted-foreground">
                        Bạn không thể tự khóa hoặc tự đổi quyền tài khoản của chính mình.
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* Activity Summary Cards */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <section className="rounded-2xl border border-border bg-card p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dự án ({user.projectCount})</h3>
                  <div className="mt-3 space-y-1.5">
                    {Object.keys(user.projectsByStatus).length === 0 ? (
                      <p className="text-xs text-muted-foreground">Chưa có dự án nào.</p>
                    ) : (
                      Object.entries(user.projectsByStatus).map(([status, count]) => (
                        <div key={status} className="flex items-center justify-between text-xs">
                          <span className="text-text-secondary">{getProjectStatusLabel(status)}</span>
                          <span className="font-mono font-semibold tabular-nums text-foreground">{count}</span>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="rounded-2xl border border-border bg-card p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Jobs</h3>
                  <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-foreground">{user.jobs.total}</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    Lỗi cuối: <strong className="text-destructive tabular-nums">{user.jobs.failed}</strong>
                  </p>
                </section>

                <section className="rounded-2xl border border-border bg-card p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">AI Runs</h3>
                  <p className="mt-2 font-heading text-2xl font-extrabold tabular-nums text-foreground">{user.aiRuns.total}</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    Thất bại: <strong className="text-destructive tabular-nums">{user.aiRuns.failed}</strong>
                  </p>
                </section>
              </div>

              {/* Embedded User Audit History */}
              <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
                <h3 className="font-heading text-base font-semibold text-foreground">
                  Lịch sử quản trị của tài khoản này
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Ghi nhận từ nhật ký quản trị chỉ đọc (append-only).
                </p>

                <div className="mt-3">
                  {auditQuery.isPending ? (
                    <AdminLoadingState label="Đang tải lịch sử quản trị…" rows={2} />
                  ) : auditQuery.isError ? (
                    <AdminErrorState
                      error={auditQuery.error}
                      title="Không thể tải lịch sử quản trị"
                      onRetry={() => { void auditQuery.refetch(); }}
                    />
                  ) : auditQuery.data && auditQuery.data.items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border bg-surface-raised px-4 py-6 text-center text-xs text-muted-foreground">
                      Chưa có thao tác quản trị nào trên tài khoản này.
                    </p>
                  ) : auditQuery.data ? (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-border text-muted-foreground">
                            <th className="py-2 pr-3 font-semibold">Thời điểm</th>
                            <th className="py-2 pr-3 font-semibold">Người thực hiện</th>
                            <th className="py-2 pr-3 font-semibold">Hành động</th>
                            <th className="py-2 pr-3 font-semibold">Thay đổi</th>
                            <th className="py-2 font-semibold">Lý do</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {auditQuery.data.items.map((entry) => (
                            <tr key={entry.id}>
                              <td className="py-2.5 pr-3 tabular-nums text-text-secondary">
                                {formatDateTimeVi(entry.createdAt)}
                              </td>
                              <td className="py-2.5 pr-3">
                                {entry.actorKind === 'system' ? (
                                  <span className="rounded-md border border-border bg-surface-interactive px-2 py-0.5 text-[11px] font-semibold">
                                    Hệ thống (CLI)
                                  </span>
                                ) : (
                                  <span className="font-mono text-[11px] text-foreground">{entry.actorId}</span>
                                )}
                              </td>
                              <td className="py-2.5 pr-3 font-medium text-foreground">
                                {getAuditActionLabel(entry.action)}
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[11px] text-text-secondary">
                                {JSON.stringify(entry.before)} → {JSON.stringify(entry.after)}
                              </td>
                              <td className="py-2.5 text-foreground break-words">{entry.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              </section>

              <AdminUserStatusDialog
                open={statusDialogOpen}
                onOpenChange={setStatusDialogOpen}
                user={user}
              />
              <AdminUserRoleDialog
                open={roleDialogOpen}
                onOpenChange={setRoleDialogOpen}
                user={user}
              />
            </>
          );
        })()
      ) : null}
    </div>
  );
}
