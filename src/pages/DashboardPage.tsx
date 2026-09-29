import { useNavigate } from 'react-router-dom';
import { Plus, Play, TrendingUp, FlaskConical, Brain, ArrowRight, AlertTriangle, Lightbulb, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { MetricCard } from '@/components/shared/MetricCard';
import { InsightCard } from '@/components/shared/InsightCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { demoProjects } from '@/data/demoProject';

export function DashboardPage() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);
  const demoMode = useReCutStore((s) => s.demoMode);
  const confidenceMemory = useReCutStore((s) => s.confidenceMemory);

  const handleDemo = () => {
    loadDemo();
    navigate('/app/projects/demo/decompose');
  };

  const statusVariant = (status: string) => {
    switch (status) {
      case 'Đang phân tích': return 'amber' as const;
      case 'Sẵn sàng tái tạo': return 'brand' as const;
      case 'Đang thử nghiệm': return 'brand' as const;
      case 'Đã học': return 'success' as const;
      default: return 'muted' as const;
    }
  };

  return (
    <div className="mx-auto max-w-[1140px] px-6 py-8">
      <PageHeader
        title="Creative Diagnosis & Smart Remake"
        subtitle="Phân tích creative quảng cáo, phát hiện vùng yếu và tái tạo thông minh để cải thiện hiệu suất."
      >
        <button
          onClick={() => navigate('/app/projects/demo/upload')}
          className="flex h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-surface-alt"
        >
          <Plus className="h-4 w-4" />
          Phân tích creative mới
        </button>
        <button
          onClick={handleDemo}
          className="flex h-10 items-center gap-2 rounded-lg bg-primary hover:bg-primary-hover active:bg-primary-active px-4 text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          <Play className="h-4 w-4" />
          Dùng dự án demo
        </button>
      </PageHeader>

      {/* KPI Cards */}
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Creative đang phân tích" value="3" icon={Play} />
        <MetricCard label="CTR uplift trung bình" value="+24,3%" subValue="↑" trend="up" icon={TrendingUp} />
        <MetricCard label="Thử nghiệm hoàn tất" value="12" icon={FlaskConical} />
        <MetricCard label="Bộ nhớ học hỏi" value={String(confidenceMemory.length)} icon={Brain} />
      </div>

      {/* Main content grid */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent projects */}
        <div className="lg:col-span-2">
          <div className="rounded-xl border border-border bg-surface">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="text-base font-semibold text-ink">Dự án gần đây</h2>
              <button
                onClick={() => navigate('/app/projects')}
                className="flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-ink"
              >
                Xem tất cả <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="divide-y divide-border">
              {demoProjects.map((project) => (
                <button
                  key={project.id}
                  onClick={() => {
                    if (!demoMode) loadDemo();
                    navigate('/app/projects/demo/decompose');
                  }}
                  className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-alt"
                >
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-surface-raised border border-border text-sm font-bold text-foreground">
                    {project.brand.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{project.name}</p>
                    <p className="text-xs text-muted-foreground">{project.brand} · {project.market} · {project.category}</p>
                  </div>
                  <StatusBadge variant={statusVariant(project.status)}>
                    {project.status}
                  </StatusBadge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Insight panel */}
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-ink">Insight nổi bật</h2>
          <InsightCard
            title="Vùng yếu phát hiện"
            description="Đoạn Demo (13–21s) có giữ chân giảm 32% so với chuẩn ngành. Người xem rời đi trước khi thấy bằng chứng."
            variant="diagnostic"
            icon={AlertTriangle}
            action={
              <button
                onClick={() => { if (!demoMode) loadDemo(); navigate('/app/projects/demo/align'); }}
                className="flex items-center gap-1 text-sm font-medium text-amber-600 transition-colors hover:text-amber-700"
              >
                Xem chi tiết <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          <InsightCard
            title="Khuyến nghị AI"
            description="Đưa sản phẩm và lợi ích chính vào 3 giây đầu tiên. Pattern interrupt mạnh hơn có thể tăng CTR +18–28%."
            variant="ai"
            icon={Lightbulb}
            action={
              <button
                onClick={() => { if (!demoMode) loadDemo(); navigate('/app/projects/demo/hypothesis'); }}
                className="flex items-center gap-1 text-sm font-medium text-primary transition-colors hover:text-[#FF436B]"
              >
                Tạo giả thuyết <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
          <InsightCard
            title="Bài học đã kiểm chứng"
            description="'Benefit-first product hook' đã tăng CTR +38.7% trong 3 thử nghiệm gần đây."
            variant="success"
            icon={Brain}
            action={
              <button
                onClick={() => navigate('/app/confidence-memory')}
                className="flex items-center gap-1 text-sm font-medium text-emerald-400 transition-colors hover:text-emerald-300"
              >
                Xem bộ nhớ <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />
        </div>
      </div>
    </div>
  );
}
