import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Globe } from 'lucide-react';
import { type LandingLanguage } from '../model/language';
import { useLandingLanguage } from './language-context';

interface LanguageOption {
  readonly code: LandingLanguage;
  readonly label: string;
}

const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: 'en', label: 'English' },
  { code: 'vi', label: 'Tiếng Việt' },
];

export interface LandingLanguageSwitcherProps {
  placement?: 'bottom' | 'top';
}

export function LandingLanguageSwitcher({ placement = 'bottom' }: LandingLanguageSwitcherProps) {
  const { language, setLanguage } = useLandingLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [pendingFocusIndex, setPendingFocusIndex] = useState<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const activeIndex = LANGUAGE_OPTIONS.findIndex((option) => option.code === language);
  const activeOption = LANGUAGE_OPTIONS[activeIndex === -1 ? 0 : activeIndex];

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || pendingFocusIndex === null) return;
    optionRefs.current[pendingFocusIndex]?.focus();
    setPendingFocusIndex(null);
  }, [isOpen, pendingFocusIndex]);

  const openAndFocus = (index: number) => {
    setPendingFocusIndex(index);
    setIsOpen(true);
  };

  const handleSelect = (code: LandingLanguage) => {
    setLanguage(code);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = activeIndex === -1 ? 0 : activeIndex;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openAndFocus((currentIndex + 1) % LANGUAGE_OPTIONS.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openAndFocus((currentIndex - 1 + LANGUAGE_OPTIONS.length) % LANGUAGE_OPTIONS.length);
    }
  };

  const handleOptionKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      optionRefs.current[(index + 1) % LANGUAGE_OPTIONS.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      optionRefs.current[(index - 1 + LANGUAGE_OPTIONS.length) % LANGUAGE_OPTIONS.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      optionRefs.current[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      optionRefs.current[LANGUAGE_OPTIONS.length - 1]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      triggerRef.current?.focus();
    } else if (event.key === 'Tab') {
      setIsOpen(false);
    }
  };

  const triggerLabel =
    language === 'vi'
      ? `Ngôn ngữ giao diện: ${activeOption.label}`
      : `Interface language: ${activeOption.label}`;

  const menuPositionClass =
    placement === 'top' ? 'bottom-full right-0 mb-2' : 'top-full right-0 mt-2';

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <button
        ref={triggerRef}
        type="button"
        lang={language}
        title={activeOption.label}
        aria-label={triggerLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => setIsOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold leading-none text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black sm:gap-2 sm:px-3.5 sm:text-[13px] [@media(pointer:coarse)]:h-10 ${
          isOpen
            ? 'border-white bg-[#0F1422] shadow-[0_0_0_1px_rgba(255,255,255,0.12)]'
            : 'border-white/55 bg-[#0B0F1A]/95 hover:border-white/90 hover:bg-[#111727]'
        }`}
      >
        <Globe className="h-4 w-4 shrink-0 text-white" strokeWidth={1.75} aria-hidden="true" />
        <span className="whitespace-nowrap">{activeOption.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-white/90 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={language === 'vi' ? 'Chọn ngôn ngữ' : 'Select language'}
          className={`absolute ${menuPositionClass} z-50 min-w-[176px] rounded-2xl border border-white/10 bg-[#090D16] p-1.5 shadow-[0_18px_44px_rgba(0,0,0,0.75)] backdrop-blur-xl sm:min-w-[196px]`}
        >
          {LANGUAGE_OPTIONS.map((option, index) => {
            const isSelected = language === option.code;
            return (
              <button
                key={option.code}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                lang={option.code}
                aria-selected={isSelected}
                onClick={() => handleSelect(option.code)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
                className={`flex w-full items-center whitespace-nowrap rounded-xl px-3.5 py-2.5 text-left text-sm leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 [@media(pointer:coarse)]:min-h-10 ${
                  isSelected
                    ? 'bg-[#15203B] font-semibold text-white'
                    : 'font-medium text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
