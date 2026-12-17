import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UploadPage } from '@/features/product/pages/UploadPage';
import {
  formatVndAmount,
  formatVndPriceInput,
  parseVndAmount,
} from '@/features/product/model/vnd-price';
import { jobState, jsonResponse, productState } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

function createWrapper(initialPath: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  resetBaseline();
});

describe('Smart VND price input (auto .000 vnđ)', () => {
  it('auto-appends .000 vnđ immediately as user types thousands digits', () => {
    expect(formatVndPriceInput('3', '')).toBe('3.000 vnđ');
    expect(formatVndPriceInput('34.000 vnđ', '3.000 vnđ')).toBe('34.000 vnđ');
    expect(formatVndPriceInput('349.000 vnđ', '34.000 vnđ')).toBe('349.000 vnđ');
    expect(formatVndPriceInput('3490.000 vnđ', '349.000 vnđ')).toBe('3.490.000 vnđ');
    // Direct change / programmatic input of "349"
    expect(formatVndPriceInput('349', '')).toBe('349.000 vnđ');
    expect(formatVndPriceInput('1250', '')).toBe('1.250.000 vnđ');
  });

  it('handles backspace naturally inside prefix or at end of suffix without trapping', () => {
    expect(formatVndPriceInput('34.000 vnđ', '349.000 vnđ')).toBe('34.000 vnđ');
    expect(formatVndPriceInput('3.000 vnđ', '34.000 vnđ')).toBe('3.000 vnđ');
    expect(formatVndPriceInput('.000 vnđ', '3.000 vnđ')).toBe('');
    // If cursor somehow ended at the tail and user pressed backspace on "đ"
    expect(formatVndPriceInput('349.000 vn', '349.000 vnđ')).toBe('34.000 vnđ');
    // If cursor was at the tail and user typed a digit after "vnđ"
    expect(formatVndPriceInput('349.000 vnđ5', '349.000 vnđ')).toBe('3.495.000 vnđ');
  });

  it('parses pasted full VND values without double-multiplying by 1000', () => {
    expect(formatVndPriceInput('349.000 vnđ', '')).toBe('349.000 vnđ');
    expect(formatVndPriceInput('349.000đ', '')).toBe('349.000 vnđ');
    expect(formatVndPriceInput('349.000', '')).toBe('349.000 vnđ');
    expect(formatVndPriceInput('259000', '')).toBe('259.000 vnđ');
    expect(formatVndPriceInput('349.500 vnđ', '')).toBe('349.500 vnđ');
    expect(formatVndPriceInput('0', '')).toBe('');
    expect(formatVndPriceInput('abc', '')).toBe('');
  });

  it('parses and formats Money integer amounts cleanly', () => {
    expect(parseVndAmount('349.000 vnđ')).toBe(349000);
    expect(parseVndAmount('1.250.000đ')).toBe(1250000);
    expect(parseVndAmount('—')).toBeUndefined();
    expect(parseVndAmount('')).toBeUndefined();
    expect(formatVndAmount(349000)).toBe('349.000 vnđ');
    expect(formatVndAmount(undefined)).toBe('');
  });
});

