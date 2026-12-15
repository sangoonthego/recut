import {
  ArrowRight,
  Beaker,
  ChevronRight,
  Clock,
  Layers,
  MoreHorizontal,
  Play,
  Sparkles,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Trophy,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  CreativeLibraryProject,
  ProjectInsight,
  ProjectMetric,
} from '@/types/projectLibrary';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const insightConfig = {
  'weak-region': {
    icon: TriangleAlert,
    badgeBg: 'bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400',
    iconColor: 'text-amber-500',
    label: 'Chẩn đoán drop-off',
  },
  intervention: {
    icon: Sparkles,
    badgeBg: 'bg-surface-raised border-border text-foreground',
    descClass: 'text-muted-foreground',
    iconColor: 'text-muted-foreground',
    label: 'Beauty Angle & Hook',
  },
  experiment: {
    icon: Beaker,
    badgeBg: 'bg-indigo-500/10 border-indigo-500/25 text-indigo-600 dark:text-indigo-400',
    iconColor: 'text-indigo-500',
    label: 'Thử nghiệm biến thể',
  },
  learning: {
    icon: Trophy,
    badgeBg: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400',
    iconColor: 'text-emerald-500',
    label: 'Đã xác thực & Học',
  },
  'generation-info': {
    icon: Layers,
    badgeBg: 'bg-surface-raised border-border text-foreground',
    descClass: 'text-muted-foreground',
    iconColor: 'text-muted-foreground',
    label: 'Product DNA',
  },
} as const;

