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
  Wand2,
  Sparkles,
  Zap,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { useAuth } from '@/app/providers/AppProviders';
import { savedProjectPath, savedProjectStageLabel, useProjectList } from '@/features/projects';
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

// Temporary presentation switch; retain Optimizer fixtures and routes for later use.
const showOptimizer = false;
const visibleProjects = projectLibraryProjects.filter((project) => showOptimizer || project.mode === 'Generation');
const statusTabs: StatusTab[] = showOptimizer ? ['Tất cả', 'Generation', 'Optimizer'] : ['Tất cả', 'Generation'];
const featuredProjects = visibleProjects.filter((project) =>
  project.id === projectLibraryProjects.find((candidate) => candidate.mode === project.mode)?.id
);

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
          'h-10 rounded-xl border-border/80 bg-background px-3 text-xs shadow-none focus:ring-primary',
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
    <div className="group flex flex-col sm:flex-row overflow-hidden rounded-2xl border border-border/80 bg-card hover:border-primary/50 hover:shadow-lg transition-all duration-300 p-3 sm:p-4 gap-4 sm:gap-5 min-h-[260px] sm:min-h-[275px]">
      {/* Thumbnail preview */}
      <div className="w-full sm:w-[160px] lg:w-[185px] shrink-0">
        <ProjectMediaPreview
          project={project}
          className="aspect-[9/14] sm:aspect-auto w-full rounded-xl object-cover h-[180px] sm:h-full min-h-[220px] sm:min-h-[245px]"
        />
      </div>

      {/* Card Details */}
      <div className="flex-1 min-w-0 flex flex-col justify-between py-1 sm:py-1.5 pr-1 gap-3.5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">
              {project.brand} · {project.domain} · {project.platform}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border shrink-0',
                isGen
                  ? 'bg-rose-500/10 border-rose-500/25 text-rose-600 dark:text-rose-400'
                  : 'bg-indigo-500/10 border-indigo-500/25 text-indigo-600 dark:text-indigo-400'
              )}
            >
              {isGen ? <Sparkles className="h-3 w-3" /> : <Zap className="h-3 w-3" />}
              {project.mode}
            </span>
          </div>

          <h3 className="mt-1.5 truncate text-lg font-bold tracking-tight text-foreground group-hover:text-primary transition-colors">
            {project.name}
          </h3>

          <div className="mt-3">
            <ProjectPipelineProgress
              currentStage={project.currentStage}
              mode={project.mode}
              compact
            />
          </div>
        </div>

        {/* Beauty Intelligence highlight */}
        <div className="min-w-0">
          <ProjectInsightPanel insight={project.insight} compact />
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between gap-3 pt-3.5 pb-0.5 border-t border-border/60 mt-auto">
          <span className="text-xs text-muted-foreground font-medium truncate">
            {project.updatedLabel}
          </span>
          <Button
            onClick={onClick}
            className="h-10 rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white px-4 text-xs font-semibold shadow-xs hover:shadow-md transition-all shrink-0 cursor-pointer inline-flex items-center gap-1.5"
          >
            <span>{ctaText}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ProjectsPage() {
  const navigate = useNavigate();
  const { subject } = useAuth();
  const demoMode = useReCutStore((state) => state.demoMode);
  const pipelineStage = useReCutStore((state) => state.pipelineStage);
  const loadDemo = useReCutStore((state) => state.loadDemo);
  const completeAnalysis = useReCutStore((state) => state.completeAnalysis);
  const advanceToTimeline = useReCutStore((state) => state.advanceToTimeline);
  const advanceToAlignment = useReCutStore((state) => state.advanceToAlignment);

  const [activeStatus, setActiveStatus] = useState<StatusTab>('Tất cả');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedSearch, setSavedSearch] = useState('');
  const savedProjects = useProjectList(subject, savedSearch.trim());
  const savedItems = savedProjects.data?.pages.flatMap((page) => page.items) ?? [];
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
    const projects = visibleProjects.filter((project) => {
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
    navigate(stagePaths[Math.max(0, Math.min(6, resumeStep - 1))]);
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
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-12 pt-2 sm:px-6 sm:pt-4 xl:px-8 xl:pt-6">
      <PageHeader
        title="Dự án"
        subtitle="Quản lý creative Generation cho ngành Beauty & Skincare."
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
          <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1.5 bg-card border-border/80 shadow-lg">
            <DropdownMenuItem
              className="cursor-pointer gap-3 rounded-xl p-2.5 transition-colors"
              onClick={() => navigate('/app/projects/new/product')}
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-500 shrink-0">
                <Wand2 className="h-4 w-4" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-foreground text-xs">Generation</span>
                <span className="text-[10px] text-muted-foreground leading-tight">Tạo creative AI mới từ Product DNA</span>
              </div>
            </DropdownMenuItem>
            {/* <DropdownMenuItem
              className="mt-1 cursor-pointer gap-3 rounded-xl p-2.5 transition-colors"
              onClick={() => navigate('/app/projects/demo/upload')}
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-500 shrink-0">
                <Zap className="h-4 w-4" />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-foreground text-xs">Optimizer</span>
                <span className="text-[10px] text-muted-foreground leading-tight">Chẩn đoán & tái tạo creative có sẵn</span>
              </div>
            </DropdownMenuItem> */}
          </DropdownMenuContent>
        </DropdownMenu>
      </PageHeader>

      <section className="mt-7" aria-labelledby="saved-projects-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="saved-projects-heading" className="text-base font-bold tracking-tight text-foreground">
              Dự án đã lưu
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Dữ liệu thật của tài khoản hiện tại · Tiếp tục đúng giai đoạn đã lưu.
            </p>
          </div>
          <span className="rounded-full border border-border/80 bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
            {savedItems.length} đã tải
          </span>
        </div>
        <label className="relative mt-4 block max-w-md">
          <span className="sr-only">Tìm dự án đã lưu</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={savedSearch}
            onChange={(event) => setSavedSearch(event.target.value)}
            maxLength={100}
            placeholder="Tìm theo tên dự án đã lưu…"
            className="h-10 w-full rounded-xl border border-border/80 bg-background pl-9 pr-3 text-xs text-foreground outline-none transition-shadow placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
          />
        </label>

        <div className="mt-4" aria-live="polite">
          {savedProjects.isPending ? (
            <p className="rounded-2xl border border-border/80 bg-card px-5 py-6 text-sm text-muted-foreground">
              Đang tải dự án đã lưu…
            </p>
          ) : savedProjects.isError && !savedProjects.data ? (
            <div role="alert" className="rounded-2xl border border-border/80 bg-card px-5 py-6">
              <p className="text-sm font-medium text-foreground">Không tải được dự án đã lưu.</p>
              <Button variant="outline" className="mt-3 rounded-xl" onClick={() => void savedProjects.refetch()}>
                Thử lại
              </Button>
            </div>
          ) : savedItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/80 bg-card px-5 py-8 text-center">
              <p className="text-sm font-medium text-foreground">
                {savedSearch.trim() ? 'Không tìm thấy dự án đã lưu phù hợp.' : 'Chưa có dự án thật nào được lưu.'}
              </p>
              {!savedSearch.trim() && <p className="mt-1 text-xs text-muted-foreground">Chọn Dự án mới → Generation để bắt đầu.</p>}
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {savedItems.map((project) => (
                  <article key={project.id} className="flex min-w-0 flex-col justify-between rounded-2xl border border-border/80 bg-card p-4">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Generation · Đã lưu</span>
                      <h3 className="mt-2 truncate text-base font-semibold text-foreground" title={project.name}>{project.name}</h3>
                      <p className="mt-2 text-xs text-muted-foreground">Giai đoạn: {savedProjectStageLabel[project.resumeStep]}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Cập nhật {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(project.updatedAt))}
                      </p>
                    </div>
                    <Button className="mt-4 h-9 self-start rounded-xl bg-primary px-4 text-xs font-semibold text-white hover:bg-primary-hover"
                      onClick={() => navigate(savedProjectPath(project))}>
                      Tiếp tục <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </article>
                ))}
              </div>
              {savedProjects.isFetchNextPageError && (
                <p role="alert" className="mt-3 text-xs text-destructive">Không tải được trang tiếp theo. Vui lòng thử lại.</p>
              )}
              {savedProjects.hasNextPage && (
                <Button variant="outline" className="mt-4 rounded-xl" disabled={savedProjects.isFetchingNextPage}
                  onClick={() => void savedProjects.fetchNextPage()}>
                  {savedProjects.isFetchingNextPage ? 'Đang tải thêm…' : 'Tải thêm dự án'}
                </Button>
              )}
            </>
          )}
        </div>
      </section>

      {/* Featured In-Progress Section */}
      <section className="mt-7" aria-labelledby="continue-heading">
        <div className="flex items-center justify-between mb-3">
          <h2
            id="continue-heading"
            className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
          >
            Khám phá dự án mẫu
          </h2>
          <span className="text-[11px] text-muted-foreground">
            {featuredProjects.length} ví dụ demo
          </span>
        </div>
        <div className={cn('grid grid-cols-1 gap-4', featuredProjects.length > 1 && 'md:grid-cols-2')}>
          {featuredProjects.map((project) => (
            <FeaturedProjectCard key={project.id} project={project} onClick={continueDemo} />
          ))}
        </div>
      </section>

      {/* All Projects Section */}
      <section className="mt-9" aria-labelledby="library-heading">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Status Tabs and Quick Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
              {statusTabs.map((status) => {
                const count =
                  status === 'Tất cả'
                    ? visibleProjects.length
                    : visibleProjects.filter((project) => project.mode === status).length;
                const isActive = activeStatus === status;

                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setActiveStatus(status)}
                    className={cn(
                      'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer',
                      isActive
                        ? 'border-primary bg-primary text-white shadow-xs'
                        : 'border-border/80 bg-background text-muted-foreground hover:border-border-strong hover:text-foreground'
                    )}
                    aria-pressed={isActive}
                  >
                    {status}
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.2 text-[10px] tabular-nums',
                        isActive
                          ? 'bg-white/20 text-white font-bold'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* View Mode Toggle */}
            <div className="hidden shrink-0 rounded-xl border border-border/80 bg-background p-1 sm:flex">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={cn(
                  'flex h-7.5 w-7.5 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer',
                  viewMode === 'grid' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/50'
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
                  'flex h-7.5 w-7.5 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer',
                  viewMode === 'list' ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/50'
                )}
                aria-label="Xem dạng danh sách"
                aria-pressed={viewMode === 'list'}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Search and Dropdowns Toolbar */}
          <div className="flex min-w-0 items-center gap-2.5">
            <label className="relative min-w-0 flex-1 max-w-md">
              <span className="sr-only">Tìm dự án</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Tìm kiếm dự án, brand, hoạt chất hoặc platform…"
                className="h-10 w-full rounded-xl border border-border/80 bg-background pl-9 pr-3 text-xs text-foreground outline-none transition-shadow placeholder:text-muted-foreground focus:border-primary/50 focus:ring-2 focus:ring-primary/20"
              />
            </label>

            <div className="ml-auto hidden min-w-0 items-center gap-2 lg:flex">
              <FilterSelect
                label="Danh mục"
                value={category}
                options={projectCategories}
                onChange={setCategory}
                className="w-[125px]"
              />
              <FilterSelect
                label="Nền tảng"
                value={platform}
                options={projectPlatforms}
                onChange={setPlatform}
                className="w-[130px]"
              />
              <Select value={sortMode} onValueChange={(value) => setSortMode(value as SortMode)}>
                <SelectTrigger className="h-10 w-[150px] rounded-xl border-border/80 bg-background px-3 text-xs shadow-none">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="updated-desc">Cập nhật gần đây</SelectItem>
                  <SelectItem value="updated-asc">Cập nhật cũ nhất</SelectItem>
                  <SelectItem value="name-asc">Tên A–Z</SelectItem>
                  <SelectItem value="stage-desc">Giai đoạn cao nhất</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Mobile filter sheet */}
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="outline"
                  className="relative h-10 shrink-0 rounded-xl border-border/80 bg-background px-3 shadow-none lg:hidden"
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
              <SheetContent className="w-[min(88vw,360px)] overflow-y-auto bg-card">
                <SheetHeader className="text-left">
                  <SheetTitle>Bộ lọc dự án</SheetTitle>
                  <SheetDescription>
                    Thu hẹp danh sách theo category, nền tảng và thứ tự sắp xếp.
                  </SheetDescription>
                </SheetHeader>
                <div className="mt-6 space-y-4">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-foreground">Danh mục</label>
                    <FilterSelect
                      label="Tất cả danh mục"
                      value={category}
                      options={projectCategories}
                      onChange={setCategory}
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-foreground">Nền tảng</label>
                    <FilterSelect
                      label="Tất cả nền tảng"
                      value={platform}
                      options={projectPlatforms}
                      onChange={setPlatform}
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-foreground">Sắp xếp</label>
                    <Select value={sortMode} onValueChange={(value) => setSortMode(value as SortMode)}>
                      <SelectTrigger className="h-10 rounded-xl border-border/80 bg-background text-xs shadow-none">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="updated-desc">Cập nhật gần đây</SelectItem>
                        <SelectItem value="updated-asc">Cập nhật cũ nhất</SelectItem>
                        <SelectItem value="name-asc">Tên A–Z</SelectItem>
                        <SelectItem value="stage-desc">Giai đoạn cao nhất</SelectItem>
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
          </div>
        </div>

        {/* Section Header & Count */}
        <div className="mt-6 flex items-center justify-between gap-4">
          <div>
            <h2 id="library-heading" className="text-base font-bold tracking-tight text-foreground">
              Thư viện dự án mẫu
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {filteredProjects.length} dự án demo · Sáng tạo & tối ưu hóa video ngắn Beauty & Skincare.
            </p>
          </div>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="hidden shrink-0 items-center gap-1.5 text-xs font-medium text-primary hover:underline sm:flex cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Xóa bộ lọc
            </button>
          )}
        </div>

        {/* Project Grid / List / Empty State */}
        {filteredProjects.length === 0 ? (
          <div className="mt-5 flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-border/80 bg-card px-6 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <Filter className="h-5 w-5" />
            </span>
            <h3 className="mt-4 text-sm font-semibold text-foreground">Không tìm thấy dự án phù hợp</h3>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Thử đổi từ khóa hoặc đặt lại bộ lọc để xem toàn bộ danh sách dự án.
            </p>
            <Button variant="outline" onClick={resetFilters} className="mt-5 rounded-xl">
              Đặt lại bộ lọc
            </Button>
          </div>
        ) : (
          <>
            {/* Mobile View */}
            <div className="mt-5 space-y-3 sm:hidden">
              {filteredProjects.map((project) => (
                <ProjectMobileCard key={project.id} project={project} onOpen={setSelectedProject} />
              ))}
            </div>

            {/* List View */}
            {viewMode === 'list' ? (
              <div className="mt-5 hidden space-y-3 sm:block">
                {filteredProjects.map((project) => (
                  <ProjectListCard key={project.id} project={project} onOpen={setSelectedProject} />
                ))}
              </div>
            ) : (
              /* Grid View (Standard Studio 3-column) */
              <div className="mt-5 hidden grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:grid">
                {filteredProjects.map((project) => (
                  <ProjectGridCard key={project.id} project={project} onOpen={setSelectedProject} />
                ))}
              </div>
            )}
          </>
        )}
      </section>

      {/* Project Detail / Template Modal */}
      <Dialog
        open={selectedProject !== null}
        onOpenChange={(open) => !open && setSelectedProject(null)}
      >
        {selectedProject && (
          <DialogContent className="max-h-[92vh] w-[calc(100%_-_2rem)] max-w-3xl overflow-y-auto rounded-2xl border-border/80 bg-card p-0 shadow-2xl sm:w-full">
            <div className="grid md:grid-cols-[0.9fr_1.1fr]">
              <ProjectMediaPreview
                project={selectedProject}
                className="aspect-[16/10] md:min-h-[440px] md:aspect-auto"
              />
              <div className="min-w-0 p-5 sm:p-7 flex flex-col justify-between">
                <div>
                  <DialogHeader className="pr-8 text-left">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                        {selectedProject.brand} · {selectedProject.category} · {selectedProject.platform}
                      </span>
                    </div>
                    <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                      {selectedProject.name}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground mt-1">
                      Cập nhật {selectedProject.updatedLabel} · Trạng thái: {selectedProject.status}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="mt-5">
                    <p className="mb-2 text-xs font-semibold text-foreground">
                      Giai đoạn {selectedProject.currentStage}/7 · {selectedProject.currentStageLabel}
                    </p>
                    <ProjectPipelineProgress
                      currentStage={selectedProject.currentStage}
                      mode={selectedProject.mode}
                    />
                  </div>

                  <div className="mt-4.5">
                    <ProjectInsightPanel
                      insight={selectedProject.insight}
                      experimentProgress={selectedProject.experimentProgress}
                    />
                  </div>

                  <div className="mt-4.5 pt-4 border-t border-border/60">
                    <ProjectMetrics metrics={selectedProject.metrics} hideContext={false} prominent />
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-border/60">
                  <div className="mb-4 flex items-start gap-2 rounded-xl bg-muted/40 p-2.5 text-[11px] leading-relaxed text-muted-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <p>
                      Mỗi dự án ReCut tuân thủ nguyên lý: Một giả thuyết, một can thiệp, một biến số duy nhất.
                    </p>
                  </div>

                  <DialogFooter className="sm:justify-stretch sm:space-x-0">
                    <Button
                      onClick={handleDialogAction}
                      className="h-11 w-full rounded-xl bg-primary hover:bg-primary-hover active:bg-primary-active text-white font-semibold cursor-pointer"
                    >
                      {selectedProject.id === featuredOptimizer.id || selectedProject.id === featuredGeneration.id
                        ? 'Tiếp tục dự án'
                        : 'Dùng làm template dự án mới'}
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </DialogFooter>
                </div>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