describe('UploadPage smart VND price & persistence', () => {
  it('formats typing 349 into 349.000 vnđ in Giá sản phẩm', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/product" element={<UploadPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/demo/product') },
    );

    const priceInput = screen.getByLabelText('Giá sản phẩm') as HTMLInputElement;
    expect(priceInput).toHaveAttribute('inputmode', 'numeric');

    fireEvent.change(priceInput, { target: { value: '' } });
    expect(priceInput).toHaveValue('');

    fireEvent.change(priceInput, { target: { value: '349' } });
    expect(priceInput).toHaveValue('349.000 vnđ');

    fireEvent.change(priceInput, { target: { value: '3490.000 vnđ' } });
    expect(priceInput).toHaveValue('3.490.000 vnđ');
  });

  it('persists VND price via PUT /product-commercial when creating a real product with price', async () => {
    vi.useFakeTimers();
    let approved = false;
    const { requests } = mockPublicTransport((r) => {
      if (r.path === '/api/v1/projects' && r.method === 'POST') {
        return jsonResponse({ id: 'created-1', name: 'Serum', createdAt: '2026-10-01T00:00:00.000Z' }, 201);
      }
      if (r.path.endsWith('/product') && r.method === 'PUT') return jsonResponse(productState('created-1').product);
      if (r.path.endsWith('/product-commercial') && r.method === 'PUT') {
        return jsonResponse({
          projectId: 'created-1',
          productId: 'product-created-1',
          price: (r.body as { price?: { amount: number; currency: string } }).price,
          updatedAt: '2026-10-01T00:00:00.000Z',
        });
      }
      if (r.path.endsWith('/product-profile-jobs')) {
        return jsonResponse({ jobId: 'job-created-1', statusUrl: '/api/v1/jobs/job-created-1', simulated: true }, 202);
      }
      if (r.path === '/api/v1/jobs/job-created-1') return jsonResponse(jobState('SUCCEEDED', 'created-1'));
      if (r.path.endsWith('/product-profile')) {
        return jsonResponse({ ...productState('created-1', approved), job: jobState('SUCCEEDED', 'created-1') });
      }
      if (r.path.endsWith('/confirm')) {
        approved = true;
        return jsonResponse(productState('created-1').profile);
      }
    });

    mountApp('/app/projects/new/product');
    fireEvent.change(screen.getByTestId('product-name'), { target: { value: 'Serum C' } });
    fireEvent.change(screen.getByTestId('product-brand'), { target: { value: 'Lumina' } });
    fireEvent.change(screen.getByLabelText('Giá sản phẩm'), { target: { value: '349' } });
    fireEvent.change(screen.getByTestId('product-description'), { target: { value: 'Dưỡng sáng da' } });
    fireEvent.click(screen.getByTestId('product-submit'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(400);
    });

    const commercialPut = requests.find((r) => r.method === 'PUT' && r.path.endsWith('/product-commercial'));
    expect(commercialPut).toBeDefined();
    expect(commercialPut?.body).toEqual({ price: { amount: 349000, currency: 'VND' } });
  });
});