const metricToneStyles: Record<ProjectMetric['tone'], { text: string; bg: string; icon?: typeof TrendingUp }> = {
  neutral: { text: 'text-foreground', bg: 'bg-muted/40 text-muted-foreground' },
  weak: { text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', icon: TrendingDown },
  positive: { text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', icon: TrendingUp },
  ai: { text: 'text-primary', bg: 'bg-primary/10 text-primary', icon: Sparkles },
};

export function ProjectPipelineProgress({
  currentStage,
  mode = 'Optimizer',
  compact = false,
}: {
  currentStage: number;
  mode?: 'Generation' | 'Optimizer';
  compact?: boolean;
}) {
  const percent = Math.round((currentStage / 7) * 100);

  if (compact) {
    return (
      <div className="w-full space-y-1.5" aria-label={`Tiến độ pipeline: bước ${currentStage} trên 7 (${percent}%)`}>
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-foreground">
            Bước {currentStage}/7
          </span>
          <span className="text-[10px] tabular-nums text-muted-foreground font-medium">
            {percent}% hoàn thành
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60 p-0.5">
          <div
            className={cn(
              'h-full rounded-full transition-all duration-500',
              mode === 'Generation'
                ? 'bg-gradient-to-r from-pink-500 to-rose-500'
                : 'bg-gradient-to-r from-primary to-indigo-600'
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex min-w-0 items-center gap-1.5"
      aria-label={`Tiến độ pipeline: bước ${currentStage} trên 7`}
    >
      {Array.from({ length: 7 }, (_, index) => {
        const step = index + 1;
        const isCurrent = step === currentStage;
        const isCompleted = step < currentStage;

        return (
          <div key={step} className="flex min-w-0 flex-1 items-center last:flex-none">
            <span
              aria-hidden="true"
              className={cn(
                'flex shrink-0 items-center justify-center rounded-full border text-[9px] font-bold tabular-nums transition-colors',
                'h-5 w-5',
                isCurrent
                  ? 'border-primary bg-primary text-white shadow-sm ring-2 ring-primary/20'
                  : isCompleted
                    ? 'border-foreground/80 bg-foreground text-background font-semibold'
                    : 'border-border bg-muted/40 text-muted-foreground'
              )}
            >
              {isCompleted ? '✓' : step}
            </span>
            {step < 7 && (
              <span
                aria-hidden="true"
                className={cn(
                  'h-0.5 min-w-2 flex-1 mx-1 rounded-full transition-colors',
                  isCompleted ? 'bg-foreground/70' : 'bg-border'
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ProjectInsightPanel({
  insight,
  experimentProgress,
  compact = false,
}: {
  insight: ProjectInsight;
  experimentProgress?: number;
  compact?: boolean;
}) {
  const config = insightConfig[insight.kind] || insightConfig['generation-info'];
  const Icon = config.icon;

  return (
    <div
      className={cn(
        'rounded-xl border transition-colors',
        compact ? 'p-2.5' : 'p-3',
        config.badgeBg
      )}
    >
      <div className="flex items-start gap-2">
        <Icon className={cn('h-4 w-4 shrink-0 mt-0.5', config.iconColor)} aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-semibold leading-tight">{insight.title}</p>
          </div>
          <p
            className={cn(
              'mt-1 text-[11px] leading-relaxed line-clamp-2',
              'descClass' in config ? config.descClass : 'opacity-90'
            )}
          >
            {insight.description}
          </p>
        </div>
      </div>
      {experimentProgress !== undefined && (
        <div className="mt-2.5 flex items-center gap-2 pl-6">
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted/60">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${experimentProgress}%` }}
            />
          </div>
          <span className="text-[10px] font-bold tabular-nums">
            {experimentProgress}% hoàn tất
          </span>
        </div>
      )}
    </div>
  );
}

export function ProjectMediaPreview({
  project,
  className,
  showPlay = true,
}: {
  project: CreativeLibraryProject;
  className?: string;
  showPlay?: boolean;
}) {
  const isGen = project.mode === 'Generation';

  return (
    <div className={cn('group/media relative isolate overflow-hidden bg-muted/80', className)}>
      <img
        src={project.thumbnail}
        alt={`Mock creative ${project.name}`}
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        style={{ objectPosition: project.objectPosition || '50% 50%' }}
        loading="lazy"
      />

      {/* Subtle overlay vignette */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/40" />

      {/* Top badges */}
      <div className="absolute left-3 top-3 right-3 flex items-center justify-between gap-2 z-10">
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md shadow-sm border',
            isGen
              ? 'bg-black/65 border-white/15 text-white/95'
              : 'bg-indigo-600/30 border-indigo-400/40 text-indigo-100'
          )}
        >
          {isGen ? <Sparkles className="h-3 w-3 text-white/80" /> : <Zap className="h-3 w-3 text-indigo-300" />}
          {project.mode}
        </span>

        <span className="rounded-full bg-black/50 border border-white/20 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-md">
          {project.aspectRatio}
        </span>
      </div>

      {/* Center play icon on hover */}
      {showPlay && (
        <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-black/60 text-white shadow-xl backdrop-blur-md opacity-0 scale-90 transition-all duration-300 group-hover:opacity-100 group-hover:scale-100 z-10">
          <Play className="ml-0.5 h-4 w-4 fill-white text-white" aria-hidden="true" />
        </span>
      )}

      {/* Bottom meta bar */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between px-3 pb-2.5 pt-6 text-[10px] font-medium text-white z-10">
        <span className="inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 backdrop-blur-md border border-white/10 font-semibold">
          {project.platform}
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-0.5 backdrop-blur-md border border-white/10 tabular-nums">
          <Clock className="h-3 w-3 opacity-70" />
          {project.duration}
        </span>
      </div>
    </div>
  );
}

export function ProjectMetrics({
  metrics,
  hideContext = true,
  prominent = false,
}: {
  metrics: ProjectMetric[];
  hideContext?: boolean;
  prominent?: boolean;
}) {
  return (
    <div className={cn('grid grid-cols-3', prominent ? 'gap-4' : 'gap-2')}>
      {metrics.map((metric) => {
        const toneStyle = metricToneStyles[metric.tone] || metricToneStyles.neutral;
        const Icon = toneStyle.icon;

        return (
          <div
            key={metric.label}
            className={cn(
              'min-w-0 rounded-xl border border-border/60 bg-muted/30 p-2 sm:p-2.5 transition-colors',
              prominent && 'p-3'
            )}
          >
            <p
              className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground truncate"
              title={metric.label}
            >
              {metric.label}
            </p>
            <div className="mt-1 flex items-baseline gap-1">
              <span
                className={cn(
                  'font-bold leading-tight tabular-nums truncate tracking-tight',
                  prominent ? 'text-lg xl:text-xl' : 'text-sm sm:text-base',
                  toneStyle.text
                )}
                title={metric.value}
              >
                {metric.value}
              </span>
              {Icon && <Icon className={cn('h-3 w-3 shrink-0', toneStyle.text)} />}
            </div>
            {!hideContext && metric.context && (
              <p
                className="mt-1 text-[10px] leading-tight text-muted-foreground truncate"
                title={metric.context}
              >
                {metric.context}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ProjectGridCard({
  project,
  onOpen,
}: {
  project: CreativeLibraryProject;
  onOpen: (project: CreativeLibraryProject) => void;
}) {
  const isGen = project.mode === 'Generation';

  return (
    <div
      onClick={() => onOpen(project)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(project);
        }
      }}
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border/80 bg-card hover:border-border-strong hover:shadow-xl transition-all duration-300 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      aria-label={`Mở dự án ${project.name}`}
    >
      {/* Visual Thumbnail */}
      <ProjectMediaPreview
        project={project}
        className="aspect-[16/10] w-full"
      />

      {/* Card Content */}
      <div className="flex min-h-0 flex-1 flex-col p-4">
        {/* Brand & Meta Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
            <span className="font-bold text-foreground tracking-tight">
              {project.brand}
            </span>
            <span>·</span>
            <span>{project.category}</span>
            <span>·</span>
            <span className="truncate">{project.platform}</span>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger
              asChild
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                aria-label="Tùy chọn dự án"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44 rounded-xl">
              <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onOpen(project); }}>
                Chi tiết dự án
              </DropdownMenuItem>
              <DropdownMenuItem onClick={(e) => e.stopPropagation()}>
                Nhân bản creative
              </DropdownMenuItem>
              <DropdownMenuItem onClick={(e) => e.stopPropagation()}>
                Xuất video MP4
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={(e) => e.stopPropagation()} className="text-destructive">
                Xóa dự án
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Project Title */}
        <h3 className="mt-1.5 text-base font-bold text-foreground tracking-tight line-clamp-1">
          {project.name}
        </h3>

        {/* Beauty Intelligence Tag / Diagnostic */}
        <div className="mt-3">
          <ProjectInsightPanel
            insight={project.insight}
            experimentProgress={project.experimentProgress}
            compact
          />
        </div>

        {/* Pipeline or Metrics Row */}
        <div className="mt-3.5 pt-3 border-t border-border/60">
          {isGen ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-foreground">
                  Giai đoạn {project.currentStage}/7
                </span>
                <span className="text-foreground-secondary font-semibold">
                  {project.currentStageLabel}
                </span>
              </div>
              <ProjectPipelineProgress
                currentStage={project.currentStage}
                mode={project.mode}
                compact
              />
            </div>
          ) : (
            <ProjectMetrics metrics={project.metrics} hideContext />
          )}
        </div>

        {/* Card Footer */}
        <div className="mt-4 pt-3 border-t border-border/50 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{project.updatedLabel}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-primary group-hover:translate-x-0.5 transition-transform">
            Tiếp tục
            <ChevronRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </div>
  );
}

export function ProjectListCard({
  project,
  onOpen,
}: {
  project: CreativeLibraryProject;
  onOpen: (project: CreativeLibraryProject) => void;
}) {
  const isGen = project.mode === 'Generation';

  return (
    <div
      onClick={() => onOpen(project)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(project);
        }
      }}
      className="group grid w-full min-w-0 grid-cols-[160px_minmax(180px,1fr)_minmax(220px,1.2fr)_minmax(180px,0.8fr)_40px] items-center gap-4 overflow-hidden rounded-2xl border border-border/80 bg-card p-3 text-left shadow-xs transition-all hover:border-border-strong hover:shadow-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Mở dự án ${project.name}`}
    >
      <ProjectMediaPreview
        project={project}
        className="aspect-[16/10] h-[95px] w-[160px] rounded-xl shrink-0"
      />

      <div className="min-w-0">
        <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
          {project.brand} · {project.category}
        </span>
        <h3 className="truncate text-sm font-bold text-foreground tracking-tight mt-0.5">
          {project.name}
        </h3>
        <p className="mt-1 text-[11px] text-muted-foreground">{project.updatedLabel}</p>
      </div>

      <div className="min-w-0">
        <ProjectInsightPanel
          insight={project.insight}
          experimentProgress={project.experimentProgress}
          compact
        />
      </div>

      <div className="min-w-0">
        {isGen ? (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-foreground">
              Bước {project.currentStage}/7 · {project.currentStageLabel}
            </p>
            <ProjectPipelineProgress
              currentStage={project.currentStage}
              mode={project.mode}
              compact
            />
          </div>
        ) : (
          <ProjectMetrics metrics={project.metrics} hideContext />
        )}
      </div>

      <div className="flex justify-end">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground group-hover:bg-primary group-hover:text-white transition-colors">
          <ArrowRight className="h-4 w-4" />
        </span>
      </div>
    </div>
  );
}

export function ProjectMobileCard({
  project,
  onOpen,
}: {
  project: CreativeLibraryProject;
  onOpen: (project: CreativeLibraryProject) => void;
}) {
  return (
    <div
      onClick={() => onOpen(project)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(project);
        }
      }}
      className="group w-full min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card p-3 text-left shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      aria-label={`Mở dự án ${project.name}`}
    >
      <div className="grid min-w-0 grid-cols-[100px_minmax(0,1fr)] gap-3">
        <ProjectMediaPreview
          project={project}
          className="aspect-[4/5] h-[120px] rounded-xl"
          showPlay={false}
        />
        <div className="flex min-w-0 flex-col justify-between">
          <div>
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
              {project.brand} · {project.category}
            </span>
            <h3 className="line-clamp-2 text-sm font-bold text-foreground mt-0.5 leading-snug">
              {project.name}
            </h3>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Bước {project.currentStage}/7 · {project.currentStageLabel}
            </p>
          </div>
          <div className="mt-2">
            <ProjectInsightPanel
              insight={project.insight}
              compact
            />
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-border/50 pt-2.5 text-[11px] text-muted-foreground">
        <span>{project.updatedLabel}</span>
        <span className="inline-flex items-center gap-1 font-semibold text-primary">
          Tiếp tục
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  );
}
