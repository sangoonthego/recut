import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, Sparkles, Check, TrendingUp } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { SceneSVG } from '@/components/media/SceneSVG';
import { useReCutStore } from '@/store/useReCutStore';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

type SceneThumb = 'hook' | 'problem' | 'reveal' | 'demo' | 'proof' | 'cta';

export function HypothesisPage() {
  const navigate = useNavigate();
  const hypotheses = useReCutStore((s) => s.hypotheses);
  const interventions = useReCutStore((s) => s.interventions);
  const selectHypothesis = useReCutStore((s) => s.selectHypothesis);
  const selectIntervention = useReCutStore((s) => s.selectIntervention);
  const [selectedInterventionId, setSelectedInterventionId] = useState<string | null>(null);

  const [hypothesisId, setHypothesisId] = useState<string | null>(hypotheses[0]?.id || null);
  const selectedHypothesis = hypotheses.find((h) => h.id === hypothesisId);

  const handleSelectIntervention = (id: string) => {
    setSelectedInterventionId(id);
    const intervention = interventions.find((i) => i.id === id);
    if (intervention) selectIntervention(intervention);
  };

  const handleContinue = () => {
    if (!selectedHypothesis || !selectedInterventionId) return;
    selectHypothesis(selectedHypothesis);
    toast.success('Đã chọn can thiệp.');
    navigate('/app/projects/demo/remake');
  };

  if (hypotheses.length === 0) {
    return (
      <div className="mx-auto max-w-[800px] px-6 py-16 text-center">
        <p className="text-muted-foreground">Chưa có giả thuyết.</p>
        <Button onClick={() => navigate('/app/projects/demo/align')} className="mt-4 bg-scarlet-500 text-white hover:bg-scarlet-600">
          Quay lại căn chỉnh
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1140px] px-6 py-8">
      <PageHeader
        title="Giả thuyết vùng yếu"
        subtitle="Xếp hạng nguyên nhân có thể gây tụt hiệu suất và chọn một can thiệp."
      >
        <Button
          onClick={handleContinue}
          disabled={!selectedInterventionId}
          className="bg-scarlet-500 text-white hover:bg-scarlet-600 disabled:opacity-50"
        >
          Chọn can thiệp
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Hypothesis ranking */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Các giả thuyết hàng đầu</h2>
          {hypotheses.map((hyp) => (
            <button
              key={hyp.id}
              onClick={() => setHypothesisId(hyp.id)}
              className={cn(
                'w-full rounded-xl border p-4 text-left transition-all',
                hypothesisId === hyp.id
                  ? 'border-scarlet-500 bg-scarlet-50 shadow-sm'
                  : 'border-border bg-surface hover:border-scarlet-500/30'
              )}
            >
              <div className="flex items-start gap-3">
                <div className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  hypothesisId === hyp.id ? 'bg-scarlet-500 text-white' : 'bg-surface-alt text-muted-foreground'
                )}>
                  {hyp.rank}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-ink">{hyp.title}</p>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Độ tin cậy</span>
                      <span className="text-xs font-bold tabular-nums text-plum-500">{hyp.confidence}%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <TrendingUp className="h-3 w-3 text-teal-500" />
                      <span className="text-xs font-medium text-teal-600">{hyp.estimatedUplift}</span>
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Center: Selected hypothesis detail */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-ink">Chi tiết giả thuyết được chọn</h2>
          {selectedHypothesis && (
            <>
              {/* Observed evidence */}
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-amber-500" />
                  <h3 className="text-sm font-semibold text-amber-600">Bằng chứng quan sát được</h3>
                </div>
                <div className="mt-3 space-y-2">
                  {selectedHypothesis.evidence.map((ev) => (
                    <div key={ev.label} className="flex items-center justify-between rounded-lg bg-white/60 px-3 py-2">
                      <span className="text-sm text-muted-foreground">{ev.label}</span>
                      <span className="text-sm font-semibold tabular-nums text-ink">{ev.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* AI reasoning */}
              <div className="rounded-xl border border-plum-400/30 bg-plum-50 p-5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-plum-500" />
                  <h3 className="text-sm font-semibold text-plum-500">Lý giải của AI</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-ink">{selectedHypothesis.reasoning}</p>
              </div>
            </>
          )}
        </div>

        {/* Right: Intervention selection */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Chọn một can thiệp</h2>
          {interventions.map((intervention) => (
            <button
              key={intervention.id}
              onClick={() => handleSelectIntervention(intervention.id)}
              className={cn(
                'w-full overflow-hidden rounded-xl border text-left transition-all',
                selectedInterventionId === intervention.id
                  ? 'border-scarlet-500 shadow-sm ring-2 ring-scarlet-500/20'
                  : 'border-border bg-surface hover:border-scarlet-500/30'
              )}
            >
              <div className="flex gap-3 p-4">
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-md bg-dark-canvas">
                  <SceneSVG type={intervention.thumbnail as SceneThumb} variant="control" className="h-full w-full" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-ink">{intervention.label}</p>
                    {selectedInterventionId === intervention.id && (
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-scarlet-500">
                        <Check className="h-3 w-3 text-white" />
                      </div>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{intervention.description}</p>
                  <div className="mt-2 flex items-center gap-3">
                    <span className="text-xs font-medium text-plum-500">Độ tin cậy: {intervention.confidence}%</span>
                    <span className="text-xs font-medium text-teal-600">↑ {intervention.estimatedUplift}</span>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
