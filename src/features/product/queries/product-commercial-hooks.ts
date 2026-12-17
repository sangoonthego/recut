import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getProductCommercial, putProductCommercial } from '../api/product-commercial';

export const productCommercialKeys = {
  detail: (projectId: string) => ['product-commercial', projectId] as const,
};

export function useProductCommercial(projectId: string | undefined) {
  return useQuery({
    queryKey: productCommercialKeys.detail(projectId ?? 'missing'),
    queryFn: ({ signal }) => getProductCommercial(projectId!, signal),
    enabled: Boolean(projectId && projectId !== 'demo' && projectId !== 'new'),
    retry: false,
  });
}

export function useUpdateProductCommercial(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ amount, signal }: { amount: number | undefined; signal?: AbortSignal }) =>
      putProductCommercial(projectId, amount, signal),
    onSuccess: (data) => {
      queryClient.setQueryData(productCommercialKeys.detail(projectId), data);
      void queryClient.invalidateQueries({ queryKey: productCommercialKeys.detail(projectId) });
    },
  });
}
