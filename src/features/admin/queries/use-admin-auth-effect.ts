import { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { normalizeUnknownError } from '@/api/errors';
import { adminQueryKeys } from './admin-query-keys';

/**
 * Separates HTTP 403 (lost admin permission -> refresh /me, redirect /app)
 * from HTTP 401 (expired/disabled auth session -> redirect /auth?return=..., never /app).
 */
export function useAdminAuthErrorHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const handledRef = useRef<unknown>(null);

  const handleError = useCallback((error: unknown): 'forbidden' | 'unauthorized' | 'other' => {
    if (!error) return 'other';
    const normalized = normalizeUnknownError(error);

    if (normalized.status === 403 || normalized.code === 'FORBIDDEN') {
      if (handledRef.current === error) return 'forbidden';
      handledRef.current = error;
      queryClient.removeQueries({ queryKey: adminQueryKeys.root });
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.me, refetchType: 'all' });
      toast.error('Bạn không còn quyền quản trị', { id: 'admin-permission-lost' });
      navigate('/app', { replace: true });
      return 'forbidden';
    }

    if (normalized.status === 401 || normalized.code === 'UNAUTHORIZED') {
      if (handledRef.current === error) return 'unauthorized';
      handledRef.current = error;
      queryClient.removeQueries({ queryKey: adminQueryKeys.root });
      const returnPath = `${location.pathname}${location.search}`;
      navigate(`/auth?return=${encodeURIComponent(returnPath)}`, { replace: true });
      return 'unauthorized';
    }

    return 'other';
  }, [location.pathname, location.search, navigate, queryClient]);

  return handleError;
}

export function useAdminQueryAuthSync(error: unknown) {
  const handleError = useAdminAuthErrorHandler();
  useEffect(() => {
    if (error) handleError(error);
  }, [error, handleError]);
}
