import { useState, useRef, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { PipelineStepper } from './PipelineStepper';
import { MobilePipelineProgress } from './MobilePipelineProgress';
import { GenerationStepper } from '@/components/projects/GenerationStepper';
import { useReCutStore } from '@/store/useReCutStore';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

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
  const [isScrolled, setIsScrolled] = useState(false);
  const scrollContainerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      if (scrollContainerRef.current) {
        setIsScrolled(scrollContainerRef.current.scrollTop > 10);
      }
    };

    const container = scrollContainerRef.current;
    if (container) {
      container.addEventListener('scroll', handleScroll);
      return () => container.removeEventListener('scroll', handleScroll);
    }
  }, []);

  return (
    <div className="relative flex h-screen w-full gap-2 overflow-hidden bg-canvas p-2 lg:gap-3 lg:p-3">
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
        className="absolute left-3 top-3 z-40 flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-ink shadow-sm transition-colors hover:bg-surface-alt focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-scarlet-500 lg:hidden"
        aria-label="Mở thanh điều hướng"
      >
        <Menu className="h-4 w-4" />
      </button>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-canvas">
        <main ref={scrollContainerRef} className="flex-1 overflow-y-auto scrollbar-thin relative pt-12 lg:pt-0 bg-canvas">
          {showStepper && (
            <div 
              className={cn(
                "sticky top-0 z-30 flex flex-col transition-all duration-200",
                isScrolled ? "bg-canvas/95 backdrop-blur-md border-b border-border/60" : "bg-canvas border-b border-transparent"
              )}
            >
              <div className="hidden md:block pb-2 pt-2 lg:pt-4">
                {projectMode === 'Generation' ? <GenerationStepper currentStep={currentStep} completedStep={currentStep - 1} /> : <PipelineStepper />}
              </div>
              <div className="md:hidden pb-2 pt-2">
                {projectMode === 'Generation' ? <GenerationStepper currentStep={currentStep} completedStep={currentStep - 1} /> : <MobilePipelineProgress />}
              </div>
            </div>
          )}

          {demoMode && showStepper && (
            <div className="flex items-center gap-2 border-b border-amber-200/60 bg-amber-50 px-4 py-1.5 md:px-6">
              <span className="text-[11px] font-medium text-amber-600">
                Dữ liệu demo — Kết quả mô phỏng, không phải dữ liệu chiến dịch thật
              </span>
            </div>
          )}

          <div className="min-h-full bg-canvas">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
