export const MAX_VND_AMOUNT = 1_000_000_000_000;
export const VND_AUTO_SUFFIX = '.000 vnđ';
export const VND_DISPLAY_SUFFIX = ' vnđ';

const MAX_FULL_DIGITS = 12;
const MAX_THOUSANDS_DIGITS = 9;

function digitsOnly(value: string): string {
  const digits = value.replace(/\D+/g, '').replace(/^0+/, '');
  return digits;
}

function formatThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Smart VND price input formatter:
 * - Typing digits immediately displays `.000 vnđ` (e.g. `349` -> `349.000 vnđ`).
 * - Editing inside `349.000 vnđ` keeps `.000 vnđ` locked as suffix and adjusts the thousands prefix.
 * - Deleting from the end or inside prefix backs out smoothly without trapping the cursor.
 * - Pasting a full VND amount (with `vnđ`/`đ`, `.000`, or >= 6 digits ending in `000`) avoids double-multiplying.
 */
export function formatVndPriceInput(nextRaw: string, prevValue: string): string {
  const trimmed = nextRaw.trim();
  if (!trimmed) return '';

  if (prevValue.endsWith(VND_AUTO_SUFFIX)) {
    if (nextRaw.endsWith(VND_AUTO_SUFFIX)) {
      const prefix = nextRaw.slice(0, -VND_AUTO_SUFFIX.length);
      const thousands = digitsOnly(prefix).slice(0, MAX_THOUSANDS_DIGITS);
      return thousands ? `${formatThousands(thousands)}${VND_AUTO_SUFFIX}` : '';
    }

    const prevThousands = digitsOnly(prevValue.slice(0, -VND_AUTO_SUFFIX.length));

    // User pressed Backspace at the very end of the `vnđ` suffix.
    if (prevValue.startsWith(nextRaw) && nextRaw.length < prevValue.length) {
      const nextThousands = prevThousands.slice(0, -1);
      return nextThousands ? `${formatThousands(nextThousands)}${VND_AUTO_SUFFIX}` : '';
    }

    // User typed a digit at the very end after `vnđ`.
    if (nextRaw.startsWith(prevValue) && nextRaw.length > prevValue.length) {
      const addedDigits = digitsOnly(nextRaw.slice(prevValue.length));
      if (addedDigits) {
        const nextThousands = `${prevThousands}${addedDigits}`.slice(0, MAX_THOUSANDS_DIGITS);
        return `${formatThousands(nextThousands)}${VND_AUTO_SUFFIX}`;
      }
      return prevValue;
    }
  }

  const fullDigits = digitsOnly(trimmed).slice(0, MAX_FULL_DIGITS);
  if (!fullDigits) return '';

  const looksLikeFullAmount =
    /(?:vnđ|vnd|đ)/i.test(trimmed) ||
    /\.\d{3}/.test(trimmed) ||
    (fullDigits.length >= 6 && fullDigits.endsWith('000'));

  if (looksLikeFullAmount) {
    return `${formatThousands(fullDigits)}${VND_DISPLAY_SUFFIX}`;
  }

  const thousands = fullDigits.slice(0, MAX_THOUSANDS_DIGITS);
  return `${formatThousands(thousands)}${VND_AUTO_SUFFIX}`;
}

/** Ensures completed non-empty VND input carries the canonical `vnđ` unit. */
export function finalizeVndPrice(value: string): string {
  const amount = parseVndAmount(value);
  return amount === undefined ? '' : formatVndAmount(amount);
}

/** Parses a formatted or raw VND string into an integer Money amount. */
export function parseVndAmount(value: string): number | undefined {
  const digits = digitsOnly(value);
  if (!digits) return undefined;
  const amount = Number(digits);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > MAX_VND_AMOUNT) return undefined;
  return amount;
}

/** Formats an integer VND amount for display and editing (e.g. `349000` -> `349.000 vnđ`). */
export function formatVndAmount(amount: number | undefined): string {
  if (amount === undefined || !Number.isSafeInteger(amount) || amount < 0) return '';
  return `${formatThousands(String(amount))}${VND_DISPLAY_SUFFIX}`;
}

/** Index boundary between editable numeric prefix and locked `.000 vnđ` / ` vnđ` suffix. */
export function getVndEditableLimit(value: string): number {
  if (value.endsWith(VND_AUTO_SUFFIX)) return value.length - VND_AUTO_SUFFIX.length;
  if (value.endsWith(VND_DISPLAY_SUFFIX)) return value.length - VND_DISPLAY_SUFFIX.length;
  return value.length;
}
