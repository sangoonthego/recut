import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { lazy, Suspense, useState } from 'react';
import { Menu } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/layout/Sidebar';
import { RightPanelHeader } from '@/layout/RightPanelHeader';
import { PipelineStepper } from '@/layout/PipelineStepper';
import { MobilePipelineProgress } from '@/layout/MobilePipelineProgress';
import { useReCutStore } from '@/store/useReCutStore';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { FadeContent, RECUT_FADE_PRESETS } from '@/shared/ui';

const GenerationWorkflowShell = lazy(() =>
  import('./GenerationWorkflowShell').then((m) => ({ default: m.GenerationWorkflowShell })),
);

const pipelineRoutes = [
  '/app/projects/demo/upload',
  '/app/projects/demo/analyze',
  '/app/projects/demo/creative-settings',
  '/app/projects/demo/angles',
  '/app/projects/demo/dna',
  '/app/projects/demo/strategy',
  '/app/projects/demo/script',
  '/app/projects/demo/content',
  '/app/projects/demo/variants',
  '/app/projects/demo/test-gen',
  '/app/projects/demo/decompose',
  '/app/projects/demo/timeline',
  '/app/projects/demo/align',
  '/app/projects/demo/hypothesis',
  '/app/projects/demo/remake',
  '/app/projects/demo/test',
  '/app/projects/demo/learn',
];

export function AppShell() {
  const location = useLocation();
  const showStepper = pipelineRoutes.some((route) =>
    location.pathname.startsWith(route)
  );
  const projectMode = useReCutStore((state) => state.projectMode);
  const workflow = location.pathname.match(
    /^\/app\/projects\/([^/]+)\/(product|creative-settings|angles|script|variants)$/
  );

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [headerScrolled, setHeaderScrolled] = useState(false);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-canvas p-1 sm:p-[5px] flex gap-[5px]">
      {/* Mobile Navigation Drawer */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent
          side="left"
          className="w-[220px] border-r border-border bg-white dark:bg-[#141414] p-0 shadow-xl"
        >
          <Sidebar onNavigate={() => setSidebarOpen(false)} isMobileDrawer />
        </SheetContent>
      </Sheet>

      <FadeContent
        {...RECUT_FADE_PRESETS.appShell}
        data-fade-zone="app-shell"
        className="flex min-w-0 flex-1 h-full gap-[5px]"
      >
        {/* Panel 1: Desktop Left Sidebar (Floating Island) */}
        <div className="hidden lg:flex h-full shrink-0">
          <Sidebar />
        </div>

        {/* Panel 2: Right Main Content Panel (Floating Island with distinct background) */}
        <div className="flex min-w-0 flex-1 flex-col rounded-xl sm:rounded-2xl border border-border/70 bg-[#F8F9FA] dark:bg-[#0E0E0E] shadow-xs overflow-hidden relative lg:mt-[2px] lg:mr-[4px] lg:mb-[3px]">
        {/* Desktop Top Header Bar (Magnific style) */}
        <RightPanelHeader isScrolled={headerScrolled} />

        {/* Mobile Top Header Bar */}
        <div className="flex h-12 items-center justify-between px-3 border-b border-border/60 bg-white dark:bg-[#141414] lg:hidden shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-raised text-foreground shadow-xs transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            aria-label="Mở thanh điều hướng"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="text-sm font-extrabold tracking-tight text-foreground font-heading">
            ReCut
          </span>
          <ThemeToggle className="h-8 w-8 shadow-xs border border-border bg-surface-raised" />
        </div>

        {/* Main Scrollable Workspace */}
        <main
          className="relative flex-1 overflow-y-auto bg-transparent workspace-scrollbar"
          onScroll={(event) => setHeaderScrolled(event.currentTarget.scrollTop > 8)}
        >
          {showStepper && !workflow && projectMode !== 'Generation' && (
            <div className="mx-auto max-w-[1140px] px-4 pt-3 md:px-6 lg:px-10">
              <div className="hidden md:block">
                <PipelineStepper />
              </div>
              <div className="md:hidden">
                <MobilePipelineProgress />
              </div>
            </div>
          )}

          <div className="min-h-full bg-transparent">
            <Suspense fallback={<div className="min-h-[240px]" aria-busy="true" />}>
              {workflow ? (
                <GenerationWorkflowShell projectId={workflow[1]} slug={workflow[2]}>
                  <Outlet />
                </GenerationWorkflowShell>
              ) : (
                <Outlet />
              )}
            </Suspense>
          </div>
        </main>
        </div>
      </FadeContent>
    </div>
  );
}
