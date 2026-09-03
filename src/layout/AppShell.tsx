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
  const demoMode = useReCutStore((state) => state.demoMode);
  const projectMode = useReCutStore((state) => state.projectMode);
  const currentStep = useReCutStore((state) => state.currentStep);
  
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="theme-canvas relative flex h-screen w-full gap-2 overflow-hidden p-2 lg:gap-3 lg:p-3">
      <div className="hidden h-full shrink-0 lg:block">
        <Sidebar />
      </div>

      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent
          side="left"
          className="w-[272px] border-0 bg-transparent p-2 shadow-none"
        >
          <Sidebar onNavigate={() => setSidebarOpen(false)} />
        </SheetContent>
      </Sheet>

      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        className="absolute left-3 top-3 z-40 flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink shadow-sm transition-colors hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
        aria-label="Mở thanh điều hướng"
      >
        <Menu className="h-4 w-4" />
      </button>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
        <main className="relative flex-1 overflow-y-auto bg-transparent pt-12 scrollbar-thin lg:pt-0">
          {showStepper && (
            <div className="px-4 pt-4 md:px-6 lg:px-8">
              <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
                <div className="hidden px-2 md:block lg:px-3">
                  {projectMode === 'Generation' ? <GenerationStepper currentStep={currentStep} completedStep={currentStep - 1} /> : <PipelineStepper />}
                </div>
                <div className="md:hidden">
                  {projectMode === 'Generation' ? <GenerationStepper currentStep={currentStep} completedStep={currentStep - 1} /> : <MobilePipelineProgress />}
                </div>

                {demoMode && (
                  <div className="flex items-center gap-2 border-t border-amber-200/60 bg-amber-50 px-4 py-1.5 md:px-6">
                    <span className="text-[11px] font-medium text-amber-600">
                      Dữ liệu demo — Kết quả mô phỏng, không phải dữ liệu chiến dịch thật
                    </span>
                  </div>
                )}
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
