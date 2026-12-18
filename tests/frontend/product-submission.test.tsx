import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { jobState, jsonResponse, productState } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

afterEach(resetBaseline);
afterEach(() => vi.unstubAllEnvs());
const advance = async (milliseconds = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); }); };
function submissionTransport(options: { state?: ReturnType<typeof jobState>['state']; failConfirm?: boolean; failProduct?: boolean } = {}) {
  let confirmed = false;
  return mockPublicTransport(r => {
    if (r.path === '/api/v1/projects' && r.method === 'POST') return jsonResponse({ id: 'created-1', name: 'New', createdAt: '2026-10-01T00:00:00.000Z' }, 201);
    if (r.path.endsWith('/product') && r.method === 'PUT') return options.failProduct
      ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'private detail', details: {}, requestId: 'baseline-request', retryable: true }, 500)
      : jsonResponse(productState('created-1').product);
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-created-1', statusUrl: '/api/v1/jobs/job-created-1', simulated: true }, 202);
    if (r.path === '/api/v1/jobs/job-created-1') return jsonResponse(jobState(options.state ?? 'SUCCEEDED', 'created-1'));
    if (r.path.endsWith('/product-profile')) return jsonResponse(options.state
      ? { product: productState('created-1').product, job: jobState(options.state, 'created-1') }
      : { ...productState('created-1', confirmed), job: jobState('SUCCEEDED', 'created-1') });
    if (r.path.endsWith('/confirm')) {
      confirmed = !options.failConfirm;
      return options.failConfirm
        ? jsonResponse({ code: 'PROFILE_NOT_READY', message: 'Not ready', details: {}, requestId: 'baseline-request', retryable: false }, 409)
        : jsonResponse(productState('created-1').profile);
    }
  });
}
function fillUserFacts() {
  fireEvent.change(screen.getByTestId('product-name'), { target: { value: 'User Serum' } });
  fireEvent.change(screen.getByTestId('product-brand'), { target: { value: 'User Brand' } });
  fireEvent.change(screen.getByTestId('product-description'), { target: { value: 'User supplied description' } });
}
async function manualSubmit() {
  mountApp('/app/projects/new/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  fillUserFacts();
  fireEvent.click(screen.getByTestId('product-submit'));
  await advance();
}
async function linkSubmit(sourceUrl: string) {
  vi.stubEnv('VITE_PRODUCT_LINK_IMPORT', 'true');
  mountApp('/app/projects/new/product');
  fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value: sourceUrl } });
  fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
  fillUserFacts();
  fireEvent.click(screen.getByTestId('product-submit'));
  await advance();
}
describe('Actual Product handlers → publicClient → mocked transport', () => {
  it('PSR-002 final failure can generate a new Job in the same Project with a new key', async () => {
    vi.useFakeTimers();
    let jobs = 0;
    let approved = false;
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/projects' && r.method === 'POST') return jsonResponse({ id: 'created-1', name: 'New', createdAt: '2026-10-01T00:00:00.000Z' }, 201);
      if (r.path === '/api/v1/projects/created-1' && r.method === 'GET') return jsonResponse({ id: 'created-1', name: 'New', createdAt: '2026-10-01T00:00:00.000Z' });
      if (r.path.endsWith('/product') && r.method === 'PUT') return jsonResponse(productState('created-1').product);
      if (r.path.endsWith('/product-profile-jobs')) {
        jobs++;
        return jsonResponse({ jobId: `job-${jobs}`, statusUrl: `/api/v1/jobs/job-${jobs}`, simulated: true }, 202);
      }
      if (r.path === '/api/v1/jobs/job-1') return jsonResponse({ ...jobState('FAILED_FINAL', 'created-1'), id: 'job-1', error: { code: 'AI_OUTPUT_MALFORMED', message: 'private', details: {}, requestId: 'mock', retryable: false } });
      if (r.path === '/api/v1/jobs/job-2') return jsonResponse({ ...jobState('SUCCEEDED', 'created-1'), id: 'job-2' });
      if (r.path.endsWith('/product-profile')) return jsonResponse({ ...productState('created-1', approved), job: { ...jobState('SUCCEEDED', 'created-1'), id: 'job-2' } });
      if (r.path.endsWith('/confirm')) { approved = true; return jsonResponse(productState('created-1').profile); }
    });
    await manualSubmit(); await advance(500);
    const status = screen.getByTestId('product-submission-status');
    expect(status).toHaveTextContent('Chưa thể phân tích sản phẩm');
    expect(status.closest('form')).toBe(screen.getByTestId('product-submit').closest('form'));
    expect(window.location.pathname).toBe('/app/projects/new/product');
    fireEvent.click(screen.getByRole('button', { name: 'Tạo lại Hồ sơ sản phẩm' }));
    await advance(1500);
    expect(requests.filter(r => r.path === '/api/v1/projects' && r.method === 'POST')).toHaveLength(1);
    const generations = requests.filter(r => r.path.endsWith('/product-profile-jobs'));
    expect(generations).toHaveLength(2);
    expect(generations[0].headers.get('Idempotency-Key')).not.toBe(generations[1].headers.get('Idempotency-Key'));
    expect(requests.some(r => r.path.endsWith('/retry'))).toBe(false);
    expect(approved).toBe(true);
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
  });
  it('P02 VERIFIED_PASS manual exact public payload, deliberate unsupported price/image omission and one confirmation', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport(); await manualSubmit();
    expect(requests.find(r => r.method === 'PUT')?.body).toEqual({ name: 'User Serum', brand: 'User Brand',
      category: 'Skincare', description: 'User supplied description', benefits: [], ingredients: [], claims: [] });
    await advance(200);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
  });
  it('P01/P03 DESIRED_ACCEPTANCE FE-DEFECT-007 real URL submits only explicit user facts', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport(); await linkSubmit('https://example.org/other-serum');
    expect(requests.find(r => r.method === 'PUT')?.body).toEqual({ name: 'User Serum', brand: 'User Brand',
      category: 'Skincare', description: 'User supplied description', sourceUrl: 'https://example.org/other-serum',
      benefits: [], ingredients: [], claims: [] });
  });
  it.each(['', 'ftp://example.org/product'])('P04 VERIFIED_PASS invalid source %s stays inline without creating project', source => {
    vi.stubEnv('VITE_PRODUCT_LINK_IMPORT', 'true');
    const { requests } = submissionTransport(); mountApp('/app/projects/new/product');
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value: source } });
    fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
    expect(screen.getByText(/Vui lòng nhập liên kết|Liên kết sản phẩm không hợp lệ/)).toBeInTheDocument();
    expect(requests.filter(r => r.method !== 'GET')).toEqual([]);
  });
  it('P04 DESIRED_ACCEPTANCE FE-DEFECT-008 HTTP never opens extraction or dispatches', () => {
    vi.stubEnv('VITE_PRODUCT_LINK_IMPORT', 'true');
    const { requests } = submissionTransport(); mountApp('/app/projects/new/product');
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value: 'http://example.org/product' } });
    fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
    expect(screen.getByRole('alert')).toHaveTextContent(/https/);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(requests.filter(r => r.method !== 'GET')).toEqual([]);
  });
  it.each(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'] as const)('P05/P06 ACCEPTANCE FE-DEFECT-010 %s without current profile never confirms or navigates', async state => {
    vi.useFakeTimers(); const success = vi.spyOn(toast, 'success');
    const { requests } = submissionTransport({ state }); await manualSubmit();
    for (let index = 0; index < 11; index++) await advance(200);
    await advance(200);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
    expect(window.location.pathname).toBe('/app/projects/new/product');
    expect(success).not.toHaveBeenCalledWith(expect.stringMatching(/Thiết lập creative/));
    expect(screen.getByTestId('product-submission-status')).toBeInTheDocument();
  });
  it('P07 ACCEPTANCE FE-DEFECT-010 confirm conflict remains actionable without success/navigation', async () => {
    vi.useFakeTimers(); const success = vi.spyOn(toast, 'success');
    const { requests } = submissionTransport({ failConfirm: true }); await manualSubmit(); await advance(200);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
    expect(window.location.pathname).toBe('/app/projects/new/product');
    expect(screen.getByTestId('product-submission-status')).toBeInTheDocument();
    expect(success).not.toHaveBeenCalledWith(expect.stringMatching(/Thiết lập creative/));
  });
  it('P01/P06 ACCEPTANCE FE-DEFECT-010 link polling cannot advance on exhaustion', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport({ state: 'RUNNING' });
    await linkSubmit('https://example.org/other-serum');
    for (let index = 0; index < 12; index++) await advance(200);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
    expect(window.location.pathname).toBe('/app/projects/new/product');
  });
  it('P08/P09 ACCEPTANCE retry retains the original user intent/idempotency key after partial creation', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport({ failProduct: true }); await manualSubmit();
    expect(window.location.pathname).toBe('/app/projects/new/product');
    expect(requests.filter(r => r.path.endsWith('/product-profile-jobs'))).toHaveLength(0);
    expect(screen.queryByText('private detail')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('product-submit')); await advance();
    const creations = requests.filter(r => r.path === '/api/v1/projects');
    expect(creations).toHaveLength(2);
    expect(creations[0].headers.get('Idempotency-Key')).toBe(creations[1].headers.get('Idempotency-Key'));
  });
  it('P10 ACCEPTANCE FE-DEFECT-011 unmount aborts owned polling and cannot confirm or navigate', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport();
    const mounted = mountApp('/app/projects/new/product');
    fireEvent.click(screen.getByTestId('product-manual-mode')); fillUserFacts();
    fireEvent.click(screen.getByTestId('product-submit')); await advance(); mounted.unmount(); await advance(200);
    expect(requests.some(r => r.path.endsWith('/confirm'))).toBe(false);
    expect(window.location.pathname).toBe('/app/projects/new/product');
    expect(requests.filter(r => r.path.startsWith('/api/v1/jobs/'))).toHaveLength(0);
  });
  it('DESIRED_ACCEPTANCE FE-DEFECT-010 duplicate submit creates one intent and one confirmation', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport();
    await manualSubmit(); fireEvent.click(screen.getByTestId('product-submit')); await advance(200);
    expect(requests.filter(r => r.path === '/api/v1/projects')).toHaveLength(1);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
  });
  it('DESIRED_ACCEPTANCE FE-DEFECT-011 late non-abort-aware creation response cannot dispatch Product/Job after unmount', async () => {
    vi.useFakeTimers(); let release!: (response: Response) => void;
    const { requests } = mockPublicTransport(r => r.path === '/api/v1/projects'
      ? new Promise<Response>(resolve => { release = resolve; }) : undefined);
    const mounted = mountApp('/app/projects/new/product');
    fireEvent.click(screen.getByTestId('product-manual-mode')); fillUserFacts();
    fireEvent.click(screen.getByTestId('product-submit')); await advance();
    mounted.unmount();
    const projectRequests = requests.filter(r => r.path !== '/api/v1/me');
    expect(projectRequests[0].signal?.aborted).toBe(true);
    await act(async () => { release(jsonResponse({ id: 'late', name: 'Late', createdAt: '2026-10-01T00:00:00.000Z' }, 201)); });
    await advance(3000);
    expect(requests.filter(r => r.path !== '/api/v1/me')).toHaveLength(1);
    expect(window.location.pathname).toBe('/app/projects/new/product');
  });
  it('WP1-01 selected product image uploads to /product-media with hero role and Idempotency-Key before profile job', async () => {
    vi.useFakeTimers();
    let confirmed = false;
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/projects' && r.method === 'POST') return jsonResponse({ id: 'created-img', name: 'New', createdAt: '2026-10-01T00:00:00.000Z' }, 201);
      if (r.path === '/api/v1/projects/created-img/product' && r.method === 'PUT') return jsonResponse(productState('created-img').product);
      if (r.path === '/api/v1/projects/created-img/product-media' && r.method === 'POST') {
        return jsonResponse({ id: 'media-1', projectId: 'created-img', productId: 'product-created-img', role: 'hero',
          mediaType: 'image/png', sizeBytes: 4, sha256: 'a'.repeat(64), width: 100, height: 100, originalFilename: 'hero.png',
          createdAt: '2026-10-01T00:00:00.000Z' }, 201);
      }
      if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-created-img', statusUrl: '/api/v1/jobs/job-created-img', simulated: true }, 202);
      if (r.path === '/api/v1/jobs/job-created-img') return jsonResponse(jobState('SUCCEEDED', 'created-img'));
      if (r.path.endsWith('/product-profile')) return jsonResponse({ ...productState('created-img', confirmed), job: jobState('SUCCEEDED', 'created-img') });
      if (r.path.endsWith('/confirm')) { confirmed = true; return jsonResponse(productState('created-img').profile); }
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:mock-hero'), revokeObjectURL: vi.fn() }));
    mountApp('/app/projects/new/product');
    fireEvent.click(screen.getByTestId('product-manual-mode'));
    fillUserFacts();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'hero.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('product-submit'));
    await advance(400);
    const uploadIdx = requests.findIndex(r => r.path === '/api/v1/projects/created-img/product-media' && r.method === 'POST');
    const jobIdx = requests.findIndex(r => r.path.endsWith('/product-profile-jobs'));
    expect(uploadIdx).toBeGreaterThan(-1);
    expect(jobIdx).toBeGreaterThan(uploadIdx);
    const uploadReq = requests[uploadIdx];
    expect(uploadReq.headers.get('Idempotency-Key')).toMatch(/^media-/);
    expect(uploadReq.body).toBeInstanceOf(FormData);
    expect((uploadReq.body as FormData).get('role')).toBe('hero');
    expect(window.location.pathname).toBe('/app/projects/created-img/creative-settings');
  });
  it('WP1-02 failed image upload surfaces actionable error and blocks profile job and navigation', async () => {
    vi.useFakeTimers();
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/projects' && r.method === 'POST') return jsonResponse({ id: 'created-fail', name: 'New', createdAt: '2026-10-01T00:00:00.000Z' }, 201);
      if (r.path === '/api/v1/projects/created-fail/product' && r.method === 'PUT') return jsonResponse(productState('created-fail').product);
      if (r.path === '/api/v1/projects/created-fail/product-media' && r.method === 'POST') {
        return jsonResponse({ code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Invalid image', details: {}, requestId: 'req-media-1', retryable: false }, 415);
      }
    });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:mock-bad'), revokeObjectURL: vi.fn() }));
    mountApp('/app/projects/new/product');
    fireEvent.click(screen.getByTestId('product-manual-mode'));
    fillUserFacts();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array([0, 1, 2, 3])], 'broken.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.click(screen.getByTestId('product-submit'));
    await advance(200);
    expect(requests.filter(r => r.path.endsWith('/product-profile-jobs'))).toHaveLength(0);
    expect(window.location.pathname).toBe('/app/projects/new/product');
    expect(screen.getByTestId('product-submission-status')).toHaveTextContent(/Định dạng ảnh không được hỗ trợ/);
  });
  it('WP1-03 AnalyzePage renders persisted hero media count and image on reload', async () => {
    const pngBytes = new Uint8Array([137, 80, 78, 71]);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:persisted-hero'), revokeObjectURL: vi.fn() }));
    mockPublicTransport(r => {
      if (r.path === '/api/v1/projects/project-media-1/product-media' && r.method === 'GET') {
        return jsonResponse({ items: [{ id: 'media-hero-1', projectId: 'project-media-1', productId: 'product-project-media-1',
          role: 'hero', mediaType: 'image/png', sizeBytes: 4, sha256: 'b'.repeat(64), width: 200, height: 200,
          originalFilename: 'product-hero.png', createdAt: '2026-10-01T00:00:00.000Z' }] });
      }
      if (r.path === '/api/v1/product-media/media-hero-1/content' && r.method === 'GET') {
        return new Response(pngBytes, { status: 200, headers: { 'Content-Type': 'image/png' } });
      }
    });
    mountApp('/app/projects/project-media-1/product?review=legacy');
    expect(await screen.findByTestId('product-media-summary')).toHaveTextContent('1 ảnh đã lưu');
    expect(await screen.findByTestId('product-hero-image')).toBeInTheDocument();
  });
});
