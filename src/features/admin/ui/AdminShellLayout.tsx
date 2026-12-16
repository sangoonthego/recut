import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  FileClock,
  KeyRound,
  PlugZap,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { MeProfile } from '../model/admin-types';

const ADMIN_SECTIONS = [
  { to: '/app/admin', label: 'Tổng quan', icon: BarChart3, end: true },
  { to: '/app/admin/users', label: 'Người dùng', icon: Users, end: false },
  { to: '/app/admin/operations', label: 'Vận hành', icon: Activity, end: false },
  { to: '/app/admin/audit', label: 'Nhật ký', icon: FileClock, end: false },
  { to: '/app/admin/ai/providers', label: 'Nhà cung cấp & API key', icon: KeyRound, end: false },
  { to: '/app/admin/ai/connections', label: 'Kết nối & model', icon: PlugZap, end: false },
  { to: '/app/admin/ai/projects', label: 'Cấu hình AI dự án', icon: SlidersHorizontal, end: false, badge: '' },
] as const;

function currentSectionLabel(pathname: string): string {
  if (pathname.startsWith('/app/admin/users/')) return 'Chi tiết người dùng';
  if (pathname.startsWith('/app/admin/users')) return 'Người dùng';
  if (pathname.startsWith('/app/admin/operations')) return 'Vận hành';
  if (pathname.startsWith('/app/admin/audit')) return 'Nhật ký quản trị';
  if (pathname.startsWith('/app/admin/ai/providers')) return 'Nhà cung cấp & API key';
  if (pathname.startsWith('/app/admin/ai/projects')) return 'Cấu hình AI dự án';
  if (pathname.startsWith('/app/admin/ai/connections')) return 'Kết nối & model';
  return 'Tổng quan';
}

export function AdminShellLayout({ me }: { me: MeProfile }) {
  const location = useLocation();
  const sectionTitle = currentSectionLabel(location.pathname);

  return (
    <div
      data-testid="admin-shell"
      className="mx-auto w-full max-w-[1440px] px-3 py-4 pb-12 text-foreground sm:px-6 lg:px-8"
    >
      {/* Top Header */}
      <header className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb quản trị" className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1 font-medium text-text-secondary">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Quản trị
            </span>
            <span aria-hidden="true">/</span>
            <span className="truncate font-medium text-foreground">{sectionTitle}</span>
          </nav>
          <h1 className="mt-1 font-heading text-2xl font-extrabold tracking-tight text-foreground sm:text-[26px]">
            {sectionTitle}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary sm:text-sm">
            Không gian điều hành hệ thống ReCut — chỉ hiển thị metadata, thống kê tổng hợp và cấu hình vận hành.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2 self-start rounded-xl border border-border bg-card px-3 py-2 text-xs sm:self-auto">
          <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{me.fullName || me.email}</p>
            <p className="truncate text-[11px] text-muted-foreground">Admin hoạt động</p>
          </div>
        </div>
      </header>

      {/* Sub-navigation Rail (horizontal scrollable on 375px with >=44px touch targets) */}
      <nav
        aria-label="Điều hướng khu vực quản trị"
        className="mt-4 overflow-x-auto pb-1"
      >
        <div className="inline-flex w-max gap-1.5 rounded-2xl border border-border bg-card p-1.5">
          {ADMIN_SECTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9',
                    isActive
                      ? 'border-border-selected bg-surface-selected font-semibold text-foreground shadow-2xs'
                      : 'border-transparent text-text-secondary hover:bg-surface-hover hover:text-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive ? 'text-primary' : 'text-muted-foreground',
                      )}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                    {'badge' in item && item.badge ? (
                      <span className="rounded-md border border-border bg-surface-raised px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {item.badge}
                      </span>
                    ) : null}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Main Active Admin Section */}
      <div className="mt-5 min-w-0">
        <Outlet />
      </div>
    </div>
  );
}
