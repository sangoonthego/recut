import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Filter,
  Grid2X2,
  Info,
  List,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  LayoutTemplate,
  Wand2,
  CheckCircle2,
  Circle
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import {
  ProjectGridCard,
  ProjectInsightPanel,
  ProjectListCard,
  ProjectMediaPreview,
  ProjectMetrics,
  ProjectMobileCard,
  ProjectPipelineProgress,
} from '@/components/projects/ProjectLibraryCard';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  projectCategories,
  projectLibraryProjects,
  projectPlatforms,
} from '@/data/projectLibrary';
import { getHighestUnlockedStep, useReCutStore } from '@/store/useReCutStore';
import type { CreativeLibraryProject } from '@/types/projectLibrary';

type ViewMode = 'grid' | 'list';
type SortMode = 'updated-desc' | 'updated-asc' | 'name-asc' | 'stage-desc';
type StatusTab = 'Tất cả' | 'Generation' | 'Optimizer';

const statusTabs: StatusTab[] = ['Tất cả', 'Generation', 'Optimizer'];

const stagePaths = [
  '/app/projects/demo/upload',
  '/app/projects/demo/decompose',
  '/app/projects/demo/timeline',
  '/app/projects/demo/align',
  '/app/projects/demo/hypothesis',
  '/app/projects/demo/remake',
  '/app/projects/demo/test',
];

