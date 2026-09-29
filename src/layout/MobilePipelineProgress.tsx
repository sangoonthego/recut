import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Check, Lock } from 'lucide-react';
import { useReCutStore, getHighestUnlockedStep, getCompletedStep } from '@/store/useReCutStore';
import { Progress } from '@/components/ui/progress';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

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

export function MobilePipelineProgress() {
  const location = useLocation();
  const navigate = useNavigate();
  const pipelineStage = useReCutStore((s) => s.pipelineStage);
  const completedStep = getCompletedStep(pipelineStage);
  const highestUnlocked = getHighestUnlockedStep(pipelineStage);

  const currentStageIndex = stages.findIndex((s) => s.path === location.pathname);
  const currentStep = currentStageIndex >= 0 ? currentStageIndex + 1 : 1;
  const currentLabel = stages[currentStageIndex]?.label || 'Tải lên';
  const progress = (completedStep / 8) * 100;

  return (
    <div className="px-4 py-2.5">
      <Sheet>
        <SheetTrigger asChild>
          <button className="flex w-full items-center justify-between">
            <div className="flex items-center gap-3 flex-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                {currentStep}
              </span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-foreground truncate">{currentLabel}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    Bước {currentStep} / 8
                  </span>
                </div>
                <Progress value={progress} className="mt-1.5 h-1" />
              </div>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground ml-2 shrink-0" />
          </button>
        </SheetTrigger>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>Pipeline ReCut</SheetTitle>
          </SheetHeader>
          <div className="mt-4 space-y-1 pb-4">
            {stages.map((stage) => {
              const isCompleted = stage.step <= completedStep;
              const isCurrent = stage.step === currentStep;
              const canClick = stage.step <= highestUnlocked;
              const isLocked = stage.step > highestUnlocked;

              return (
                <button
                  key={stage.step}
                  disabled={isLocked}
                  onClick={() => {
                    if (canClick) navigate(stage.path);
                  }}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left transition-colors',
                    isCurrent && 'bg-surface-selected border border-border-selected',
                    canClick && !isCurrent && 'hover:bg-surface-interactive',
                    isLocked && 'opacity-40 cursor-not-allowed'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold shrink-0',
                      isCurrent && 'bg-primary text-white shadow-xs',
                      isCompleted && !isCurrent && 'bg-surface-selected text-foreground border border-border-selected',
                      !isCompleted && !isCurrent && 'bg-surface-raised border border-border-strong text-muted-foreground'
                    )}
                  >
                    {isCompleted && !isCurrent ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : isLocked ? (
                      <Lock className="h-3 w-3" />
                    ) : (
                      stage.step
                    )}
                  </span>
                  <span
                    className={cn(
                      'text-sm font-medium',
                      isCurrent && 'text-foreground font-bold',
                      isCompleted && !isCurrent && 'text-foreground font-semibold',
                      !isCompleted && !isCurrent && !isLocked && 'text-foreground-secondary',
                      isLocked && 'text-muted-foreground'
                    )}
                  >
                    {stage.label}
                  </span>
                </button>
              );
            })}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
