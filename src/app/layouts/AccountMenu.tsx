import { useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Settings } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/app/providers/AppProviders';
import { useMe } from '@/features/admin';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface AccountMenuProps {
  onNavigate?: () => void;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'right' | 'bottom' | 'left';
  triggerClassName?: string;
}

export function AccountMenu({
  onNavigate,
  align = 'end',
  side = 'bottom',
  triggerClassName,
}: AccountMenuProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { status: authStatus, subject, logoutPending, signOut } = useAuth();

  const isExplicitDemo = /^\/app\/projects\/demo(?:\/|$)/.test(pathname);
  const profileEnabled = authStatus === 'AUTHENTICATED' && !isExplicitDemo;
  const me = useMe({ enabled: profileEnabled });
  const profile = profileEnabled && !me.isError ? me.data : undefined;

  const fullName = profile?.fullName?.trim();
  const displayName = fullName || profile?.email;
  const nameParts = fullName ? fullName.split(/\s+/) : undefined;
  const initials = nameParts?.length
    ? (
        nameParts.length > 1
          ? `${Array.from(nameParts[0])[0]}${Array.from(nameParts[nameParts.length - 1])[0]}`
          : Array.from(nameParts[0]).slice(0, 2).join('')
      ).toLocaleUpperCase('vi')
    : profile?.email
      ? Array.from(profile.email).slice(0, 2).join('').toLocaleUpperCase('vi')
      : 'RC';

  const profileLabel = displayName ? `Hồ sơ người dùng (${displayName})` : 'Hồ sơ người dùng';
  const menuTitle =
    displayName ?? (authStatus === 'AUTHENTICATED' ? 'Tài khoản ReCut' : 'Bản demo ReCut');
  const menuSubtitle =
    fullName && profile?.email ? profile.email : !subject ? 'Dữ liệu demo' : null;

  const handleSettings = () => {
    onNavigate?.();
    navigate('/app/settings');
  };

  const handleSignOut = () => {
    void signOut().then((success) => {
      if (success) {
        onNavigate?.();
        navigate('/auth', { replace: true });
        // Clearing identity remounts the router. Synchronize the active router
        // with this history replacement, including on public demo routes.
        window.dispatchEvent(new PopStateEvent('popstate'));
      } else {
        toast.error('Không thể đăng xuất. Vui lòng thử lại.');
      }
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title={profileLabel}
          aria-label={profileLabel}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-full bg-surface-raised text-xs font-bold text-foreground border border-border shadow-2xs cursor-pointer hover:ring-2 hover:ring-primary/20 transition-all',
            triggerClassName,
          )}
        >
          {initials}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={side} className="w-56 rounded-xl p-1.5">
        <DropdownMenuLabel className="font-normal px-2 py-1.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-white text-[10px] font-bold">
              {initials}
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="text-xs font-bold text-foreground truncate">{menuTitle}</span>
              {menuSubtitle && (
                <span className="text-[10px] text-muted-foreground truncate">{menuSubtitle}</span>
              )}
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={handleSettings}
          className="cursor-pointer gap-2 rounded-lg text-xs"
        >
          <Settings className="h-3.5 w-3.5 text-muted-foreground" />
          Cài đặt tài khoản
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={authStatus !== 'AUTHENTICATED' || !subject || logoutPending}
          onClick={handleSignOut}
          className="cursor-pointer gap-2 rounded-lg text-xs text-destructive"
        >
          <LogOut className="h-3.5 w-3.5" />
          {logoutPending ? 'Đang đăng xuất…' : 'Đăng xuất'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
