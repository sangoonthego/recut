import { cn } from '@/lib/utils';

export type BadgeVariant =
  | 'default'
  | 'brand'
  | 'burgundy'
  | 'scarlet'
  | 'accent'
  | 'gold'
  | 'indianRed'
  | 'success'
  | 'teal'
  | 'warning'
  | 'amber'
  | 'destructive'
  | 'error'
  | 'plum'
  | 'muted';

interface StatusBadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-surface-alt text-foreground border-border',
  brand: 'bg-primary/10 text-primary border-primary/20',
  burgundy: 'bg-primary/10 text-primary border-primary/20',
  scarlet: 'bg-primary/10 text-primary border-primary/20',
  accent: 'bg-accent/15 text-[#92540A] dark:text-gold border-accent/30',
  gold: 'bg-accent/15 text-[#92540A] dark:text-gold border-accent/30',
  indianRed: 'bg-indian-red/10 text-indian-red border-indian-red/25',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50',
  teal: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50',
  warning: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50',
  amber: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50',
  destructive: 'bg-destructive/10 text-destructive border-destructive/25',
  error: 'bg-destructive/10 text-destructive border-destructive/25',
  plum: 'bg-primary/10 text-primary border-primary/20',
  muted: 'bg-surface-alt text-muted-foreground border-border',
};

export function StatusBadge({ children, variant = 'default', className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
        variantStyles[variant] || variantStyles.default,
        className
      )}
    >
      {children}
    </span>
  );
}
