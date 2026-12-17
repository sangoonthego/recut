import { useLayoutEffect, useRef, type InputHTMLAttributes } from 'react';
import { Input } from '@/components/ui/input';
import { formatVndPriceInput, getVndEditableLimit } from '../model/vnd-price';

interface VndPriceInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value: string;
  onValueChange: (nextValue: string) => void;
}

function countDigits(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    if (ch >= 48 && ch <= 57) count += 1;
  }
  return count;
}

function caretAfterDigits(formatted: string, digitCount: number): number {
  const limit = getVndEditableLimit(formatted);
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < limit; i += 1) {
    const ch = formatted.charCodeAt(i);
    if (ch >= 48 && ch <= 57) {
      seen += 1;
      if (seen >= digitCount) return i + 1;
    }
  }
  return limit;
}

/**
 * Smart VND currency input that displays `.000 vnđ` immediately as digits are typed
 * while keeping the caret positioned at the editable numeric prefix.
 */
export function VndPriceInput({
  value,
  onValueChange,
  onFocus,
  onClick,
  onKeyUp,
  placeholder = '349.000 vnđ',
  ...props
}: VndPriceInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = inputRef.current;
    const caret = pendingCaretRef.current;
    pendingCaretRef.current = null;
    if (!el || caret === null || document.activeElement !== el) return;
    el.setSelectionRange(caret, caret);
  }, [value]);

  const clampCaret = (el: HTMLInputElement) => {
    const limit = getVndEditableLimit(el.value);
    if (el.selectionStart !== null && el.selectionStart === el.selectionEnd && el.selectionStart > limit) {
      el.setSelectionRange(limit, limit);
    }
  };

  return (
    <Input
      ref={inputRef}
      type="text"
      inputMode="numeric"
      placeholder={placeholder}
      value={value}
      onChange={(event) => {
        const raw = event.target.value;
        const selection = event.target.selectionStart ?? raw.length;
        const rawPrefixLimit = getVndEditableLimit(raw);
        const digitsBeforeCaret = countDigits(raw.slice(0, Math.min(selection, rawPrefixLimit)));
        const next = formatVndPriceInput(raw, value);
        pendingCaretRef.current = next ? caretAfterDigits(next, digitsBeforeCaret) : 0;
        onValueChange(next);
      }}
      onFocus={(event) => {
        clampCaret(event.currentTarget);
        onFocus?.(event);
      }}
      onClick={(event) => {
        clampCaret(event.currentTarget);
        onClick?.(event);
      }}
      onKeyUp={(event) => {
        clampCaret(event.currentTarget);
        onKeyUp?.(event);
      }}
      {...props}
    />
  );
}
