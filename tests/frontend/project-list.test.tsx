import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';
import { jsonResponse } from './baseline-fixtures';
import { savedProjectPath, type SavedProject } from '@/features/projects';

afterEach(resetBaseline);

const project = (suffix: number, resumeStep: SavedProject['resumeStep']): SavedProject => ({
  id: `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`,
  name: `CeraVe Real P1 ${suffix}`, createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-02T00:00:00.000Z', resumeStep,
});

it('PL-FE-001: saved project comes from public GET and Continue opens its saved real stage', async () => {
  const saved = project(501, 'creative-angle');
  const { requests } = mockPublicTransport(request => request.path === '/api/v1/projects'
    ? jsonResponse({ items: [saved], nextCursor: null }) : undefined);
  mountApp('/app/projects');
  expect(await screen.findByText(saved.name)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Dự án đã lưu' })).toBeInTheDocument();
  expect(screen.getByText('Giai đoạn: Creative Angle')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Thư viện dự án mẫu' })).toBeInTheDocument();
  expect(requests.some(request => request.path === '/api/v1/projects' && request.method === 'GET')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục' }));
  await waitFor(() => expect(window.location.pathname).toBe(savedProjectPath(saved)));
});

it('PL-FE-002: search and cursor use encoded public query, and a new search resets the cursor', async () => {
  let page = 0;
  const { fetchMock } = mockPublicTransport(request => {
    if (request.path !== '/api/v1/projects') return undefined;
    page++;
    return jsonResponse(page === 1
      ? { items: [project(502, 'product')], nextCursor: 'page_2' }
      : { items: [project(503, 'control-script')], nextCursor: null });
  });
  mountApp('/app/projects');
  expect(await screen.findByText('CeraVe Real P1 502')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Tải thêm dự án' }));
  expect(await screen.findByText('CeraVe Real P1 503')).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(call => String(call[0]).includes('cursor=page_2'))).toBe(true);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Tìm dự án đã lưu' }),
    { target: { value: 'CeraVe serum' } });
  await waitFor(() => expect(fetchMock.mock.calls.some(call => String(call[0]).includes('q=CeraVe+serum'))).toBe(true));
  const last = String(fetchMock.mock.calls.at(-1)?.[0]);
  expect(last).not.toContain('cursor=');
});

it('PL-FE-003: empty and error states stay distinct from demo fixtures, and Retry reloads real data', async () => {
  let failed = true;
  mockPublicTransport(request => {
    if (request.path !== '/api/v1/projects') return undefined;
    return failed ? jsonResponse({ code: 'VALIDATION_ERROR', message: 'Try again', details: {},
      requestId: 'list-test', retryable: false }, 422)
      : jsonResponse({ items: [], nextCursor: null });
  });
  mountApp('/app/projects');
  expect(await screen.findByText('Không tải được dự án đã lưu.')).toBeInTheDocument();
  failed = false;
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByText('Chưa có dự án thật nào được lưu.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Khám phá dự án mẫu' })).toBeInTheDocument();
});

it('PL-FE-004: every frozen resumeStep maps to an existing real project route', () => {
  expect(['product', 'creative-settings', 'angles', 'script']).toEqual([
    savedProjectPath(project(510, 'product')).split('/').at(-1),
    savedProjectPath(project(510, 'creative-setup')).split('/').at(-1),
    savedProjectPath(project(510, 'creative-angle')).split('/').at(-1),
    savedProjectPath(project(510, 'control-script')).split('/').at(-1),
  ]);
});
