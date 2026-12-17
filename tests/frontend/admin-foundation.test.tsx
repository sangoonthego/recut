import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { jsonResponse } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';
import { isActiveAdminMe, buildStrictQuery, formatRate, fillTimeseriesGaps } from '@/features/admin';

afterEach(resetBaseline);

const adminMe = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'admin@recut.vn',
  fullName: 'Admin ReCut',
  avatarUrl: null,
  role: 'admin' as const,
  status: 'active' as const,
};

const marketerMe = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'marketer@recut.vn',
  fullName: 'Marketer ReCut',
  avatarUrl: null,
  role: 'marketer' as const,
  status: 'active' as const,
};

const sampleOverview = {
  range: '7d' as const,
  from: '2026-11-13T00:00:00.000Z',
  to: '2026-11-20T00:00:00.000Z',
  generatedAt: '2026-11-20T00:00:00.000Z',
  users: { total: 4, newInRange: 1, disabled: 0, activeInRange: 2, byRole: { marketer: 3, reviewer: 0, admin: 1 } },
  projects: { total: 5, newInRange: 2, byStatus: { DRAFT: 2, ANGLE_SELECTED: 3 } },
  jobs: { byType: [], queued: 0, running: 0, stuck: 0, topErrorCodes: [], retryRate: null },
  aiRuns: [],
};

const sampleTimeseries = {
  metric: 'jobs_created' as const,
  range: '7d' as const,
  points: [],
};

describe('ADMIN-FE-01 — Admin foundation, useMe, route guard, menu and shared states', () => {
  it('pure admin helpers enforce active-admin predicate, strict query, null formatting and UTC+7 gap filling', () => {
    expect(isActiveAdminMe(adminMe)).toBe(true);
    expect(isActiveAdminMe({ ...adminMe, status: 'disabled' })).toBe(false);
    expect(isActiveAdminMe(marketerMe)).toBe(false);
    expect(isActiveAdminMe(null)).toBe(false);
    expect(buildStrictQuery({ q: '', role: 'admin', status: undefined, page: '1' })).toEqual({ role: 'admin', page: '1' });
    expect(formatRate(null)).toBe('Chưa có dữ liệu');
    expect(formatRate(0)).toBe('0%');
    expect(formatRate(0.75)).toBe('75%');
    const filled = fillTimeseriesGaps(
      [{ date: '2026-11-19', value: 4 }],
      '2026-11-18T00:00:00.000Z',
      '2026-11-20T00:00:00.000Z',
    );
    expect(filled).toEqual([
      { date: '2026-11-18', value: 0 },
      { date: '2026-11-19', value: 4 },
      { date: '2026-11-20', value: 0 },
    ]);
  });

  it('ADM-T70 marketer opening /app/admin is redirected to /app and sees no Admin menu or Ctrl+K entry', async () => {
    mockPublicTransport(r => (r.path === '/api/v1/me' ? jsonResponse(marketerMe) : undefined));
    mountApp('/app/admin');
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    expect(screen.queryByRole('link', { name: 'Quản trị' })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(await screen.findByPlaceholderText('Tìm trang hoặc tính năng…')).toBeInTheDocument();
    expect(screen.queryByText('Quản trị')).not.toBeInTheDocument();
  });

  it('ADM-T80 active admin sees Admin menu, enters /app/admin, and shares one GET /api/v1/me query', async () => {
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/stats/overview') return jsonResponse(sampleOverview);
      if (r.path === '/api/v1/admin/stats/timeseries') return jsonResponse(sampleTimeseries);
      return undefined;
    });
    mountApp('/app/admin');
    expect(await screen.findByTestId('admin-shell')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Quản trị' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/admin');
    expect(requests.filter(r => r.path === '/api/v1/me')).toHaveLength(1);
  });

  it('ADM-T73 API 403 while on admin page refreshes /me, redirects to /app and reports lost admin permission', async () => {
    let meCalls = 0;
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') {
        meCalls += 1;
        return jsonResponse(meCalls === 1 ? adminMe : marketerMe);
      }
      if (r.path === '/api/v1/admin/stats/overview' || r.path === '/api/v1/admin/stats/timeseries') {
        return jsonResponse({ code: 'FORBIDDEN', message: 'Access denied.', details: {}, requestId: 'req-403', retryable: false }, 403);
      }
      return undefined;
    });
    mountApp('/app/admin');
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    await waitFor(() => expect(requests.filter(r => r.path === '/api/v1/me').length).toBeGreaterThanOrEqual(2));
    expect(await screen.findByText(/không còn quyền quản trị/i)).toBeInTheDocument();
  });

  it('ADM-T89 API 401 while on admin page follows auth flow to /auth with return path instead of /app', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/stats/overview' || r.path === '/api/v1/admin/stats/timeseries') {
        return jsonResponse({ code: 'UNAUTHORIZED', message: 'Disabled actor', details: {}, requestId: 'req-401', retryable: false }, 401);
      }
      return undefined;
    });
    mountApp('/app/admin');
    await waitFor(() => expect(window.location.pathname).toBe('/auth'));
    expect(window.location.search).toContain('return=%2Fapp%2Fadmin');
    expect(screen.queryByText(/không còn quyền quản trị/i)).not.toBeInTheDocument();
  });

  it('ADM-T74 admin shell shows loading and 5xx error states without redirecting or showing fake numbers', async () => {
    let failMe = true;
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') {
        return failMe
          ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'DB error', details: {}, requestId: 'req-500', retryable: true }, 500)
          : jsonResponse(adminMe);
      }
      if (r.path === '/api/v1/admin/stats/overview') return jsonResponse(sampleOverview);
      if (r.path === '/api/v1/admin/stats/timeseries') return jsonResponse(sampleTimeseries);
      return undefined;
    });
    mountApp('/app/admin');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/app/admin');
    expect(screen.getByText(/req-500/)).toBeInTheDocument();
    failMe = false;
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/i }));
    expect(await screen.findByTestId('admin-shell')).toBeInTheDocument();
  });

  it('D14 explicit demo route never calls /api/v1/me from Sidebar', async () => {
    const { requests } = mockPublicTransport();
    mountApp('/app/projects/demo/product');
    await screen.findByTestId('product-manual-mode');
    expect(requests).toEqual([]);
  });
});
