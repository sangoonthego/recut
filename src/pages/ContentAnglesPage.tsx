import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Sparkles,
  Check,
  CheckCircle2,
  Lock,
  ArrowLeft,
  ArrowRight,
  Gem,
  Clock,
  Smartphone,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { demoContentAngles } from '@/data/demoGeneration';
import { useReCutStore } from '@/store/useReCutStore';

export function ContentAnglesPage() {
  const navigate = useNavigate();
  const { projectId = 'demo' } = useParams();
  const isDemo = !projectId || projectId === 'demo';

  const setProjectMode = useReCutStore((state) => state.setProjectMode);
  const setCurrentStep = useReCutStore((state) => state.setCurrentStep);
  const creativeSettings = useReCutStore((state) => state.creativeSettings);
  const selectedContentAngle = useReCutStore((state) => state.selectedContentAngle);
  const setSelectedContentAngle = useReCutStore((state) => state.setSelectedContentAngle);

  // Set mode to generation & step 3
  useEffect(() => {
    setProjectMode('Generation');
    setCurrentStep(3);
  }, [setProjectMode, setCurrentStep]);

  const [selectedAngleId, setSelectedAngleId] = useState<string>(selectedContentAngle || 'angle-1');

  const handleSelectAngle = (angleId: string, isLimited?: boolean) => {
    if (isLimited) {
      toast.warning('Góc nội dung này cần bổ sung tài sản trước khi áp dụng');
      return;
    }
    setSelectedAngleId(angleId);
    setSelectedContentAngle(angleId);
    toast.success('Đã chọn góc nội dung');
  };

  const handleContinue = () => {
    if (!selectedAngleId) {
      toast.error('Vui lòng chọn một góc nội dung để tiếp tục');
      return;
    }
    toast.success('Chuyển sang Kịch bản & Phân cảnh');
    navigate(isDemo ? '/app/projects/demo/script' : `/app/projects/${projectId}/script`);
  };

  return (
    <div className="min-h-screen bg-transparent pb-16">
      <div className="mx-auto max-w-[1140px] px-4 pt-4 sm:px-6 lg:px-10">

        {/* Stage Eyebrow & Title Area */}
        <div className="pb-4">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Bước 3 / 5
          </span>
          <h1 className="mt-1 text-2xl font-bold text-foreground sm:text-3xl">
            Chọn góc nội dung
          </h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-2xl">
            ReCut đề xuất các hướng creative dựa trên phân tích sản phẩm và thiết lập bạn đã chọn.
          </p>
        </div>

        {/* Context Strip: Dựa trên Product DNA */}
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl bg-surface p-2.5 border border-border shadow-sm text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-foreground mr-2 pl-2">
            <Sparkles className="h-4 w-4 text-muted-foreground" />
            <span>Dựa trên Product DNA</span>
          </div>

          {/* Chip 1: Tone */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 font-medium text-foreground">
            <Gem className="h-3 w-3 text-muted-foreground" />
            <span>{creativeSettings.tone}</span>
          </div>

          {/* Chip 2: Language */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 font-medium text-foreground">
            <span className="text-xs">🇻🇳</span>
            <span>{creativeSettings.language}</span>
          </div>

          {/* Chip 3: Duration */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 font-medium text-foreground">
            <Clock className="h-3 w-3 text-muted-foreground" />
            <span>{creativeSettings.duration}</span>
          </div>

          {/* Chip 4: Format */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 font-medium text-foreground">
            <Smartphone className="h-3 w-3 text-muted-foreground" />
            <span>{creativeSettings.format}</span>
          </div>

          {/* Chip 5: Objective */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-interactive px-2.5 py-1 font-medium text-foreground">
            <Target className="h-3 w-3 text-muted-foreground" />
            <span>{creativeSettings.objective}</span>
          </div>
        </div>

        {/* Angle recommendation workspace */}
        <div className="grid grid-cols-1 gap-6">

          {/* ======================================================== */}
          {/* 2x2 Recommendation Grid                               */}
          {/* ======================================================== */}
          <div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {demoContentAngles.map((angle) => {
                const isSelected = selectedAngleId === angle.id;

                return (
                  <div
                    key={angle.id}
                    onClick={() => handleSelectAngle(angle.id, angle.isLimited)}
                    className={cn(
                      'group relative flex flex-col rounded-2xl border p-5 transition-all cursor-pointer shadow-xs',
                      isSelected
                        ? 'border-2 border-primary bg-primary/[0.03] dark:bg-primary/[0.08] ring-1 ring-primary/20 shadow-md'
                        : angle.isLimited
                          ? 'bg-card border-border/80 hover:border-border-strong opacity-75'
                          : 'bg-card border-border/80 hover:border-primary/40 hover:shadow-md'
                    )}
                  >
                    {/* Selected Micro Indicator */}
                    {isSelected && (
                      <div className="absolute top-3 right-3 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shadow-sm">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </div>
                    )}

                    {/* Top Header: Rank & Suitability */}
                    <div className="flex items-start justify-between pb-3.5">
                      <div className="flex items-center gap-2">
                        <span className={cn(
                          'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold transition-colors',
                          isSelected
                            ? 'bg-primary text-white shadow-xs'
                            : 'bg-muted border border-border text-muted-foreground'
                        )}>
                          {angle.rank}
                        </span>
                        <h3 className="text-base font-bold text-foreground group-hover:text-primary transition-colors">
                          {angle.title}
                        </h3>
                      </div>

                      <div className={cn('text-right', isSelected && 'mr-7')}>
                        <span className={cn('text-sm font-bold', isSelected ? 'text-primary' : 'text-foreground')}>{angle.suitability}%</span>
                        <div className="text-[10px] text-muted-foreground font-medium leading-none">Độ phù hợp</div>
                      </div>
                    </div>

                    {/* Image & Description Row */}
                    <div className="flex gap-3.5 pb-3.5">
                      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-card border border-border/80 shadow-2xs">
                        <img
                          src={angle.image}
                          alt={angle.title}
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        {angle.imageOverlayBadge && (
                          <div className="absolute inset-x-0 bottom-0 bg-black/75 backdrop-blur-[2px] p-1 text-center">
                            <span className="text-[9px] font-semibold text-white leading-tight block truncate">
                              {angle.imageOverlayBadge}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-foreground/80 leading-relaxed font-normal">
                          {angle.description}
                        </p>

                        {/* "Vì sao phù hợp" section */}
                        {!angle.isLimited && (
                          <div className="mt-2.5">
                            <div className="text-[11px] font-bold text-foreground mb-1">Vì sao phù hợp</div>
                            <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                              {angle.reasons.map((reason, rIdx) => (
                                <li key={rIdx} className="flex items-center gap-1.5 truncate">
                                  <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', isSelected ? 'bg-primary' : 'bg-muted-foreground/60')} />
                                  <span className="truncate text-foreground/80">{reason}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Limited Warning Banner (For Angle 4) */}
                    {angle.isLimited && (
                      <div className="mb-3 flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                        <Lock className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        <span>{angle.limitedReason}</span>
                      </div>
                    )}

                    {/* Bottom Sources Tags */}
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-2.5 border-t border-border/60">
                      {angle.sources.map((source, sIdx) => (
                        <span
                          key={sIdx}
                          className={cn(
                            'rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors',
                            isSelected
                              ? 'border-primary/25 bg-primary/10 text-primary font-semibold'
                              : 'border-border/60 bg-muted/40 text-muted-foreground'
                          )}
                        >
                          {source}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>

        {/* ======================================================== */}
        {/* BOTTOM ACTIONS (In-flow directly on the page canvas)    */}
        {/* ======================================================== */}
        <div className="mt-8 flex flex-col items-center justify-between gap-4 sm:flex-row">
          <Button
            variant="outline"
            onClick={() => navigate(isDemo ? '/app/projects/demo/creative-settings' : `/app/projects/${projectId}/creative-settings`)}
            className="h-10 gap-2 rounded-xl border-border bg-surface px-5 text-xs font-semibold text-foreground shadow-sm hover:bg-surface-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại
          </Button>

          <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            Đã lưu 1 phút trước
          </div>

          <Button
            onClick={handleContinue}
            className="h-10 gap-2 rounded-xl bg-primary px-6 text-xs font-bold text-primary-foreground shadow-md shadow-primary/20 hover:bg-primary/90"
          >
            Tiếp tục đến Kịch bản
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>

      </div>
    </div>
  );
}
