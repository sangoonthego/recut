import { useNavigate } from 'react-router-dom';
import { ArrowRight, TrendingDown, AlertTriangle, BarChart3 } from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceArea,
  Legend,
} from 'recharts';
import { PageHeader } from '@/components/shared/PageHeader';

import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { formatCurrency, formatNumber, formatPercent } from '@/lib/format';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export function AlignmentPage() {
  const navigate = useNavigate();
  const performanceData = useReCutStore((s) => s.performanceData);

  const handleContinue = () => {
    toast.success('Căn chỉnh hiệu suất hoàn tất.');
    navigate('/app/projects/demo/hypothesis');
  };

  if (!performanceData) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có dữ liệu hiệu suất.</p>
        <Button onClick={() => navigate('/app/projects/demo/upload')} className="mt-4 bg-primary text-primary-foreground hover:bg-primary/90">
          Bắt đầu từ đầu
        </Button>
      </div>
    );
  }

  const { campaignSummary, timeseries, benchmarks, segmentPerformance } = performanceData;

  return (
    <div className="mx-auto max-w-[1140px] px-6 py-8">
      <PageHeader
        title="Căn chỉnh hiệu suất"
        subtitle="Căn chỉnh các khoảnh khắc trong creative với hành vi người xem và KPI."
      >
        <Button onClick={handleContinue} className="bg-primary text-primary-foreground hover:bg-primary/90">
          Tạo giả thuyết
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      {/* Campaign summary */}
      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Chi tiêu</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{formatCurrency(campaignSummary.spend)}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Lượt hiển thị</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{formatNumber(campaignSummary.impressions)}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">CTR</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{formatPercent(campaignSummary.ctr)}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">CPA</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{formatCurrency(campaignSummary.cpa)}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Mua hàng</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">{formatNumber(campaignSummary.purchases)}</p>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main analytics chart */}
        <div className="lg:col-span-2">
          <div className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-foreground">Hiệu suất theo từng khoảnh khắc</h2>
              <StatusBadge variant="warning">
                <AlertTriangle className="h-3 w-3" />
                Vùng yếu: Demo 13–21s
              </StatusBadge>
            </div>
            <div className="mt-4 h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeseries} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" opacity={0.5} />
                  <XAxis
                    dataKey="time"
                    tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }}
                    tickFormatter={(v) => `${v}s`}
                  />
                  <YAxis tick={{ fontSize: 11, fill: 'rgb(var(--muted-foreground))' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgb(var(--popover))',
                      border: '1px solid rgb(var(--border))',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    labelFormatter={(v) => `Giây ${v}`}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {/* Weak region highlight - Diagnostic amber fill for dropoff region */}
                  <ReferenceArea x1={13} x2={21} y1={0} y2={100} fill="rgb(var(--warning))" fillOpacity={0.12} />
                  <Line type="monotone" dataKey="retention" name="Giữ chân %" stroke="rgb(var(--chart-1))" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="engagement" name="Tương tác %" stroke="rgb(var(--chart-4))" strokeWidth={1.5} dot={false} />
                  <Line type="monotone" dataKey="ctr" name="CTR %" stroke="rgb(var(--chart-3))" strokeWidth={1.5} dot={false} />
                  <Line type="monotone" dataKey="completion" name="Tỷ lệ xem hết %" stroke="rgb(var(--muted-foreground))" strokeWidth={1.5} dot={false} strokeDasharray="4 4" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Segment performance table */}
          <div className="mt-6 rounded-xl border border-border bg-surface">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-foreground">Phân rã hiệu suất theo segment</h2>
            </div>
            <table className="w-full">
              <thead className="border-b border-border bg-surface-raised">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Segment</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Giữ chân</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">CTR</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Xem hết</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Chuyển đổi</th>
                  <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-muted-foreground">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {segmentPerformance.map((row) => (
                  <tr key={row.segment} className="hover:bg-surface-hover">
                    <td className="px-4 py-3 text-sm font-medium text-foreground">{row.segment}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-foreground">{formatPercent(row.retention)}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-foreground">{formatPercent(row.ctr)}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-foreground">{formatPercent(row.completion)}</td>
                    <td className="px-4 py-3 text-right text-sm tabular-nums text-foreground">{formatPercent(row.conversion)}</td>
                    <td className="px-4 py-3 text-center">
                      <StatusBadge variant={row.status === 'good' ? 'success' : row.status === 'weak' ? 'warning' : 'muted'}>
                        {row.status === 'good' ? 'Tốt' : row.status === 'weak' ? 'Yếu' : 'Trung bình'}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right side: Benchmark + insight */}
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 className="text-sm font-semibold text-foreground">So sánh chuẩn ngành</h2>
            <div className="mt-4 space-y-3">
              {benchmarks.map((row) => {
                const isBelow = row.unit === 'đ' ? row.value > row.benchmark : row.value < row.benchmark;
                return (
                  <div key={row.metric} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">{row.metric}</span>
                      <span className={cn('font-semibold tabular-nums', isBelow ? 'text-rose-400' : 'text-emerald-400')}>
                        {row.unit === 'đ' ? formatCurrency(row.value) : formatPercent(row.value)}
                      </span>
                    </div>
                    <div className="relative h-2 overflow-hidden rounded-full bg-border">
                      <div
                        className={cn('h-full rounded-full', isBelow ? 'bg-rose-500' : 'bg-emerald-500')}
                        style={{ width: `${Math.min((row.value / row.benchmark) * 100, 100)}%` }}
                      />
                      <div
                        className="absolute top-0 h-full w-px bg-foreground"
                        style={{ left: `${(row.benchmark / (row.value > row.benchmark ? row.value : row.benchmark)) * 100}%` }}
                      />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Chuẩn ngành: {row.unit === 'đ' ? formatCurrency(row.benchmark) : formatPercent(row.benchmark)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Insight summary */}
          <div className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-start gap-3">
              <TrendingDown className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <h3 className="text-sm font-semibold text-foreground">Tóm tắt insight</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Vùng yếu lớn nhất: <span className="font-semibold text-amber-400">Demo (13–21s)</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Giữ chân giảm 32% trong đoạn Demo. CTR chỉ đạt 0,42% so với chuẩn 2,5%.
                </p>
                <Button
                  onClick={handleContinue}
                  variant="outline"
                  className="mt-3 border-border bg-surface text-foreground hover:bg-surface-hover"
                >
                  <BarChart3 className="mr-2 h-4 w-4" />
                  Tạo giả thuyết
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
