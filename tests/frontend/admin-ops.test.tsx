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

const sampleJob = {
  id: '10000000-0000-4000-8000-000000000001',
  projectId: '20000000-0000-4000-8000-000000000001',
  ownerUserId: '30000000-0000-4000-8000-000000000001',
  jobType: 'CONTROL_SCRIPT' as const,
  status: 'FAILED_FINAL' as const,
  stage: 'GENERATING',
  attempt: 2,
  maxAttempts: 3,
  errorCode: 'AI_PROVIDER_ERROR',
  createdAt: '2026-11-19T12:00:00.000Z',
  startedAt: '2026-11-19T12:00:01.000Z',
  completedAt: '2026-11-19T12:00:10.000Z',
};

const sampleAiRun = {
  id: '40000000-0000-4000-8000-000000000001',
  projectId: '20000000-0000-4000-8000-000000000001',
  jobId: sampleJob.id,
  capability: 'control-script',
  provider: 'groq',
  model: 'llama-3.3',
  promptVersion: 'v4',
  status: 'succeeded' as const,
  provenance: 'real' as const,
  latencyMs: 920,
  errorCode: null,
  createdAt: '2026-11-19T12:00:02.000Z',
  completedAt: '2026-11-19T12:00:03.000Z',
};

const systemAuditEntry = {
  id: '50000000-0000-4000-8000-000000000001',
  actorId: null,
  actorKind: 'system' as const,
  action: 'user.role_changed' as const,
  targetUserId: adminMe.id,
  before: { role: 'marketer' as const },
  after: { role: 'admin' as const },
  reason: 'Bootstrap first active admin via CLI',
  requestId: null,
  createdAt: '2026-11-01T00:00:00.000Z',
};

describe('ADMIN-FE-05 — Admin Operations (Jobs, AI Runs) and Audit Log', () => {
  it('ADM-T85/ADM-T75 renders Jobs and AI Runs metadata without retry/cancel actions, applies filters cleanly, and renders provenance', async () => {
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/jobs') return jsonResponse({ items: [sampleJob], page: 1, pageSize: 20, total: 1 });
      if (r.path === '/api/v1/admin/ai-runs') return jsonResponse({ items: [sampleAiRun], page: 1, pageSize: 20, total: 1 });
      return undefined;
    });

    mountApp('/app/admin/operations');
    expect(await screen.findByText('AI_PROVIDER_ERROR')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại job|Hủy job/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Loại job'), { target: { value: 'CONTROL_SCRIPT' } });
    await waitFor(() => expect(requests.some(r => r.path === '/api/v1/admin/jobs' && r.url.includes('type=CONTROL_SCRIPT'))).toBe(true));

    const aiRunsTab = screen.getByRole('tab', { name: /AI Runs/i });
    fireEvent.mouseDown(aiRunsTab, { button: 0 });
    fireEvent.click(aiRunsTab);
    expect(await screen.findByText('llama-3.3')).toBeInTheDocument();
    expect(screen.getByText('Thật (real)')).toBeInTheDocument();
  }, 15_000);

  it('ADM-T85/ADM-T74 renders Audit Log with actorKind=system (actorId=null), before/after diff, and action filter', async () => {
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/audit-log') return jsonResponse({ items: [systemAuditEntry], page: 1, pageSize: 20, total: 1 });
      return undefined;
    });

    mountApp('/app/admin/audit');
    expect(await screen.findByText('Bootstrap first active admin via CLI')).toBeInTheDocument();
    expect(screen.getByText('Hệ thống (CLI)')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Hành động'), { target: { value: 'user.role_changed' } });
    await waitFor(() => expect(requests.some(r => r.path === '/api/v1/admin/audit-log' && r.url.includes('action=user.role_changed'))).toBe(true));
  }, 15_000);
});
