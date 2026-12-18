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

const overview7d = {
  range: '7d' as const,
  from: '2026-11-13T00:00:00.000Z',
  to: '2026-11-20T00:00:00.000Z',
  generatedAt: '2026-11-20T00:00:00.000Z',
  users: { total: 12, newInRange: 3, disabled: 1, activeInRange: 5, byRole: { marketer: 10, reviewer: 1, admin: 1 } },
  projects: { total: 18, newInRange: 6, byStatus: { DRAFT: 8, ANGLE_SELECTED: 9, UNKNOWN: 1 } },
  jobs: {
    byType: [
      {
        jobType: 'PRODUCT_PROFILE' as const,
        byStatus: { SUCCEEDED: 3, FAILED_FINAL: 1 },
        successRate: 0.75,
        waitMs: { p50: 120, p95: 450, sampleCount: 4 },
        runMs: { p50: 1400, p95: 3200, sampleCount: 4 },
      },
      {
        jobType: 'CONTROL_SCRIPT' as const,
        byStatus: { QUEUED: 2 },
        successRate: null,
        waitMs: null,
        runMs: null,
      },
    ],
    queued: 2,
    running: 1,
    stuck: 1,
    topErrorCodes: [{ code: 'AI_PROVIDER_ERROR', count: 2 }],
    retryRate: null,
  },
  aiRuns: [
    {
      capability: 'control-script',
      provider: 'groq',
      model: 'llama-3.3',
      provenance: 'real' as const,
      count: 5,
      succeeded: 4,
      failed: 1,
      running: 0,
      unknownStatus: 0,
      failureRate: 0.2,
      latencyMs: { p50: 820, p95: 1950, sampleCount: 5 },
    },
    {
      capability: 'product-profile',
      provider: null,
      model: null,
      provenance: 'unknown' as const,
      count: 3,
      succeeded: 3,
      failed: 0,
      running: 0,
      unknownStatus: 0,
      failureRate: 0,
      latencyMs: null,
    },
    {
      capability: 'creative-angle',
      provider: 'fake',
      model: 'fake-v1',
      provenance: 'simulated' as const,
      count: 4,
      succeeded: 4,
      failed: 0,
      running: 0,
      unknownStatus: 0,
      failureRate: 0,
      latencyMs: { p50: 15, p95: 30, sampleCount: 4 },
    },
  ],
};

describe('ADMIN-FE-02 — Admin Overview page', () => {
  it('ADM-T74 renders null rates/percentiles as Chưa có dữ liệu (never 0), shows sampleCount, separates real/simulated/unknown, and omits token/cost/winner/A/B', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/stats/overview') return jsonResponse(overview7d);
      if (r.path === '/api/v1/admin/stats/timeseries') {
        return jsonResponse({ metric: 'jobs_created', range: '7d', points: [{ date: '2026-11-19', value: 7 }] });
      }
      return undefined;
    });

    mountApp('/app/admin');
    expect(await screen.findByTestId('overview-real-ai-total')).toHaveTextContent('5');
    expect(screen.getAllByText('Chưa có dữ liệu').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/n=4/)).toHaveLength(3);
    expect(screen.getByTestId('overview-simulated-ai-total')).toHaveTextContent('4');
    expect(screen.getByTestId('overview-unknown-ai-total')).toHaveTextContent('3');
    expect(screen.getAllByText(/ảnh chụp hiện tại/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/chi phí|token|uplift|winner/i)).not.toBeInTheDocument();
  }, 15_000);

  it('ADM-T81 changing range refetches overview and timeseries with exact query parameters', async () => {
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/stats/overview') {
        const range = new URL(r.url, 'http://localhost').searchParams.get('range') ?? '7d';
        return jsonResponse({ ...overview7d, range, users: { ...overview7d.users, newInRange: range === '30d' ? 99 : 3 } });
      }
      if (r.path === '/api/v1/admin/stats/timeseries') {
        const params = new URL(r.url, 'http://localhost').searchParams;
        return jsonResponse({ metric: params.get('metric') ?? 'jobs_created', range: params.get('range') ?? '7d', points: [] });
      }
      return undefined;
    });

    mountApp('/app/admin');
    expect(await screen.findByTestId('overview-real-ai-total')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '30 ngày' }));
    await waitFor(() => {
      expect(requests.some(r => r.path === '/api/v1/admin/stats/overview' && r.url.includes('range=30d'))).toBe(true);
      expect(requests.some(r => r.path === '/api/v1/admin/stats/timeseries' && r.url.includes('range=30d'))).toBe(true);
    });
    expect(await screen.findByText('99')).toBeInTheDocument();
  }, 15_000);

  it('ADM-T74 renders 5xx overview error state with retry button and no fake metrics', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/stats/overview') {
        return jsonResponse({ code: 'INTERNAL_ERROR', message: 'Unexpected job_type', details: {}, requestId: 'ovr-500', retryable: true }, 500);
      }
      if (r.path === '/api/v1/admin/stats/timeseries') return jsonResponse({ metric: 'jobs_created', range: '7d', points: [] });
      return undefined;
    });

    mountApp('/app/admin');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/ovr-500/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại/i })).toBeInTheDocument();
    expect(screen.queryByTestId('overview-real-ai-total')).not.toBeInTheDocument();
  });

  it('ADM-T75 tables and chart containers are wrapped in overflow-x-auto containers for 375px viewports', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/stats/overview') return jsonResponse(overview7d);
      if (r.path === '/api/v1/admin/stats/timeseries') return jsonResponse({ metric: 'jobs_created', range: '7d', points: [] });
      return undefined;
    });

    mountApp('/app/admin');
    await screen.findByTestId('overview-real-ai-total');
    const page = screen.getByTestId('admin-overview-page');
    expect(page.querySelectorAll('.overflow-x-auto').length).toBeGreaterThanOrEqual(2);
  });
});
