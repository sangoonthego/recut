import { useLandingLanguage } from './language-context';

export function LandingLanguageSwitcher() {
  const { language, setLanguage } = useLandingLanguage();
  return (
    <div role="group" aria-label={language === 'vi' ? 'Ngôn ngữ giao diện' : 'Interface language'} className="inline-flex shrink-0 items-center rounded-lg border border-white/20 p-0.5">
      {(['en', 'vi'] as const).map(locale => (
        <button key={locale} type="button" lang={locale}
          aria-label={locale === 'en' ? 'English' : 'Tiếng Việt'}
          title={locale === 'en' ? 'English' : 'Tiếng Việt'}
          aria-pressed={language === locale} onClick={() => setLanguage(locale)}
          className={`min-h-10 min-w-10 rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ${language === locale ? 'bg-selection text-selection-foreground' : 'text-zinc-300 hover:bg-white/10 hover:text-white'}`}
        >{locale.toUpperCase()}</button>
      ))}
    </div>
  );
}
