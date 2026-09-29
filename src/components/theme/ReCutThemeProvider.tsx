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
  LEGACY_THEME_KEYS,
  beginThemeTransition,
} from '@/lib/theme';

export function ReCutThemeProvider({ children }: { children: ReactNode }) {
  // Clean up obsolete localStorage color theme keys safely
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        LEGACY_THEME_KEYS.forEach((k) => window.localStorage.removeItem(k));
        delete document.documentElement.dataset.theme;
      }
    } catch {
      // ignore
    }
  }, []);

  return (
    <AppearanceProvider
      attribute="class"
      defaultTheme="system"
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