describe('AnalyzePage editable Giá bán via product-commercial API', () => {
  it('saves price and description together without mistaking the price timestamp for a conflicting edit', async () => {
    const state = productState('project-1', false);
    const { requests } = mockPublicTransport(r => {
      if (r.path.endsWith('/product-profile')) return jsonResponse(state);
      if (r.path.endsWith('/product-commercial')) {
        const writing = r.method === 'PUT';
        if (writing) state.product.updatedAt = '2026-10-01T00:01:00.000Z';
        return jsonResponse({
          projectId: 'project-1', productId: state.product.id,
          price: { amount: writing ? 349000 : 259000, currency: 'VND' }, updatedAt: state.product.updatedAt,
        });
      }
      if (r.method === 'PATCH') return jsonResponse({ ...state.product, description: 'New description' });
      if (r.path.endsWith('/product-profile-jobs')) {
        return jsonResponse({ jobId: 'job-1', statusUrl: '/api/v1/jobs/job-1', simulated: true }, 202);
      }
    });
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByText('259.000 vnđ');
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Giá bán'), { target: { value: '349' } });
    fireEvent.change(dialog.getByDisplayValue(state.product.description), { target: { value: 'New description' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(requests.some(r => r.path.endsWith('/product-profile-jobs'))).toBe(true));
    const writes = requests.filter(r => r.method !== 'GET');
    expect(writes.map(r => r.method)).toEqual(['PUT', 'PATCH', 'POST']);
    expect(writes[0].body).toEqual({ price: { amount: 349000, currency: 'VND' } });
    expect(writes[1].body).toMatchObject({ description: 'New description' });
  });

  it('enables Giá bán in edit modal on real server profile, loads existing price, and saves via PUT /product-commercial', async () => {
    let savedPrice: { amount: number; currency: string } | undefined = { amount: 259000, currency: 'VND' };
    const { requests } = mockPublicTransport((r) => {
      if (r.path.endsWith('/product-profile')) return jsonResponse(productState('project-1', false));
      if (r.path.endsWith('/product-media')) return jsonResponse({ items: [] });
      if (r.path.endsWith('/product-commercial') && r.method === 'GET') {
        return jsonResponse({
          projectId: 'project-1',
          productId: 'product-project-1',
          ...(savedPrice ? { price: savedPrice } : {}),
          updatedAt: '2026-10-01T00:00:00.000Z',
        });
      }
      if (r.path.endsWith('/product-commercial') && r.method === 'PUT') {
        savedPrice = (r.body as { price?: { amount: number; currency: string } }).price;
        return jsonResponse({
          projectId: 'project-1',
          productId: 'product-project-1',
          ...(savedPrice ? { price: savedPrice } : {}),
          updatedAt: '2026-10-01T00:01:00.000Z',
        });
      }
    });

    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('product-profile-heading');
    await waitFor(() => expect(screen.getByText('259.000 vnđ')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    const dialog = screen.getByRole('dialog');
    const priceInput = within(dialog).getByLabelText('Giá bán') as HTMLInputElement;
    expect(priceInput).toBeEnabled();
    expect(priceInput).toHaveValue('259.000 vnđ');

    fireEvent.change(priceInput, { target: { value: '349' } });
    expect(priceInput).toHaveValue('349.000 vnđ');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText('349.000 vnđ')).toBeInTheDocument());

    const putCall = requests.find((r) => r.method === 'PUT' && r.path.endsWith('/product-commercial'));
    expect(putCall?.body).toEqual({ price: { amount: 349000, currency: 'VND' } });
    // Price-only edit must NOT needlessly trigger PATCH /products or AI profile regeneration.
    expect(requests.filter((r) => r.method === 'PATCH')).toHaveLength(0);
    expect(requests.filter((r) => r.path.endsWith('/product-profile-jobs'))).toHaveLength(0);
  });

  it('opens empty Giá bán (not "—") when server product has no saved price yet and allows setting 349 -> 349.000 vnđ', async () => {
    let savedPrice: { amount: number; currency: string } | undefined;
    mockPublicTransport((r) => {
      if (r.path.endsWith('/product-profile')) return jsonResponse(productState('project-1', false));
      if (r.path.endsWith('/product-media')) return jsonResponse({ items: [] });
      if (r.path.endsWith('/product-commercial') && r.method === 'GET') {
        return jsonResponse({
          projectId: 'project-1',
          productId: 'product-project-1',
          ...(savedPrice ? { price: savedPrice } : {}),
          updatedAt: '2026-10-01T00:00:00.000Z',
        });
      }
      if (r.path.endsWith('/product-commercial') && r.method === 'PUT') {
        savedPrice = (r.body as { price?: { amount: number; currency: string } }).price;
        return jsonResponse({
          projectId: 'project-1',
          productId: 'product-project-1',
          ...(savedPrice ? { price: savedPrice } : {}),
          updatedAt: '2026-10-01T00:01:00.000Z',
        });
      }
    });

    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('product-profile-heading');

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    const dialog = screen.getByRole('dialog');
    const priceInput = within(dialog).getByLabelText('Giá bán') as HTMLInputElement;
    expect(priceInput).toBeEnabled();
    expect(priceInput).toHaveValue('');

    fireEvent.change(priceInput, { target: { value: '349' } });
    expect(priceInput).toHaveValue('349.000 vnđ');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(screen.getByText('349.000 vnđ')).toBeInTheDocument());
  });
});