function searchable(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi');
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        className={cn(
          'h-10 rounded-xl border-border bg-surface px-3 text-xs shadow-none focus:ring-primary',
          className
        )}
        aria-label={label}
      >
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent className="rounded-xl">
        <SelectItem value="all">{label}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const metricToneStyles: Record<string, string> = {
  neutral: 'text-ink',
  weak: 'text-amber-600 dark:text-amber-400',
  positive: 'text-emerald-600 dark:text-emerald-400',
  ai: 'text-primary',
};

function FeaturedProjectCard({
  project,
  onClick,
}: {
  project: CreativeLibraryProject;
  onClick: () => void;
}) {
  const isGen = project.mode === 'Generation';
  const ctaText = isGen ? 'Tiếp tục Strategy' : 'Tiếp tục chẩn đoán';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm xl:flex-row p-1.5 sm:p-2">
      <div className="shrink-0 xl:w-[160px] min-[1440px]:w-[240px]">
        <ProjectMediaPreview
          project={project}
          className="aspect-[4/5] w-full rounded-xl xl:h-full xl:aspect-auto object-cover min-h-[140px]"
        />
      </div>

      <div className="flex-1 min-w-0 grid grid-cols-1 xl:grid-cols-[6fr_4fr] p-3 sm:p-4 gap-4 min-[1440px]:gap-6 min-[1440px]:p-5">
        <div className="flex flex-col min-w-0">
          <div className="min-w-0">
            <span
              className="mb-2 inline-block rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-foreground bg-surface-raised border border-border shadow-sm min-[1440px]:text-[10px]"
            >
              {project.mode}
            </span>
            <h3 className="truncate text-base font-bold tracking-[-0.02em] text-ink min-[1440px]:text-[17px]">
              {project.name}
            </h3>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground min-[1440px]:text-xs">
              {project.brand} · {project.domain} · {project.platform}
            </p>
          </div>

          <div className="mt-4 min-[1440px]:mt-4">
            <p className="mb-2 text-xs font-semibold text-ink min-[1440px]:text-[13px]">
              Bước {project.currentStage} / 7 <span className="mx-1.5 text-border">·</span> {project.currentStageLabel}
            </p>
            <div className="max-w-full">
              <ProjectPipelineProgress currentStage={project.currentStage} mode={project.mode} />
            </div>
          </div>

          <div className="mt-4 min-w-0 mt-auto min-[1440px]:mt-5">
            <ProjectInsightPanel insight={project.insight} compact />
          </div>
        </div>

        <div className="flex flex-col border-t border-border pt-4 xl:border-l xl:border-t-0 xl:pl-5 min-[1440px]:pl-6 xl:pt-0">
          {isGen ? (
            <div className="flex-1 min-w-0">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground min-[1440px]:text-[11px]">
                Tiến độ tạo creative
              </p>
              <ul className="space-y-2.5 text-xs min-[1440px]:text-[13px]">
                <li className="flex items-center gap-2.5 text-ink">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="truncate">Product DNA</span>
                </li>
                <li className="flex items-center gap-2.5 text-ink font-semibold">
                  <Circle className="h-4 w-4 text-primary fill-primary shrink-0" />
                  <span className="truncate">Strategy</span>
                </li>
                <li className="flex items-center gap-2.5 text-muted-foreground">
                  <Circle className="h-4 w-4 text-muted-foreground/30 fill-muted-foreground/30 shrink-0" />
                  <span className="truncate">Content</span>
                </li>
                <li className="flex items-center gap-2.5 text-muted-foreground">
                  <Circle className="h-4 w-4 text-muted-foreground/30 fill-muted-foreground/30 shrink-0" />
                  <span className="truncate">Variants</span>
                </li>
                <li className="flex items-center gap-2.5 text-muted-foreground">
                  <Circle className="h-4 w-4 text-muted-foreground/30 fill-muted-foreground/30 shrink-0" />
                  <span className="truncate">Test</span>
                </li>
              </ul>
            </div>
          ) : (
            <div className="flex-1 min-w-0">
              <p className="mb-3 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground min-[1440px]:text-[11px]">
                Hiệu suất hiện tại
              </p>
              <div className="flex items-start justify-between gap-2 min-[1440px]:gap-4">
                {project.metrics.map(m => (
                  <div key={m.label} className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase truncate min-[1440px]:text-[11px]" title={m.label}>{m.label}</p>
                    <p className={cn("text-[15px] font-bold tabular-nums truncate mt-1 min-[1440px]:text-[17px]", metricToneStyles[m.tone])} title={m.value}>{m.value}</p>
                    <p className="text-[9px] text-muted-foreground mt-1.5 leading-[1.3] line-clamp-2 min-[1440px]:text-[10px]" title={m.context}>{m.context}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2.5 min-[1440px]:mt-5">
            <div>
              <p className="text-[10px] text-muted-foreground min-[1440px]:text-[11px]">
                Cập nhật lần cuối
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-ink min-[1440px]:text-xs">
                {project.updatedLabel}
              </p>
            </div>
            <Button
              onClick={onClick}
              className="h-10 w-full rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white px-4 text-xs font-semibold shadow-sm min-[1440px]:text-[13px] cursor-pointer"
            >
              {ctaText}
              <ArrowRight className="ml-1.5 h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProjectsPage() {
  const navigate = useNavigate();
  const demoMode = useReCutStore((state) => state.demoMode);
  const pipelineStage = useReCutStore((state) => state.pipelineStage);
  const loadDemo = useReCutStore((state) => state.loadDemo);
  const completeAnalysis = useReCutStore((state) => state.completeAnalysis);
  const advanceToTimeline = useReCutStore((state) => state.advanceToTimeline);
  const advanceToAlignment = useReCutStore((state) => state.advanceToAlignment);

  const [activeStatus, setActiveStatus] = useState<StatusTab>('Tất cả');
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [platform, setPlatform] = useState('all');
  const [modeFilter, setModeFilter] = useState('all');
  const [sortMode, setSortMode] = useState<SortMode>('updated-desc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedProject, setSelectedProject] =
    useState<CreativeLibraryProject | null>(null);

  const featuredOptimizer = projectLibraryProjects.find((p) => p.mode === 'Optimizer')!;
  const featuredGeneration = projectLibraryProjects.find((p) => p.mode === 'Generation')!;

  const resetFilters = () => {
    setActiveStatus('Tất cả');
    setSearchQuery('');
    setCategory('all');
    setPlatform('all');
    setModeFilter('all');
    setSortMode('updated-desc');
  };

  const activeFilterCount = [category, platform, modeFilter].filter(
    (value) => value !== 'all'
  ).length;

  const filteredProjects = useMemo(() => {
    const normalizedQuery = searchable(searchQuery.trim());
    const projects = projectLibraryProjects.filter((project) => {
      const projectText = searchable(
        [project.name, project.brand, project.category, project.platform].join(' ')
      );

      return (
        (!normalizedQuery || projectText.includes(normalizedQuery)) &&
        (activeStatus === 'Tất cả' || project.mode === activeStatus) &&
        (category === 'all' || project.category === category) &&
        (platform === 'all' || project.platform === platform) &&
        (modeFilter === 'all' || project.mode === modeFilter)
      );
    });

    return [...projects].sort((a, b) => {
      if (sortMode === 'updated-asc') {
        return new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      }
      if (sortMode === 'name-asc') return a.name.localeCompare(b.name, 'vi');
      if (sortMode === 'stage-desc') return b.currentStage - a.currentStage;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [activeStatus, category, platform, searchQuery, sortMode, modeFilter]);

  const continueDemo = () => {
    setSelectedProject(null);

    if (!demoMode) {
      loadDemo();
      completeAnalysis();
      advanceToTimeline();
      advanceToAlignment();
      navigate(stagePaths[3]);
      return;
    }

    const highestStep = getHighestUnlockedStep(pipelineStage);
    const resumeStep = pipelineStage === 'ALIGNED' ? 4 : highestStep;
    navigate(stagePaths[Math.max(0, Math.min(6, resumeStep - 1))]); // Max 6 (0-index for 7 stages)
  };

  const handleDialogAction = () => {
    if (!selectedProject) return;
    if (selectedProject.id === featuredOptimizer.id) {
      continueDemo();
      return;
    }

    const templateProjectId = selectedProject.id;
    setSelectedProject(null);
    navigate('/app/projects/demo/upload', { state: { templateProjectId } });
  };

  return (
    <div className="mx-auto w-full max-w-[1140px] px-4 pb-12 pt-2 sm:px-6 sm:pt-4 xl:px-8 xl:pt-6">
      <PageHeader
        title="Dự án"
        subtitle="Quản lý creative xuyên suốt Generation, Optimization và Test & Learn."
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              className="mt-2 h-10 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active px-4 text-white shadow-md shadow-primary/20 sm:mt-0 cursor-pointer"
            >
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Dự án mới
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48 rounded-xl p-2 bg-popover border-border">
            <DropdownMenuItem
              className="cursor-pointer gap-2 rounded-lg p-2 hover:bg-surface-overlay"
              onClick={() => navigate('/app/projects/demo/upload')}
            >
              <Wand2 className="h-4 w-4 text-primary" />
              <div className="flex flex-col">
                <span className="font-semibold text-ink">Generation</span>
                <span className="text-[10px] text-muted-foreground">Tạo creative mới</span>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="mt-1 cursor-pointer gap-2 rounded-lg p-2 hover:bg-surface-overlay"
              onClick={() => navigate('/app/projects/demo/upload')}
            >
              <LayoutTemplate className="h-4 w-4 text-primary" />
              <div className="flex flex-col">
                <span className="font-semibold text-ink">Optimizer</span>
                <span className="text-[10px] text-muted-foreground">Tối ưu creative có sẵn</span>
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <section className="mt-8" aria-labelledby="continue-heading">
        <h2
          id="continue-heading"
          className="mb-3 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground"
        >
          Tiếp tục công việc
        </h2>
        <div className="grid grid-cols-1 auto-rows-fr gap-4">
          <FeaturedProjectCard project={featuredOptimizer} onClick={continueDemo} />
          <FeaturedProjectCard project={featuredGeneration} onClick={continueDemo} />
        </div>
      </section>

      <section className="mt-8" aria-labelledby="library-heading">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex min-w-0 items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
            {statusTabs.map((status) => {
              const count =
                status === 'Tất cả'
                  ? projectLibraryProjects.length
                  : projectLibraryProjects.filter((project) => project.mode === status).length;
              const isActive = activeStatus === status;

              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => setActiveStatus(status)}
                  className={cn(
                    'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    isActive
                      ? 'border-primary bg-primary text-primary-foreground font-semibold shadow-xs'
                      : 'border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground'
                  )}
                  aria-pressed={isActive}
                >
                  {status}
                  <span className={cn('text-[10px]', isActive ? 'text-primary-foreground/90 font-bold' : 'text-muted-foreground/70')}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <label className="relative min-w-0 flex-1 lg:max-w-[310px]">
              <span className="sr-only">Tìm dự án</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Tìm project, brand, category…"
                className="h-10 w-full rounded-xl border border-border bg-surface pl-9 pr-3 text-xs text-ink outline-none transition-shadow placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
              />
            </label>

            <div className="ml-auto hidden min-w-0 items-center gap-2 lg:flex">
              <FilterSelect
                label="Mode"
                value={modeFilter}
                options={['Generation', 'Optimizer']}
                onChange={setModeFilter}
                className="w-[110px]"
              />
              <FilterSelect
                label="Danh mục"
                value={category}
                options={projectCategories}
                onChange={setCategory}
                className="w-[110px]"
              />
              <FilterSelect
                label="Nền tảng"
                value={platform}
                options={projectPlatforms}
                onChange={setPlatform}
                className="w-[110px]"
              />
              <Select value={sortMode} onValueChange={(value) => setSortMode(value as SortMode)}>
                <SelectTrigger className="h-10 w-[145px] rounded-xl border-border bg-surface px-3 text-xs shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="updated-desc">Cập nhật gần đây</SelectItem>
                  <SelectItem value="updated-asc">Cập nhật cũ nhất</SelectItem>
                  <SelectItem value="name-asc">Tên A–Z</SelectItem>
                  <SelectItem value="stage-desc">Stage cao nhất</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  className="relative h-10 shrink-0 rounded-xl border-border bg-surface px-3 shadow-none lg:hidden"
                >
                  <SlidersHorizontal className="h-4 w-4 sm:mr-2" aria-hidden="true" />
                  <span className="hidden sm:inline">Bộ lọc</span>
                  {activeFilterCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-white">
                      {activeFilterCount}
                    </span>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent className="w-[min(88vw,360px)] overflow-y-auto bg-surface">
                <SheetHeader className="text-left">
                  <SheetTitle>Bộ lọc dự án</SheetTitle>
                  <SheetDescription>
                    Thu hẹp thư viện theo mode, category và nền tảng.
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-7 space-y-5">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-ink">Mode</label>
                    <FilterSelect
                      label="Tất cả Mode"
                      value={modeFilter}
                      options={['Generation', 'Optimizer']}
                      onChange={setModeFilter}
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-ink">Danh mục</label>
                    <FilterSelect
                      label="Tất cả danh mục"
                      value={category}
                      options={projectCategories}
                      onChange={setCategory}
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-ink">Nền tảng</label>
                    <FilterSelect
                      label="Tất cả nền tảng"
                      value={platform}
                      options={projectPlatforms}
                      onChange={setPlatform}
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-ink">Sắp xếp</label>
                    <Select value={sortMode} onValueChange={(value) => setSortMode(value as SortMode)}>
                      <SelectTrigger className="h-10 rounded-xl border-border bg-surface text-xs shadow-none">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="updated-desc">Cập nhật gần đây</SelectItem>
                        <SelectItem value="updated-asc">Cập nhật cũ nhất</SelectItem>
                        <SelectItem value="name-asc">Tên A–Z</SelectItem>
                        <SelectItem value="stage-desc">Stage cao nhất</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <SheetFooter className="mt-8 gap-2 sm:flex-col-reverse sm:space-x-0">
                  <Button variant="outline" onClick={resetFilters} className="rounded-xl">
                    <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
                    Đặt lại
                  </Button>
                  <SheetClose asChild>
                    <Button className="rounded-xl bg-primary hover:bg-primary-hover text-white">
                      Áp dụng bộ lọc
                    </Button>
                  </SheetClose>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            <div className="hidden shrink-0 rounded-xl border border-border bg-surface p-1 min-[1440px]:flex">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  viewMode === 'grid' ? 'bg-surface-raised text-foreground' : 'text-muted-foreground hover:bg-surface-alt'
                )}
                aria-label="Xem dạng lưới"
                aria-pressed={viewMode === 'grid'}
              >
                <Grid2X2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  viewMode === 'list' ? 'bg-surface-raised text-foreground' : 'text-muted-foreground hover:bg-surface-alt'
                )}
                aria-label="Xem dạng danh sách"
                aria-pressed={viewMode === 'list'}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <h2 id="library-heading" className="text-base font-bold tracking-[-0.02em] text-ink">
              Tất cả dự án
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {filteredProjects.length} dự án · Media stock dùng cho mock preview, không phải campaign evidence.
            </p>
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="hidden shrink-0 items-center gap-1.5 text-xs font-medium text-primary hover:text-[#FF436B] sm:flex"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Xóa bộ lọc
            </button>
          )}
        </div>

        {filteredProjects.length === 0 ? (
          <div className="mt-5 flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-surface-alt text-muted-foreground">
              <Filter className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-sm font-semibold text-ink">Không tìm thấy dự án phù hợp</h3>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Thử đổi từ khóa hoặc đặt lại bộ lọc để xem toàn bộ Creative Project Library.
            </p>
            <Button variant="outline" onClick={resetFilters} className="mt-5 rounded-xl">
              Đặt lại bộ lọc
            </Button>
          </div>
        ) : (
          <>
            <div className="mt-5 space-y-3 sm:hidden">
              {filteredProjects.map((project) => (
                <ProjectMobileCard key={project.id} project={project} onOpen={setSelectedProject} />
              ))}
            </div>

            {viewMode === 'list' ? (
              <div className="mt-5 hidden space-y-3 min-[1440px]:block">
                {filteredProjects.map((project) => (
                  <ProjectListCard key={project.id} project={project} onOpen={setSelectedProject} />
                ))}
              </div>
            ) : null}

            <div
              className={cn(
                'mt-5 hidden grid-cols-2 gap-4 sm:grid xl:grid-cols-4',
                viewMode === 'list' && 'min-[1440px]:hidden'
              )}
            >
              {filteredProjects.map((project) => (
                <ProjectGridCard key={project.id} project={project} onOpen={setSelectedProject} />
              ))}
            </div>
          </>
        )}
      </section>

      <Dialog
        open={selectedProject !== null}
        onOpenChange={(open) => !open && setSelectedProject(null)}
      >
        {selectedProject && (
          <DialogContent className="max-h-[92vh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-2xl border-border bg-surface p-0 shadow-2xl sm:w-full">
            <div className="grid md:grid-cols-[0.9fr_1.1fr]">
              <ProjectMediaPreview
                project={selectedProject}
                className="aspect-[16/9] md:min-h-[430px] md:aspect-auto"
              />
              <div className="min-w-0 p-5 sm:p-7">
                <DialogHeader className="pr-8 text-left">
                  <DialogTitle className="text-xl leading-7 tracking-[-0.025em] text-ink">
                    {selectedProject.name}
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    {selectedProject.brand} · {selectedProject.category} · {selectedProject.platform}
                  </DialogDescription>
                </DialogHeader>
                <div className="mt-6">
                  <p className="mb-3 text-xs font-semibold text-ink">
                    Bước {selectedProject.currentStage} / 7 · {selectedProject.currentStageLabel}
                  </p>
                  <ProjectPipelineProgress currentStage={selectedProject.currentStage} mode={selectedProject.mode} />
                </div>
                <div className="mt-5">
                  <ProjectInsightPanel
                    insight={selectedProject.insight}
                    experimentProgress={selectedProject.experimentProgress}
                  />
                </div>
                <div className="mt-5 border-y border-border py-4">
                  <ProjectMetrics metrics={selectedProject.metrics} hideContext={false} />
                </div>
                <div className="mt-4 flex items-start gap-2 rounded-lg bg-surface-alt p-3 text-[10px] leading-4 text-muted-foreground">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <p>
                    Media stock chỉ dùng làm mock preview. Solara và Nuvia là deterministic simulation;
                    chưa có winner hoặc outcome trước khi thử nghiệm hoàn tất.
                  </p>
                </div>
                <DialogFooter className="mt-6 sm:justify-stretch sm:space-x-0">
                  <Button
                    onClick={handleDialogAction}
                    className="h-11 w-full rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white cursor-pointer"
                  >
                    {selectedProject.id === featuredOptimizer.id || selectedProject.id === featuredGeneration.id
                      ? 'Tiếp tục pipeline'
                      : 'Dùng làm template dự án mới'}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </DialogFooter>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
