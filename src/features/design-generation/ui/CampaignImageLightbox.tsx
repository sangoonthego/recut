import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { CampaignAsset } from '../model/types';

const ZOOM_LEVELS = [1, 1.5, 2, 2.5] as const;

export interface CampaignImageLightboxProps {
  /** Only assets with a completed, valid imageUrl should be passed here. */
  assets: readonly CampaignAsset[];
  previewAssetId: string | null;
  productName: string;
  themeDisplayName: string;
  onChangePreviewAsset: (assetId: string | null) => void;
  onDownloadAsset: (asset: CampaignAsset) => void;
  onRestoreFocus?: () => void;
  canDownload?: (asset: CampaignAsset) => boolean;
}

function getFixtureProvenanceLabel(asset: CampaignAsset): string {
  if (asset.fixtureOrigin === 'server') return asset.placeholderNote;
  if (asset.fixtureOrigin === 'experiment-botanical-editorial') {
    return 'Bản Demo';
  }
  return 'Kết quả minh họa';
}

/**
 * Reusable, accessible, centered Image Lightbox Modal built on ReCut's Radix Dialog.
 * Provides full-resolution inspection, keyboard & button navigation across previewable
 * campaign assets, zoom/pan controls, and direct download without leaving Gallery View.
 */
export function CampaignImageLightbox({
  assets,
  previewAssetId,
  productName,
  themeDisplayName,
  onChangePreviewAsset,
  onDownloadAsset,
  onRestoreFocus,
  canDownload,
}: CampaignImageLightboxProps) {
  const currentIndex = previewAssetId
    ? assets.findIndex((item) => item.id === previewAssetId)
    : -1;
  const activeAsset = currentIndex >= 0 ? assets[currentIndex] : null;
  const isOpen = activeAsset !== null;

  const [zoomIndex, setZoomIndex] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(
    null,
  );

  const zoomScale = ZOOM_LEVELS[zoomIndex];
  const canGoPrev = currentIndex > 0;
  const canGoNext = currentIndex >= 0 && currentIndex < assets.length - 1;

  const resetView = useCallback(() => {
    setZoomIndex(0);
    setPan({ x: 0, y: 0 });
    setIsDragging(false);
    dragOriginRef.current = null;
  }, []);

  // Reset zoom and pan cleanly whenever active asset changes or modal closes
  useEffect(() => {
    resetView();
  }, [previewAssetId, resetView]);

  const goPrev = useCallback(() => {
    if (!canGoPrev) return;
    onChangePreviewAsset(assets[currentIndex - 1].id);
  }, [canGoPrev, assets, currentIndex, onChangePreviewAsset]);

  const goNext = useCallback(() => {
    if (!canGoNext) return;
    onChangePreviewAsset(assets[currentIndex + 1].id);
  }, [canGoNext, assets, currentIndex, onChangePreviewAsset]);

  const zoomIn = useCallback(() => {
    setZoomIndex((prev) => Math.min(ZOOM_LEVELS.length - 1, prev + 1));
  }, []);

  const zoomOut = useCallback(() => {
    setZoomIndex((prev) => {
      const next = Math.max(0, prev - 1);
      if (next === 0) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  }, []);

  // Keyboard shortcuts while lightbox is open (Escape is handled natively by Radix Dialog)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomIn();
      } else if (event.key === '-') {
        event.preventDefault();
        zoomOut();
      } else if (event.key === '0') {
        event.preventDefault();
        resetView();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, goPrev, goNext, zoomIn, zoomOut, resetView]);

  const handlePointerDown = (event: React.PointerEvent<HTMLImageElement>) => {
    if (zoomScale <= 1) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    dragOriginRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLImageElement>) => {
    if (!isDragging || !dragOriginRef.current || zoomScale <= 1) return;
    const maxOffset = Math.round((zoomScale - 1) * 260);
    const nextX = dragOriginRef.current.panX + (event.clientX - dragOriginRef.current.startX);
    const nextY = dragOriginRef.current.panY + (event.clientY - dragOriginRef.current.startY);
    setPan({
      x: Math.max(-maxOffset, Math.min(maxOffset, nextX)),
      y: Math.max(-maxOffset, Math.min(maxOffset, nextY)),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragOriginRef.current = null;
  };

  const handleImageDoubleClick = () => {
    if (zoomScale > 1) {
      resetView();
    } else {
      setZoomIndex(1);
    }
  };

  const positionLabel = `${String(currentIndex + 1).padStart(2, '0')} / ${String(
    assets.length,
  ).padStart(2, '0')}`;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onChangePreviewAsset(null);
      }}
    >
      <DialogContent
        data-testid="campaign-image-lightbox"
        onCloseAutoFocus={(event) => {
          if (onRestoreFocus) {
            event.preventDefault();
            onRestoreFocus();
          }
        }}
        className="flex max-h-[92vh] w-[min(94vw,860px)] max-w-[94vw] flex-col gap-0 overflow-hidden rounded-2xl border-border bg-card p-0 shadow-2xl"
      >
        {activeAsset && activeAsset.imageUrl && (
          <>
            {/* Lightbox Header */}
            <DialogHeader className="shrink-0 space-y-0 border-b border-border/80 py-3 pl-4 pr-12 text-left sm:pl-5 sm:pr-14">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <DialogTitle
                  data-testid="lightbox-asset-title"
                  className="font-heading text-sm font-bold tracking-tight text-foreground sm:text-base"
                >
                  {activeAsset.title}
                </DialogTitle>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                  <span
                    data-testid="lightbox-position"
                    className="rounded-md border border-border bg-surface-raised px-2 py-0.5 font-mono font-semibold tabular-nums text-foreground"
                  >
                    {positionLabel}
                  </span>
                  <span className="font-mono tabular-nums">
                    {activeAsset.width} × {activeAsset.height} px · {activeAsset.format}
                  </span>
                  <span className="hidden sm:inline rounded-md border border-border/70 bg-surface-raised px-1.5 py-0.5 text-[10px] font-medium text-foreground-secondary">
                    {getFixtureProvenanceLabel(activeAsset)}
                  </span>
                </div>
              </div>
              <DialogDescription className="sr-only">
                Xem ảnh đầy đủ của {activeAsset.title} cho sản phẩm {productName} ({themeDisplayName}),{' '}
                {activeAsset.width} × {activeAsset.height} px {activeAsset.format}.
              </DialogDescription>
            </DialogHeader>

            {/* Centered Full-Resolution Preview Stage */}
            <div className="relative flex min-h-[240px] flex-1 items-center justify-center overflow-hidden bg-surface-raised px-12 py-3 sm:px-16 sm:py-4">
              {assets.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  data-testid="lightbox-prev"
                  disabled={!canGoPrev}
                  onClick={goPrev}
                  aria-label="Ảnh trước"
                  title="Ảnh trước (Phím mũi tên trái)"
                  className="absolute left-2.5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 rounded-full border-border-strong bg-card/90 text-foreground shadow-sm backdrop-blur-xs hover:bg-card disabled:opacity-35 sm:left-3.5"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}

              <img
                key={activeAsset.id}
                data-testid="lightbox-preview-image"
                src={activeAsset.imageUrl}
                alt={`${activeAsset.title} — ${productName} (${themeDisplayName})`}
                draggable={false}
                onDoubleClick={handleImageDoubleClick}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoomScale})`,
                  transformOrigin: 'center center',
                }}
                className={cn(
                  'max-h-[calc(92vh-136px)] max-w-full rounded-xl object-contain select-none shadow-theme-soft motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[0.985] duration-200',
                  !isDragging && 'transition-transform duration-150',
                  zoomScale > 1
                    ? isDragging
                      ? 'cursor-grabbing'
                      : 'cursor-grab'
                    : 'cursor-zoom-in',
                )}
              />

              {assets.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  data-testid="lightbox-next"
                  disabled={!canGoNext}
                  onClick={goNext}
                  aria-label="Ảnh tiếp theo"
                  title="Ảnh tiếp theo (Phím mũi tên phải)"
                  className="absolute right-2.5 top-1/2 z-10 h-9 w-9 -translate-y-1/2 rounded-full border-border-strong bg-card/90 text-foreground shadow-sm backdrop-blur-xs hover:bg-card disabled:opacity-35 sm:right-3.5"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>

            {/* Compact Bottom Toolbar: Zoom Controls & Download */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-card px-4 py-2.5 sm:px-5">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="lightbox-zoom-out"
                  disabled={zoomIndex === 0}
                  onClick={zoomOut}
                  aria-label="Thu nhỏ"
                  title="Thu nhỏ (-)"
                  className="h-8 w-8 rounded-lg p-0"
                >
                  <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="lightbox-zoom-reset"
                  disabled={zoomIndex === 0 && pan.x === 0 && pan.y === 0}
                  onClick={resetView}
                  aria-label="Đưa về vừa màn hình"
                  title="Vừa màn hình (0)"
                  className="h-8 gap-1 rounded-lg px-2.5 font-mono text-xs tabular-nums"
                >
                  {zoomIndex > 0 && (
                    <RotateCcw className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                  )}
                  <span>{zoomIndex === 0 ? 'Vừa màn hình' : `${Math.round(zoomScale * 100)}%`}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="lightbox-zoom-in"
                  disabled={zoomIndex === ZOOM_LEVELS.length - 1}
                  onClick={zoomIn}
                  aria-label="Phóng to"
                  title="Phóng to (+)"
                  className="h-8 w-8 rounded-lg p-0"
                >
                  <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>

              <div className="flex items-center gap-2">
                {activeAsset.generationCount > 1 && (
                  <span className="hidden sm:inline font-mono text-[11px] text-muted-foreground">
                    Lần #{activeAsset.generationCount}
                  </span>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-testid="lightbox-download"
                  disabled={canDownload && !canDownload(activeAsset)}
                  onClick={() => onDownloadAsset(activeAsset)}
                  className="h-8 gap-1.5 rounded-lg px-3 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Tải ảnh xuống
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
