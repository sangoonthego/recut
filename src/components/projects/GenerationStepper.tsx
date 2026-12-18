import { LockKeyhole } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { generationStages } from '@/lib/generation-workflow';

interface GenerationStepperProps {
  projectId?: string;
  currentStep: number;
  completedSteps?: number[];
  enabledSteps?: number[];
  onStageIntent?: (slug: string) => void;
}

const stageDescriptions: Record<string, string> = {
  product: 'Product DNA & Phân tích',
  'creative-settings': 'Mục tiêu & nền tảng',
  angles: 'Góc tiếp cận & Hook',
  script: 'Kịch bản & Visual cue',
  variants: 'Biến thể thử nghiệm',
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
  onStageIntent,
}: GenerationStepperProps) {
  const navigate = useNavigate();

  return (
    <nav
      aria-label="Quy trình tạo creative"
      className="w-full rounded-2xl border border-border/80 bg-card/90 p-2.5 shadow-xs backdrop-blur-sm transition-all"
    >
      {/* Catalogue Header */}
      <div className="mb-1.5 flex items-center justify-center border-b border-border/50 pb-2 text-center">
        <span className="font-sans text-[11px] font-bold uppercase tracking-[0.06em] text-foreground/75">
          QUY TRÌNH SÁNG TẠO
        </span>
      </div>

      {/* Ordered Catalogue List */}
      <ol className="space-y-0.5">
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
                onMouseEnter={() => { if (enabled) onStageIntent?.(stage.slug); }}
                onFocus={() => { if (enabled) onStageIntent?.(stage.slug); }}
                onClick={() => navigate(`/app/projects/${projectId}/${stage.slug}`)}
                className={cn(
                  'group relative flex w-full cursor-pointer items-start justify-between gap-1.5 rounded-xl px-2 py-1.5 text-left transition-all duration-150',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed',
                  current
                    ? 'border-l-2 border-foreground bg-black/[0.03] pl-2.5 dark:bg-white/[0.06]'
                    : completed
                    ? 'border-l-2 border-emerald-500/60 pl-2.5 hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                    : !enabled
                    ? 'border-l-2 border-transparent pl-2.5 opacity-65'
                    : 'border-l-2 border-transparent pl-2.5 hover:border-border hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1">
                    <span
                      className={cn(
                        'text-[15.5px] font-bold tabular-nums tracking-tight',
                        current
                          ? 'text-foreground'
                          : completed
                          ? 'text-foreground/90'
                          : 'text-foreground/75'
                      )}
                    >
                      {step}.
                    </span>
                    <span
                      className={cn(
                        'truncate text-[15.5px] leading-snug tracking-tight',
                        current
                          ? 'font-bold text-foreground'
                          : completed
                          ? 'font-semibold text-foreground/90 group-hover:text-foreground'
                          : 'font-medium text-foreground/75 group-hover:text-foreground'
                      )}
                    >
                      {stage.label}
                    </span>
                  </div>
                  <p
                    className={cn(
                      'mt-0.5 truncate pl-4 text-[12.5px] leading-snug transition-colors',
                      current
                        ? 'font-medium text-primary'
                        : completed
                        ? 'font-medium text-emerald-600 dark:text-emerald-400'
                        : 'text-muted-foreground'
                    )}
                  >
                    {completed ? 'Đã xác nhận' : stageDescriptions[stage.slug] || ''}
                  </p>
                </div>

                {/* Status indicator on the right */}
                <div className="flex shrink-0 items-center pt-1">
                  {completed && !current ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/15 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      ✓
                    </span>
                  ) : !enabled && !current ? (
                    <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5 text-muted-foreground/75" />
                  ) : current ? (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-primary" />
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
