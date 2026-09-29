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
        <Button onClick={() => navigate('/app/projects/demo/align')} className="mt-4 bg-primary hover:bg-primary-hover text-white">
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
          className="bg-primary hover:bg-primary-hover active:bg-primary-active text-white disabled:opacity-50 cursor-pointer"
        >
          Chọn can thiệp
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </PageHeader>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Hypothesis ranking */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Các giả thuyết hàng đầu</h2>
          {hypotheses.map((hyp) => (
            <button
              key={hyp.id}
              onClick={() => setHypothesisId(hyp.id)}
              className={cn(
                'w-full rounded-xl border p-4 text-left transition-all',
                hypothesisId === hyp.id
                  ? 'bg-surface-selected border-border-selected ring-1 ring-border-selected shadow-sm'
                  : 'border-border bg-surface hover:border-border-strong hover:bg-surface-hover'
              )}
            >
              <div className="flex items-start gap-3">
                <div className={cn(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  hypothesisId === hyp.id ? 'bg-surface-interactive border border-border-selected text-white' : 'bg-surface-raised border border-border text-muted-foreground'
                )}>
                  {hyp.rank}
                </div>
                <div className="flex-1">
                  <p className={cn("text-sm font-semibold", hypothesisId === hyp.id ? "text-white" : "text-foreground")}>{hyp.title}</p>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Độ tin cậy</span>
                      <span className="text-xs font-bold tabular-nums text-foreground">{hyp.confidence}%</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <TrendingUp className="h-3 w-3 text-emerald-400" />
                      <span className="text-xs font-medium text-emerald-400">{hyp.estimatedUplift}</span>
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>

        {/* Center: Selected hypothesis detail */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Chi tiết giả thuyết được chọn</h2>
          {selectedHypothesis && (
            <>
              {/* Observed evidence */}
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-5">
                <div className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-semibold text-amber-400">Bằng chứng quan sát được</h3>
                </div>
                <div className="mt-3 space-y-2">
                  {selectedHypothesis.evidence.map((ev) => (
                    <div key={ev.label} className="flex items-center justify-between rounded-lg bg-surface-interactive border border-border px-3 py-2">
                      <span className="text-sm text-muted-foreground">{ev.label}</span>
                      <span className="text-sm font-semibold tabular-nums text-foreground">{ev.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* AI reasoning */}
              <div className="rounded-xl border border-border bg-surface p-5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-muted-foreground" />
                  <h3 className="text-sm font-semibold text-foreground">Lý giải của AI</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-foreground">{selectedHypothesis.reasoning}</p>
              </div>
            </>
          )}
        </div>

        {/* Right: Intervention selection */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">Chọn một can thiệp</h2>
          {interventions.map((intervention) => (
            <button
              key={intervention.id}
              onClick={() => handleSelectIntervention(intervention.id)}
              className={cn(
                'w-full overflow-hidden rounded-xl border text-left transition-all',
                selectedInterventionId === intervention.id
                  ? 'border-2 border-primary bg-surface-selected ring-2 ring-primary/20 shadow-sm'
                  : 'border-border bg-surface hover:border-border-strong hover:bg-surface-hover'
              )}
            >
              <div className="flex gap-3 p-4">
                <div className="h-20 w-14 shrink-0 overflow-hidden rounded-md bg-black border border-border">
                  <SceneSVG type={intervention.thumbnail as SceneThumb} variant="control" className="h-full w-full" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <p className={cn("text-sm font-semibold", selectedInterventionId === intervention.id ? "text-white" : "text-foreground")}>{intervention.label}</p>
                    {selectedInterventionId === intervention.id && (
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary shadow-sm">
                        <Check className="h-3 w-3 text-primary-foreground stroke-[3]" />
                      </div>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{intervention.description}</p>
                  <div className="mt-2 flex items-center gap-3">
                    <span className="text-xs font-medium text-muted-foreground">Độ tin cậy: {intervention.confidence}%</span>
                    <span className="text-xs font-medium text-emerald-400">↑ {intervention.estimatedUplift}</span>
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
