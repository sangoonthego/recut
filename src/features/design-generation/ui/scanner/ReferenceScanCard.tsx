import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ReferenceScanCardProps {
  readonly id: string;
  readonly name: string;
  readonly imageUrl: string;
  readonly index: number;
  readonly animateScan: boolean;
  readonly compact?: boolean;
}

/**
 * Displays an actual uploaded product reference image inside a restrained scanner frame.
 * Decorative beam, corner brackets, and subtle particles never claim model localization or per-image completion.
 */
export function ReferenceScanCard({
  id,
  name,
  imageUrl,
  index,
  animateScan,
  compact = false,
}: ReferenceScanCardProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const staggerDelay = `${(index % 4) * 0.65}s`;
  const showImage = Boolean(imageUrl) && failedUrl !== imageUrl;

  return (
    <div
      data-testid={`scanner-ref-card-${id}`}
      className={cn(
        'relative overflow-hidden rounded-xl border bg-surface-primary transition-colors',
        animateScan ? 'border-primary/45' : 'border-border-strong/80',
        compact ? 'aspect-square' : 'aspect-[4/4.6]',
      )}
    >
      {/* Subtle animated border glow (purely aesthetic emphasis) */}
      {animateScan && (
        <div
          aria-hidden="true"
          className="recut-card-emphasis pointer-events-none absolute inset-0 z-10 rounded-xl ring-1 ring-inset ring-primary/50"
          style={{ animationDelay: staggerDelay }}
        />
      )}

      {/* Actual product reference image — preserved clearly without heavy darkening or blur */}
      {showImage ? (
        <img
          src={imageUrl}
          alt={name}
          onError={() => setFailedUrl(imageUrl)}
          className="h-full w-full bg-white/95 object-contain p-2 dark:bg-[#171717]"
        />
      ) : (
        <div
          data-testid={`scanner-ref-fallback-${id}`}
          className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-surface-raised p-3 text-center text-muted-foreground"
        >
          <ImageOff className="h-5 w-5" aria-hidden="true" />
          <span className="max-w-full truncate text-[11px]">Đang chuẩn bị ảnh xem trước</span>
        </div>
      )}

      {/* Low-opacity ambient tint so scanner beam reads crisply while preserving image visibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-primary/[0.04] via-transparent to-black/20"
      />

      {/* Restrained scanner corner brackets */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-2 z-20">
        <span className="absolute left-0 top-0 h-3.5 w-3.5 rounded-tl border-l-2 border-t-2 border-primary/80" />
        <span className="absolute right-0 top-0 h-3.5 w-3.5 rounded-tr border-r-2 border-t-2 border-primary/80" />
        <span className="absolute bottom-0 left-0 h-3.5 w-3.5 rounded-bl border-b-2 border-l-2 border-primary/80" />
        <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-br border-b-2 border-r-2 border-primary/80" />
      </div>

      {/* Vertical scanning beam + soft pink gradient trail (active ONLY while RUNNING) */}
      {animateScan && (
        <div
          aria-hidden="true"
          data-testid={`scanner-beam-${id}`}
          className="recut-scan-beam pointer-events-none absolute inset-x-0 top-0 z-20 h-14 will-change-transform"
          style={{ animationDelay: staggerDelay }}
        >
          <div className="h-full w-full bg-gradient-to-b from-transparent via-primary/18 to-primary/35" />
          <div className="h-[2px] w-full bg-primary shadow-[0_0_12px_rgba(254,44,85,0.85)]" />
        </div>
      )}

      {/* Subtle decorative edge particles (not model detections or bounding boxes) */}
      {animateScan && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-3 z-20">
          <span
            className="recut-particle-drift absolute right-2 top-3 h-1 w-1 rounded-full bg-primary/75"
            style={{ animationDelay: staggerDelay }}
          />
          <span
            className="recut-particle-drift absolute bottom-4 left-2.5 h-1 w-1 rounded-full bg-primary/60"
            style={{ animationDelay: `${((index % 4) * 0.65) + 0.9}s` }}
          />
        </div>
      )}

      {/* Subtle bottom filename label (inset clear of corner brackets) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-4 pb-2.5 pt-5">
        <p className="truncate text-[10px] font-medium text-white/90">{name}</p>
      </div>
    </div>
  );
}
