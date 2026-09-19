import { cn } from '@/lib/utils';

interface MetricCardProps {
  label: string;
  value: string;
  subValue?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}

export function MetricCard({ label, value, subValue, trend, icon: Icon, className }: MetricCardProps) {
  return (
    <div className={cn('rounded-xl border border-border bg-surface-raised p-5', className)}>
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{label}</span>
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums text-foreground">{value}</span>
        {subValue && (
          <span
            className={cn(
              'text-sm font-medium tabular-nums',
              trend === 'up' && 'text-emerald-400',
              trend === 'down' && 'text-amber-400',
              trend === 'neutral' && 'text-muted-foreground'
            )}
          >
            {subValue}
          </span>
        )}
      </div>
    </div>
  );
}
