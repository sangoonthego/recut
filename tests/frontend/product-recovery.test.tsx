import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { jobState, jsonResponse, productState, timestamp } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';

afterEach(resetBaseline);
const notFound = () => jsonResponse({ code: 'NOT_FOUND', message: 'Private identity', details: {}, requestId: 'mock', retryable: false }, 404);
function editName(value: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa tên sản phẩm' }));
  const input = within(screen.getByRole('dialog')).getAllByRole('textbox')[0];
  fireEvent.change(input, { target: { value } });
  return input;
}

it.each(['FAILED_RETRYABLE', 'FAILED_FINAL', 'SUCCEEDED'] as const)('accepted new Job reference suppresses old %s actions until revalidation matches', async state => {
  const previous = productState();
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({
    ...previous, product: { ...previous.product, updatedAt: '2026-10-14T00:00:00.000Z' }, job: jobState(state),
  }) : undefined);
  mountApp('/app/projects/project-1/product?profileJob=new-accepted-job');
  const check = await screen.findByRole('button', { name: 'Kiểm tra phiên bản mới' });
  expect(screen.queryByRole('button', { name: 'Thử lại cùng công việc' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Phân tích lại sản phẩm đã lưu' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Phân tích sản phẩm đã lưu' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('profile-job-state')).not.toBeInTheDocument();
  fireEvent.click(check);
  await waitFor(() => expect(requests.filter(r => r.path.endsWith('/product-profile')).length).toBeGreaterThan(1));
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it.each(['QUEUED', 'RUNNING', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'] as const)('refresh existing %s Profile restores Job without new project', async state => {
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ product: productState().product, job: jobState(state) }) : undefined);
  mountApp('/app/projects/project-1/product');
  await waitFor(() => expect(screen.getByTestId('profile-job-state')).toHaveTextContent(state));
  expect(screen.queryByTestId('product-manual-mode')).not.toBeInTheDocument();
  expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it.each([true, false])('refresh existing approved=%s Profile restores persisted review', async approved => {
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse(productState('project-1', approved)) : undefined);
  mountApp('/app/projects/project-1/product');
  await screen.findByTestId('product-profile-heading');
  expect(screen.getByTestId('profile-status')).toHaveAttribute('data-status', approved ? 'approved' : 'draft');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('owned initial project without Product saves to its ID, never POSTs another project', async () => {
  let hasProduct = false;
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/projects/project-1') return jsonResponse({ id: 'project-1', name: 'Initial', createdAt: timestamp });
    if (r.path.endsWith('/product-profile')) return hasProduct ? jsonResponse({ product: productState().product, job: jobState('QUEUED') }) : notFound();
    if (r.method === 'PUT') { hasProduct = true; return jsonResponse(productState().product); }
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-project-1', statusUrl: '/api/v1/jobs/job-project-1', simulated: true }, 202);
  });
  mountApp('/app/projects/project-1/product');
  fireEvent.click(await screen.findByTestId('product-manual-mode'));
  for (const [id, value] of [['product-name', 'Owned serum'], ['product-brand', 'Owned brand'], ['product-description', 'User facts']]) fireEvent.change(screen.getByTestId(id), { target: { value } });
  fireEvent.click(screen.getByTestId('product-submit'));
  await screen.findByTestId('profile-recovery-state');
  expect(requests.filter(r => r.path === '/api/v1/projects' && r.method === 'POST')).toHaveLength(0);
  expect(requests.filter(r => r.method === 'PUT')).toHaveLength(1);
  expect(requests.find(r => r.method === 'PUT')?.path).toBe('/api/v1/projects/project-1/product');
});

it('a wrong owned-project response cannot authorize the no-Product input form', async () => {
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? notFound()
    : r.path === '/api/v1/projects/project-1' ? jsonResponse({ id: 'other', name: 'Other', createdAt: timestamp }) : undefined);
  mountApp('/app/projects/project-1/product');
  await screen.findByRole('alert');
  expect(screen.queryByTestId('product-manual-mode')).not.toBeInTheDocument();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('a saved Product without any current Profile Job offers real analysis rather than eternal loading', async () => {
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ product: productState().product }) : undefined);
  mountApp('/app/projects/project-1/product');
  await screen.findByRole('button', { name: 'Phân tích sản phẩm đã lưu' });
  expect(screen.getByTestId('profile-recovery-state').querySelector('.animate-spin')).toBeNull();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('a final failed Profile can start one new Job on the saved Product without creating another Project', async () => {
  let job = jobState('FAILED_FINAL');
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/product-profile')) return jsonResponse({ product: productState().product, job });
    if (r.method === 'POST' && r.path.endsWith('/product-profile-jobs')) {
      job = { ...jobState('QUEUED'), id: 'replacement-job' };
      return jsonResponse({ jobId: job.id, statusUrl: `/api/v1/jobs/${job.id}`, simulated: true }, 202);
    }
  });
  mountApp('/app/projects/project-1/product');
  await screen.findByTestId('profile-job-state');
  fireEvent.click(screen.getByRole('button', { name: 'Phân tích lại sản phẩm đã lưu' }));
  await waitFor(() => expect(window.location.search).toContain('profileJob=replacement-job'));
  expect(requests.filter(r => r.method === 'POST' && r.path.endsWith('/product-profile-jobs'))).toHaveLength(1);
  expect(requests.filter(r => r.method === 'POST' && r.path === '/api/v1/projects')).toHaveLength(0);
  expect(requests.filter(r => r.method === 'PUT' || r.method === 'PATCH')).toHaveLength(0);
});

