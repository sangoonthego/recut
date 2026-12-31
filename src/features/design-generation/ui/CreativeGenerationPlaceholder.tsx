import { useId } from 'react';
import { cn } from '@/lib/utils';

export type CreativePlaceholderStatus = 'queued' | 'generating' | 'loading-result';

export interface CreativeGenerationPlaceholderProps {
  readonly status: CreativePlaceholderStatus;
  readonly className?: string;
  readonly compact?: boolean;
}

const COPY_BY_STATUS: Record<
  CreativePlaceholderStatus,
  { readonly primary: string; readonly secondary: string }
> = {
  generating: {
    primary: 'Đang tạo tác phẩm của bạn',
    secondary: 'AI đang hiện thực hóa ý tưởng sáng tạo',
  },
  queued: {
    primary: 'Đang chờ đến lượt tạo ảnh',
    secondary: 'Tác phẩm đã sẵn sàng trong hàng đợi sáng tạo',
  },
  'loading-result': {
    primary: 'Đang hoàn thiện hiển thị',
    secondary: 'Đang tải tác phẩm chất lượng cao',
  },
};

/**
 * Reusable Creative Aurora loading surface for Step 3 image generation cards.
 * Uses GPU-composited CSS transform/opacity keyframes, inline SVG fine-grain texture,
 * and respects prefers-reduced-motion without introducing any external dependencies.
 */
