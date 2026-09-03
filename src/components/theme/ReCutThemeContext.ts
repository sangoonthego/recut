import { createContext, useContext } from 'react';
import type { ReCutColorTheme } from '@/lib/theme';

export interface ReCutThemeContextValue {
  colorTheme: ReCutColorTheme;
  setColorTheme: (theme: ReCutColorTheme) => void;
}

export const ReCutThemeContext = createContext<ReCutThemeContextValue | null>(null);

export function useReCutTheme() {
  const context = useContext(ReCutThemeContext);
  if (!context) {
    throw new Error('useReCutTheme must be used inside ReCutThemeProvider');
  }
  return context;
}
