import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ThemeProvider as AppearanceProvider,
  useTheme as useAppearanceTheme,
} from 'next-themes';
import {
  APPEARANCE_STORAGE_KEY,
  COLOR_THEME_STORAGE_KEY,
  beginThemeTransition,
  isReCutColorTheme,
  type ReCutColorTheme,
} from '@/lib/theme';
import { ReCutThemeContext } from './ReCutThemeContext';

export function ReCutThemeProvider({ children }: { children: ReactNode }) {
  return (
    <AppearanceProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      enableColorScheme
      storageKey={APPEARANCE_STORAGE_KEY}
    >
      <ColorThemeProvider>{children}</ColorThemeProvider>
    </AppearanceProvider>
  );
}

function ColorThemeProvider({ children }: { children: ReactNode }) {
  const [colorTheme, setColorThemeState] = useState<ReCutColorTheme>(() => {
    if (typeof document === 'undefined') return 'recut';
    const bootstrappedTheme = document.documentElement.dataset.theme ?? null;
    return isReCutColorTheme(bootstrappedTheme) ? bootstrappedTheme : 'recut';
  });

  const setColorTheme = useCallback((theme: ReCutColorTheme) => {
    beginThemeTransition();
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, theme);
    setColorThemeState(theme);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = colorTheme;
    window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, colorTheme);
  }, [colorTheme]);

  useEffect(() => {
    const syncAcrossTabs = (event: StorageEvent) => {
      if (
        event.key === COLOR_THEME_STORAGE_KEY &&
        isReCutColorTheme(event.newValue) &&
        event.newValue !== colorTheme
      ) {
        beginThemeTransition();
        document.documentElement.dataset.theme = event.newValue;
        setColorThemeState(event.newValue);
      }
    };

    window.addEventListener('storage', syncAcrossTabs);
    return () => window.removeEventListener('storage', syncAcrossTabs);
  }, [colorTheme]);

  return (
    <ReCutThemeContext.Provider value={useMemo(() => ({ colorTheme, setColorTheme }), [colorTheme, setColorTheme])}>
      <ResolvedAppearanceSync />
      {children}
    </ReCutThemeContext.Provider>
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
