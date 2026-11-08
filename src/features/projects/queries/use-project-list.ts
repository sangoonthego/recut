import { useInfiniteQuery } from '@tanstack/react-query';
import { PublicApiError } from '@/api/client';
import { listSavedProjects } from '../api/project-list';

export function useProjectList(subject: string | null, search: string) {
  return useInfiniteQuery({
    queryKey: ['saved-projects', subject, search],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => listSavedProjects(search, pageParam, signal),
    getNextPageParam: lastPage => lastPage.nextCursor,
    enabled: Boolean(subject),
    refetchOnMount: 'always',
    retry: (attempt, error) => attempt < 2 && error instanceof PublicApiError && error.retryable,
  });
}
