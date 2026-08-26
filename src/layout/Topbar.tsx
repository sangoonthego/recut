import { Search, Bell, ChevronDown, Menu } from 'lucide-react';

interface TopbarProps {
  onMenuClick: () => void;
}

export function Topbar({ onMenuClick }: TopbarProps) {
  return (
    <header className="flex h-14 md:h-16 items-center justify-between border-b border-border bg-surface px-4 md:px-6">
      {/* Left: menu + search */}
      <div className="flex items-center gap-3 flex-1">
        {/* Hamburger — visible below lg */}
        <button
          onClick={onMenuClick}
          className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-alt hover:text-ink"
          aria-label="Mở menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Search — hidden on mobile */}
        <div className="relative hidden sm:block flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="Tìm kiếm dự án, creative hoặc insight…"
            className="h-9 w-full rounded-lg border border-input bg-surface-alt pl-9 pr-3 text-sm text-ink placeholder:text-muted-foreground focus:border-scarlet-500 focus:outline-none focus:ring-1 focus:ring-scarlet-500"
          />
        </div>

        {/* Search icon on mobile */}
        <button
          className="sm:hidden flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-alt hover:text-ink"
          aria-label="Tìm kiếm"
        >
          <Search className="h-4 w-4" />
        </button>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2 md:gap-4">
        <button
          className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-alt hover:text-ink"
          aria-label="Thông báo"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-scarlet-500" />
        </button>

        <div className="flex items-center gap-2 md:gap-3">
          <div className="flex h-8 w-8 md:h-9 md:w-9 items-center justify-center rounded-full bg-scarlet-500 text-xs md:text-sm font-semibold text-white">
            NT
          </div>
          <div className="hidden md:block">
            <p className="text-sm font-semibold text-ink">Nguyễn Thảo</p>
            <p className="text-xs text-muted-foreground">Marketing team</p>
          </div>
          <ChevronDown className="hidden md:block h-4 w-4 text-muted-foreground" />
        </div>
      </div>
    </header>
  );
}
