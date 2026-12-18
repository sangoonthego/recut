import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TimeseriesMetric, TimeseriesPoint } from '../model/admin-types';

const METRIC_LABELS: Record<TimeseriesMetric, string> = {
  users_created: 'Người dùng mới',
  projects_created: 'Dự án mới',
  jobs_created: 'Jobs tạo mới',
  jobs_failed: 'Jobs lỗi cuối (FAILED_FINAL)',
};

export function AdminTimeseriesChart({
  metric,
  points,
}: {
  metric: TimeseriesMetric;
  points: readonly TimeseriesPoint[];
}) {
  const isFailure = metric === 'jobs_failed';
  const strokeColor = isFailure ? 'rgb(var(--chart-2))' : 'rgb(var(--chart-1))';
  const gradientId = `admin-ts-fill-${metric}`;

  if (points.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-border bg-surface-raised text-xs text-muted-foreground">
        Chưa có điểm dữ liệu trong khoảng thời gian này.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <div className="h-60 min-w-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={[...points]} margin={{ top: 10, right: 14, left: -12, bottom: 4 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={strokeColor} stopOpacity={0.28} />
                <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border-default))" vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(value: string) => value.slice(5)}
              stroke="rgb(var(--text-muted))"
              fontSize={11}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              allowDecimals={false}
              stroke="rgb(var(--text-muted))"
              fontSize={11}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'rgb(var(--popover))',
                borderColor: 'rgb(var(--border-strong))',
                borderRadius: '0.75rem',
                color: 'rgb(var(--foreground))',
                fontSize: '12px',
              }}
              labelFormatter={(label: string) => `Ngày ${label} (UTC+7)`}
              formatter={(value: number) => [value, METRIC_LABELS[metric]]}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke={strokeColor}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              dot={{ r: 3, fill: strokeColor, strokeWidth: 0 }}
              activeDot={{ r: 5, fill: strokeColor }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
