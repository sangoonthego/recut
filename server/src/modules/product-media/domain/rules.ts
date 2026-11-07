import { MAX_MEDIA_BYTES, MAX_PRODUCT_IMAGES, type ProductMediaRole } from './model';
import { ProductMediaError } from './errors';

/** Upload role: explicit role wins; otherwise the first image becomes hero and later images are gallery. */
export function resolveUploadRole(requested: ProductMediaRole | undefined, heroExists: boolean): ProductMediaRole {
  if (requested !== undefined) return requested;
  return heroExists ? 'gallery' : 'hero';
}

/**
 * At most one hero per product. Setting hero demotes the previous hero to gallery in the same transaction.
 * Deleting the hero never promotes another image; that is intentionally absent here.
 */
export function planRoleChange(input: {
  mediaId: string;
  nextRole: ProductMediaRole;
  currentHeroMediaId: string | undefined;
}): { demoteMediaId: string | undefined } {
  const demote = input.nextRole === 'hero' && input.currentHeroMediaId !== undefined
    && input.currentHeroMediaId !== input.mediaId;
  return { demoteMediaId: demote ? input.currentHeroMediaId : undefined };
}

export function assertUploadCapacity(existingCount: number): void {
  if (existingCount >= MAX_PRODUCT_IMAGES) {
    throw new ProductMediaError('MEDIA_LIMIT_REACHED', 'A product can have at most ' + MAX_PRODUCT_IMAGES + ' images.',
      { limit: MAX_PRODUCT_IMAGES });
  }
}

export function assertMediaSize(sizeBytes: number): void {
  if (sizeBytes > MAX_MEDIA_BYTES) {
    throw new ProductMediaError('MEDIA_TOO_LARGE', 'Image must be 10 MiB or smaller.', { limitBytes: MAX_MEDIA_BYTES });
  }
}

export type IdempotentUploadDecision =
  | { readonly kind: 'create' }
  | { readonly kind: 'replay'; readonly mediaId: string }
  | { readonly kind: 'conflict' };

/** Same key with identical original bytes replays the original resource; different bytes conflict. */
export function decideIdempotentUpload(
  existing: { readonly mediaId: string; readonly sha256: string } | undefined,
  incomingSha256: string,
): IdempotentUploadDecision {
  if (!existing) return { kind: 'create' };
  return existing.sha256 === incomingSha256 ? { kind: 'replay', mediaId: existing.mediaId } : { kind: 'conflict' };
}

/** Sanitizes a client filename to a bare name, at most 255 characters, without control characters. */
export function sanitizeOriginalFilename(name: string | undefined): string | null {
  if (name === undefined) return null;
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 255);
  return cleaned.length > 0 ? cleaned : null;
}
