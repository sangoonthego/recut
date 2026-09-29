export const APPEARANCE_STORAGE_KEY = 'recut-appearance';
export const LEGACY_THEME_KEYS = [
  'recut-color-theme',
  'selected-theme',
  'palette-theme',
  'themePalette',
  'recut-theme',
] as const;

export type AppearancePreference = 'light' | 'dark' | 'system';

/**
 * ReCut Canonical Dark-Mode Primitives & Tokens
 */
export const RECUT_DARK_SCALE = {
  background: '#0D0D0D',
  surfaceShell: '#141414',
  surfacePrimary: '#1A1A1A',
  surfaceRaised: '#202020',
  surfaceInteractive: '#262626',
  surfaceHover: '#2D2D2D',
  surfaceSelected: '#353535',
  borderDefault: '#303030',
  borderStrong: '#404040',
  borderSelected: '#565656',
  textPrimary: '#F5F5F5',
  textSecondary: '#B5B5B5',
  textMuted: '#7D7D7D',
  textDisabled: '#555555',
  foregroundInverse: '#111111',
  brandPrimary: '#FE2C55',
  brandPrimaryHover: '#FF4065',
  brandPrimaryActive: '#E8254C',
  white: '#FFFFFF',
  selection: {
    background: '#353535',
    border: '#565656',
    foreground: '#FFFFFF',
    indicator: '#FE2C55',
  },
} as const;

/**
 * ReCut Canonical Light-Mode Primitives & Tokens
 */
export const RECUT_LIGHT_SCALE = {
  background: '#F5F5F3',
  surfaceShell: '#F0F0ED',
  surfacePrimary: '#FFFFFF',
  surfaceRaised: '#FAFAF8',
  surfaceInteractive: '#F2F2EF',
  surfaceHover: '#EAEAE6',
  surfaceSelected: '#DFDFDA',
  borderDefault: '#E2E2DD',
  borderStrong: '#CECEC7',
  borderSelected: '#B7B7AF',
  textPrimary: '#1C1917',
  textSecondary: '#57534E',
  textMuted: '#78716C',
  textDisabled: '#A8A29E',
  foregroundInverse: '#FFFFFF',
  brandPrimary: '#FE2C55',
  brandPrimaryHover: '#E8254C',
  brandPrimaryActive: '#CF1F42',
  selection: {
    background: '#DFDFDA',
    border: '#B7B7AF',
    foreground: '#1C1917',
    indicator: '#FE2C55',
  },
} as const;

let transitionTimer: number | undefined;

export function beginThemeTransition() {
  if (typeof window === 'undefined') return;

  const root = document.documentElement;
  root.classList.add('theme-switching');
  window.clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => {
    root.classList.remove('theme-switching');
  }, 200);
}
