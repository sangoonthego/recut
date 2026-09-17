import { ChevronUp, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { beginThemeTransition, type AppearancePreference } from '@/lib/theme';

const appearances: Array<{
  id: AppearancePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'Hệ thống', icon: Monitor },
];

export function ThemeSelector() {
  const { theme: appearance = 'light', setTheme } = useTheme();

  const setAppearance = (nextAppearance: AppearancePreference) => {
    beginThemeTransition();
    setTheme(nextAppearance);
  };

  const CurrentIcon =
    appearance === 'dark' ? Moon : appearance === 'system' ? Monitor : Sun;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="group flex h-10 w-full items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar px-3 text-left text-xs font-semibold text-sidebar-foreground shadow-xs transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary data-[state=open]:border-primary/20 data-[state=open]:bg-primary/10"
          aria-label="Chọn giao diện sáng tối"
        >
          <CurrentIcon className="h-4 w-4 text-primary" />
          <span className="min-w-0 flex-1 truncate">Giao diện</span>
          <span className="text-[11px] font-medium text-muted-foreground capitalize">
            {appearance === 'system' ? 'Hệ thống' : appearance}
          </span>
          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-[260px] rounded-2xl border-border bg-popover p-3 shadow-md"
      >
        <section aria-labelledby="appearance-label">
          <p
            id="appearance-label"
            className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground"
          >
            Chế độ hiển thị
          </p>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-surface-alt p-1 border border-border/60">
            {appearances.map((option) => {
              const Icon = option.icon;
              const selected = appearance === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setAppearance(option.id)}
                  className={cn(
                    'flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    selected
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'text-muted-foreground hover:bg-surface hover:text-foreground'
                  )}
                  aria-pressed={selected}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>
      </PopoverContent>
    </Popover>
  );
}
