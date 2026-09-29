import * as React from 'react';
import { useTheme } from 'next-themes';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { beginThemeTransition } from '@/lib/theme';

export interface ThemeToggleProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  className?: string;
  showLabel?: boolean;
}

export function ThemeToggle({ className, showLabel = false, ...props }: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // SSR-safe fallback before mounting
  const isDark = mounted ? resolvedTheme === 'dark' : true;
  const nextTheme = isDark ? 'light' : 'dark';
  const label = isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối';
  const ariaLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  const handleToggle = () => {
    beginThemeTransition();
    setTheme(nextTheme);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleToggle();
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      onKeyDown={handleKeyDown}
      aria-label={ariaLabel}
      title={label}
      className={cn(
        'group relative inline-flex h-9 items-center justify-center rounded-xl border border-border bg-surface text-muted-foreground transition-all duration-200 hover:bg-surface-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer select-none',
        showLabel ? 'px-3 gap-2.5 w-full justify-start' : 'w-9',
        className
      )}
      {...props}
    >
      <div className="relative h-4 w-4 shrink-0 overflow-hidden">
        {/* Sun icon: Shown in Dark mode (meaning click switches to Light) */}
        <Sun
          className={cn(
            'h-4 w-4 stroke-[1.8] transition-all duration-200 absolute inset-0',
            isDark
              ? 'rotate-0 scale-100 opacity-100 text-foreground'
              : '-rotate-90 scale-0 opacity-0'
          )}
        />
        {/* Moon icon: Shown in Light mode (meaning click switches to Dark) */}
        <Moon
          className={cn(
            'h-4 w-4 stroke-[1.8] transition-all duration-200 absolute inset-0',
            isDark
              ? 'rotate-90 scale-0 opacity-0'
              : 'rotate-0 scale-100 opacity-100 text-foreground'
          )}
        />
      </div>
      {showLabel && (
        <span className="text-[13px] font-medium text-foreground truncate">
          {isDark ? 'Chế độ tối' : 'Chế độ sáng'}
        </span>
      )}
    </button>
  );
}
