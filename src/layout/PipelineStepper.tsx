import { useNavigate, useLocation } from 'react-router-dom';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useReCutStore } from '@/store/useReCutStore';
import type { PipelineStage } from '@/types/project';

const stages = [
  { step: 1, label: 'Tải lên', path: '/projects/demo/upload' },
  { step: 2, label: 'Phân rã', path: '/projects/demo/decompose' },
  { step: 3, label: 'Dòng thời gian', path: '/projects/demo/timeline' },
  { step: 4, label: 'Căn chỉnh', path: '/projects/demo/align' },
  { step: 5, label: 'Giả thuyết', path: '/projects/demo/hypothesis' },
  { step: 6, label: 'Tái tạo', path: '/projects/demo/remake' },
  { step: 7, label: 'Thử nghiệm', path: '/projects/demo/test' },
  { step: 8, label: 'Học hỏi', path: '/projects/demo/learn' },
];

function getCompletedStep(stage: PipelineStage): number {
  switch (stage) {
    case 'EMPTY':
    case 'PROJECT_READY':
    case 'ANALYZING':
      return 0;
    case 'DECOMPOSED':
      return 2;
    case 'TIMELINE_READY':
      return 3;
    case 'ALIGNED':
      return 4;
    case 'HYPOTHESES_READY':
      return 4;
    case 'INTERVENTION_SELECTED':
      return 5;
    case 'VARIANTS_READY':
      return 6;
    case 'EXPERIMENT_READY':
      return 6;
    case 'EXPERIMENT_RUNNING':
      return 7;
    case 'EXPERIMENT_COMPLETED':
      return 7;
    case 'LEARNING_SAVED':
      return 8;
    default:
      return 0;
  }
}

export function PipelineStepper() {
  const navigate = useNavigate();
  const location = useLocation();
  const pipelineStage = useReCutStore((s) => s.pipelineStage);
  const completedStep = getCompletedStep(pipelineStage);

  const currentPath = location.pathname;
  const currentStageIndex = stages.findIndex((s) => s.path === currentPath);
  const activeStep = currentStageIndex >= 0 ? currentStageIndex + 1 : 1;

  return (
    <div className="flex items-center gap-1 overflow-x-auto px-6 py-3 scrollbar-thin">
      {stages.map((stage, idx) => {
        const isCompleted = stage.step <= completedStep;
        const isCurrent = stage.step === activeStep;
        const canClick = stage.step <= completedStep || isCurrent;

        return (
          <div key={stage.step} className="flex items-center">
            {idx > 0 && (
              <div
                className={cn(
                  'h-px w-8 shrink-0',
                  stage.step <= completedStep ? 'bg-teal-500' : 'bg-border'
                )}
              />
            )}
            <button
              disabled={!canClick}
              onClick={() => canClick && navigate(stage.path)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors',
                isCurrent && 'bg-scarlet-500 text-white',
                isCompleted && !isCurrent && 'text-teal-600',
                !isCompleted && !isCurrent && 'text-muted-foreground',
                canClick && !isCurrent && 'hover:bg-surface-alt',
                !canClick && 'cursor-not-allowed opacity-50'
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                  isCurrent && 'bg-white/20',
                  isCompleted && !isCurrent && 'bg-teal-500 text-white',
                  !isCompleted && !isCurrent && 'bg-border'
                )}
              >
                {isCompleted ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  stage.step
                )}
              </span>
              <span className="whitespace-nowrap">{stage.label}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
