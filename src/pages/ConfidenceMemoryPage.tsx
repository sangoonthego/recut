import { useNavigate } from 'react-router-dom';
import { Brain, Check, TrendingUp, ArrowRight, Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export function ConfidenceMemoryPage() {
  const navigate = useNavigate();
  const confidenceMemory = useReCutStore((s) => s.confidenceMemory);

  const handleUsePattern = (pattern: string) => {
    toast.success(`Đã tải pattern "${pattern}" vào lần tái tạo tiếp theo.`);
    navigate('/app/projects/demo/remake');
  };

  return (
    <div className="mx-auto max-w-[1140px] px-6 py-8">
      <PageHeader
        title="Bộ nhớ học hỏi"
        subtitle="Các pattern creative đã được kiểm chứng qua thử nghiệm."
      >
        <Button onClick={() => navigate('/')} variant="outline">
          Về Tổng quan
        </Button>
      </PageHeader>

      {/* Stats */}
      <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Tổng pattern</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{confidenceMemory.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Đã kiểm chứng</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {confidenceMemory.filter((r) => r.status === 'Đã kiểm chứng').length}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Đang thử nghiệm</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
            {confidenceMemory.filter((r) => r.status === 'Đang thử nghiệm').length}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Tổng số test</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-ink">
            {confidenceMemory.reduce((sum, r) => sum + r.tests, 0)}
          </p>
        </div>
      </div>

      {/* Memory cards */}
      <div className="mt-8 space-y-4">
        {confidenceMemory.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface-alt py-16 text-center">
            <Brain className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">Chưa có bài học nào được lưu.</p>
            <Button onClick={() => navigate('/app/projects/demo/test')} className="mt-4 bg-garnet text-white hover:bg-garnet/90 shadow-md shadow-garnet/20">
              Chạy thử nghiệm để tạo bài học
            </Button>
          </div>
        ) : (
          confidenceMemory.map((record) => (
            <div
              key={record.id}
              className={cn(
                'rounded-xl border bg-surface p-5 transition-colors hover:border-primary/30',
                record.status === 'Đã kiểm chứng' ? 'border-emerald-500/20' : 'border-amber-200 dark:border-amber-900/40'
              )}
            >
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Pattern + context */}
                <div className="lg:col-span-3">
                  <div className="flex items-start gap-2">
                    <div className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      record.status === 'Đã kiểm chứng' ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-amber-50 dark:bg-amber-950/30'
                    )}>
                      <Sparkles className={cn(
                        'h-4 w-4',
                        record.status === 'Đã kiểm chứng' ? 'text-emerald-500 dark:text-emerald-400' : 'text-amber-500 dark:text-amber-400'
                      )} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-ink">{record.pattern}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{record.context}</p>
                    </div>
                  </div>
                </div>

                {/* Intervention */}
                <div className="lg:col-span-3">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Can thiệp</p>
                  <p className="mt-1 text-sm text-ink">{record.intervention}</p>
                </div>

                {/* Outcome */}
                <div className="lg:col-span-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Kết quả</p>
                  <p className="mt-1 text-sm font-medium text-emerald-600 dark:text-emerald-400">{record.outcome}</p>
                </div>

                {/* Confidence */}
                <div className="lg:col-span-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Độ tin cậy</p>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-border">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          record.confidence >= 90 ? 'bg-emerald-500' : record.confidence >= 70 ? 'bg-amber-500' : 'bg-muted-foreground'
                        )}
                        style={{ width: `${record.confidence}%` }}
                      />
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-ink">{record.confidence}%</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{record.tests} test · {record.createdAt}</p>
                </div>

                {/* Status + action */}
                <div className="flex items-center justify-between gap-2 lg:col-span-2 lg:flex-col lg:items-end lg:justify-center">
                  <StatusBadge variant={record.status === 'Đã kiểm chứng' ? 'success' : 'warning'}>
                    {record.status === 'Đã kiểm chứng' && <Check className="h-3 w-3" />}
                    {record.status}
                  </StatusBadge>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleUsePattern(record.pattern)}
                    className="text-xs"
                  >
                    <TrendingUp className="mr-1 h-3 w-3" />
                    Dùng
                    <ArrowRight className="ml-1 h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
