import { useNavigate, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';

const stages = [
  { step: 1, label: 'Nhập sản phẩm', path: '/app/projects/demo/upload' },
  { step: 2, label: 'Hồ sơ sản phẩm', path: '/app/projects/demo/analyze' },
  { step: 3, label: 'Thiết lập creative', path: '/app/projects/demo/creative-settings' },
  { step: 4, label: 'Creative Angle', path: '/app/projects/demo/angles' },
  { step: 5, label: 'Script', path: '/app/projects/demo/script' },
  { step: 6, label: 'Biến thể', path: '/app/projects/demo/variants' },
  { step: 7, label: 'Review', path: '/app/projects/demo/test-gen' },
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
    <div className="w-full overflow-x-auto py-3.5 px-2 sm:px-4 scrollbar-none">
      <div className="flex items-start justify-between min-w-[700px] lg:min-w-0 w-full relative">
        {stages.map((stage, idx) => {
          const isCompleted = stage.step <= effectiveCompleted && stage.step !== activeStep;
          const isCurrent = stage.step === activeStep;
          const canClick = stage.step <= effectiveCompleted + 1;
          const isLocked = stage.step > effectiveCompleted + 1;

          return (
            <div key={stage.step} className="flex-1 relative flex flex-col items-center group">
              {/* Connector line connecting from previous circle to current circle */}
              {idx > 0 && (
                <div
                  className={cn(
                    'absolute top-[16px] sm:top-[18px] right-1/2 left-[-50%] h-[2px] -translate-y-1/2 transition-colors duration-300 pointer-events-none',
                    stage.step <= activeStep ? 'bg-primary' : 'bg-border'
                  )}
                />
              )}

              {/* Step Circle Button on Top */}
              <button
                type="button"
                disabled={isLocked}
                onClick={() => canClick && navigate(stage.path)}
                className={cn(
                  'relative z-10 flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full transition-all duration-200 cursor-pointer disabled:cursor-not-allowed',
                  isCurrent &&
                    'bg-primary text-white font-extrabold shadow-md shadow-primary/25 ring-4 ring-primary/20 scale-105',
                  isCompleted &&
                    'bg-surface-selected text-[#F5F5F5] font-bold border border-border-strong shadow-2xs hover:border-primary/40',
                  !isCurrent &&
                    !isCompleted &&
                    'bg-surface-raised border border-border text-muted-foreground font-semibold hover:border-border-strong'
                )}
                aria-label={`${stage.label}${isCompleted ? ' — hoàn thành' : ''}${isLocked ? ' — chưa mở' : ''}`}
              >
                <span className="text-xs sm:text-sm font-bold">{stage.step}</span>
              </button>

              {/* Step Label Underneath */}
              <button
                type="button"
                disabled={isLocked}
                onClick={() => canClick && navigate(stage.path)}
                className={cn(
                  'mt-2 text-center transition-colors px-1 cursor-pointer disabled:cursor-not-allowed flex flex-col items-center',
                  isCurrent && 'text-primary font-bold',
                  isCompleted && 'text-foreground-secondary font-medium hover:text-foreground',
                  !isCurrent && !isCompleted && 'text-muted-foreground font-medium'
                )}
              >
                <span
                  className={cn(
                    'text-[11px] sm:text-xs leading-snug tracking-tight text-center max-w-[95px] sm:max-w-[110px] block',
                    isCurrent
                      ? 'font-bold text-primary'
                      : isCompleted
                        ? 'font-medium text-foreground-secondary'
                        : 'font-normal text-muted-foreground'
                  )}
                >
                  {stage.label}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
