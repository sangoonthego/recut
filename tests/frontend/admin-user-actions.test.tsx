import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const targetMarketer = {
  id: '00000000-0000-4000-8000-000000000022',
  email: 'linh@beauty.vn',
  fullName: 'Linh Nguyen',
  role: 'marketer' as const,
  status: 'active' as const,
  createdAt: '2026-11-01T10:00:00.000Z',
  lastActivityAt: null,
  projectCount: 2,
  projectsByStatus: { DRAFT: 2 },
  jobs: { total: 2, failed: 0 },
  aiRuns: { total: 3, failed: 0 },
};

describe('ADMIN-FE-04 — Admin user status and role action dialogs', () => {
  it('ADM-T71 promoting marketer to admin requires reason (10-500 chars) and exact email confirmation, then sends strict PATCH body', async () => {
    let currentRole: 'marketer' | 'admin' = 'marketer';
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === `/api/v1/admin/users/${targetMarketer.id}` && r.method === 'GET') {
        return jsonResponse({ ...targetMarketer, role: currentRole });
      }
      if (r.path === `/api/v1/admin/users/${targetMarketer.id}/role` && r.method === 'PATCH') {
        currentRole = 'admin';
        return jsonResponse({
          id: targetMarketer.id,
          email: targetMarketer.email,
          fullName: targetMarketer.fullName,
          role: 'admin',
          status: targetMarketer.status,
          createdAt: targetMarketer.createdAt,
          lastActivityAt: targetMarketer.lastActivityAt,
          projectCount: targetMarketer.projectCount,
        });
      }
      if (r.path === '/api/v1/admin/audit-log') return jsonResponse({ items: [], page: 1, pageSize: 20, total: 0 });
      return undefined;
    });

    mountApp(`/app/admin/users/${targetMarketer.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi quyền' }, { timeout: 8000 }));
    const dialog = screen.getByRole('dialog');
    const confirmBtn = within(dialog).getByRole('button', { name: /Xác nhận đổi quyền/i });

    expect(within(dialog).queryByRole('option', { name: /reviewer/i })).not.toBeInTheDocument();
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do/i), { target: { value: 'Quá ngắn' } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do/i), { target: { value: 'Cấp quyền quản trị vận hành hệ thống' } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Nhập lại email/i), { target: { value: 'wrong@beauty.vn' } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Nhập lại email/i), { target: { value: targetMarketer.email } });
    expect(confirmBtn).toBeEnabled();

    fireEvent.click(confirmBtn);
    await waitFor(() => expect(requests.filter(r => r.method === 'PATCH')).toHaveLength(1));
    expect(requests.find(r => r.method === 'PATCH')?.body).toEqual({
      role: 'admin',
      reason: 'Cấp quyền quản trị vận hành hệ thống',
    });
  }, 15_000);

  it('ADM-T72 lock and role change buttons on self are disabled with clear explanation', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === `/api/v1/admin/users/${adminMe.id}`) {
        return jsonResponse({
          ...targetMarketer,
          id: adminMe.id,
          email: adminMe.email,
          fullName: adminMe.fullName,
          role: 'admin',
        });
      }
      if (r.path === '/api/v1/admin/audit-log') return jsonResponse({ items: [], page: 1, pageSize: 20, total: 0 });
      return undefined;
    });

    mountApp(`/app/admin/users/${adminMe.id}`);
    expect(await screen.findByText(adminMe.email)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Khóa tài khoản/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Đổi quyền/i })).toBeDisabled();
    expect(screen.getByText(/không thể tự khóa hoặc tự đổi quyền/i)).toBeInTheDocument();
  });

  it('ADM-T84 409 conflict keeps dialog open, preserves typed reason and displays error-code message', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === `/api/v1/admin/users/${targetMarketer.id}` && r.method === 'GET') return jsonResponse(targetMarketer);
      if (r.path === `/api/v1/admin/users/${targetMarketer.id}/status` && r.method === 'PATCH') {
        return jsonResponse({ code: 'STATUS_UNCHANGED', message: 'Internal detail', details: {}, requestId: 'st-409', retryable: false }, 409);
      }
      if (r.path === '/api/v1/admin/audit-log') return jsonResponse({ items: [], page: 1, pageSize: 20, total: 0 });
      return undefined;
    });

    mountApp(`/app/admin/users/${targetMarketer.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /Khóa tài khoản/i }));
    const dialog = screen.getByRole('dialog');
    const reasonInput = within(dialog).getByLabelText(/Lý do/i);
    fireEvent.change(reasonInput, { target: { value: 'Tạm khóa để rà soát hoạt động bất thường' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Xác nhận khóa/i }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/đã ở trạng thái này/i);
    expect(reasonInput).toHaveValue('Tạm khóa để rà soát hoạt động bất thường');
  });

  it('ADM-T73 403 during mutation refreshes /me and redirects to /app; ADM-T89 401 redirects to /auth with return path', async () => {
    let statusToReturn = 403;
    let meCalls = 0;
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') {
        meCalls += 1;
        return jsonResponse(statusToReturn === 403 && meCalls > 1 ? { ...adminMe, role: 'marketer' } : adminMe);
      }
      if (r.path === `/api/v1/admin/users/${targetMarketer.id}` && r.method === 'GET') return jsonResponse(targetMarketer);
      if (r.path === `/api/v1/admin/users/${targetMarketer.id}/status` && r.method === 'PATCH') {
        return jsonResponse(
          { code: statusToReturn === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED', message: 'Denied', details: {}, requestId: 'err-auth', retryable: false },
          statusToReturn,
        );
      }
      if (r.path === '/api/v1/admin/audit-log') return jsonResponse({ items: [], page: 1, pageSize: 20, total: 0 });
      return undefined;
    });

    const first = mountApp(`/app/admin/users/${targetMarketer.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /Khóa tài khoản/i }));
    let dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Lý do/i), { target: { value: 'Khóa tài khoản vi phạm chính sách' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Xác nhận khóa/i }));
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    first.unmount();

    statusToReturn = 401;
    meCalls = 0;
    mountApp(`/app/admin/users/${targetMarketer.id}`);
    fireEvent.click(await screen.findByRole('button', { name: /Khóa tài khoản/i }));
    dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Lý do/i), { target: { value: 'Khóa tài khoản khi phiên hết hạn' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Xác nhận khóa/i }));
    await waitFor(() => expect(window.location.pathname).toBe('/auth'));
    expect(window.location.search).toContain(encodeURIComponent(`/app/admin/users/${targetMarketer.id}`));
  });
});
