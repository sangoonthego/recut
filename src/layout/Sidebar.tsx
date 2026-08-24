import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  FolderKanban,
  History,
  Lightbulb,
  Library,
  BarChart3,
  Brain,
  Settings,
  Users,
  CreditCard,
  ScrollText,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useReCutStore } from '@/store/useReCutStore';

const mainNav = [
  { to: '/', label: 'Tổng quan', icon: LayoutDashboard },
];

const pipelineNav = [
  { to: '/projects', label: 'Dự án', icon: FolderKanban },
  { to: '/projects/demo/upload', label: 'Lịch sử xử lý', icon: History },
  { to: '/confidence-memory', label: 'Mẫu giả thuyết', icon: Lightbulb },
  { to: '/confidence-memory', label: 'Thư viện creative', icon: Library },
  { to: '/confidence-memory', label: 'Báo cáo', icon: BarChart3 },
  { to: '/confidence-memory', label: 'Học hỏi', icon: Brain },
];

const accountNav = [
  { to: '/settings', label: 'Cài đặt', icon: Settings },
  { to: '/settings', label: 'Thành viên', icon: Users },
  { to: '/settings', label: 'Thanh toán', icon: CreditCard },
  { to: '/settings', label: 'Nhật ký hoạt động', icon: ScrollText },
];

export function Sidebar() {
  const demoMode = useReCutStore((s) => s.demoMode);

  return (
    <aside className="flex h-full w-60 flex-col border-r border-border bg-surface">
      {/* Logo */}
      <div className="flex h-16 items-center gap-2 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-scarlet-500">
          <span className="text-lg font-bold text-white">R</span>
        </div>
        <span className="text-lg font-bold tracking-tight text-ink">ReCut</span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 scrollbar-thin">
        <div className="space-y-1">
          {mainNav.map((item) => (
            <NavItem key={item.label} {...item} />
          ))}
        </div>

        <div className="mb-2 mt-6 px-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pipeline ReCut
          </span>
        </div>
        <div className="space-y-1">
          {pipelineNav.map((item, i) => (
            <NavItem key={i} {...item} />
          ))}
        </div>

        <div className="mb-2 mt-6 px-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Tài khoản
          </span>
        </div>
        <div className="space-y-1">
          {accountNav.map((item, i) => (
            <NavItem key={i} {...item} />
          ))}
        </div>
      </nav>

      {/* Upgrade card */}
      <div className="border-t border-border p-4">
        <div className="rounded-xl bg-surface-alt p-4">
          <div className="mb-2 flex items-center gap-2">
            <Zap className="h-4 w-4 text-scarlet-500" />
            <span className="text-sm font-semibold text-ink">Gói Pro</span>
          </div>
          <div className="mb-2">
            <div className="mb-1 flex justify-between text-xs text-muted-foreground">
              <span>Đã sử dụng</span>
              <span className="tabular-nums">78%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-scarlet-500" style={{ width: '78%' }} />
            </div>
          </div>
          <button className="mt-2 w-full rounded-lg bg-ink px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-ink/90">
            Nâng cấp gói
          </button>
        </div>
        {demoMode && (
          <div className="mt-2 rounded-lg bg-scarlet-50 px-3 py-1.5 text-center text-xs font-medium text-scarlet-600">
            Đang dùng dữ liệu demo
          </div>
        )}
      </div>
    </aside>
  );
}

interface NavItemProps {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

function NavItem({ to, label, icon: Icon }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) =>
        cn(
          'flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
          isActive
            ? 'bg-scarlet-50 text-scarlet-600'
            : 'text-muted-foreground hover:bg-surface-alt hover:text-ink'
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}
