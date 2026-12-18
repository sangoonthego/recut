import { Navigate, useLocation } from 'react-router-dom';
import { normalizeUnknownError } from '@/api/errors';
import { isActiveAdminMe } from '../model/admin-rules';
import { useMe } from '../queries/use-me';
import { AdminShellLayout } from './AdminShellLayout';
import { AdminErrorState, AdminLoadingState } from './AdminStates';

/**
 * UX guard for `/app/admin/*`. Backend remains the authoritative authorization boundary.
 * Never redirects while `/api/v1/me` is loading or returning 5xx so active admins survive reload.
 */
export function AdminRouteGuard() {
  const location = useLocation();
  const meQuery = useMe({ enabled: true });

  if (meQuery.isPending) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <AdminLoadingState label="Đang kiểm tra quyền quản trị…" rows={3} />
      </div>
    );
  }

  if (meQuery.isError) {
    const normalized = normalizeUnknownError(meQuery.error);
    if (normalized.status === 401 || normalized.code === 'UNAUTHORIZED') {
      const returnPath = `${location.pathname}${location.search}`;
      return <Navigate to={`/auth?return=${encodeURIComponent(returnPath)}`} replace />;
    }
    if (normalized.status === 403 || normalized.code === 'FORBIDDEN') {
      return <Navigate to="/app" replace />;
    }
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        <AdminErrorState
          error={meQuery.error}
          title="Chưa thể xác minh hồ sơ quản trị"
          fallbackMessage="Không thể đọc thông tin tài khoản hiện tại. Vui lòng thử lại."
          onRetry={() => { void meQuery.refetch(); }}
        />
      </div>
    );
  }

  if (!isActiveAdminMe(meQuery.data)) {
    return <Navigate to="/app" replace />;
  }

  return <AdminShellLayout me={meQuery.data} />;
}
