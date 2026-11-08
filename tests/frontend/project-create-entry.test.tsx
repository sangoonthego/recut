import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';
import { jsonResponse } from './baseline-fixtures';

afterEach(resetBaseline);

describe('Project library creation entry', () => {
  it('FE-PC-001: Generation opens the real Product form without creating a project on navigation', async () => {
    const { requests } = mockPublicTransport(request => request.path === '/api/v1/projects'
      ? jsonResponse({ items: [], nextCursor: null }) : undefined);
    mountApp('/app/projects');
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Dự án mới' }),
      { button: 0, ctrlKey: false, pointerType: 'mouse' });
    fireEvent.click(await screen.findByRole('menuitem', { name: /Generation/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/projects/new/product'));
    expect(await screen.findByTestId('product-manual-mode')).toBeInTheDocument();
    expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
  });

  it('FE-PC-002: temporarily hides Optimizer entries and keeps Generation visible without a write', async () => {
    const { requests } = mockPublicTransport(request => request.path === '/api/v1/projects'
      ? jsonResponse({ items: [], nextCursor: null }) : undefined);
    mountApp('/app/projects');
    expect(await screen.findByText('1 ví dụ demo')).toBeInTheDocument();
    expect(screen.queryByText(/Optimizer/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Glow Serum Launch').length).toBeGreaterThan(0);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Dự án mới' }),
      { button: 0, ctrlKey: false, pointerType: 'mouse' });
    expect(await screen.findByRole('menuitem', { name: /Generation/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Optimizer/ })).not.toBeInTheDocument();
    expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
  });
});
