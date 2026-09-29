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
  success: 'bg-success/10 text-success border-success/30',
  teal: 'bg-success/10 text-success border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  amber: 'bg-warning/10 text-warning border-warning/30',
  destructive: 'bg-destructive/10 text-destructive border-destructive/30',
  error: 'bg-destructive/10 text-destructive border-destructive/30',
  plum: 'bg-primary/10 text-primary border-primary/40',
  muted: 'bg-surface-raised text-muted-foreground border-border',
  info: 'bg-info/10 text-info border-info/30',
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
