import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  formatDateTimeVi,
  getRoleLabel,
  getUserStatusLabel,
} from '../model/admin-rules';
import type { AdminUserSort, UserRole, UserStatus } from '../model/admin-types';
import { useAdminQueryAuthSync } from '../queries/use-admin-auth-effect';
import { useAdminUsers } from '../queries/use-admin-queries';
import { AdminPagination } from '../ui/AdminPagination';
import { AdminSelect, type AdminSelectOption } from '../ui/AdminSelect';
import { AdminEmptyState, AdminErrorState, AdminLoadingState } from '../ui/AdminStates';

const ROLE_FILTER_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Tất cả vai trò' },
  { value: 'marketer', label: 'Marketer' },
  { value: 'admin', label: 'Admin' },
  { value: 'reviewer', label: 'Reviewer' },
];

const STATUS_FILTER_OPTIONS: readonly AdminSelectOption[] = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'disabled', label: 'Đã khóa' },
];

const SORT_OPTIONS: readonly AdminSelectOption[] = [
  { value: 'createdAt_desc', label: 'Mới tạo nhất' },
  { value: 'createdAt_asc', label: 'Tạo cũ nhất' },
  { value: 'email_asc', label: 'Email A → Z' },
  { value: 'lastActivityAt_desc', label: 'Hoạt động gần nhất' },
];