it('dirty draft survives newer Profile version until explicit discard/rehydration', async () => {
  let value = productState();
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse(value) : undefined);
  const { client } = mountApp('/app/projects/project-1/product');
  await screen.findByTestId('product-profile-heading');
  const input = editName('Unsaved name');
  value = { ...value, product: { ...value.product, name: 'Latest name' }, profile: { ...value.profile!, version: 2, facts: { ...value.profile!.facts, name: 'Latest name' } } };
  await act(async () => { await client.invalidateQueries({ queryKey: ['product-profile-state', 'project-1'] }); });
  expect(input).toHaveValue('Unsaved name');
  expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Tải bản mới (bỏ nháp)' }));
  expect(input).toHaveValue('Latest name');
  expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeEnabled();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('new version arriving during pre-save revalidation cannot PATCH an obsolete draft', async () => {
  let newer = false;
  const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ ...productState(),
    profile: { ...productState().profile!, version: newer ? 2 : 1 } }) : undefined);
  mountApp('/app/projects/project-1/product'); await screen.findByTestId('product-profile-heading');
  editName('Draft'); newer = true;
  fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByRole('button', { name: 'Tải bản mới (bỏ nháp)' });
  expect(requests.filter(r => r.method !== 'GET')).toHaveLength(0);
});

it('late PATCH from project A cannot regenerate, navigate or overwrite project B', async () => {
  let finish: ((value: Response) => void) | undefined;
  const { requests } = mockPublicTransport(r => r.method === 'PATCH' ? new Promise<Response>(resolve => { finish = resolve; }) : undefined);
  mountApp('/app/projects/project-1/product'); await screen.findByTestId('product-profile-heading');
  editName('A draft'); fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(finish).toBeDefined());
  await visit('/app/projects/project-2/product'); await screen.findByTestId('product-profile-heading');
  await act(async () => { finish!(jsonResponse(productState().product)); });
  expect(window.location.pathname).toBe('/app/projects/project-2/product');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(requests.filter(r => r.path.endsWith('/product-profile-jobs'))).toHaveLength(0);
  const input = editName('B draft'); expect(input).toHaveValue('B draft');
});

it('accepted new intent retains only a URL reference; refresh restores backend Job without duplicate creation', async () => {
  vi.useFakeTimers();
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/projects') return jsonResponse({ id: 'created-1', name: 'New', createdAt: timestamp }, 201);
    if (r.method === 'PUT') return jsonResponse(productState('created-1').product);
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-created-1', statusUrl: '/api/v1/jobs/job-created-1', simulated: true }, 202);
    if (r.path.endsWith('/product-profile')) return jsonResponse({ product: productState('created-1').product, job: jobState('RUNNING', 'created-1') });
  });
  const mounted = mountApp('/app/projects/new/product'); fireEvent.click(screen.getByTestId('product-manual-mode'));
  for (const [id, value] of [['product-name', 'Serum'], ['product-brand', 'Brand'], ['product-description', 'User facts']]) fireEvent.change(screen.getByTestId(id), { target: { value } });
  fireEvent.click(screen.getByTestId('product-submit'));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(window.location.search).toBe('?pending=created-1');
  const url = window.location.pathname + window.location.search;
  mounted.unmount(); vi.useRealTimers(); mountApp(url);
  await screen.findByTestId('profile-recovery-state');
  expect(window.location.pathname).toBe('/app/projects/created-1/product');
  expect(requests.filter(r => r.path === '/api/v1/projects' && r.method === 'POST')).toHaveLength(1);
  expect(requests.filter(r => r.path.endsWith('/product-profile-jobs'))).toHaveLength(1);
  expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
});

