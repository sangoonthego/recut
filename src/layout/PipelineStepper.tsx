import { useNavigate, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { useReCutStore, getHighestUnlockedStep, getCompletedStep } from '@/store/useReCutStore';

const stages = [
  { step: 1, label: 'Tải lên', path: '/app/projects/demo/upload' },
  { step: 2, label: 'Phân rã', path: '/app/projects/demo/decompose' },
  { step: 3, label: 'Dòng thời gian', path: '/app/projects/demo/timeline' },
  { step: 4, label: 'Căn chỉnh', path: '/app/projects/demo/align' },
  { step: 5, label: 'Giả thuyết', path: '/app/projects/demo/hypothesis' },
  { step: 6, label: 'Tái tạo', path: '/app/projects/demo/remake' },
  { step: 7, label: 'Thử nghiệm', path: '/app/projects/demo/test' },
  { step: 8, label: 'Học hỏi', path: '/app/projects/demo/learn' },
];

export function PipelineStepper() {
  const navigate = useNavigate();
  const location = useLocation();
  const pipelineStage = useReCutStore((s) => s.pipelineStage);
  const completedStep = getCompletedStep(pipelineStage);
  const highestUnlocked = getHighestUnlockedStep(pipelineStage);

  const currentPath = location.pathname;
  const currentStageIndex = stages.findIndex((s) => s.path === currentPath);
  const activeStep = currentStageIndex >= 0 ? currentStageIndex + 1 : 1;

  return (
    <div className="w-full overflow-x-auto py-3.5 px-2 sm:px-4 scrollbar-none">
      <div className="flex items-start justify-between min-w-[760px] lg:min-w-0 w-full relative">
        {stages.map((stage, idx) => {
          const isCompleted = stage.step <= completedStep;
          const isCurrent = stage.step === activeStep;
          const canClick = stage.step <= highestUnlocked;
          const isLocked = stage.step > highestUnlocked;

          return (
            <div key={stage.step} className="flex-1 relative flex flex-col items-center group">
              {/* Connector line behind circles */}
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
                    'bg-surface-raised border border-border text-muted-foreground font-semibold hover:border-border-strong',
                  isLocked && 'opacity-40 cursor-not-allowed'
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
                  !isCurrent && !isCompleted && 'text-muted-foreground font-medium',
                  isLocked && 'opacity-40 cursor-not-allowed'
                )}
              >
                <span
                  className={cn(
                    'text-[11px] sm:text-xs leading-snug tracking-tight text-center max-w-[90px] sm:max-w-[100px] block',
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
