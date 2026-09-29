import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useState } from 'react';
import { Menu } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { PipelineStepper } from './PipelineStepper';
import { MobilePipelineProgress } from './MobilePipelineProgress';
import { GenerationStepper } from '@/components/projects/GenerationStepper';
import { useReCutStore } from '@/store/useReCutStore';
import { Sheet, SheetContent } from '@/components/ui/sheet';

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
  const currentStep = useReCutStore((state) => state.currentStep);

  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="theme-canvas relative min-h-screen w-full overflow-x-hidden">
      {/* Fixed Desktop Sidebar Rail (Instagram-style hover reveal) */}
      <div className="hidden lg:block">
        <Sidebar />
      </div>

      {/* Mobile Navigation Drawer */}
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent
          side="left"
          className="w-[240px] border-r border-border bg-sidebar p-0 shadow-xl"
        >
          <Sidebar onNavigate={() => setSidebarOpen(false)} isMobileDrawer />
        </SheetContent>
      </Sheet>

      {/* Mobile Menu Toggle Button */}
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        className="fixed left-3 top-3 z-40 flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-xs transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
        aria-label="Mở thanh điều hướng"
      >
        <Menu className="h-4 w-4" />
      </button>

      {/* Mobile Theme Toggle Button */}
      <div className="fixed right-3 top-3 z-40 lg:hidden">
        <ThemeToggle className="h-9 w-9 shadow-xs" />
      </div>

      {/* Main Workspace — Constant 72px left offset on desktop: zero layout shift on sidebar hover */}
      <div className="flex min-w-0 min-h-screen flex-1 flex-col overflow-hidden bg-transparent lg:pl-[72px]">
        <main className="relative flex-1 overflow-y-auto bg-transparent pt-12 scrollbar-thin lg:pt-0">
          {showStepper && (
            <div className="mx-auto max-w-[1140px] px-4 pt-2 md:px-6 lg:px-10">
              <div className="hidden md:block">
                {projectMode === 'Generation' ? <GenerationStepper currentStep={currentStep} completedStep={currentStep - 1} /> : <PipelineStepper />}
              </div>
              <div className="md:hidden">
                {projectMode === 'Generation' ? <GenerationStepper currentStep={currentStep} completedStep={currentStep - 1} /> : <MobilePipelineProgress />}
              </div>
            </div>
          )}

          <div className="min-h-full bg-transparent">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
