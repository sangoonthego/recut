import { useTheme } from 'next-themes';

export function useReCutTheme() {
  const { theme, setTheme, resolvedTheme } = useTheme();
  return {
    appearance: theme ?? 'light',
    resolvedAppearance: resolvedTheme ?? 'light',
    setAppearance: setTheme,
  };
}
