import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Play, FastForward, Loader2, Check, FlaskConical, Beaker } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { SceneSVG } from '@/components/media/SceneSVG';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function TestPage() {
  const navigate = useNavigate();
  const variants = useReCutStore((s) => s.variants);
  const experimentConfig = useReCutStore((s) => s.experimentConfig);
  const experimentProgress = useReCutStore((s) => s.experimentProgress);
  const startExperiment = useReCutStore((s) => s.startExperiment);
  const fastForwardExperiment = useReCutStore((s) => s.fastForwardExperiment);
  const completeExperiment = useReCutStore((s) => s.completeExperiment);

  const [isSimulating, setIsSimulating] = useState(false);

  useEffect(() => {
    if (!isSimulating) return;
    const timer = setTimeout(() => {
      completeExperiment();
      setIsSimulating(false);
      toast.success('Thử nghiệm mô phỏng hoàn tất.');
      toast.success('Biến thể B là biến thể thắng.');
      navigate('/app/projects/demo/learn');
    }, 3000);
    return () => clearTimeout(timer);
  }, [isSimulating, completeExperiment, navigate]);

  const handleStart = () => {
    startExperiment();
    setIsSimulating(true);
    toast.info('Đang chạy thử nghiệm mô phỏng...');
  };

  const handleFastForward = () => {
    fastForwardExperiment();
    toast.success('Thử nghiệm mô phỏng hoàn tất.');
    toast.success('Biến thể B là biến thể thắng.');
    navigate('/app/projects/demo/learn');
  };

  if (variants.length === 0) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có biến thể để thử nghiệm. Vui lòng tạo biến thể trước.</p>
        <Button onClick={() => navigate('/app/projects/demo/remake')} className="mt-4 bg-primary hover:bg-primary-hover active:bg-primary-active text-white">
          Quay lại tái tạo
        </Button>
      </div>
    );
  }

  const isCompleted = experimentProgress?.isCompleted;

  return (
    <div className="mx-auto max-w-5xl px-6 py-8">
      <PageHeader
        title="Thiết lập thử nghiệm"
        subtitle="Kiểm thử split test mô phỏng để so sánh Control và các biến thể."
      >
        <div className="flex items-center gap-2">
          <StatusBadge variant="amber" className="text-xs font-semibold uppercase">
            <FlaskConical className="h-3 w-3" />
            Mô phỏng
          </StatusBadge>
        </div>
      </PageHeader>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Creative cards + config */}
        <div className="space-y-6 lg:col-span-2">
          {/* Top creative cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {variants.map((v) => {
              const variantLetter = v.id === 'control' ? 'control' : v.id === 'variant-A' ? 'A' : v.id === 'variant-B' ? 'B' : 'C';
              return (
                <div key={v.id} className="overflow-hidden rounded-xl border border-border bg-surface p-3">
                  <div className="relative mx-auto h-32 w-20 overflow-hidden rounded-lg bg-dark-canvas">
                    <SceneSVG type={v.scenes[0].thumbnail as SceneThumb} variant={variantLetter as 'control' | 'A' | 'B' | 'C'} className="h-full w-full" />
                  </div>
                  <p className="mt-2 text-center text-sm font-semibold text-foreground">{v.label}</p>
                  <p className="text-center text-xs text-muted-foreground">{v.isControl ? 'Control' : 'Biến thể'}</p>
                </div>
              );
            })}
          </div>

          {/* Config */}
          <div className="rounded-xl border border-border bg-surface p-5">
            <h2 className="text-base font-semibold text-foreground">Cấu hình thử nghiệm</h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <ConfigRow label="Mục tiêu thử nghiệm" value={experimentConfig?.objective || 'Tối ưu CTR'} />
              <ConfigRow label="KPI chính" value={experimentConfig?.primaryKpi || 'CTR'} />
              <ConfigRow label="KPI phụ" value={experimentConfig?.secondaryKpi || 'CPA'} />
              <ConfigRow label="Thời lượng" value={experimentConfig?.duration || '7 ngày'} />
              <ConfigRow label="Audience" value={experimentConfig?.audience || 'Retargeting 30 ngày'} />
              <ConfigRow label="Market" value={experimentConfig?.market || 'Việt Nam'} />
            </div>

            {/* Traffic split */}
            <div className="mt-5">
              <p className="text-sm font-medium text-foreground">Phân phối traffic</p>
              <div className="mt-2 flex h-8 overflow-hidden rounded-lg border border-border">
                {experimentConfig?.trafficSplit.map((split, i) => (
                  <div
                    key={i}
                    className={cn(
                      'flex items-center justify-center text-xs font-semibold text-white',
                      i === 0 && 'bg-surface-interactive',
                      i === 1 && 'bg-surface-hover',
                      i === 2 && 'bg-surface-selected',
                      i === 3 && 'bg-border-selected'
                    )}
                    style={{ width: `${split.percentage}%` }}
                  >
                    {split.percentage}%
                  </div>
                ))}
              </div>
              <div className="mt-2 flex justify-between text-xs text-muted-foreground font-medium">
                {experimentConfig?.trafficSplit.map((split, i) => (
                  <span key={i}>{split.variant}</span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Experiment status */}
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold text-foreground">Trạng thái thử nghiệm</h3>
            <div className="mt-4 space-y-3">
              {(experimentProgress?.steps || [
                { label: 'Khởi tạo', status: 'pending' as const },
                { label: 'Phân phối traffic', status: 'pending' as const },
                { label: 'Thu thập kết quả', status: 'pending' as const },
                { label: 'Tổng hợp', status: 'pending' as const },
              ]).map((step, i) => (
                <div key={i} className="flex items-center gap-3">
                  {step.status === 'completed' ? (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500">
                      <Check className="h-3.5 w-3.5 text-white" />
                    </div>
                  ) : step.status === 'active' ? (
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  ) : (
                    <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-border" />
                  )}
                  <span className={cn('text-sm font-medium', step.status === 'pending' ? 'text-muted-foreground' : 'text-foreground')}>
                    {step.label}
                  </span>
                </div>
              ))}
            </div>

            {isCompleted && (
              <div className="mt-4 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-center">
                <p className="text-sm font-semibold text-emerald-400">Thử nghiệm hoàn tất</p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="space-y-2">
            <Button
              onClick={handleStart}
              disabled={isSimulating || isCompleted}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-50 cursor-pointer font-bold"
            >
              {isSimulating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Đang mô phỏng...
                </>
              ) : (
                <>
                  <Play className="mr-2 h-4 w-4" />
                  Bắt đầu thử nghiệm mô phỏng
                </>
              )}
            </Button>
            <Button
              onClick={handleFastForward}
              disabled={isSimulating || isCompleted}
              variant="outline"
              className="w-full border-border hover:bg-surface-hover font-semibold"
            >
              <FastForward className="mr-2 h-4 w-4" />
              Tua nhanh demo
            </Button>
            {isCompleted && (
              <Button
                onClick={() => navigate('/app/projects/demo/learn')}
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
              >
                Xem kết quả
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Demo disclosure */}
          <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 p-3">
            <div className="flex items-start gap-2">
              <Beaker className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <p className="text-xs text-amber-400 font-medium">
                Đây là thử nghiệm mô phỏng. Kết quả được tạo deterministic cho mục đích demo, không phải dữ liệu chiến dịch thật.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ConfigRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface-interactive border border-border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}
