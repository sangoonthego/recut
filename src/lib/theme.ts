export const APPEARANCE_STORAGE_KEY = 'recut-appearance';
export const LEGACY_COLOR_THEME_STORAGE_KEY = 'recut-color-theme';

export type AppearancePreference = 'light' | 'dark' | 'system';

/**
 * ReCut Canonical Brand Primitive Palette
 */
export const RECUT_PALETTE = {
  bistro: '#210100',
  deepBurgundy: '#3A000C',
  deepWine: '#550B18',
  burgundy: '#75162E',
  garnet: '#8C0902',
  indianRed: '#B14A36',
  gold: '#E6A341',
  butter: '#FECE79',
  cream: '#F2E5C5',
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
