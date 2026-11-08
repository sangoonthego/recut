import { createContext, useContext } from 'react';
import { type LandingLanguage } from '../model/language';

export interface Translate {
  (source: string): string;
  (source: string | undefined): string | undefined;
  (source: string | false): string | false;
}

export const LandingLanguageContext = createContext<{
  language: LandingLanguage;
  setLanguage: (language: LandingLanguage) => void;
  translate: Translate;
}>({ language: 'en', setLanguage: () => {}, translate: <T>(source: T): T => source });

export const useLandingLanguage = () => useContext(LandingLanguageContext);
