import { Search, Bell, ChevronDown } from 'lucide-react';

export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-6">
      {/* Search */}
      <div className="relative flex-1 max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          placeholder="Tìm kiếm dự án, creative hoặc insight…"
          className="h-9 w-full rounded-lg border border-input bg-surface-alt pl-9 pr-3 text-sm text-ink placeholder:text-muted-foreground focus:border-scarlet-500 focus:outline-none focus:ring-1 focus:ring-scarlet-500"
        />
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-4">
        <button
          className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-alt hover:text-ink"
          aria-label="Thông báo"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-scarlet-500" />
        </button>

        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-scarlet-500 text-sm font-semibold text-white">
            NT
          </div>
          <div className="hidden md:block">
            <p className="text-sm font-semibold text-ink">Nguyễn Thảo</p>
            <p className="text-xs text-muted-foreground">Marketing team</p>
          </div>
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        </div>
      </div>
    </header>
  );
}
