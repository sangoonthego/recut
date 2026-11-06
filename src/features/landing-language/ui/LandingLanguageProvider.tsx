import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LANDING_LANGUAGE_KEY, parseLandingLanguage, translateLandingText, type LandingLanguage } from '../model/language';
import { LandingLanguageContext, type Translate } from './language-context';

export function LandingLanguageProvider({ children }: { children: ReactNode }) {
  const [language, updateLanguage] = useState<LandingLanguage>(() => {
    try { return parseLandingLanguage(localStorage.getItem(LANDING_LANGUAGE_KEY)); }
    catch { return 'en'; } // Privacy settings may block preference storage.
  });
  const setLanguage = useCallback((next: LandingLanguage) => {
    updateLanguage(next);
    try { localStorage.setItem(LANDING_LANGUAGE_KEY, next); }
    catch { /* Memory-only selection remains usable when browser storage is blocked. */ }
  }, []);

  useEffect(() => {
    const previous = document.documentElement.lang;
    document.documentElement.lang = language;
    return () => { document.documentElement.lang = previous; };
  }, [language]);

  const translate = useMemo<Translate>(() => {
    function text(source: string): string;
    function text(source: string | undefined): string | undefined;
    function text(source: string | false): string | false;
    function text(source: string | undefined | false) {
      return typeof source === 'string' ? translateLandingText(source, language) : source;
    }
    return text;
  }, [language]);
  const value = useMemo(() => ({ language, setLanguage, translate }), [language, setLanguage, translate]);
  return <LandingLanguageContext.Provider value={value}>{children}</LandingLanguageContext.Provider>;
}