export function CreativeGenerationPlaceholder({
  status,
  className,
  compact = false,
}: CreativeGenerationPlaceholderProps) {
  const noiseId = useId();
  const isGenerating = status === 'generating';
  const isQueued = status === 'queued';
  const copy = COPY_BY_STATUS[status];

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="creative-generation-placeholder"
      data-status={status}
      className={cn(
        'relative flex h-full w-full flex-col items-center justify-between overflow-hidden select-none',
        'bg-[#FDF8F7] text-foreground dark:bg-[#141216]',
        compact ? 'px-3.5 py-4' : 'px-5 py-5 sm:px-6 sm:py-6',
        className,
      )}
    >
      {/* Layer 1: Soft Blurred Moving Aurora Gradient Orbs (ReCut Pink, Rose, Champagne, Lavender) */}
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-0 overflow-hidden',
          isQueued ? 'opacity-65 dark:opacity-55' : 'opacity-100',
        )}
      >
        {/* ReCut Pink & Rose — upper-left warm bloom */}
        <div
          className={cn(
            'absolute -left-[22%] -top-[24%] h-[78%] w-[78%] rounded-full blur-3xl',
            'bg-[radial-gradient(circle_at_center,rgba(254,44,85,0.34)_0%,rgba(255,148,178,0.28)_44%,transparent_74%)]',
            'dark:bg-[radial-gradient(circle_at_center,rgba(254,44,85,0.36)_0%,rgba(232,68,118,0.2)_46%,transparent_74%)]',
            isGenerating ? 'recut-aurora-drift-a' : 'recut-aurora-drift-slow',
          )}
        />

        {/* Subtle Lavender — upper-right airy wash */}
        <div
          className={cn(
            'absolute -right-[20%] -top-[12%] h-[76%] w-[74%] rounded-full blur-3xl',
            'bg-[radial-gradient(circle_at_center,rgba(196,174,255,0.44)_0%,rgba(225,212,255,0.28)_48%,transparent_74%)]',
            'dark:bg-[radial-gradient(circle_at_center,rgba(167,139,250,0.26)_0%,rgba(139,92,246,0.12)_50%,transparent_74%)]',
            isGenerating ? 'recut-aurora-drift-b' : 'recut-aurora-drift-slow',
          )}
        />

        {/* Warm Champagne — lower radiant glow */}
        <div
          className={cn(
            'absolute -bottom-[26%] left-[6%] h-[74%] w-[88%] rounded-full blur-3xl',
            'bg-[radial-gradient(circle_at_center,rgba(250,213,182,0.52)_0%,rgba(244,220,196,0.3)_50%,transparent_76%)]',
            'dark:bg-[radial-gradient(circle_at_center,rgba(234,187,146,0.22)_0%,rgba(254,44,85,0.1)_52%,transparent_76%)]',
            isGenerating ? 'recut-aurora-drift-c' : 'recut-aurora-drift-slow',
          )}
        />

        {/* Center luminous softening veil */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(255,255,255,0.38)_0%,rgba(255,255,255,0.06)_60%,transparent_100%)] dark:bg-[radial-gradient(circle_at_50%_46%,rgba(255,255,255,0.04)_0%,transparent_64%)]" />
      </div>

      {/* Layer 2: Subtle Fine-Grain Photographic Noise Texture (Inline SVG, Zero External Assets) */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.045] mix-blend-multiply dark:opacity-[0.065] dark:mix-blend-screen"
      >
        <filter id={noiseId}>
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.85"
            numOctaves="2"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter={`url(#${noiseId})`} />
      </svg>

      {/* Top Spacer for Vertical Optical Balance */}
      <div aria-hidden="true" className="h-1 shrink-0" />

      {/* Layer 3: Centered Orbital Sparkle Emblem + Editorial Typography + Minimal Progress */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center">
        {/* Concentric Orbital Rings & Breathing AI Sparkle */}
        <div
          aria-hidden="true"
          className={cn(
            'relative flex items-center justify-center',
            compact ? 'h-20 w-20' : 'h-24 w-24 sm:h-28 sm:w-28',
          )}
        >
          {/* Soft ambient halo behind center medallion */}
          <div
            className={cn(
              'absolute inset-3 rounded-full bg-primary/15 blur-xl dark:bg-primary/20',
              isGenerating && 'recut-sparkle-breathe',
            )}
          />

          {/* Outer thin dashed orbital ring */}
          <svg
            viewBox="0 0 120 120"
            className={cn(
              'absolute inset-0 h-full w-full',
              isGenerating ? 'recut-orbit-ccw' : 'opacity-55',
            )}
            fill="none"
          >
            <circle
              cx="60"
              cy="60"
              r="55"
              stroke="currentColor"
              strokeWidth="0.9"
              strokeDasharray="2.5 4.5"
              className="text-primary/35 dark:text-white/25"
            />
          </svg>

          {/* Inner orbital track + luminous ReCut pink orbital arc */}
          <svg
            viewBox="0 0 120 120"
            className={cn(
              'absolute inset-0 h-full w-full',
              isGenerating ? 'recut-orbit-cw' : 'opacity-65',
            )}
            fill="none"
          >
            <circle
              cx="60"
              cy="60"
              r="46"
              stroke="currentColor"
              strokeWidth="0.85"
              className="text-white/75 dark:text-white/15"
            />
            {!isQueued && (
              <path
                d="M 60 14 A 46 46 0 0 1 103.8 45.8"
                stroke="#FE2C55"
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.72"
              />
            )}
            {isGenerating && (
              <path
                d="M 60 106 A 46 46 0 0 1 20.2 83"
                stroke="#FE2C55"
                strokeWidth="1.15"
                strokeLinecap="round"
                opacity="0.38"
              />
            )}
          </svg>

          {/* Inner translucent glass disc */}
          <div
            className={cn(
              'flex items-center justify-center rounded-full border shadow-xs backdrop-blur-[2px]',
              'border-white/70 bg-white/40 dark:border-white/12 dark:bg-white/[0.04]',
              compact ? 'h-12 w-12' : 'h-16 w-16 sm:h-[70px] sm:w-[70px]',
            )}
          >
            {/* 4-point ReCut AI Sparkle with gentle breathing motion */}
            <svg
              viewBox="0 0 32 32"
              className={cn(
                compact ? 'h-5 w-5' : 'h-6 w-6 sm:h-7 sm:w-7',
                isQueued
                  ? 'text-primary/70'
                  : 'text-primary drop-shadow-[0_0_10px_rgba(254,44,85,0.42)] recut-sparkle-breathe',
              )}
              fill="currentColor"
            >
              <path d="M16 2.5C16.95 10.1 21.9 15.05 29.5 16C21.9 16.95 16.95 21.9 16 29.5C15.05 21.9 10.1 16.95 2.5 16C10.1 15.05 15.05 10.1 16 2.5Z" />
            </svg>
          </div>
        </div>

        {/* Primary & Secondary Copy */}
        <div className={cn('space-y-1', compact ? 'mt-3' : 'mt-4')}>
          <p
            data-testid="creative-placeholder-primary-text"
            className={cn(
              'font-heading font-semibold tracking-tight text-foreground',
              compact ? 'text-xs' : 'text-[13px] sm:text-sm',
            )}
          >
            {copy.primary}
          </p>
          <p
            data-testid="creative-placeholder-secondary-text"
            className={cn(
              'mx-auto max-w-[230px] leading-relaxed text-foreground-secondary',
              compact ? 'text-[10px]' : 'text-[11px]',
            )}
          >
            {copy.secondary}
          </p>
        </div>

        {/* Minimal Indeterminate Progress Indicator (Never fabricates percentages) */}
        <div
          aria-hidden="true"
          data-testid="creative-placeholder-progress"
          className={cn(
            'relative overflow-hidden rounded-full',
            'bg-white/75 dark:bg-white/12',
            compact ? 'mt-3 h-[2.5px] w-16' : 'mt-3.5 h-[3px] w-20 sm:w-24',
          )}
        >
          {isQueued ? (
            <div className="h-full w-1/3 rounded-full bg-primary/35 dark:bg-primary/45" />
          ) : (
            <div
              className={cn(
                'h-full w-2/5 rounded-full recut-aurora-progress',
                'bg-gradient-to-r from-primary/30 via-primary to-primary/40',
              )}
            />
          )}
        </div>
      </div>

      {/* Layer 4: Subtle RECUT CREATIVE AI Signature */}
      <div
        data-testid="creative-placeholder-signature"
        className="relative z-10 inline-flex items-center gap-1.5 pt-2"
      >
        <span
          aria-hidden="true"
          className={cn(
            'h-1.5 w-1.5 rounded-full bg-primary',
            isQueued ? 'opacity-50' : 'opacity-90',
          )}
        />
        <span className="text-[9.5px] font-medium uppercase tracking-[0.2em] text-foreground-secondary/85 dark:text-foreground-secondary/80">
          RECUT CREATIVE AI
        </span>
      </div>
    </div>
  );
}

