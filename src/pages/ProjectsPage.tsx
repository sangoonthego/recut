import { useNavigate } from 'react-router-dom';
import { Plus, ChevronRight } from 'lucide-react';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { useReCutStore } from '@/store/useReCutStore';
import { demoProjects } from '@/data/demoProject';

import { Button } from '@/components/ui/button';

export function ProjectsPage() {
  const navigate = useNavigate();
  const loadDemo = useReCutStore((s) => s.loadDemo);
  const demoMode = useReCutStore((s) => s.demoMode);

  const statusVariant = (status: string) => {
    switch (status) {
      case 'Đang phân tích': return 'amber' as const;
      case 'Sẵn sàng tái tạo': return 'plum' as const;
      case 'Đang thử nghiệm': return 'scarlet' as const;
      case 'Đã học': return 'teal' as const;
      default: return 'muted' as const;
    }
  };

  const handleProjectClick = () => {
    if (!demoMode) loadDemo();
    navigate('/projects/demo/decompose');
  };

  return (
    <div className="mx-auto max-w-[1200px] px-6 py-8">
      <PageHeader
        title="Dự án"
        subtitle="Tất cả dự án creative đang được phân tích và tối ưu."
      >
        <Button onClick={() => navigate('/projects/demo/upload')} className="bg-scarlet-500 text-white hover:bg-scarlet-600">
          <Plus className="mr-2 h-4 w-4" />
          Dự án mới
        </Button>
      </PageHeader>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {demoProjects.map((project) => (
          <button
            key={project.id}
            onClick={() => handleProjectClick()}
            className="group overflow-hidden rounded-xl border border-border bg-surface p-5 text-left transition-all hover:border-scarlet-500/30 hover:shadow-sm"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gradient-to-br from-scarlet-500 to-scarlet-700 text-sm font-bold text-white">
                {project.brand.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{project.name}</p>
                <p className="text-xs text-muted-foreground">{project.brand} · {project.market}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="mt-4 flex items-center justify-between">
              <StatusBadge variant={statusVariant(project.status)}>{project.status}</StatusBadge>
              <span className="text-xs text-muted-foreground">{project.createdAt}</span>
            </div>
          </button>
        ))}

        {/* New project card */}
        <button
          onClick={() => navigate('/projects/demo/upload')}
          className="flex min-h-[120px] items-center justify-center rounded-xl border-2 border-dashed border-border bg-surface-alt text-muted-foreground transition-colors hover:border-scarlet-500/40 hover:text-scarlet-600"
        >
          <div className="text-center">
            <Plus className="mx-auto h-8 w-8" />
            <p className="mt-2 text-sm font-medium">Tạo dự án mới</p>
          </div>
        </button>
      </div>
    </div>
  );
}
