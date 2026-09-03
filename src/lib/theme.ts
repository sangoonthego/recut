export const APPEARANCE_STORAGE_KEY = 'recut-appearance';
export const COLOR_THEME_STORAGE_KEY = 'recut-color-theme';

export type AppearancePreference = 'light' | 'dark' | 'system';
export type ReCutColorTheme =
  | 'recut'
  | 'orchid'
  | 'violet'
  | 'ocean'
  | 'vanilla'
  | 'lime'
  | 'turquoise';

export interface ReCutThemeOption {
  id: ReCutColorTheme;
  label: string;
  lightSeed: string;
  darkSeed: string;
}

export const RECUT_COLOR_THEMES: ReCutThemeOption[] = [
  {
    id: 'recut',
    label: 'Recut',
    lightSeed: '#F21B22',
    darkSeed: '#0D0B0B',
  },
  {
    id: 'orchid',
    label: 'Orchid',
    lightSeed: '#E5BDDF',
    darkSeed: '#1D1D1D',
  },
  {
    id: 'violet',
    label: 'Violet',
    lightSeed: '#D2C3F6',
    darkSeed: '#36255C',
  },
  {
    id: 'ocean',
    label: 'Ocean',
    lightSeed: '#B2D5E5',
    darkSeed: '#020202',
  },
  {
    id: 'vanilla',
    label: 'Vanilla',
    lightSeed: '#F1FEC8',
    darkSeed: '#23212C',
  },
  {
    id: 'lime',
    label: 'Lime',
    lightSeed: '#C6FF34',
    darkSeed: '#171717',
  },
  {
    id: 'turquoise',
    label: 'Turquoise',
    lightSeed: '#99E1D9',
    darkSeed: '#32292F',
  },
];

export function isReCutColorTheme(value: string | null): value is ReCutColorTheme {
  return RECUT_COLOR_THEMES.some((theme) => theme.id === value);
}

let transitionTimer: number | undefined;

export function beginThemeTransition() {
  if (typeof window === 'undefined') return;

  const root = document.documentElement;
  root.classList.add('theme-switching');
  window.clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => {
    root.classList.remove('theme-switching');
  }, 260);
}
