import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

interface InsightCardProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  variant?: 'default' | 'diagnostic' | 'ai' | 'success';
  action?: React.ReactNode;
  className?: string;
}

const variantStyles = {
  default: 'border-border bg-surface-raised',
  diagnostic: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  ai: 'border-primary/30 bg-primary/10',
  success: 'border-emerald-500/30 bg-emerald-500/10',
};

const iconStyles = {
  default: 'text-muted-foreground',
  diagnostic: 'text-amber-400',
  ai: 'text-primary',
  success: 'text-emerald-400',
};

export function InsightCard({ title, description, icon: Icon, variant = 'default', action, className }: InsightCardProps) {
  return (
    <div className={cn('rounded-xl border p-5', variantStyles[variant], className)}>
      <div className="flex items-start gap-3">
        {Icon && <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', iconStyles[variant])} />}
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          {action && <div className="mt-3">{action}</div>}
        </div>
      </div>
    </div>
  );
}
