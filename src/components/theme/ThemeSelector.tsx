import { Check, ChevronUp, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import {
  RECUT_COLOR_THEMES,
  beginThemeTransition,
  type AppearancePreference,
} from '@/lib/theme';
import { useReCutTheme } from './ReCutThemeContext';

const appearances: Array<{
  id: AppearancePreference;
  label: string;
  icon: typeof Sun;
}> = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

export function ThemeSelector() {
  const { theme: appearance = 'light', setTheme } = useTheme();
  const { colorTheme, setColorTheme } = useReCutTheme();
  const activeTheme =
    RECUT_COLOR_THEMES.find((theme) => theme.id === colorTheme) ??
    RECUT_COLOR_THEMES[0];

  const setAppearance = (nextAppearance: AppearancePreference) => {
    beginThemeTransition();
    setTheme(nextAppearance);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="group flex h-10 w-full items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar px-3 text-left text-xs font-semibold text-sidebar-foreground shadow-sm transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary data-[state=open]:border-primary/20 data-[state=open]:bg-primary/10"
          aria-label="Chọn giao diện và màu chủ đề"
        >
          <Palette className="h-4 w-4 text-primary" />
          <span className="min-w-0 flex-1 truncate">Giao diện</span>
          <ThemeSwatch
            lightSeed={activeTheme.lightSeed}
            darkSeed={activeTheme.darkSeed}
            className="h-5 w-5"
          />
          <ChevronUp className="h-3.5 w-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={12}
        className="w-[284px] rounded-2xl border-border-strong bg-popover p-3 shadow-[0_18px_50px_rgba(24,20,20,0.16)]"
      >
        <section aria-labelledby="appearance-label">
          <p
            id="appearance-label"
            className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground"
          >
            Giao diện
          </p>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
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
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-card hover:text-foreground'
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

        <section className="mt-4" aria-labelledby="color-theme-label">
          <p
            id="color-theme-label"
            className="px-1 text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground"
          >
            Color theme
          </p>
          <div className="mt-2 space-y-1">
            {RECUT_COLOR_THEMES.map((option) => {
              const selected = colorTheme === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setColorTheme(option.id)}
                  className={cn(
                    'flex h-10 w-full items-center gap-3 rounded-xl border px-2.5 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    selected
                      ? 'border-primary/20 bg-primary/10 text-foreground'
                      : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground'
                  )}
                  aria-pressed={selected}
                >
                  <ThemeSwatch
                    lightSeed={option.lightSeed}
                    darkSeed={option.darkSeed}
                  />
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {selected && <Check className="h-4 w-4 text-primary" />}
                </button>
              );
            })}
          </div>
        </section>
      </PopoverContent>
    </Popover>
  );
}

function ThemeSwatch({
  lightSeed,
  darkSeed,
  className,
}: {
  lightSeed: string;
  darkSeed: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'relative flex h-7 w-7 shrink-0 overflow-hidden rounded-lg border border-black/10 shadow-sm',
        className
      )}
      aria-hidden="true"
    >
      <span className="absolute inset-y-0 left-0 w-1/2" style={{ backgroundColor: lightSeed }} />
      <span className="absolute inset-y-0 right-0 w-1/2" style={{ backgroundColor: darkSeed }} />
    </span>
  );
}
