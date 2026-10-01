import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SelectableCardProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  importance?: 'normal' | 'important';
  showIndicator?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Reusable Selectable Component adhering to the ReCut Dark-First Selection System:
 * - Normal selected: Neutral grayscale (#353535 bg, #565656 border, #FFFFFF text).
 * - Important selected: Allowed subtle Pink border/emphasis (for final committed intervention/variant).
 * - Indicator: Small #FE2C55 checkmark only when useful.
 */
export const SelectableCard = React.forwardRef<HTMLButtonElement, SelectableCardProps>(
  (
    {
      selected = false,
      importance = 'normal',
      showIndicator = true,
      children,
      className,
      disabled,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type="button"
        disabled={disabled}
        aria-pressed={selected}
        className={cn(
          'group relative flex w-full flex-col rounded-xl border text-left transition-all duration-150',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          // Normal unselected state
          !selected && [
            'border-border/80 bg-white dark:bg-card text-foreground-secondary',
            'hover:border-primary/40 hover:bg-white dark:hover:bg-card hover:text-foreground hover:shadow-md hover:-translate-y-0.5',
          ],
          // Normal selected state: Primary border and subtle brand tint
          selected &&
            importance === 'normal' && [
              'border-2 border-primary bg-gradient-to-b from-primary/[0.04] to-white dark:from-primary/[0.12] dark:to-card bg-white dark:bg-card text-foreground font-semibold shadow-md ring-1 ring-primary/20',
            ],
          // Important selected state (final decision / commitment only)
          selected &&
            importance === 'important' && [
              'border-2 border-primary bg-gradient-to-b from-primary/[0.07] to-white dark:from-primary/[0.16] dark:to-card bg-white dark:bg-card text-foreground font-semibold shadow-lg ring-2 ring-primary/30',
            ],
          disabled && 'opacity-40 cursor-not-allowed hover:bg-surface hover:border-border',
          className
        )}
        {...props}
      >
        {children}
        {selected && showIndicator && (
          <div className="absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-white shadow-sm ring-2 ring-primary/20">
            <Check className="h-2.5 w-2.5 stroke-[3]" />
          </div>
        )}
      </button>
    );
  }
);
SelectableCard.displayName = 'SelectableCard';

/**
 * Micro selection checkmark indicator
 */
export function SelectionCheck({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm shrink-0',
        className
      )}
    >
      <Check className="h-2.5 w-2.5 stroke-[3]" />
    </div>
  );
}
