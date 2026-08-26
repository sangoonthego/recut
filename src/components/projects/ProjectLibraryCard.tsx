import {
  ArrowUpRight,
  Beaker,
  Play,
  Sparkles,
  TriangleAlert,
  Trophy,
  Info
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  CreativeLibraryProject,
  ProjectInsight,
  ProjectMetric,
} from '@/types/projectLibrary';

const insightStyles = {
  'weak-region': {
    icon: TriangleAlert,
    panel: 'border-amber-500/15 bg-amber-50 text-amber-600',
  },
  intervention: {
    icon: Sparkles,
    panel: 'border-plum-400/15 bg-plum-50 text-plum-500',
  },
  experiment: {
    icon: Beaker,
    panel: 'border-scarlet-500/15 bg-scarlet-50 text-scarlet-600',
  },
  learning: {
    icon: Trophy,
    panel: 'border-teal-400/15 bg-teal-50 text-teal-600',
  },
  'generation-info': {
    icon: Info,
    panel: 'border-scarlet-500/15 bg-scarlet-50 text-scarlet-600',
  }
} as const;

const metricToneStyles: Record<ProjectMetric['tone'], string> = {
  neutral: 'text-ink',
  weak: 'text-amber-600',
  positive: 'text-teal-600',
  ai: 'text-plum-500',
};

const insightTextStyles: Record<ProjectInsight['kind'], string> = {
  'weak-region': 'text-amber-600',
  intervention: 'text-plum-500',
  experiment: 'text-scarlet-600',
  learning: 'text-teal-600',
  'generation-info': 'text-scarlet-600'
};

