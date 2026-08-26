import { useNavigate, useLocation } from 'react-router-dom';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const stages = [
  { step: 1, label: 'Sản phẩm', path: '/app/projects/demo/upload' },
  { step: 2, label: 'Phân tích', path: '/app/projects/demo/analyze' },
  { step: 3, label: 'Thiết lập', path: '/app/projects/demo/creative-settings' },
  { step: 4, label: 'Góc nội dung', path: '/app/projects/demo/angles' },
  { step: 5, label: 'Kịch bản', path: '/app/projects/demo/script' },
  { step: 6, label: 'Biến thể', path: '/app/projects/demo/variants' },
  { step: 7, label: 'Test', path: '/app/projects/demo/test-gen' },
];

interface GenerationStepperProps {
  currentStep?: number;
  completedStep?: number;
}

export function GenerationStepper({ currentStep = 1, completedStep = 0 }: GenerationStepperProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const currentPath = location.pathname;
  const currentStageIndex = stages.findIndex((s) => s.path === currentPath);
  const activeStep = currentStageIndex >= 0 ? currentStageIndex + 1 : currentStep;
  const effectiveCompleted = Math.max(completedStep, activeStep - 1);

  return (
    <div className="flex items-center gap-1 overflow-x-auto py-2 scrollbar-thin">
      {stages.map((stage, idx) => {
        const isCompleted = stage.step <= effectiveCompleted && stage.step !== activeStep;
        const isCurrent = stage.step === activeStep;
        const canClick = stage.step <= effectiveCompleted + 1;
        const isLocked = stage.step > effectiveCompleted + 1;

        return (
          <div key={stage.step} className="flex items-center">
            {idx > 0 && (
              <div
                className={cn(
                  'h-px w-6 lg:w-12 shrink-0 mx-2 transition-colors',
                  stage.step <= activeStep ? 'bg-border' : 'bg-border/50'
                )}
              />
            )}
            <button
              disabled={isLocked}
              onClick={() => canClick && navigate(stage.path)}
              className={cn(
                'group flex shrink-0 items-center gap-2 lg:gap-2.5 px-1 py-1 transition-colors relative',
                isCurrent && 'text-scarlet-500 font-bold',
                isCompleted && 'text-ink hover:text-scarlet-500 font-medium',
                !isCompleted && !isCurrent && 'text-muted-foreground font-medium',
                isLocked && 'cursor-default opacity-50'
              )}
              aria-label={`${stage.label}${isCompleted ? ' — hoàn thành' : ''}${isLocked ? ' — chưa mở' : ''}`}
            >
              {isCompleted ? (
                <span className="flex h-6 w-6 lg:h-7 lg:w-7 items-center justify-center rounded-full bg-teal-500 text-white shadow-sm">
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                </span>
              ) : isCurrent ? (
                <span className="flex h-6 w-6 lg:h-7 lg:w-7 items-center justify-center rounded-full bg-scarlet-500 text-xs font-bold text-white shadow-sm ring-2 ring-scarlet-500/20">
                  {stage.step}
                </span>
              ) : (
                <span className="flex h-6 w-6 lg:h-7 lg:w-7 items-center justify-center rounded-full bg-surface-alt border border-border/80 text-xs font-medium text-muted-foreground">
                  {stage.step}
                </span>
              )}
              <span className={cn(
                'hidden lg:inline whitespace-nowrap text-xs lg:text-sm',
                isCurrent ? 'font-bold text-scarlet-500' : isCompleted ? 'font-medium text-ink' : 'font-medium text-muted-foreground'
              )}>
                {stage.label}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
