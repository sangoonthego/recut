import { useNavigate, useLocation } from 'react-router-dom';
import { Check, Lock } from 'lucide-react';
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
    <div className="flex items-center gap-1 overflow-x-auto px-4 lg:px-6 py-3 scrollbar-thin">
      {stages.map((stage, idx) => {
        const isCompleted = stage.step <= completedStep;
        const isCurrent = stage.step === activeStep;
        const canClick = stage.step <= highestUnlocked;
        const isLocked = stage.step > highestUnlocked;

        return (
          <div key={stage.step} className="flex items-center">
            {idx > 0 && (
              <div
                className={cn(
                  'h-px w-4 lg:w-8 shrink-0',
                  stage.step <= completedStep ? 'bg-teal-500' : 'bg-border'
                )}
              />
            )}
            <button
              disabled={isLocked}
              onClick={() => canClick && navigate(stage.path)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 lg:gap-2 rounded-full px-2 lg:px-3 py-1.5 text-xs lg:text-sm font-medium transition-colors',
                isCurrent && 'bg-primary text-primary-foreground',
                isCompleted && !isCurrent && 'text-teal-600',
                !isCompleted && !isCurrent && !isLocked && 'text-muted-foreground',
                canClick && !isCurrent && 'hover:bg-surface-alt',
                isLocked && 'cursor-not-allowed opacity-40 text-muted-foreground'
              )}
              aria-label={`${stage.label}${isCompleted ? ' — hoàn thành' : ''}${isLocked ? ' — chưa mở' : ''}`}
            >
              <span
                className={cn(
                  'flex h-5 w-5 lg:h-6 lg:w-6 items-center justify-center rounded-full text-[10px] lg:text-xs font-semibold',
                  isCurrent && 'bg-primary-foreground/15',
                  isCompleted && !isCurrent && 'bg-teal-500 text-white',
                  !isCompleted && !isCurrent && !isLocked && 'bg-border',
                  isLocked && 'bg-border'
                )}
              >
                {isCompleted && !isCurrent ? (
                  <Check className="h-3 w-3 lg:h-3.5 lg:w-3.5" />
                ) : isLocked ? (
                  <Lock className="h-2.5 w-2.5 lg:h-3 lg:w-3" />
                ) : (
                  stage.step
                )}
              </span>
              <span className="hidden lg:inline whitespace-nowrap">{stage.label}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