export function AdminUsersPage() {
  const [searchDraft, setSearchDraft] = useState('');
  const [q, setQ] = useState<string | undefined>(undefined);
  const [role, setRole] = useState<UserRole | undefined>(undefined);
  const [status, setStatus] = useState<UserStatus | undefined>(undefined);
  const [sort, setSort] = useState<AdminUserSort>('createdAt_desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const usersQuery = useAdminUsers({ q, role, status, sort, page, pageSize });
  useAdminQueryAuthSync(usersQuery.error);

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = searchDraft.trim();
    setQ(trimmed.length > 0 ? trimmed : undefined);
    setPage(1);
  };

  const handleReset = () => {
    setSearchDraft('');
    setQ(undefined);
    setRole(undefined);
    setStatus(undefined);
    setSort('createdAt_desc');
    setPage(1);
  };

  return (
    <div data-testid="admin-users-page" className="space-y-4">
      {/* Filter Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-card p-4 md:grid-cols-12 md:items-end"
      >
        <div className="space-y-1 md:col-span-4">
          <label htmlFor="admin-users-search" className="text-xs font-semibold text-text-secondary">
            Tìm theo email hoặc tên
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id="admin-users-search"
              aria-label="Tìm kiếm người dùng"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Ví dụ: linh@beauty.vn"
              className="min-h-[44px] rounded-xl border-border bg-surface-interactive pl-9 text-sm sm:min-h-10"
            />
          </div>
        </div>

        <div className="space-y-1 md:col-span-2">
          <label htmlFor="admin-users-role" className="text-xs font-semibold text-text-secondary">
            Vai trò
          </label>
          <AdminSelect
            id="admin-users-role"
            ariaLabel="Lọc theo vai trò"
            size="sm"
            value={role ?? ''}
            options={ROLE_FILTER_OPTIONS}
            onChange={(next) => {
              const value = next as UserRole | '';
              setRole(value || undefined);
              setPage(1);
            }}
          />
        </div>

        <div className="space-y-1 md:col-span-2">
          <label htmlFor="admin-users-status" className="text-xs font-semibold text-text-secondary">
            Trạng thái
          </label>
          <AdminSelect
            id="admin-users-status"
            ariaLabel="Lọc theo trạng thái"
            size="sm"
            value={status ?? ''}
            options={STATUS_FILTER_OPTIONS}
            onChange={(next) => {
              const value = next as UserStatus | '';
              setStatus(value || undefined);
              setPage(1);
            }}
          />
        </div>

        <div className="space-y-1 md:col-span-2">
          <label htmlFor="admin-users-sort" className="text-xs font-semibold text-text-secondary">
            Sắp xếp
          </label>
          <AdminSelect
            id="admin-users-sort"
            ariaLabel="Sắp xếp người dùng"
            size="sm"
            value={sort}
            options={SORT_OPTIONS}
            onChange={(next) => {
              setSort(next as AdminUserSort);
              setPage(1);
            }}
          />
        </div>

        <div className="flex items-center gap-2 md:col-span-2">
          <Button type="submit" variant="secondary" className="min-h-[44px] flex-1 sm:min-h-10">
            Áp dụng lọc
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={handleReset}
            aria-label="Xóa bộ lọc"
            title="Xóa bộ lọc"
            className="min-h-[44px] min-w-[44px] sm:min-h-10 sm:min-w-10"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </form>

      {usersQuery.isPending ? (
        <AdminLoadingState label="Đang tải danh sách người dùng…" rows={6} />
      ) : usersQuery.isError ? (
        <AdminErrorState
          error={usersQuery.error}
          title="Không thể tải danh sách người dùng"
          onRetry={() => { void usersQuery.refetch(); }}
        />
      ) : usersQuery.data ? (
        <>
          {usersQuery.data.items.length === 0 ? (
            <AdminEmptyState
              title="Không có người dùng nào khớp bộ lọc"
              description="Thử xóa bộ lọc tìm kiếm hoặc kiểm tra trang phân trang."
              action={
                (q || role || status || page > 1) ? (
                  <Button type="button" variant="outline" onClick={handleReset}>
                    Đặt lại bộ lọc
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-raised/60 text-muted-foreground">
                      <th className="px-4 py-3 font-semibold">Email & Họ tên</th>
                      <th className="px-4 py-3 font-semibold">Vai trò</th>
                      <th className="px-4 py-3 font-semibold">Trạng thái</th>
                      <th className="px-4 py-3 font-semibold">Dự án</th>
                      <th className="px-4 py-3 font-semibold">Ngày tạo</th>
                      <th className="px-4 py-3 font-semibold">Hoạt động gần nhất</th>
                      <th className="px-4 py-3 text-right font-semibold">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {usersQuery.data.items.map((user) => (
                      <tr key={user.id} className="hover:bg-surface-raised/60 transition-colors">
                        <td className="px-4 py-3">
                          <Link
                            to={`/app/admin/users/${user.id}`}
                            className="font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                          >
                            {user.email}
                          </Link>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            {user.fullName || 'Chưa cập nhật họ tên'}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                              user.role === 'admin'
                                ? 'border-primary/40 bg-primary/10 text-primary'
                                : 'border-border bg-surface-interactive text-foreground',
                            )}
                          >
                            {getRoleLabel(user.role)}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                              user.status === 'active'
                                ? 'border-success/40 bg-success/10 text-success'
                                : 'border-destructive/40 bg-destructive/10 text-destructive',
                            )}
                          >
                            <span
                              className={cn('h-1.5 w-1.5 rounded-full', user.status === 'active' ? 'bg-success' : 'bg-destructive')}
                              aria-hidden="true"
                            />
                            {getUserStatusLabel(user.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-foreground">{user.projectCount}</td>
                        <td className="px-4 py-3 tabular-nums text-text-secondary">{formatDateTimeVi(user.createdAt)}</td>
                        <td className="px-4 py-3 tabular-nums text-text-secondary">{formatDateTimeVi(user.lastActivityAt)}</td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/app/admin/users/${user.id}`}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-border bg-surface-interactive px-2.5 text-xs font-medium text-foreground hover:bg-surface-hover"
                          >
                            Xem
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <AdminPagination
            page={usersQuery.data.page}
            pageSize={usersQuery.data.pageSize}
            total={usersQuery.data.total}
            itemCount={usersQuery.data.items.length}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </>
      ) : null}
    </div>
  );
}
