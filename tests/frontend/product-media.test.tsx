import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPublicClient } from '@/api/client';
import { validateProductImage } from '@/features/product/api/product-media';
import { jobState, jsonResponse, productState } from './baseline-fixtures';
import { mountApp, resetBaseline } from './baseline-harness';

afterEach(resetBaseline);
const media = { id: 'media-1', projectId: 'created-1', productId: 'product-created-1', role: 'hero',
  mediaType: 'image/png', sizeBytes: 4, sha256: 'a'.repeat(64), width: 1, height: 1,
  originalFilename: 'serum.png', createdAt: '2026-10-01T00:00:00.000Z' };
const image = () => new File(['test'], 'serum.png', { type: 'image/png' });
function transport(failUpload = false) {
  const calls: { path: string; method: string; body: RequestInit['body']; headers: Headers; signal?: AbortSignal | null }[] = [];
  let fail = failUpload, approved = false;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://localhost').pathname;
    const method = init?.method ?? 'GET';
    calls.push({ path, method, body: init?.body, headers: new Headers(init?.headers), signal: init?.signal });
    if (path === '/api/v1/projects' && method === 'POST' || path === '/api/v1/projects/created-1') return jsonResponse({ id: 'created-1', name: 'Serum' }, 201);
    if (path.endsWith('/product') && method === 'PUT') return jsonResponse(productState('created-1').product);
    if (path.endsWith('/product-media')) return method === 'POST'
      ? fail ? jsonResponse({ code: 'STORAGE_UNAVAILABLE', message: 'private', details: {}, requestId: 'media-test', retryable: true }, 503) : jsonResponse(media, 201)
      : jsonResponse({ items: [media] });
    if (path.endsWith('/content')) return new Response('test', { headers: { 'Content-Type': 'image/png' } });
    if (path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-created-1', statusUrl: '/api/v1/jobs/job-created-1', simulated: true }, 202);
    if (path === '/api/v1/jobs/job-created-1') return jsonResponse(jobState('SUCCEEDED', 'created-1'));
    if (path.endsWith('/product-profile')) return jsonResponse({ ...productState('created-1', approved), job: jobState('SUCCEEDED', 'created-1') });
    if (path.endsWith('/confirm')) { approved = true; return jsonResponse(productState('created-1').profile); }
    if (path.endsWith('/creative-setup') || path.endsWith('/creative-angles')) return jsonResponse({ code: 'NOT_FOUND', message: 'Missing', details: {}, requestId: 'fixture', retryable: false }, 404);
    throw new Error(`Unexpected request ${method} ${path}`);
  }));
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:product-test') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  return { calls, recover: () => { fail = false; } };
}
async function selectAndSubmit(file = image()) {
  const view = mountApp('/app/projects/new/product');
  fireEvent.change(screen.getByTestId('product-name'), { target: { value: 'User Serum' } });
  fireEvent.change(screen.getByTestId('product-brand'), { target: { value: 'User Brand' } });
  fireEvent.change(screen.getByTestId('product-description'), { target: { value: 'Supplied description' } });
  fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.click(screen.getByTestId('product-submit'));
  return view;
}

