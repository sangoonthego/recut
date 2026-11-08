import { vietnameseMessages } from './messages';

export type LandingLanguage = 'en' | 'vi';
export const LANDING_LANGUAGE_KEY = 'recut-landing-language';

export function parseLandingLanguage(value: string | null): LandingLanguage {
  return value === 'vi' ? 'vi' : 'en';
}

export function translateLandingText(source: string, language: LandingLanguage): string;
export function translateLandingText(source: string | undefined, language: LandingLanguage): string | undefined;
export function translateLandingText(source: string | false, language: LandingLanguage): string | false;
export function translateLandingText(source: string | undefined | false, language: LandingLanguage): string | undefined | false {
  if (typeof source !== 'string' || language === 'en') return source;
  const key = source.replace(/\s+/g, ' ').trim();
  const translated = vietnameseMessages[key];
  if (!translated) return source; // Brand/model names and code are intentionally unchanged.
  return `${source.match(/^\s*/)?.[0] ?? ''}${translated}${source.match(/\s*$/)?.[0] ?? ''}`;
}
