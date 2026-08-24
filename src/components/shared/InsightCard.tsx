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
  default: 'border-border bg-surface',
  diagnostic: 'border-amber-200 bg-amber-50',
  ai: 'border-plum-400/30 bg-plum-50',
  success: 'border-teal-500/30 bg-teal-50',
};

const iconStyles = {
  default: 'text-muted-foreground',
  diagnostic: 'text-amber-500',
  ai: 'text-plum-500',
  success: 'text-teal-500',
};

export function InsightCard({ title, description, icon: Icon, variant = 'default', action, className }: InsightCardProps) {
  return (
    <div className={cn('rounded-xl border p-5', variantStyles[variant], className)}>
      <div className="flex items-start gap-3">
        {Icon && <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', iconStyles[variant])} />}
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          {action && <div className="mt-3">{action}</div>}
        </div>
      </div>
    </div>
  );
}
