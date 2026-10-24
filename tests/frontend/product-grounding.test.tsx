import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import Ajv from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import foundation from '../../contracts/schemas/foundation.json';
import { productInputFromDraft } from '@/features/product/api/product-input';
import { validateProductDraft, secureSourceUrl } from '@/features/product/model/product-draft';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';

afterEach(resetBaseline);
const draft = { name: 'User Product', brand: 'User', category: '', description: 'User facts', targetAudience: '', benefits: [], ingredients: [], claims: [] };
const ajv = new Ajv(); addFormats(ajv);
const publicInputValid = ajv.compile(foundation.$defs.ProductInput);
it.each(['https://example.org/a[b]', 'https://example.org/#a#b', 'https://example.org/?x[y]', 'https://[::1]/p', 'https://example.org/a%5Bb%5D?x=%23#ok'])('source URI components match frozen format oracle %s', sourceUrl => {
  const expected = publicInputValid(productInputFromDraft(draft, sourceUrl));
  expect(secureSourceUrl(sourceUrl)).toBe(expected);
});
it('public optional arrays remain empty, no guessed product type/audience or demo facts', () => {
  expect(validateProductDraft(draft)).toEqual({});
  expect(productInputFromDraft(draft)).toEqual({ name: draft.name, brand: draft.brand, category: 'Skincare', description: draft.description, benefits: [], ingredients: [], claims: [] });
});
it('explicit cosmetics, unverified claim and user ingredients round trip without invented verification', () => {
  const input = { ...draft, family: 'Cosmetics' as const, category: 'Lip tint', claims: ['Unverified user claim'], ingredients: ['User ingredient'] };
  expect(productInputFromDraft(input, 'https://example.org/p')).toEqual({ name: draft.name, brand: draft.brand, category: 'Cosmetics', productType: 'Lip tint', description: draft.description, benefits: [], ingredients: ['User ingredient'], claims: ['Unverified user claim'], sourceUrl: 'https://example.org/p' });
});
it.each([['name', 200], ['brand', 120], ['description', 10000], ['category', 120], ['targetAudience', 1000]] as const)('string limit %s is enforced before transport', (key, size) => {
  expect(validateProductDraft({ ...draft, [key]: 'a'.repeat(size) })).toEqual({});
  expect(validateProductDraft({ ...draft, [key]: 'a'.repeat(size + 1) })).toHaveProperty(key);
});
it.each([['benefits', 24, 500], ['ingredients', 48, 300], ['claims', 24, 500]] as const)('array/count/string limit %s is enforced', (key, count, size) => {
  expect(validateProductDraft({ ...draft, [key]: Array(count).fill('a'.repeat(size)) })).toEqual({});
  expect(validateProductDraft({ ...draft, [key]: Array(count + 1).fill('a') })).toHaveProperty(key);
  expect(validateProductDraft({ ...draft, [key]: ['a'.repeat(size + 1)] })).toHaveProperty(key);
});
it.each(['http://example.org', 'https://', 'ftp://example.org', 'HTTPS://example.org/p', 'https:example.org/p', 'https:/example.org/p', 'https://example.org/a b', 'https://example.org/%zz', 'https://example.org/' + 'a'.repeat(2048)])('invalid source %s rejected', value => expect(secureSourceUrl(value)).toBe(false));
it.each(['HTTPS://example.org/p', 'https:example.org/p', 'https:/example.org/p'])('actual real input rejects non-literal secure prefix %s before transport', value => {
  const { requests } = mockPublicTransport(); mountApp('/app/projects/new/product');
  fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value } });
  fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
  expect(screen.getByRole('alert')).toHaveTextContent(/https/);
  expect(requests.filter(r => r.method !== 'GET')).toEqual([]);
});
it('real how-it-works copy does not promise crawling or saved media', () => {
  mockPublicTransport(); mountApp('/app/projects/new/product');
  fireEvent.click(screen.getByRole('button', { name: 'Cách hoạt động?' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('chưa có thu thập trang');
  expect(screen.getByRole('dialog')).toHaveTextContent('chưa được lưu qua API');
});
it('demo entry never dispatches Product APIs and deliberately transitions to local review', async () => {
  const { requests } = mockPublicTransport(); mountApp('/app/projects/demo/product');
  fireEvent.click(screen.getByTestId('product-manual-mode')); fireEvent.click(screen.getByTestId('product-prefill'));
  fireEvent.click(screen.getByTestId('product-submit'));
  await act(async () => {});
  expect(window.location.pathname + window.location.search).toBe('/app/projects/demo/product?review=legacy');
  expect(requests).toEqual([]);
});
it('new real Product A → Product B starts with empty user draft, not demo data', async () => {
  const { requests } = mockPublicTransport(); mountApp('/app/projects/new/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  fireEvent.change(screen.getByTestId('product-name'), { target: { value: 'A' } });
  await visit('/app/projects'); await visit('/app/projects/new/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  expect(screen.getByTestId('product-name')).toHaveValue('');
  expect(screen.queryByTestId('product-prefill')).not.toBeInTheDocument();
  expect(requests.filter(r => r.method !== 'GET')).toEqual([]);
});
it('direct demo prefill → real Link discards draft and modal state without backend writes', async () => {
  const { requests } = mockPublicTransport(); mountApp('/app/projects/demo/product');
  fireEvent.click(screen.getByTestId('product-manual-mode')); fireEvent.click(screen.getByTestId('product-prefill'));
  expect(screen.getByTestId('product-name')).toHaveValue('Nuvia Ceramide Barrier Cream');
  fireEvent.click(screen.getByTestId('product-real-mode'));
  await act(async () => {});
  expect(window.location.pathname).toBe('/app/projects/new/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  expect(screen.getByTestId('product-name')).toHaveValue('');
  expect(screen.getByTestId('product-brand')).toHaveValue('');
  expect(screen.getByTestId('product-description')).toHaveValue('');
  expect(screen.queryByText('Ceramide NP')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(requests.filter(r => r.method !== 'GET')).toEqual([]);
});
