import {
  useEffect,
  useRef,
  type ReactNode,
} from 'react';
import {
  ThemeProvider as AppearanceProvider,
  useTheme as useAppearanceTheme,
} from 'next-themes';
import {
  APPEARANCE_STORAGE_KEY,
  LEGACY_COLOR_THEME_STORAGE_KEY,
  beginThemeTransition,
} from '@/lib/theme';

export function ReCutThemeProvider({ children }: { children: ReactNode }) {
  // Clean up obsolete localStorage color theme keys safely
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem(LEGACY_COLOR_THEME_STORAGE_KEY);
        delete document.documentElement.dataset.theme;
      }
    } catch (_) {
      // ignore
    }
  }, []);

  return (
    <AppearanceProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      enableColorScheme
      storageKey={APPEARANCE_STORAGE_KEY}
    >
      <ResolvedAppearanceSync />
      {children}
    </AppearanceProvider>
  );
}

function ResolvedAppearanceSync() {
  const { resolvedTheme } = useAppearanceTheme();
  const previousAppearance = useRef<string | undefined>();

  useEffect(() => {
    const resolvedAppearance = resolvedTheme === 'dark' ? 'dark' : 'light';
    if (
      previousAppearance.current !== undefined &&
      previousAppearance.current !== resolvedAppearance
    ) {
      beginThemeTransition();
    }
    document.documentElement.dataset.appearance = resolvedAppearance;
    previousAppearance.current = resolvedAppearance;
  }, [resolvedTheme]);

  return null;
}