export function ProjectPipelineProgress({
  currentStage,
  mode,
  compact = false,
}: {
  currentStage: number;
  mode: 'Generation' | 'Optimizer';
  compact?: boolean;
}) {
  const isGen = mode === 'Generation';
  const primaryBg = isGen ? 'bg-scarlet-500 text-white border-scarlet-500' : 'bg-plum-500 text-white border-plum-500';

  return (
    <div
      className="flex min-w-0 items-center"
      aria-label={`Tiến độ pipeline: bước ${currentStage} trên 7`}
    >
      {Array.from({ length: 7 }, (_, index) => {
        const step = index + 1;
        const isCompleteOrCurrent = step <= currentStage;

        return (
          <div key={step} className="flex min-w-0 flex-1 items-center last:flex-none">
            <span
              aria-hidden="true"
              className={cn(
                'flex shrink-0 items-center justify-center rounded-full border text-[9px] font-semibold tabular-nums transition-colors',
                compact ? 'h-4 w-4' : 'h-5 w-5',
                isCompleteOrCurrent ? primaryBg : 'border-border bg-surface-alt text-muted-foreground'
              )}
            >
              {step}
            </span>
            {step < 7 && (
              <span
                aria-hidden="true"
                className="h-px min-w-1 flex-1 bg-border"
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
  const style = insightStyles[insight.kind] || insightStyles['generation-info'];
  const Icon = style.icon;

  return (
    <div className={cn('rounded-lg border', compact ? 'p-2.5' : 'p-3', style.panel)}>
      <div className="flex items-start gap-2">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-semibold leading-5">{insight.title}</p>
          <p className="mt-0.5 text-[11px] leading-[1.45] text-current/80 whitespace-pre-wrap">
            {insight.description}
          </p>
        </div>
      </div>
      {experimentProgress !== undefined && (
        <div className="mt-2 flex items-center gap-2 pl-6">
          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-scarlet-500/15">
            <div
              className="h-full rounded-full bg-scarlet-500"
              style={{ width: `${experimentProgress}%` }}
            />
          </div>
          <span className="text-[10px] font-semibold tabular-nums text-scarlet-600">
            {experimentProgress}%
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
    <div className={cn('relative isolate overflow-hidden bg-surface-alt', className)}>
      <img
        src={project.thumbnail}
        alt={`Mock creative ${project.name}`}
        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
        style={{ objectPosition: project.objectPosition }}
      />
      <span className={cn(
        "absolute left-3 top-3 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white shadow-sm backdrop-blur-sm",
        isGen ? "bg-scarlet-500" : "bg-plum-500"
      )}>
        {project.mode}
      </span>
      {showPlay && !isGen && (
        <span className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/30 bg-ink/60 text-white shadow-lg backdrop-blur-md transition-transform group-hover:scale-105">
          <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
        </span>
      )}
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-ink/60 to-transparent px-3 pb-3 pt-9 text-[10px] font-semibold text-white">
        <span className="rounded-md bg-ink/60 px-1.5 py-1 backdrop-blur-sm">{project.platform}</span>
        <span className="rounded-md bg-ink/60 px-1.5 py-1 backdrop-blur-sm">{project.duration}</span>
      </div>
    </div>
  );
}

function ProjectIdentity({ project }: { project: CreativeLibraryProject }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink text-[10px] font-bold text-white">
        {project.brand.slice(0, 2).toUpperCase()}
      </span>
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold tracking-[-0.01em] text-ink">
          {project.name}
        </h3>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {project.brand} <span aria-hidden="true">·</span> {project.domain}{' '}
          <span aria-hidden="true">·</span> {project.category}
        </p>
      </div>
    </div>
  );
}

function ProjectMetrics({
  metrics,
  hideContext = true,
  prominent = false,
}: {
  metrics: ProjectMetric[];
  hideContext?: boolean;
  prominent?: boolean;
}) {
  return (
    <div className={cn('grid grid-cols-3', prominent ? 'gap-5' : 'gap-2 sm:gap-3')}>
      {metrics.map((metric) => (
        <div key={metric.label} className="min-w-0">
          <p
            className={cn(
              'font-semibold uppercase tracking-[0.08em] text-muted-foreground truncate',
              prominent ? 'text-[11px]' : 'text-[9px]'
            )}
            title={metric.label}
          >
            {metric.label}
          </p>
          <p
            className={cn(
              'mt-1 font-bold leading-none tracking-[-0.025em] tabular-nums truncate',
              prominent ? 'text-[22px] xl:text-2xl' : 'text-[15px]',
              metricToneStyles[metric.tone]
            )}
            title={metric.value}
          >
            {metric.value}
          </p>
          {!hideContext && (
            <p
              className={cn(
                'mt-1.5 leading-[1.3] text-muted-foreground',
                prominent ? 'text-[10px]' : 'text-[9px]'
              )}
            >
              {metric.context}
            </p>
          )}
        </div>
      ))}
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
  return (
    <button
      type="button"
      onClick={() => onOpen(project)}
      className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface text-left shadow-[0_6px_22px_rgba(24,20,20,0.04)] transition-all hover:-translate-y-0.5 hover:border-scarlet-500/25 hover:shadow-[0_12px_32px_rgba(24,20,20,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500 focus-visible:ring-offset-2"
      aria-label={`Mở dự án ${project.name}`}
    >
      <ProjectMediaPreview project={project} className="aspect-[16/9] w-full" />
      <div className="flex min-h-0 flex-1 flex-col p-4">
        <ProjectIdentity project={project} />
        <div className="mt-4">
          <ProjectPipelineProgress currentStage={project.currentStage} mode={project.mode} compact />
          <p className="mt-2 text-[11px] font-medium text-ink">
            Bước {project.currentStage} / 7 <span className="mx-1 text-border">·</span>{' '}
            {project.currentStageLabel}
          </p>
        </div>
        <div className="mt-3">
          <ProjectInsightPanel
            insight={project.insight}
            experimentProgress={project.experimentProgress}
            compact
          />
        </div>
        <div className="mt-4 border-t border-border pt-3">
          <ProjectMetrics metrics={project.metrics} />
        </div>
        <div className="mt-auto flex items-center justify-between pt-4 text-[10px] text-muted-foreground">
          <span>Cập nhật {project.updatedLabel}</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-scarlet-50 text-scarlet-600 transition-colors group-hover:bg-scarlet-500 group-hover:text-white">
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
      </div>
    </button>
  );
}

export function ProjectListCard({
  project,
  onOpen,
}: {
  project: CreativeLibraryProject;
  onOpen: (project: CreativeLibraryProject) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(project)}
      className="group grid w-full min-w-0 grid-cols-[220px_minmax(220px,0.8fr)_minmax(260px,1fr)_minmax(210px,0.65fr)_44px] items-center gap-5 overflow-hidden rounded-xl border border-border bg-surface p-3 text-left shadow-[0_5px_18px_rgba(24,20,20,0.035)] transition-all hover:border-scarlet-500/25 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500 focus-visible:ring-offset-2"
      aria-label={`Mở dự án ${project.name}`}
    >
      <ProjectMediaPreview project={project} className="aspect-[16/9] rounded-lg" />
      <div className="min-w-0">
        <ProjectIdentity project={project} />
        <p className="mt-3 text-[10px] text-muted-foreground">Cập nhật {project.updatedLabel}</p>
      </div>
      <div className="min-w-0">
        <ProjectPipelineProgress currentStage={project.currentStage} mode={project.mode} compact />
        <p className="mt-2 text-[11px] font-medium text-ink">
          Bước {project.currentStage} / 7 · {project.currentStageLabel}
        </p>
        <div className="mt-2">
          <ProjectInsightPanel
            insight={project.insight}
            experimentProgress={project.experimentProgress}
            compact
          />
        </div>
      </div>
      <ProjectMetrics metrics={project.metrics} />
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-scarlet-50 text-scarlet-600 transition-colors group-hover:bg-scarlet-500 group-hover:text-white">
        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </span>
    </button>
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
    <button
      type="button"
      onClick={() => onOpen(project)}
      className="group w-full min-w-0 overflow-hidden rounded-xl border border-border bg-surface p-3 text-left shadow-[0_4px_18px_rgba(24,20,20,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500"
      aria-label={`Mở dự án ${project.name}`}
    >
      <div className="grid min-w-0 grid-cols-[108px_minmax(0,1fr)] gap-3">
        <ProjectMediaPreview
          project={project}
          className="aspect-[4/5] h-[135px] rounded-lg"
          showPlay={false}
        />
        <div className="flex min-w-0 flex-col">
          <h3 className="line-clamp-2 text-sm font-semibold leading-5 text-ink">{project.name}</h3>
          <p className="mt-1 truncate text-[10px] text-muted-foreground">
            {project.brand} · {project.category} · {project.platform}
          </p>
          <div className="mt-3">
            <ProjectPipelineProgress currentStage={project.currentStage} mode={project.mode} compact />
            <p className="mt-1.5 text-[10px] font-medium text-ink">
              Bước {project.currentStage}/7 · {project.currentStageLabel}
            </p>
          </div>
          <p className={cn('mt-auto line-clamp-2 text-[11px] font-semibold leading-4', insightTextStyles[project.insight.kind] || insightTextStyles['generation-info'])}>
            {project.insight.title}
          </p>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3 border-t border-border pt-3">
        <div className="min-w-0 flex-1">
          <ProjectMetrics metrics={project.metrics} />
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-scarlet-50 text-scarlet-600">
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
    </button>
  );
}

export { ProjectMetrics };
