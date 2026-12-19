import { cn } from '@/lib/utils';

export interface IntelligenceCoreProps {
  readonly animate: boolean;
  readonly className?: string;
}

/**
 * Lightweight ReCut-inspired isometric layered intelligence core.
 * Pure SVG + GPU-composited CSS transform/opacity animations; honors prefers-reduced-motion.
 */
export function IntelligenceCore({ animate, className }: IntelligenceCoreProps) {
  return (
    <div
      aria-hidden="true"
      data-testid="scanner-intelligence-core"
      className={cn('relative flex h-24 w-28 items-center justify-center select-none', className)}
    >
      {/* Subtle pink ambient radial glow */}
      <div
        className={cn(
          'pointer-events-none absolute inset-1 rounded-full bg-primary/25 blur-2xl',
          animate && 'recut-core-breathe',
        )}
      />

      {/* Minimal orbital accent dots (decorative only) */}
      <span
        className={cn(
          'pointer-events-none absolute left-2 top-3 h-1.5 w-1.5 rounded-full bg-primary/70',
          animate && 'recut-particle-drift',
        )}
      />
      <span
        className={cn(
          'pointer-events-none absolute bottom-3 right-3 h-1 w-1 rounded-full bg-primary/60',
          animate && 'recut-particle-drift',
        )}
        style={{ animationDelay: '1.2s' }}
      />

      {/* Layered isometric ReCut diamond tiles */}
      <svg
        viewBox="0 0 120 100"
        fill="none"
        className={cn('relative h-22 w-26 drop-shadow-[0_10px_22px_rgba(254,44,85,0.28)]', animate && 'recut-core-float')}
      >
        <defs>
          <linearGradient id="recut-core-top" x1="20" y1="14" x2="100" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF5277" />
            <stop offset="55%" stopColor="#FE2C55" />
            <stop offset="100%" stopColor="#B8163A" />
          </linearGradient>
          <linearGradient id="recut-core-mid" x1="22" y1="36" x2="98" y2="72" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FE2C55" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#FE2C55" stopOpacity="0.14" />
          </linearGradient>
          <linearGradient id="recut-core-base" x1="22" y1="54" x2="98" y2="88" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FE2C55" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#FE2C55" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        {/* Bottom translucent layer */}
        <path
          d="M60 54L100 72L60 90L20 72L60 54Z"
          fill="url(#recut-core-base)"
          stroke="#FE2C55"
          strokeOpacity="0.32"
          strokeWidth="1"
        />

        {/* Middle translucent layer */}
        <path
          d="M60 36L100 54L60 72L20 54L60 36Z"
          fill="url(#recut-core-mid)"
          stroke="#FE2C55"
          strokeOpacity="0.52"
          strokeWidth="1.1"
        />

        {/* Top illuminated ReCut core tile */}
        <path
          d="M60 14L100 32L60 50L20 32L60 14Z"
          fill="url(#recut-core-top)"
          stroke="#FF85A0"
          strokeOpacity="0.85"
          strokeWidth="1.2"
        />

        {/* Subtle ReCut layered emblem inset on top surface */}
        <path
          d="M60 24L72 30L60 36L48 30L60 24Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
        <path
          d="M51 34L60 38.5L69 34"
          stroke="#FFFFFF"
          strokeOpacity="0.82"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
