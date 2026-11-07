/** Pure product media and commercial rules. No framework, persistence, contract or provider types. */

export const PRODUCT_MEDIA_ROLES = ['hero', 'gallery', 'demo', 'extra_upload'] as const;
export type ProductMediaRole = (typeof PRODUCT_MEDIA_ROLES)[number];

export const SUPPORTED_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type MediaType = (typeof SUPPORTED_MEDIA_TYPES)[number];

export const MAX_PRODUCT_IMAGES = 10;
export const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
export const MAX_MONEY_AMOUNT = 1_000_000_000_000;

export interface Money {
  /** Integer smallest currency unit, 0 to MAX_MONEY_AMOUNT inclusive. */
  readonly amount: number;
  /** ISO 4217 uppercase three-letter code. */
  readonly currency: string;
}

export function isProductMediaRole(value: unknown): value is ProductMediaRole {
  return typeof value === 'string' && (PRODUCT_MEDIA_ROLES as readonly string[]).includes(value);
}

export function isMoneyValid(value: Money): boolean {
  return Number.isSafeInteger(value.amount)
    && value.amount >= 0
    && value.amount <= MAX_MONEY_AMOUNT
    && /^[A-Z]{3}$/.test(value.currency);
}