describe('Product media → existing public API', () => {
  it('PMF-001 sends multipart bytes with bearer and idempotency, leaving the boundary to the browser', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(media, 201)));
    const body = new FormData(); body.append('file', image()); body.append('role', 'hero');
    await createPublicClient(() => 'fixture-bearer')('post', '/api/v1/projects/{projectId}/product-media', {
      params: { projectId: 'created-1' }, body, idempotencyKey: 'media-fixture',
    });
    const init = vi.mocked(fetch).mock.calls[0][1]!;
    expect(init.body).toBe(body);
    expect(new Headers(init.headers).get('content-type')).toBeNull();
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer fixture-bearer');
    expect(new Headers(init.headers).get('idempotency-key')).toBe('media-fixture');
  });
  it('PMF-002 reads protected image bytes using the same authenticated client', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('image', { headers: { 'Content-Type': 'image/png' } })));
    const result = await createPublicClient(() => 'fixture-bearer')('get', '/api/v1/product-media/{mediaId}/content', {
      params: { mediaId: 'media-1' }, responseType: 'blob',
    });
    expect(result.type).toBe('image/png');
    expect(result.size).toBe(5);
    expect(new Headers(vi.mocked(fetch).mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer fixture-bearer');
  });
  it('PMF-004 persists Product, then image, then dispatches Profile; preview alone is never saved', async () => {
    const { calls } = transport();
    await selectAndSubmit();
    await waitFor(() => expect(calls.some(call => call.path.endsWith('/product-profile-jobs'))).toBe(true));
    const upload = calls.find(call => call.method === 'POST' && call.path.endsWith('/product-media'))!;
    expect(upload.body).toBeInstanceOf(FormData);
    expect((upload.body as FormData).get('file')).toMatchObject({ name: 'serum.png', type: 'image/png', size: 4 });
    expect((upload.body as FormData).get('role')).toBe('hero');
    const writes = calls.filter(call => call.method !== 'GET').map(call => call.path);
    expect(writes.slice(0, 4)).toEqual(['/api/v1/projects', '/api/v1/projects/created-1/product',
      '/api/v1/projects/created-1/product-media', '/api/v1/products/product-created-1/product-profile-jobs']);
  });
  it('PMF-005 failed storage blocks Job and retry preserves the upload key', async () => {
    const { calls, recover } = transport(true);
    await selectAndSubmit();
    await waitFor(() => expect(screen.getByTestId('product-submission-status')).toHaveTextContent(/ảnh/));
    await waitFor(() => expect(screen.getByTestId('product-submit')).not.toBeDisabled());
    expect(calls.some(call => call.path.endsWith('/product-profile-jobs'))).toBe(false);
    expect(window.location.pathname).toBe('/app/projects/new/product');
    expect(screen.queryByText('private')).not.toBeInTheDocument();
    recover(); fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại ảnh', exact: true }));
    await waitFor(() => expect(calls.some(call => call.path.endsWith('/product-profile-jobs'))).toBe(true));
    const uploads = calls.filter(call => call.method === 'POST' && call.path.endsWith('/product-media'));
    expect(uploads).toHaveLength(2);
    expect(uploads[0].headers.get('idempotency-key')).toBe(uploads[1].headers.get('idempotency-key'));
  });
  it('PMF-005 selecting a replacement after failure retries the visible file with a new key', async () => {
    const { calls, recover } = transport(true);
    const view = await selectAndSubmit();
    const retry = await screen.findByRole('button', { name: 'Thử tải lại ảnh', exact: true });
    const replacement = new File(['new'], 'replacement.png', { type: 'image/png' });
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [replacement] } });
    recover(); fireEvent.click(retry);
    await waitFor(() => expect(calls.some(call => call.path.endsWith('/product-profile-jobs'))).toBe(true));
    const uploads = calls.filter(call => call.method === 'POST' && call.path.endsWith('/product-media'));
    expect((uploads[1].body as FormData).get('file')).toMatchObject({ name: 'replacement.png', size: 3 });
    expect(uploads[1].headers.get('idempotency-key')).not.toBe(uploads[0].headers.get('idempotency-key'));
  });
  it('PMF-003 rejects a video instead of silently discarding it and generating a profile', async () => {
    const { calls } = transport();
    const view = mountApp('/app/projects/new/product');
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [new File(['video'], 'clip.mp4', { type: 'video/mp4' })] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/PNG.*JPEG.*WebP/);
    expect(calls.some(call => call.method !== 'GET')).toBe(false);
  });
  it('PMF-006 reload restores persisted images through authenticated binary content', async () => {
    const { calls } = transport();
    mountApp('/app/projects/created-1/product?review=legacy');
    await waitFor(() => expect(calls.some(call => call.path === '/api/v1/product-media/media-1/content')).toBe(true));
    expect(await screen.findByAltText('serum.png')).toHaveAttribute('src', 'blob:product-test');
  });
  it('PMF-006 an existing Product uploads from review without creating another Product or Job', async () => {
    const { calls } = transport();
    mountApp('/app/projects/created-1/product?review=legacy');
    const picker = await screen.findByLabelText('Chọn ảnh sản phẩm từ máy tính');
    fireEvent.change(picker, { target: { files: [image()] } });
    await screen.findByText('Ảnh đã được lưu vào dự án.');
    expect(calls.filter(call => call.method === 'POST').map(call => call.path)).toEqual(['/api/v1/projects/created-1/product-media']);
    expect(calls.filter(call => call.method === 'GET' && call.path.endsWith('/product-media')).length).toBeGreaterThanOrEqual(2);
  });
  it('PMF-007 releases selected local previews on replacement and unmount', async () => {
    transport();
    const view = mountApp('/app/projects/new/product');
    const picker = screen.getByLabelText('Chọn ảnh sản phẩm từ máy tính');
    fireEvent.change(picker, { target: { files: [image()] } });
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalledTimes(1));
    fireEvent.change(picker, { target: { files: [image()] } });
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1));
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it.each([0, 10 * 1024 * 1024 + 1])('PMF-003 rejects invalid image size %s', size => {
    expect(validateProductImage({ type: 'image/png', size })).toMatch(/10 MiB/);
  });
  it('PMF-007 ignores a late successful upload after leaving the Product form', async () => {
    const { calls } = transport();
    const original = vi.mocked(fetch).getMockImplementation()!;
    let resolve!: (response: Response) => void;
    let uploadSignal: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/product-media') && init?.method === 'POST') {
        uploadSignal = init.signal;
        return new Promise<Response>(finish => { resolve = finish; });
      }
      return original(input, init);
    }));
    const view = await selectAndSubmit();
    await waitFor(() => expect(resolve).toBeTypeOf('function'));
    view.unmount();
    await act(async () => { resolve(jsonResponse(media, 201)); await new Promise(finish => setTimeout(finish, 20)); });
    expect(uploadSignal?.aborted).toBe(true);
    expect(calls.some(call => call.path.endsWith('/product-profile-jobs') || call.path.endsWith('/confirm'))).toBe(false);
    expect(window.location.pathname).toBe('/app/projects/new/product');
  });
});
