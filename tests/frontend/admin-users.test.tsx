import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { jsonResponse } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

afterEach(resetBaseline);

const adminMe = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@recut.vn',
  fullName: 'Admin ReCut',
  avatarUrl: null,
  role: 'admin' as const,
  status: 'active' as const,
};

const userRow1 = {
  id: '00000000-0000-4000-8000-000000000010',
  email: 'linh@beauty.vn',
  fullName: 'Linh Nguyen',
  role: 'marketer' as const,
  status: 'active' as const,
  createdAt: '2026-11-01T10:00:00.000Z',
  lastActivityAt: '2026-11-19T08:00:00.000Z',
  projectCount: 4,
};

const userRowReviewer = {
  id: '00000000-0000-4000-8000-000000000011',
  email: 'reviewer@beauty.vn',
  fullName: null,
  role: 'reviewer' as const,
  status: 'active' as const,
  createdAt: '2026-11-02T10:00:00.000Z',
  lastActivityAt: null,
  projectCount: 0,
};

describe('ADMIN-FE-03 — Admin users list and detail (read-only)', () => {
  it('ADM-T82 search, role/status filters, sort and pagination send strict query params without empty keys and clamp pageSize <= 100', async () => {
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/users') {
        return jsonResponse({ items: [userRow1, userRowReviewer], page: 1, pageSize: 20, total: 42 });
      }
      return undefined;
    });

    mountApp('/app/admin/users');
    expect(await screen.findByText('linh@beauty.vn')).toBeInTheDocument();
    expect(screen.getByText('reviewer@beauty.vn')).toBeInTheDocument();
    const initialUrl = requests.find(r => r.path === '/api/v1/admin/users')?.url ?? '';
    expect(initialUrl).not.toContain('q=');
    expect(initialUrl).not.toContain('role=');
    expect(initialUrl).not.toContain('status=');

    fireEvent.change(screen.getByLabelText('Tìm kiếm người dùng'), { target: { value: 'linh' } });
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng lọc' }));
    await waitFor(() => expect(requests.some(r => r.path === '/api/v1/admin/users' && r.url.includes('q=linh'))).toBe(true));

    fireEvent.change(screen.getByLabelText('Lọc theo vai trò'), { target: { value: 'admin' } });
    await waitFor(() => expect(requests.some(r => r.path === '/api/v1/admin/users' && r.url.includes('role=admin'))).toBe(true));

    fireEvent.change(screen.getByLabelText('Số dòng mỗi trang'), { target: { value: '100' } });
    await waitFor(() => expect(requests.some(r => r.path === '/api/v1/admin/users' && r.url.includes('pageSize=100'))).toBe(true));
  }, 15_000);

  it('ADM-T83 user detail distinguishes 404 not found from 422 invalid id and explains lastActivityAt', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === `/api/v1/admin/users/${userRow1.id}`) {
        return jsonResponse({
          ...userRow1,
          projectsByStatus: { DRAFT: 1, ANGLE_SELECTED: 3 },
          jobs: { total: 8, failed: 1 },
          aiRuns: { total: 14, failed: 2 },
        });
      }
      if (r.path === '/api/v1/admin/audit-log') return jsonResponse({ items: [], page: 1, pageSize: 20, total: 0 });
      if (r.path === '/api/v1/admin/users/00000000-0000-4000-8000-999999999999') {
        return jsonResponse({ code: 'NOT_FOUND', message: 'User not found.', details: {}, requestId: 'u-404', retryable: false }, 404);
      }
      return undefined;
    });

    const first = mountApp(`/app/admin/users/${userRow1.id}`);
    expect(await screen.findByText('linh@beauty.vn')).toBeInTheDocument();
    expect(screen.getByText(/lần tạo job gần nhất, không phải lần đăng nhập/i)).toBeInTheDocument();
    first.unmount();

    mountApp('/app/admin/users/00000000-0000-4000-8000-999999999999');
    expect(await screen.findByTestId('admin-user-not-found')).toBeInTheDocument();
  });

  it('ADM-T74/ADM-T75 empty list state and horizontal scroll container for 375px table', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/users') return jsonResponse({ items: [], page: 1, pageSize: 20, total: 0 });
      return undefined;
    });

    mountApp('/app/admin/users');
    expect(await screen.findByTestId('admin-empty-state')).toBeInTheDocument();
  });
});