it.each(['product', 'job'] as const)('partial creation failing at %s keeps created ID across refresh', async failure => {
  vi.useFakeTimers(); let saved = false;
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/projects') return jsonResponse({ id: 'created-1', name: 'New', createdAt: timestamp }, 201);
    if (r.path === '/api/v1/projects/created-1') return jsonResponse({ id: 'created-1', name: 'Owned', createdAt: timestamp });
    if (r.path.endsWith('/product-profile')) return saved ? jsonResponse({ product: productState('created-1').product }) : notFound();
    if (r.method === 'PUT') { if (failure === 'job') { saved = true; return jsonResponse(productState('created-1').product); }
      return jsonResponse({ code: 'INTERNAL_ERROR', message: 'private', details: {}, requestId: 'mock', retryable: true }, 500); }
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ code: 'INTERNAL_ERROR', message: 'private', details: {}, requestId: 'mock', retryable: true }, 500);
  });
  const mounted = mountApp('/app/projects/new/product'); fireEvent.click(screen.getByTestId('product-manual-mode'));
  for (const [id, value] of [['product-name', 'Serum'], ['product-brand', 'Brand'], ['product-description', 'User facts']]) fireEvent.change(screen.getByTestId(id), { target: { value } });
  fireEvent.click(screen.getByTestId('product-submit')); await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(window.location.search).toBe('?pending=created-1'); const path = window.location.pathname + window.location.search;
  mounted.unmount(); vi.useRealTimers(); mountApp(path);
  if (saved) await screen.findByRole('button', { name: 'Phân tích sản phẩm đã lưu' });
  else await screen.findByTestId('product-manual-mode');
  expect(window.location.pathname).toBe('/app/projects/created-1/product');
  expect(requests.filter(r => r.path === '/api/v1/projects' && r.method === 'POST')).toHaveLength(1);
});

it('name-only PATCH preserves original Product description, brand and optional type, not AI summary', async () => {
  const initial = { ...productState(), product: { ...productState().product, description: 'Long original user description', productType: 'Serum' } };
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/product-profile')) return jsonResponse(initial);
    if (r.method === 'PATCH') return jsonResponse({ ...initial.product, ...r.body as object });
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'new-job', statusUrl: '/api/v1/jobs/new-job', simulated: true }, 202);
  });
  mountApp('/app/projects/project-1/product'); await screen.findByTestId('product-profile-heading');
  editName('New user name'); fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByTestId('profile-recovery-state');
  expect(requests.find(r => r.method === 'PATCH')?.body).toEqual({ name: 'New user name', brand: initial.product.brand,
    productType: 'Serum', description: 'Long original user description' });
});

it('optional empty type is omitted from PATCH rather than sent as invalid empty string', async () => {
  const { requests } = mockPublicTransport(r => {
    if (r.method === 'PATCH') return jsonResponse(productState().product);
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'new-job', statusUrl: '/api/v1/jobs/new-job', simulated: true }, 202);
  });
  mountApp('/app/projects/project-1/product'); await screen.findByTestId('product-profile-heading');
  editName('Name only'); fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByTestId('profile-recovery-state');
  expect(requests.find(r => r.method === 'PATCH')?.body).not.toHaveProperty('productType');
});

it('saved Product plus failed regeneration blocks old Profile even with equal timestamps, survives refresh and retries only Job', async () => {
  let value = productState(), regenerationAttempts = 0;
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/product-profile')) return jsonResponse(value);
    if (r.method === 'PATCH') { value = { ...value, product: { ...value.product, ...r.body as object } }; return jsonResponse(value.product); }
    if (r.path.endsWith('/product-profile-jobs')) {
      regenerationAttempts++;
      if (regenerationAttempts === 1) return jsonResponse({ code: 'INTERNAL_ERROR', message: 'private', details: {}, requestId: 'mock', retryable: true }, 500);
      value = { ...value, job: { ...jobState('QUEUED'), id: 'new-job' } };
      return jsonResponse({ jobId: 'new-job', statusUrl: '/api/v1/jobs/new-job', simulated: true }, 202);
    }
  });
  const mounted = mountApp('/app/projects/project-1/product'); await screen.findByTestId('product-profile-heading');
  editName('Saved new name'); fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(regenerationAttempts).toBe(1));
  await screen.findByRole('button', { name: 'Phân tích sản phẩm đã lưu' });
  expect(window.location.search).toContain('productChanged=product-project-1');
  expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeDisabled();
  const path = window.location.pathname + window.location.search; mounted.unmount(); mountApp(path);
  fireEvent.click(await screen.findByRole('button', { name: 'Phân tích sản phẩm đã lưu' }));
  await waitFor(() => expect(window.location.search).toContain('profileJob=new-job'));
  expect(requests.filter(r => r.method === 'PATCH')).toHaveLength(1);
  expect(requests.filter(r => r.path.endsWith('/product-profile-jobs'))).toHaveLength(2);
  expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
  expect(requests.filter(r => r.path === '/api/v1/projects' && r.method === 'POST')).toHaveLength(0);
}, 15_000);

it('plain reload with Product newer than provenance rejects old approved Profile and unlocks no step', async () => {
  mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ ...productState(),
    product: { ...productState().product, updatedAt: '2026-10-01T01:00:00.000Z' }, job: jobState('SUCCEEDED') }) : undefined);
  mountApp('/app/projects/project-1/product');
  await screen.findByRole('button', { name: 'Phân tích sản phẩm đã lưu' });
  expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeDisabled();
});
