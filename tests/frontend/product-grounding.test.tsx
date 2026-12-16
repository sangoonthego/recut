import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Ajv from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import foundation from '../../contracts/schemas/foundation.json';
import { productInputFromDraft } from '@/features/product/api/product-input';
import { validateProductDraft, secureSourceUrl } from '@/features/product/model/product-draft';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';
import { jsonResponse } from './baseline-fixtures';

afterEach(resetBaseline);
afterEach(() => vi.unstubAllEnvs());
it.each(['demo', 'new'])('opens %s in manual entry with link import hidden', project => {
  mockPublicTransport(); mountApp('/app/projects/' + project + '/product');
  expect(screen.getByTestId('product-name')).toBeVisible();
  expect(screen.queryByTitle('Nhập sản phẩm từ liên kết')).not.toBeInTheDocument();
  expect(screen.queryByText('Nhập từ liên kết')).not.toBeInTheDocument();
  expect(screen.queryByText('Dùng liên kết thay thế')).not.toBeInTheDocument();
});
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
  vi.stubEnv('VITE_PRODUCT_LINK_IMPORT', 'true');
  const { requests } = mockPublicTransport(); mountApp('/app/projects/new/product');
  fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value } });
  fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
  expect(screen.getByRole('alert')).toHaveTextContent(/https/);
  expect(requests.filter(r => r.method !== 'GET')).toEqual([]);
});
it('real how-it-works copy does not promise crawling or saved media', () => {
  vi.stubEnv('VITE_PRODUCT_LINK_IMPORT', 'true');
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

it('real project deliberately uses official CeraVe facts and source through Product API', async () => {
  const { requests } = mockPublicTransport(request => {
    if (request.method === 'POST' && request.path === '/api/v1/projects') {
      return jsonResponse({ id: 'project-cerave', name: 'CeraVe Kem dưỡng ẩm toàn thân', createdAt: '2026-10-23T00:00:00.000Z' }, 201);
    }
    if (request.method === 'PUT' && request.path === '/api/v1/projects/project-cerave/product') {
      return jsonResponse({ id: 'product-cerave', projectId: 'project-cerave', ...(request.body as object) });
    }
    if (request.method === 'POST' && request.path === '/api/v1/products/product-cerave/product-profile-jobs') {
      return jsonResponse({ jobId: 'job-cerave' }, 202);
    }
    if (request.method === 'GET' && request.path === '/api/v1/jobs/job-cerave') {
      return jsonResponse({ id: 'job-cerave', projectId: 'project-cerave', state: 'RUNNING' });
    }
    return undefined;
  });
  mountApp('/app/projects/new/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  expect(screen.getByTestId('product-name')).toHaveValue('');
  fireEvent.click(screen.getByTestId('product-verified-prefill'));
  expect(screen.getByTestId('product-name')).toHaveValue('CeraVe Kem dưỡng ẩm toàn thân');
  expect(screen.getByTestId('product-brand')).toHaveValue('CeraVe');
  expect(screen.getByRole('link', { name: 'Trang chính thức CeraVe Việt Nam' }))
    .toHaveAttribute('href', 'https://www.cerave.com.vn/cham-soc-da/duong-am/kem-duong-am');
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
  fireEvent.click(screen.getByTestId('product-submit'));
  await waitFor(() => expect(requests.some(request => request.method === 'PUT'
    && request.path === '/api/v1/projects/project-cerave/product')).toBe(true));
  const submitted = requests.find(request => request.method === 'PUT')?.body;
  expect(submitted).toEqual({
    name: 'CeraVe Kem dưỡng ẩm toàn thân', brand: 'CeraVe', category: 'Skincare', productType: 'Kem dưỡng ẩm',
    targetAudience: 'Người có da khô đến rất khô; dùng cho mặt và cơ thể',
    description: 'Kem dưỡng ẩm cho mặt và cơ thể, phù hợp với da khô đến rất khô. Công thức có ba ceramide thiết yếu và hyaluronic acid giúp cấp ẩm, duy trì hàng rào độ ẩm tự nhiên của da.',
    benefits: ['Cấp ẩm cho da khô đến rất khô', 'Giúp duy trì hàng rào độ ẩm tự nhiên của da'],
    ingredients: ['Ceramide NP', 'Ceramide AP', 'Ceramide EOP', 'Sodium Hyaluronate'],
    claims: ['Không có chất tạo mùi', 'Không gây mụn'],
    sourceUrl: 'https://www.cerave.com.vn/cham-soc-da/duong-am/kem-duong-am',
  });
});

it('resetting the verified example also removes its source reference', () => {
  const { requests } = mockPublicTransport();
  mountApp('/app/projects/new/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  fireEvent.click(screen.getByTestId('product-verified-prefill'));
  fireEvent.click(screen.getByRole('button', { name: 'Đặt lại form sản phẩm' }));
  expect(screen.getByTestId('product-name')).toHaveValue('');
  expect(screen.queryByRole('link', { name: 'Trang chính thức CeraVe Việt Nam' })).not.toBeInTheDocument();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it('demo Step 1 preserves entered product data across review -> Step 2 -> back to Step 1', async () => {
  const { requests } = mockPublicTransport();
  mountApp('/app/projects/demo/product');

  fireEvent.change(screen.getByTestId('product-name'), { target: { value: 'Serum B5 Phục Hồi Da' } });
  fireEvent.change(screen.getByTestId('product-brand'), { target: { value: 'SkinLab VN' } });
  fireEvent.change(screen.getByPlaceholderText('Kem dưỡng ẩm / Serum'), { target: { value: 'Serum' } });
  fireEvent.change(screen.getByLabelText('Giá sản phẩm'), { target: { value: '420' } });
  fireEvent.change(screen.getByPlaceholderText(/Nữ 22-35 tuổi/), { target: { value: 'Da dầu mụn nhạy cảm 20-30 tuổi' } });
  fireEvent.change(screen.getByTestId('product-description'), {
    target: { value: 'Serum B5 5% cấp ẩm sâu, làm dịu da mẩn đỏ nhanh sau treatment.' },
  });
  const benefitInput = screen.getByPlaceholderText('Cấp ẩm sâu, Phục hồi da...');
  fireEvent.change(benefitInput, { target: { value: 'Giảm mẩn đỏ sau 24h' } });
  fireEvent.keyDown(benefitInput, { key: 'Enter' });

  expect(screen.getByLabelText('Giá sản phẩm')).toHaveValue('420.000 vnđ');

  // Step 1 submit -> Review screen displays user's entered product (not hardcoded Nuvia)
  fireEvent.click(screen.getByTestId('product-submit'));
  await screen.findByTestId('product-profile-heading');
  expect(window.location.pathname + window.location.search).toBe('/app/projects/demo/product?review=legacy');
  expect(screen.getByText('Serum B5 Phục Hồi Da')).toBeInTheDocument();
  expect(screen.getByText('SkinLab VN')).toBeInTheDocument();
  expect(screen.getByText('420.000 vnđ')).toBeInTheDocument();
  expect(screen.getByText('Giảm mẩn đỏ sau 24h')).toBeInTheDocument();

  // Review -> Step 2 (Creative Settings)
  fireEvent.click(screen.getByRole('button', { name: /Xác nhận sản phẩm & tiếp tục/ }));
  await screen.findByTestId('setup-heading');
  expect(window.location.pathname).toBe('/app/projects/demo/creative-settings');

  // Step 2 -> Back to Step 1
  fireEvent.click(screen.getByRole('button', { name: /Quay lại Sản phẩm/ }));
  await screen.findByTestId('product-name');
  expect(window.location.pathname).toBe('/app/projects/demo/product');
  expect(screen.getByTestId('product-name')).toHaveValue('Serum B5 Phục Hồi Da');
  expect(screen.getByTestId('product-brand')).toHaveValue('SkinLab VN');
  expect(screen.getByPlaceholderText('Kem dưỡng ẩm / Serum')).toHaveValue('Serum');
  expect(screen.getByLabelText('Giá sản phẩm')).toHaveValue('420.000 vnđ');
  expect(screen.getByPlaceholderText(/Nữ 22-35 tuổi/)).toHaveValue('Da dầu mụn nhạy cảm 20-30 tuổi');
  expect(screen.getByTestId('product-description')).toHaveValue(
    'Serum B5 5% cấp ẩm sâu, làm dịu da mẩn đỏ nhanh sau treatment.',
  );
  expect(screen.getByText('Giảm mẩn đỏ sau 24h')).toBeInTheDocument();
  expect(requests).toEqual([]);
});

it('demo Step 1 preserves entered draft when switching via Stepper to Step 2 and back, and reset clears it', async () => {
  const { requests } = mockPublicTransport();
  mountApp('/app/projects/demo/product');

  fireEvent.change(screen.getByTestId('product-name'), { target: { value: 'Kem chống nắng UV Pro' } });
  fireEvent.change(screen.getByTestId('product-brand'), { target: { value: 'SunCare' } });
  fireEvent.change(screen.getByLabelText('Giá sản phẩm'), { target: { value: '285' } });

  // Jump directly to Step 2 via Stepper
  const stepper = () => within(screen.getByRole('navigation', { name: 'Quy trình tạo creative' }));
  fireEvent.click(stepper().getByRole('button', { name: /Thiết lập creative/ }));
  await screen.findByTestId('setup-heading');
  expect(window.location.pathname).toBe('/app/projects/demo/creative-settings');

  // Jump back to Step 1 via Stepper
  fireEvent.click(stepper().getByRole('button', { name: /Sản phẩm/ }));
  await screen.findByTestId('product-name');
  expect(screen.getByTestId('product-name')).toHaveValue('Kem chống nắng UV Pro');
  expect(screen.getByTestId('product-brand')).toHaveValue('SunCare');
  expect(screen.getByLabelText('Giá sản phẩm')).toHaveValue('285.000 vnđ');

  // Explicit reset clears persisted draft
  fireEvent.click(screen.getByRole('button', { name: 'Đặt lại form sản phẩm' }));
  expect(screen.getByTestId('product-name')).toHaveValue('');

  fireEvent.click(stepper().getByRole('button', { name: /Thiết lập creative/ }));
  await screen.findByTestId('setup-heading');
  fireEvent.click(stepper().getByRole('button', { name: /Sản phẩm/ }));
  await screen.findByTestId('product-name');
  expect(screen.getByTestId('product-name')).toHaveValue('');
  expect(requests).toEqual([]);
});
