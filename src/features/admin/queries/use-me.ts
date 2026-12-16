import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getMe } from '../api/admin-api';
import { adminQueryKeys } from './admin-query-keys';

const ME_STALE_TIME_MS = 5 * 60_000;

export function useMe(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled ?? true;
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) {
      void queryClient.cancelQueries({ queryKey: adminQueryKeys.me });
    }
  }, [enabled, queryClient]);

  return useQuery({
    queryKey: adminQueryKeys.me,
    queryFn: ({ signal }) => getMe(signal),
    enabled,
    staleTime: ME_STALE_TIME_MS,
  });
}
