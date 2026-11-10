import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sha256Hex, sniffMediaType } from '../server/src/modules/product-media/domain/image';
import { isMoneyValid, MAX_MEDIA_BYTES, MAX_MONEY_AMOUNT, MAX_PRODUCT_IMAGES } from '../server/src/modules/product-media/domain/model';
import {
  assertMediaSize, assertUploadCapacity, decideIdempotentUpload, planRoleChange, resolveUploadRole, sanitizeOriginalFilename,
} from '../server/src/modules/product-media/domain/rules';
import { ProductMediaError } from '../server/src/modules/product-media/domain/errors';

// BE-PRODUCT-MEDIA-01 domain unit cases PMD-TC-001 .. PMD-TC-005.

describe('PMD-TC-001 hero rule for uploads', () => {
  it('makes the first image hero and later images gallery when no role is supplied', () => {
    assert.equal(resolveUploadRole(undefined, false), 'hero');
    assert.equal(resolveUploadRole(undefined, true), 'gallery');
  });

  it('honors an explicit role without changing it', () => {
    assert.equal(resolveUploadRole('demo', false), 'demo');
    assert.equal(resolveUploadRole('extra_upload', true), 'extra_upload');
    assert.equal(resolveUploadRole('gallery', false), 'gallery');
  });
});

describe('PMD-TC-002 hero demotion', () => {
  it('demotes the previous hero when another media becomes hero', () => {
    assert.deepEqual(planRoleChange({ mediaId: 'new', nextRole: 'hero', currentHeroMediaId: 'old' }),
      { demoteMediaId: 'old' });
  });

  it('demotes nothing when there is no previous hero or the same media is already hero', () => {
    assert.deepEqual(planRoleChange({ mediaId: 'new', nextRole: 'hero', currentHeroMediaId: undefined }),
      { demoteMediaId: undefined });
    assert.deepEqual(planRoleChange({ mediaId: 'same', nextRole: 'hero', currentHeroMediaId: 'same' }),
      { demoteMediaId: undefined });
  });

  it('never promotes or demotes for non-hero roles', () => {
    assert.deepEqual(planRoleChange({ mediaId: 'x', nextRole: 'gallery', currentHeroMediaId: 'hero-1' }),
      { demoteMediaId: undefined });
  });
});

describe('PMD-TC-003 limits', () => {
  it('allows the ninth image and rejects the tenth', () => {
    assert.equal(MAX_PRODUCT_IMAGES, 10);
    assert.doesNotThrow(() => assertUploadCapacity(MAX_PRODUCT_IMAGES - 2));
    assert.throws(() => assertUploadCapacity(MAX_PRODUCT_IMAGES), (error: unknown) =>
      error instanceof ProductMediaError && error.code === 'MEDIA_LIMIT_REACHED');
  });

  it('accepts exactly 10 MiB and rejects anything larger', () => {
    assert.equal(MAX_MEDIA_BYTES, 10 * 1024 * 1024);
    assert.doesNotThrow(() => assertMediaSize(MAX_MEDIA_BYTES));
    assert.throws(() => assertMediaSize(MAX_MEDIA_BYTES + 1), (error: unknown) =>
      error instanceof ProductMediaError && error.code === 'MEDIA_TOO_LARGE');
  });
});

describe('PMD-TC-004 idempotency decision', () => {
  const digest = sha256Hex(Buffer.from('original bytes'));

  it('creates when the key is unused', () => {
    assert.deepEqual(decideIdempotentUpload(undefined, digest), { kind: 'create' });
  });

  it('replays the original resource for the same key and identical bytes', () => {
    assert.deepEqual(decideIdempotentUpload({ mediaId: 'media-1', sha256: digest }, digest),
      { kind: 'replay', mediaId: 'media-1' });
  });

  it('conflicts for the same key with different bytes', () => {
    const other = sha256Hex(Buffer.from('other bytes'));
    assert.deepEqual(decideIdempotentUpload({ mediaId: 'media-1', sha256: digest }, other), { kind: 'conflict' });
  });

  it('computes sha256 over the exact original bytes', () => {
    assert.equal(sha256Hex(Buffer.from('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('PMD-TC-005 money and format sniffing', () => {
  it('accepts integer amounts with an uppercase ISO code within the bound', () => {
    assert.equal(isMoneyValid({ amount: 349000, currency: 'VND' }), true);
    assert.equal(isMoneyValid({ amount: 0, currency: 'USD' }), true);
    assert.equal(isMoneyValid({ amount: MAX_MONEY_AMOUNT, currency: 'EUR' }), true);
  });

  it('rejects negative, fractional, oversized, unsafe or malformed money', () => {
    assert.equal(isMoneyValid({ amount: -1, currency: 'VND' }), false);
    assert.equal(isMoneyValid({ amount: 1.5, currency: 'VND' }), false);
    assert.equal(isMoneyValid({ amount: MAX_MONEY_AMOUNT + 1, currency: 'VND' }), false);
    assert.equal(isMoneyValid({ amount: Number.MAX_SAFE_INTEGER + 2, currency: 'VND' }), false);
    assert.equal(isMoneyValid({ amount: 1, currency: 'vnd' }), false);
    assert.equal(isMoneyValid({ amount: 1, currency: 'VNDX' }), false);
  });

  it('sniffs PNG, JPEG and WebP by magic bytes only', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
    const webp = Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ', 'latin1');
    assert.equal(sniffMediaType(png), 'image/png');
    assert.equal(sniffMediaType(jpeg), 'image/jpeg');
    assert.equal(sniffMediaType(webp), 'image/webp');
  });

  it('rejects GIF, text, empty and truncated signatures', () => {
    assert.equal(sniffMediaType(Buffer.from('GIF89a' + '\u0000'.repeat(10), 'latin1')), undefined);
    assert.equal(sniffMediaType(Buffer.from('plain text file, not an image')), undefined);
    assert.equal(sniffMediaType(Buffer.alloc(0)), undefined);
    assert.equal(sniffMediaType(Buffer.from([0x89, 0x50, 0x4e])), undefined);
    assert.equal(sniffMediaType(Buffer.from('RIFF\u0000\u0000\u0000\u0000AVI ', 'latin1')), undefined);
  });

  it('keeps only a bare sanitized filename of at most 255 characters', () => {
    assert.equal(sanitizeOriginalFilename('C:\\photos\\front.png'), 'front.png');
    assert.equal(sanitizeOriginalFilename('../../etc/hero.jpg'), 'hero.jpg');
    assert.equal(sanitizeOriginalFilename('bad\u0000name.webp '), 'badname.webp');
    assert.equal(sanitizeOriginalFilename(' '), null);
    assert.equal(sanitizeOriginalFilename(undefined), null);
    assert.equal(sanitizeOriginalFilename('a'.repeat(300))?.length, 255);
  });
});
