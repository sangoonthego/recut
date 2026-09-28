import { cn } from '@/lib/utils';

export type BadgeVariant =
  | 'default'
  | 'brand'
  | 'primary'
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
  | 'muted'
  | 'info';

interface StatusBadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-surface-hover text-muted-foreground border-border-strong',
  brand: 'bg-primary/10 text-primary border-primary/40',
  primary: 'bg-primary/10 text-primary border-primary/40',
  burgundy: 'bg-primary/10 text-primary border-primary/40',
  scarlet: 'bg-primary/10 text-primary border-primary/40',
  accent: 'bg-primary/10 text-primary border-primary/40',
  gold: 'bg-surface-hover text-foreground border-border-strong',
  indianRed: 'bg-primary/10 text-primary border-primary/40',
  success: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  teal: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  warning: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  amber: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
  destructive: 'bg-destructive/10 text-destructive border-destructive/30',
  error: 'bg-destructive/10 text-destructive border-destructive/30',
  plum: 'bg-primary/10 text-primary border-primary/40',
  muted: 'bg-surface-raised text-muted-foreground border-border',
  info: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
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
