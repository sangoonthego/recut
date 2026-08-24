import { cn } from '@/lib/utils';

type BadgeVariant = 'default' | 'scarlet' | 'teal' | 'amber' | 'plum' | 'muted';

interface StatusBadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: 'bg-surface-alt text-ink border-border',
  scarlet: 'bg-scarlet-50 text-scarlet-600 border-scarlet-500/20',
  teal: 'bg-teal-50 text-teal-600 border-teal-500/20',
  amber: 'bg-amber-50 text-amber-600 border-amber-500/20',
  plum: 'bg-plum-50 text-plum-500 border-plum-400/20',
  muted: 'bg-surface-alt text-muted-foreground border-border',
};

export function StatusBadge({ children, variant = 'default', className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        variantStyles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
