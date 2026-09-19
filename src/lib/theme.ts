export const APPEARANCE_STORAGE_KEY = 'recut-appearance';
export const LEGACY_THEME_KEYS = [
  'recut-color-theme',
  'selected-theme',
  'palette-theme',
  'themePalette',
] as const;

export type AppearancePreference = 'light' | 'dark' | 'system';

/**
 * ReCut Canonical Dark-First Primitives
 */
export const RECUT_DARK_SCALE = {
  black: '#000000',
  canvas: '#0D0D0D',
  shell: '#121212',
  sidebar: '#161616',
  surface: '#1A1A1A',
  surfaceRaised: '#212121',
  surfaceHover: '#292929',
  surfaceSelected: '#333333',
  border: '#303030',
  borderStrong: '#404040',
  textPrimary: '#F5F5F5',
  textSecondary: '#B5B5B5',
  textMuted: '#7D7D7D',
  textDisabled: '#555555',
  white: '#FFFFFF',
  primary: '#FE2C55',
  primarySubtle: 'rgba(254, 44, 85, 0.10)',
  primaryBorder: 'rgba(254, 44, 85, 0.40)',
} as const;

let transitionTimer: number | undefined;

export function beginThemeTransition() {
  if (typeof window === 'undefined') return;

  const root = document.documentElement;
  root.classList.add('theme-switching');
  window.clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => {
    root.classList.remove('theme-switching');
  }, 240);
}

