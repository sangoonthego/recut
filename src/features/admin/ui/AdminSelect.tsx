import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AdminSelectOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly badge?: string;
  readonly badgeTone?: 'neutral' | 'success' | 'warning' | 'destructive';
  readonly mono?: boolean;
  readonly disabled?: boolean;
  readonly icon?: ReactNode;
}

export interface AdminSelectProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  options: readonly AdminSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
  placement?: 'auto' | 'top' | 'bottom';
  size?: 'sm' | 'md';
  leadingIcon?: ReactNode;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
}

interface MenuPosition {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly openUpward: boolean;
}

const BADGE_TONE_CLASS: Record<NonNullable<AdminSelectOption['badgeTone']>, string> = {
  neutral: 'border-border bg-surface-raised text-muted-foreground',
  success: 'border-success/40 bg-success/10 text-success',
  warning: 'border-warning/40 bg-warning/10 text-warning',
  destructive: 'border-destructive/40 bg-destructive/10 text-destructive',
};

export function AdminSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Chọn một mục…',
  disabled = false,
  searchable = false,
  searchPlaceholder = 'Tìm nhanh…',
  emptyText = 'Không có lựa chọn phù hợp.',
  placement = 'auto',
  size = 'md',
  leadingIcon,
  className,
  triggerClassName,
  menuClassName,
}: AdminSelectProps) {
  const generatedId = useId();
  const selectId = id ?? `admin-select-${generatedId}`;
  const listboxId = `${selectId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!searchable || !trimmed) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.value} ${opt.description ?? ''} ${opt.badge ?? ''}`.toLowerCase();
      return hay.includes(trimmed);
    });
  }, [options, query, searchable]);

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = Math.min(320, Math.max(120, filteredOptions.length * 42 + (searchable ? 52 : 16)));
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUpward =
      placement === 'top' ||
      (placement === 'auto' && spaceBelow < estimatedHeight && spaceAbove > spaceBelow);

    const width = Math.max(rect.width, 180);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left = Math.min(Math.max(8, rect.left), maxLeft);
    const top = openUpward ? Math.max(8, rect.top - 6) : Math.min(window.innerHeight - 8, rect.bottom + 6);

    setPosition({ top, left, width, openUpward });
  }, [filteredOptions.length, placement, searchable]);

  const closeMenu = useCallback((returnFocus = false) => {
    setOpen(false);
    setQuery('');
    setActiveIndex(-1);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setOpen(true);
    const selectedIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
    const firstEnabledIdx = options.findIndex((opt) => !opt.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : firstEnabledIdx);
  }, [disabled, options, value]);

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
  }, [open, computePosition]);

  useEffect(() => {
    if (!open) return;
    if (searchable) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (containerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleReposition = () => computePosition();

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, closeMenu, computePosition]);

  const findNextEnabledIndex = (start: number, step: 1 | -1): number => {
    if (filteredOptions.length === 0) return -1;
    let idx = start;
    for (let i = 0; i < filteredOptions.length; i += 1) {
      idx = (idx + step + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[idx].disabled) return idx;
    }
    return -1;
  };

  const selectOption = (opt: AdminSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    closeMenu(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;

    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu(true);
      return;
    }

    if (event.key === 'Tab') {
      closeMenu(false);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? -1 : prev, 1));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? 0 : prev, -1));
      return;
    }

    if (event.key === 'Enter' && activeIndex >= 0 && filteredOptions[activeIndex]) {
      event.preventDefault();
      selectOption(filteredOptions[activeIndex]);
    }
  };

  const isPlaceholder = !selectedOption || selectedOption.value === '';

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {/* Synchronized native select for semantic form/label/accessibility parity */}
      <select
        id={selectId}
        aria-label={ariaLabel}
        aria-hidden={open || undefined}
        value={value}
        disabled={disabled}
        tabIndex={-1}
        onChange={(event) => onChange(event.target.value)}
        className="absolute inset-0 z-0 h-full w-full cursor-pointer opacity-0"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))}
      </select>

      {/* Custom styled ReCut trigger */}
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={cn(
          'relative z-10 flex w-full items-center justify-between gap-2 rounded-xl border text-left transition-all duration-150',
          'bg-surface-interactive text-foreground border-border',
          'hover:bg-surface-hover hover:border-border-strong',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-border-selected',
          'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface-interactive disabled:hover:border-border',
          open && 'border-border-selected bg-surface-hover ring-2 ring-ring/40',
          size === 'sm' ? 'min-h-[40px] px-3 py-1.5 text-xs sm:min-h-9' : 'min-h-[44px] px-3.5 py-2 text-sm sm:min-h-10',
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2">
          {leadingIcon ? (
            <span className="shrink-0 text-muted-foreground" aria-hidden="true">
              {leadingIcon}
            </span>
          ) : null}
          {selectedOption?.icon ? (
            <span className="shrink-0 text-muted-foreground" aria-hidden="true">
              {selectedOption.icon}
            </span>
          ) : null}
          <span
            className={cn(
              'truncate',
              isPlaceholder ? 'text-muted-foreground font-normal' : 'font-medium text-foreground',
              selectedOption?.mono && !isPlaceholder && 'font-mono text-[13px]',
            )}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <span className="flex shrink-0 items-center gap-1.5">
          {selectedOption?.badge ? (
            <span
              className={cn(
                'hidden rounded-md border px-1.5 py-0.5 text-[10px] font-semibold sm:inline-flex',
                BADGE_TONE_CLASS[selectedOption.badgeTone ?? 'neutral'],
              )}
            >
              {selectedOption.badge}
            </span>
          ) : null}
          <ChevronDown
            className={cn(
              'h-4 w-4 text-muted-foreground transition-transform duration-150',
              open && 'rotate-180 text-foreground',
            )}
            aria-hidden="true"
          />
        </span>
      </button>

      {/* Floating listbox popover */}
      {open && position && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              onKeyDown={handleKeyDown}
              style={{
                position: 'fixed',
                top: position.top,
                left: position.left,
                width: position.width,
                transform: position.openUpward ? 'translateY(-100%)' : undefined,
              }}
              className={cn(
                'z-[100] overflow-hidden rounded-xl border border-border-strong bg-popover text-popover-foreground shadow-xl shadow-black/20 dark:shadow-black/50',
                'animate-in fade-in-0 zoom-in-95 duration-150',
                menuClassName,
              )}
            >
              {searchable ? (
                <div className="border-b border-border bg-surface-raised/60 p-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchRef}
                      type="text"
                      value={query}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        setActiveIndex(0);
                      }}
                      placeholder={searchPlaceholder}
                      className="h-8 w-full rounded-lg border border-border bg-surface-interactive pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:border-border-selected focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                  </div>
                </div>
              ) : null}

              <div className="max-h-72 overflow-y-auto p-1.5 scrollbar-thin">
                {filteredOptions.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">{emptyText}</p>
                ) : (
                  filteredOptions.map((opt, index) => {
                    const isSelected = opt.value === value;
                    const isActive = index === activeIndex;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        disabled={opt.disabled}
                        onMouseEnter={() => {
                          if (!opt.disabled) setActiveIndex(index);
                        }}
                        onClick={() => selectOption(opt)}
                        className={cn(
                          'flex w-full items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                          opt.disabled
                            ? 'cursor-not-allowed opacity-45'
                            : 'cursor-pointer',
                          isSelected
                            ? 'bg-surface-selected text-foreground font-semibold'
                            : isActive && !opt.disabled
                              ? 'bg-surface-hover text-foreground'
                              : 'text-foreground/90 hover:bg-surface-hover hover:text-foreground',
                        )}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          {opt.icon ? (
                            <span className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true">
                              {opt.icon}
                            </span>
                          ) : null}
                          <div className="min-w-0 flex-1">
                            <p className={cn('truncate leading-snug', opt.mono && 'font-mono text-[12px]')}>
                              {opt.label}
                            </p>
                            {opt.description ? (
                              <p className="mt-0.5 line-clamp-2 text-[11px] font-normal text-muted-foreground">
                                {opt.description}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                          {opt.badge ? (
                            <span
                              className={cn(
                                'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                                BADGE_TONE_CLASS[opt.badgeTone ?? 'neutral'],
                              )}
                            >
                              {opt.badge}
                            </span>
                          ) : null}
                          <span className="flex h-4 w-4 items-center justify-center">
                            {isSelected ? (
                              <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            ) : null}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
