import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { PipelineStepper } from './PipelineStepper';
import { useReCutStore } from '@/store/useReCutStore';

const pipelineRoutes = ['/projects/demo/upload', '/projects/demo/decompose', '/projects/demo/timeline', '/projects/demo/align', '/projects/demo/hypothesis', '/projects/demo/remake', '/projects/demo/test', '/projects/demo/learn'];

export function AppShell() {
  const location = useLocation();
  const showStepper = pipelineRoutes.some((route) => location.pathname.startsWith(route));
  const demoMode = useReCutStore((s) => s.demoMode);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <Topbar />
        {showStepper && (
          <div className="border-b border-border bg-surface">
            <PipelineStepper />
          </div>
        )}
        {demoMode && showStepper && (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-6 py-1.5">
            <span className="text-xs font-medium text-amber-600">
              Dữ liệu demo — Kết quả mô phỏng, không phải dữ liệu chiến dịch thật
            </span>
          </div>
        )}
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
