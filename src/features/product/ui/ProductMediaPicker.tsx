import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MAX_PRODUCT_IMAGES, productMediaError, uploadProductImage, validateProductImage,
  type PendingProductImage, type ProductMedia } from '../api/product-media';
import { productMediaKeys, useImageObjectUrl, useProductImagePreview, useProductImages } from '../queries/product-media-hooks';

function SavedImage({ media }: { media: ProductMedia }) {
  const preview = useProductImagePreview(media);
  return <figure className={`min-w-0 overflow-hidden rounded-xl border border-border bg-card p-2 ${media.role === 'hero' ? 'col-span-full' : ''}`}>
    <div className={`flex items-center justify-center overflow-hidden rounded-lg bg-surface-alt ${media.role === 'hero' ? 'aspect-[16/10]' : 'aspect-square'}`}>
      {preview.url ? <img data-testid={media.role === 'hero' ? 'product-hero-image' : undefined} src={preview.url} alt={media.originalFilename || 'Ảnh sản phẩm đã lưu'} className="h-full w-full object-contain" />
        : <ImageIcon aria-hidden="true" className="h-6 w-6 text-muted-foreground" />}
    </div>
    <figcaption className="mt-2 break-words text-xs text-muted-foreground">
      {media.role === 'hero' ? 'Ảnh chính · Đã lưu' : 'Đã lưu'}
      {preview.isError && <><p role="alert">Chưa tải được ảnh.</p><Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => void preview.refetch()}>Tải lại ảnh</Button></>}
    </figcaption>
  </figure>;
}

interface Props {
  projectId: string;
  selected?: PendingProductImage;
  onSelect?: (image: PendingProductImage | undefined) => void;
  disabled?: boolean;
}

/** New Products defer upload until PUT succeeds; persisted Products can add images directly. */
export function ProductMediaPicker({ projectId, selected, onSelect, disabled = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController>();
  const context = useRef(projectId); context.current = projectId;
  const [queued, setQueued] = useState<PendingProductImage>();
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const queryClient = useQueryClient();
  const images = useProductImages(projectId);
  const mutation = useMutation({ mutationFn: ({ image, signal }: { image: PendingProductImage; signal: AbortSignal }) => uploadProductImage(projectId, image, signal), retry: false });
  const pending = onSelect ? selected : queued;
  const preview = useImageObjectUrl(pending?.file);
  const full = (images.data?.length ?? 0) >= MAX_PRODUCT_IMAGES;
  const busy = disabled || mutation.isPending;
  useEffect(() => () => { active.current?.abort(); }, [projectId]);

  async function save(image: PendingProductImage) {
    if (active.current || disabled) return;
    const controller = new AbortController(); active.current = controller;
    const originalProject = projectId;
    setError(undefined); setSaved(false);
    try {
      await mutation.mutateAsync({ image, signal: controller.signal });
      if (controller.signal.aborted || context.current !== originalProject) return;
      setQueued(undefined); setSaved(true);
      await queryClient.invalidateQueries({ queryKey: productMediaKeys.list(originalProject) });
    } catch (cause) {
      if (!controller.signal.aborted && context.current === originalProject) setError(productMediaError(cause));
    } finally { if (active.current === controller) active.current = undefined; }
  }

  function pick(file: File | undefined) {
    if (!file || busy) return;
    const invalid = validateProductImage(file);
    setError(invalid); setSaved(false);
    if (invalid) return;
    const image = { file, key: crypto.randomUUID() };
    if (onSelect) onSelect(image);
    else { setQueued(image); void save(image); }
  }

  return <div className="min-w-0 space-y-3" data-testid="product-media-picker" aria-busy={busy}>
    <p className="text-xs leading-relaxed text-muted-foreground">
      PNG, JPEG hoặc WebP · tối đa 10 MiB/ảnh · 10 ảnh/sản phẩm.
      {onSelect && ' Ảnh đã chọn sẽ được lưu cùng sản phẩm khi bạn tiếp tục.'}
    </p>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label="Chọn ảnh sản phẩm từ máy tính"
      aria-invalid={Boolean(error)} disabled={busy || full} className="sr-only"
      onChange={event => { pick(event.target.files?.[0]); event.target.value = ''; }} />
    <Button type="button" variant="outline" disabled={busy || full} onClick={() => input.current?.click()}
      className="min-h-11 max-w-full gap-2 rounded-xl border-dashed border-primary/50 text-primary">
      {mutation.isPending ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Upload aria-hidden="true" className="h-4 w-4" />}
      {mutation.isPending ? 'Đang lưu ảnh…' : 'Tải ảnh từ máy tính'}
    </Button>
    {full && <p className="text-xs text-muted-foreground">Sản phẩm đã có đủ 10 ảnh.</p>}
    {pending && <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3">
      {preview && <img src={preview} alt="Ảnh đã chọn" className="h-16 w-16 shrink-0 rounded-lg object-contain" />}
      <div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{pending.file.name}</p>
        <p role="status" className="text-xs text-muted-foreground">{onSelect ? 'Đã chọn trên thiết bị · chưa lưu lên máy chủ' : mutation.isPending ? 'Đang lưu ảnh sản phẩm…' : 'Ảnh chưa được lưu. Hãy thử tải lại.'}</p>
      </div>
      {onSelect && <Button type="button" variant="ghost" size="icon" aria-label="Bỏ ảnh đã chọn" disabled={busy}
        className="h-11 w-11 shrink-0" onClick={() => onSelect(undefined)}><X className="h-4 w-4" /></Button>}
    </div>}
    {error && <div role="alert" className="space-y-2 text-sm text-destructive"><p>{error}</p>
      {!onSelect && pending && <Button type="button" variant="outline" disabled={busy} className="min-h-11" onClick={() => void save(pending)}>Thử tải lại</Button>}
    </div>}
    {saved && <p role="status" className="text-sm text-muted-foreground">Ảnh đã được lưu vào dự án.</p>}
    {images.isError && <div role="alert" className="text-sm text-destructive"><p>{productMediaError(images.error)}</p>
      <Button type="button" variant="outline" className="mt-2 min-h-11" disabled={images.isFetching} onClick={() => void images.refetch()}>Tải lại danh sách ảnh</Button>
    </div>}
    {images.isFetching && !images.data && <p role="status" className="text-xs text-muted-foreground">Đang tải ảnh đã lưu…</p>}
    {!!images.data?.length && <p data-testid="product-media-summary" className="text-xs text-muted-foreground">{images.data.length} ảnh đã lưu</p>}
    {images.data?.length === 0 && <p className="text-sm text-muted-foreground">Chưa có hình ảnh sản phẩm được lưu.</p>}
    {images.data && images.data.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {[...images.data].sort((a, b) => Number(b.role === 'hero') - Number(a.role === 'hero')).map(media => <SavedImage key={media.id} media={media} />)}
    </div>}
  </div>;
}
