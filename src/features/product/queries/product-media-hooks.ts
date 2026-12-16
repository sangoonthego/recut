import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listProductImages, readProductImage, type ProductMedia } from '../api/product-media';

export const productMediaKeys = { list: (projectId: string) => ['product-media', projectId] as const };
export function useProductImages(projectId: string | undefined) {
  return useQuery({ queryKey: productMediaKeys.list(projectId ?? 'missing'),
    queryFn: ({ signal }) => listProductImages(projectId!, signal),
    enabled: Boolean(projectId && projectId !== 'new' && projectId !== 'demo'), retry: false });
}

export function useImageObjectUrl(blob: Blob | undefined) {
  const [preview, setPreview] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setPreview({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return preview?.blob === blob ? preview?.url : undefined;
}

export function useProductImagePreview(media: ProductMedia) {
  const query = useQuery({ queryKey: ['product-media-content', media.projectId, media.id, media.sha256],
    queryFn: ({ signal }) => readProductImage(media, signal), retry: false, staleTime: 60_000 });
  const url = useImageObjectUrl(query.data);
  return { ...query, url };
}
