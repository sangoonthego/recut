import { LockKeyhole } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { generationStages } from '@/lib/generation-workflow';

interface GenerationStepperProps {
  projectId?: string;
  currentStep: number;
  completedSteps?: number[];
  enabledSteps?: number[];
}

const stageDescriptions: Record<string, string> = {
  product: 'Product DNA & Phân tích',
  'creative-settings': 'Mục tiêu, nền tảng & CTA',
  angles: 'Góc tiếp cận & Hook đề xuất',
  script: 'Kịch bản phân cảnh & Visual cue',
  variants: 'Biến thể video thử nghiệm',
};

/**
 * Editorial Catalogue / Table of Contents stepper (Right Rail).
 * Retains exact 5-button contract and accessible names for unit tests.
 */
export function GenerationStepper({
  projectId = 'demo',
  currentStep,
  completedSteps = [],
  enabledSteps = [1],
}: GenerationStepperProps) {
  const navigate = useNavigate();

  return (
    <nav
      aria-label="Quy trình tạo creative"
      className="w-full rounded-2xl border border-border/80 bg-card/90 backdrop-blur-sm p-4 sm:p-4.5 shadow-xs transition-all"
    >
      {/* Catalogue Header (Image 2 style) */}
      <div className="flex items-center justify-between pb-3 mb-2.5 border-b border-border/50">
        <span className="text-[10px] font-bold tracking-[0.14em] text-muted-foreground uppercase font-sans">
          QUY TRÌNH SÁNG TẠO
        </span>
        <span className="text-[10px] font-bold text-muted-foreground/80 tabular-nums">
          {currentStep} / 5
        </span>
      </div>

      {/* Ordered Catalogue List */}
      <ol className="space-y-1">
        {generationStages.map((stage, index) => {
          const step = index + 1;
          const current = currentStep === step;
          const completed = completedSteps.includes(step);
          const enabled = enabledSteps.includes(step);

          return (
            <li key={stage.slug} className="relative">
              <button
                type="button"
                aria-current={current ? 'step' : undefined}
                disabled={!enabled}
                aria-label={`${stage.label}${completed ? ' — đã xác nhận' : ''}${!enabled ? ' — chưa mở' : ''}`}
                onClick={() => navigate(`/app/projects/${projectId}/${stage.slug}`)}
                className={cn(
                  'w-full text-left transition-all duration-150 group relative py-2 px-2.5 rounded-xl flex items-start justify-between gap-2 cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed',
                  current
                    ? 'border-l-2 border-foreground bg-black/[0.03] dark:bg-white/[0.05] pl-3'
                    : completed
                    ? 'border-l-2 border-emerald-500/50 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] pl-3'
                    : !enabled
                    ? 'border-l-2 border-transparent opacity-40 pl-3'
                    : 'border-l-2 border-transparent hover:border-border hover:bg-black/[0.02] dark:hover:bg-white/[0.03] pl-3'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={cn(
                        'text-xs tabular-nums font-bold tracking-tight',
                        current
                          ? 'text-foreground'
                          : completed
                          ? 'text-foreground/80'
                          : 'text-muted-foreground'
                      )}
                    >
                      {step}.
                    </span>
                    <span
                      className={cn(
                        'text-xs tracking-tight truncate leading-snug',
                        current
                          ? 'font-bold text-foreground'
                          : completed
                          ? 'font-semibold text-foreground/85 group-hover:text-foreground'
                          : 'font-normal text-muted-foreground group-hover:text-foreground'
                      )}
                    >
                      {stage.label}
                    </span>
                  </div>
                  <p
                    className={cn(
                      'text-[10px] leading-tight mt-0.5 pl-3.5 truncate transition-colors',
                      current
                        ? 'text-primary font-medium'
                        : completed
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-muted-foreground/60'
                    )}
                  >
                    {completed ? 'Đã xác nhận' : stageDescriptions[stage.slug] || ''}
                  </p>
                </div>

                {/* Status indicator on the right */}
                <div className="shrink-0 flex items-center pt-0.5">
                  {completed && !current ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold">
                      ✓
                    </span>
                  ) : !enabled && !current ? (
                    <LockKeyhole aria-hidden="true" className="h-3 w-3 text-muted-foreground/50" />
                  ) : current ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
                  ) : null}
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
