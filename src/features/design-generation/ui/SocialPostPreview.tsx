import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Heart,
  Images,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type {
  CampaignAsset,
  CampaignInputSnapshot,
  MarketingContent,
} from '../model/types';

export interface SocialPostPreviewProps {
  snapshot: CampaignInputSnapshot;
  assets: readonly CampaignAsset[];
  marketingContent: MarketingContent;
  includeMarketingContent: boolean;
  onCopyCaption: () => void;
  copiedJustNow: boolean;
  onEditCopy: () => void;
  canEdit?: boolean;
}

function getBrandInitials(brand: string): string {
  const words = brand.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'RC';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function toInstagramHandle(brand: string): string {
  const cleaned = brand
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]+/g, '');
  return cleaned || 'brand';
}

/**
 * Lightweight presentation-only Instagram Feed Post Preview for Step 03.
 * Matches Instagram's native post visual hierarchy (compact handle header,
 * full-bleed square carousel with white circular arrows, centered dot indicator
 * below media, Heart / Comment / Repost / Share / Bookmark bar, and inline
 * handle caption + hashtags) while keeping zero fabricated engagement counts
 * and zero publishing claims.
 */
export function SocialPostPreview({
  snapshot,
  assets,
  marketingContent,
  includeMarketingContent,
  onCopyCaption,
  copiedJustNow,
  onEditCopy,
  canEdit = true,
}: SocialPostPreviewProps) {
  const slides = useMemo(
    () =>
      assets.filter(
        (asset) =>
          asset.status === 'completed' &&
          asset.includedInExport &&
          Boolean(asset.imageUrl),
      ),
    [assets],
  );

  const [slideIndex, setSlideIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartXRef = useRef<number | null>(null);

  useEffect(() => {
    if (slideIndex >= slides.length && slides.length > 0) {
      setSlideIndex(slides.length - 1);
    } else if (slides.length === 0 && slideIndex !== 0) {
      setSlideIndex(0);
    }
  }, [slideIndex, slides.length]);

  const currentSlide = slides[slideIndex] ?? null;
  const brand = snapshot.product.brand.trim() || 'Thương hiệu';
  const productName = snapshot.product.name.trim() || 'Sản phẩm';
  const handle = toInstagramHandle(brand);
  const initials = getBrandInitials(brand);

  const canGoPrev = slides.length > 1 && slideIndex > 0;
  const canGoNext = slides.length > 1 && slideIndex < slides.length - 1;

  const goPrev = () => {
    if (!canGoPrev) return;
    setSlideIndex((prev) => prev - 1);
  };

  const goNext = () => {
    if (!canGoNext) return;
    setSlideIndex((prev) => prev + 1);
  };

  const handleTrackPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (slides.length <= 1) return;
    // Ignore clicks originating on carousel nav buttons
    if ((event.target as HTMLElement).closest('button')) return;
    dragStartXRef.current = event.clientX;
    setIsDragging(true);
    setDragOffsetPx(0);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleTrackPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || dragStartXRef.current === null) return;
    let deltaX = event.clientX - dragStartXRef.current;
    // Gentle edge resistance at first/last slide
    if ((slideIndex === 0 && deltaX > 0) || (slideIndex === slides.length - 1 && deltaX < 0)) {
      deltaX *= 0.28;
    }
    setDragOffsetPx(deltaX);
  };

  const finishTrackDrag = () => {
    if (!isDragging) return;
    const threshold = 48;
    if (dragOffsetPx <= -threshold && canGoNext) {
      setSlideIndex((prev) => prev + 1);
    } else if (dragOffsetPx >= threshold && canGoPrev) {
      setSlideIndex((prev) => prev - 1);
    }
    dragStartXRef.current = null;
    setIsDragging(false);
    setDragOffsetPx(0);
  };

  return (
    <div
      data-testid="social-post-preview"
      className="flex flex-1 flex-col items-center justify-start py-1"
    >
      {/* Discreet Workspace Preview Bar (Outside the Instagram Post Frame) */}
      <div className="mb-3 flex w-full max-w-[470px] flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="shrink-0 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-0.5 text-[11px] font-semibold text-foreground">
            Xem trước bài đăng
          </span>
          <span className="whitespace-nowrap text-[11px] text-muted-foreground">
            Instagram · Bản nháp
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!canEdit}
            onClick={onEditCopy}
            className="h-7 rounded-md px-2 text-[11px] text-muted-foreground hover:text-foreground"
          >
            Chỉnh sửa
          </Button>
          {includeMarketingContent && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCopyCaption}
              className="h-7 gap-1 rounded-md px-2 text-[11px] font-semibold"
            >
              {copiedJustNow ? (
                <Check className="h-3 w-3 text-success" aria-hidden="true" />
              ) : (
                <Copy className="h-3 w-3" aria-hidden="true" />
              )}
              {copiedJustNow ? 'Đã sao chép' : 'Sao chép'}
            </Button>
          )}
        </div>
      </div>

      {/* Native Instagram Feed Post Container */}
      <article className="w-full max-w-[470px] rounded-2xl border border-border/80 bg-white px-3.5 py-3 text-foreground shadow-theme-soft dark:bg-[#0B0B0B]">
        {/* IG Header: Circular Avatar · Handle · Preview · ••• */}
        <div className="flex items-center justify-between gap-3 pb-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {snapshot.primaryReferenceUrl ? (
              <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-border bg-white p-0.5 dark:border-white/15">
                <img
                  src={snapshot.primaryReferenceUrl}
                  alt={brand}
                  className="h-full w-full rounded-full object-contain"
                />
              </div>
            ) : (
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border-strong bg-surface-selected font-heading text-[11px] font-bold text-foreground"
              >
                {initials}
              </span>
            )}
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <span
                data-testid="post-preview-brand"
                className="truncate font-semibold tracking-tight text-foreground"
                title={brand}
              >
                {handle}
              </span>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">
                Bản nháp
              </span>
            </div>
          </div>

          <MoreHorizontal
            className="h-4 w-4 shrink-0 text-foreground/80"
            aria-hidden="true"
          />
        </div>

        {/* IG 1:1 Media Carousel with Smooth Sliding Track & Swipe */}
        <div
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={finishTrackDrag}
          onPointerCancel={finishTrackDrag}
          className={cn(
            'relative aspect-square w-full overflow-hidden rounded-[4px] border border-border/60 bg-surface-raised select-none touch-pan-y dark:border-white/10',
            slides.length > 1 && (isDragging ? 'cursor-grabbing' : 'cursor-grab'),
          )}
        >
          {currentSlide && slides.length > 0 ? (
            <>
              <div
                style={{
                  transform: `translate3d(calc(-${slideIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
                }}
                className={cn(
                  'flex h-full w-full will-change-transform',
                  !isDragging &&
                    'transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                )}
              >
                {slides.map((slide, idx) => (
                  <div key={slide.id} className="h-full w-full shrink-0">
                    <img
                      data-testid={idx === slideIndex ? 'post-preview-image' : undefined}
                      src={slide.imageUrl!}
                      alt={`${slide.title} — ${productName} ảnh ${idx + 1}`}
                      draggable={false}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ))}
              </div>

              {/* Compact IG Top-Right Slide Counter Pill */}
              {slides.length > 1 && (
                <span
                  data-testid="post-preview-slide-counter"
                  className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs tabular-nums transition-opacity duration-200"
                >
                  {slideIndex + 1} / {slides.length}
                </span>
              )}

              {/* Authentic IG Translucent White Circular Carousel Arrows */}
              {canGoPrev && (
                <button
                  type="button"
                  data-testid="post-preview-prev"
                  onClick={goPrev}
                  aria-label="Ảnh trước"
                  className="absolute left-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-neutral-900 shadow-md transition-all duration-150 hover:bg-white active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <ChevronLeft className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                </button>
              )}
              {canGoNext && (
                <button
                  type="button"
                  data-testid="post-preview-next"
                  onClick={goNext}
                  aria-label="Ảnh tiếp theo"
                  className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-neutral-900 shadow-md transition-all duration-150 hover:bg-white active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4 stroke-[2.5]" aria-hidden="true" />
                </button>
              )}
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
              <Images className="h-7 w-7 text-muted-foreground" aria-hidden="true" />
              <p className="text-xs font-semibold text-foreground">
                Chưa có ảnh hoàn thành nào được chọn
              </p>
              <p className="max-w-xs text-[11px] text-muted-foreground">
                Chờ quá trình tạo ảnh hoàn tất hoặc bật chọn xuất cho ít nhất một ảnh trong bộ ảnh.
              </p>
            </div>
          )}
        </div>

        {/* Centered IG Carousel Dots Directly Below Media */}
        {slides.length > 1 && (
          <div
            role="tablist"
            aria-label="Chuyển ảnh trong bài đăng"
            className="flex items-center justify-center gap-1.5 pt-2.5 pb-1"
          >
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={idx === slideIndex}
                aria-label={`Xem ảnh ${idx + 1}: ${slide.title}`}
                onClick={() => setSlideIndex(idx)}
                className={cn(
                  'h-1.5 w-1.5 rounded-full transition-all duration-200 cursor-pointer',
                  idx === slideIndex
                    ? 'scale-110 bg-[#0095F6]'
                    : 'bg-muted-foreground/35 hover:bg-muted-foreground/65',
                )}
              />
            ))}
          </div>
        )}

        {/* IG Native Action Icon Row: Heart · Comment · Repost · Share | Bookmark (Zero Fake Counts) */}
        <div
          className={cn(
            'flex items-center justify-between pb-2.5',
            slides.length > 1 ? 'pt-1.5' : 'pt-3',
          )}
          aria-hidden="true"
        >
          <div className="flex items-center gap-4 text-foreground">
            <Heart className="h-[22px] w-[22px] stroke-[1.8]" />
            <MessageCircle className="h-[22px] w-[22px] stroke-[1.8]" />
            <Repeat2 className="h-[22px] w-[22px] stroke-[1.8]" />
            <Send className="h-[21px] w-[21px] stroke-[1.8]" />
          </div>
          <Bookmark className="h-[22px] w-[22px] stroke-[1.8] text-foreground" />
        </div>

        {/* IG Inline Handle + Live Synced Headline, Caption, CTA & Hashtags */}
        <div className="space-y-1.5 text-[13px] leading-[1.45]">
          {includeMarketingContent ? (
            <>
              <p className="text-foreground">
                <span className="mr-1.5 font-semibold">{handle}</span>
                <span
                  data-testid="post-preview-headline"
                  className="font-medium text-foreground"
                >
                  {marketingContent.headline}
                </span>
              </p>

              {marketingContent.caption.trim() && (
                <p
                  data-testid="post-preview-caption"
                  className="whitespace-pre-line text-foreground/90"
                >
                  {marketingContent.caption}
                </p>
              )}

              {marketingContent.cta.trim() && (
                <p
                  data-testid="post-preview-cta"
                  className="pt-0.5 font-medium text-foreground"
                >
                  {marketingContent.cta}
                </p>
              )}

              {marketingContent.hashtags.length > 0 && (
                <p
                  data-testid="post-preview-hashtags"
                  className="pt-0.5 text-[12.5px] leading-relaxed text-[#00376B] dark:text-[#A8C8FF]"
                >
                  {marketingContent.hashtags.join(' ')}
                </p>
              )}
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              Nội dung quảng cáo đang tắt cho chiến dịch này. Hãy bật lại trong bảng Nội dung quảng cáo để xem trước tiêu đề, bài viết, CTA và Hashtag.
            </p>
          )}
        </div>
      </article>
    </div>
  );
}
