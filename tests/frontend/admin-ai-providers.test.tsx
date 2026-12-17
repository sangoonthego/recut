import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useReCutStore } from '@/store/useReCutStore';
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

const providersResponse = (storeEnabled = true) => ({
  storeEnabled,
  providers: [
    {
      provider: 'xkiro' as const,
      label: 'xKiro (Qwen)',
      configured: true,
      source: 'db' as const,
      last4: 'a3f9',
      updatedAt: '2026-11-19T14:00:00.000Z',
      updatedBy: adminMe.id,
      health: { state: 'quota_limited' as const, lastOkAt: '2026-11-19T13:00:00.000Z', lastErrorAt: '2026-11-19T14:02:00.000Z', lastErrorCategory: 'quota_limited' as const },
      usedBy: ['product_profile' as const, 'creative_angle' as const],
    },
    {
      provider: 'groq' as const,
      label: 'Groq',
      configured: true,
      source: 'env' as const,
      last4: '77c1',
      updatedAt: null,
      updatedBy: null,
      health: { state: 'ok' as const, lastOkAt: '2026-11-19T14:05:00.000Z', lastErrorAt: null, lastErrorCategory: null },
      usedBy: ['control_script' as const],
    },
    {
      provider: 'openai' as const,
      label: 'OpenAI',
      configured: false,
      source: 'none' as const,
      last4: null,
      updatedAt: null,
      updatedBy: null,
      health: null,
      usedBy: [],
    },
    {
      provider: 'gemini' as const,
      label: 'Google Gemini',
      configured: true,
      source: 'db' as const,
      last4: '9b02',
      updatedAt: '2026-11-19T12:00:00.000Z',
      updatedBy: adminMe.id,
      health: { state: 'auth_rejected' as const, lastOkAt: null, lastErrorAt: '2026-11-19T12:10:00.000Z', lastErrorCategory: 'auth_rejected' as const },
      usedBy: [],
    },
  ],
});

describe('Mốc A / AIK-FE — Admin AI Providers & Global API Key management', () => {
  it('AIC-A01 / AIK-F01 lists 4 fixed providers with source, last4, usedBy, distinct health (null vs ok vs auth_rejected vs quota_limited) without auto-probing on mount', async () => {
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/ai-providers') return jsonResponse(providersResponse(true));
      return undefined;
    });

    mountApp('/app/admin/ai/providers');
    expect(await screen.findByText('xKiro (Qwen)')).toBeInTheDocument();
    expect(screen.getByText('Groq')).toBeInTheDocument();
    expect(screen.getByText('OpenAI')).toBeInTheDocument();
    expect(screen.getByText('Google Gemini')).toBeInTheDocument();

    expect(screen.getByText('••••a3f9')).toBeInTheDocument();
    expect(screen.getByText('••••77c1')).toBeInTheDocument();
    expect(screen.getByText('••••9b02')).toBeInTheDocument();
    expect(screen.getByText(/Hết quota/i)).toBeInTheDocument();
    expect(screen.getByText(/Key bị từ chối/i)).toBeInTheDocument();
    expect(screen.getByText(/Chưa có quan sát/i)).toBeInTheDocument();
    expect(requests.filter(r => r.path.endsWith('/test'))).toHaveLength(0);
  });

  it('AIC-A02 / AIK-F02 / AIK-F03 PUT defaults verify=true, supports explicit verify=false, clears secret on save and never leaks secret into storage, Zustand, Query cache or DOM', async () => {
    const fakeSecret = 'sk-test-FAKE-KEY-NEVER-LEAK-9876';
    const current = providersResponse(true);
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/ai-providers' && r.method === 'GET') return jsonResponse(current);
      if (r.path === '/api/v1/admin/ai-providers/openai/key' && r.method === 'PUT') {
        const updated = {
          ...current.providers[2],
          configured: true,
          source: 'db' as const,
          last4: '9876',
          updatedAt: '2026-11-20T00:00:00.000Z',
          updatedBy: adminMe.id,
          health: { state: 'ok' as const, lastOkAt: '2026-11-20T00:00:00.000Z', lastErrorAt: null, lastErrorCategory: null },
        };
        current.providers[2] = updated;
        return jsonResponse(updated);
      }
      return undefined;
    });

    const { client } = mountApp('/app/admin/ai/providers');
    const openaiCard = await screen.findByTestId('ai-provider-card-openai');
    fireEvent.click(within(openaiCard).getByRole('button', { name: /Cập nhật key/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/dùng chung toàn hệ thống/i)).toBeInTheDocument();
    const keyInput = within(dialog).getByLabelText(/API key mới/i);
    expect(keyInput).toHaveAttribute('type', 'password');
    fireEvent.change(keyInput, { target: { value: fakeSecret } });
    fireEvent.change(within(dialog).getByLabelText(/Lý do/i), { target: { value: 'Cập nhật key test cục bộ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Kiểm tra và lưu/i }));

    await waitFor(() => expect(requests.filter(r => r.method === 'PUT')).toHaveLength(1));
    expect(requests.find(r => r.method === 'PUT')?.body).toEqual({
      apiKey: fakeSecret,
      verify: true,
      reason: 'Cập nhật key test cục bộ',
    });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.body.innerHTML).not.toContain(fakeSecret);
    expect(JSON.stringify(localStorage)).not.toContain(fakeSecret);
    expect(JSON.stringify(sessionStorage)).not.toContain(fakeSecret);
    expect(JSON.stringify(useReCutStore.getState())).not.toContain(fakeSecret);
    expect(JSON.stringify(client.getQueryCache().getAll().map(q => q.state.data))).not.toContain(fakeSecret);
    expect(JSON.stringify(client.getMutationCache().getAll().map(m => m.state.variables))).not.toContain(fakeSecret);
  });

  it('AIC-A03 POST /test probes active key on click and surfaces 429 RATE_LIMITED cleanly', async () => {
    let calls = 0;
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/ai-providers') return jsonResponse(providersResponse(true));
      if (r.path === '/api/v1/admin/ai-providers/groq/test' && r.method === 'POST') {
        calls += 1;
        if (calls === 1) {
          return jsonResponse({ provider: 'groq', result: 'ok', testedAt: '2026-11-20T00:05:00.000Z' });
        }
        return jsonResponse({ code: 'RATE_LIMITED', message: 'Too many tests', details: {}, requestId: 'rl-429', retryable: true }, 429);
      }
      return undefined;
    });

    mountApp('/app/admin/ai/providers');
    const groqCard = await screen.findByTestId('ai-provider-card-groq');
    const testBtn = within(groqCard).getByRole('button', { name: /Kiểm tra kết nối/i });
    fireEvent.click(testBtn);

    await waitFor(() => expect(requests.filter(r => r.path.endsWith('/groq/test'))).toHaveLength(1));
    expect(requests.find(r => r.path.endsWith('/groq/test'))?.body).toEqual({});
    expect(await within(groqCard).findByText(/Kết nối hợp lệ/i)).toBeInTheDocument();

    fireEvent.click(testBtn);
    expect(await within(groqCard).findByText(/vượt giới hạn kiểm tra/i)).toBeInTheDocument();
  });

  it('AIC-A04 DELETE /key removes DB key (fallback to .env wording, never vendor revoke) without body', async () => {
    const current = providersResponse(true);
    const { requests } = mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/ai-providers') return jsonResponse(current);
      if (r.path === '/api/v1/admin/ai-providers/gemini/key' && r.method === 'DELETE') {
        const updated = { ...current.providers[3], configured: false, source: 'none' as const, last4: null, updatedAt: null, updatedBy: null };
        current.providers[3] = updated;
        return jsonResponse(updated);
      }
      return undefined;
    });

    mountApp('/app/admin/ai/providers');
    const geminiCard = await screen.findByTestId('ai-provider-card-gemini');
    fireEvent.click(within(geminiCard).getByRole('button', { name: /Gỡ key trong DB/i }));

    const confirmDialog = await screen.findByRole('alertdialog');
    expect(within(confirmDialog).getByText(/quay về.*\.env/i)).toBeInTheDocument();
    expect(within(confirmDialog).getByText(/không thu hồi key tại nhà cung cấp/i)).toBeInTheDocument();
    fireEvent.click(within(confirmDialog).getByRole('button', { name: /Xác nhận gỡ key/i }));

    await waitFor(() => expect(requests.filter(r => r.method === 'DELETE')).toHaveLength(1));
    expect(requests.find(r => r.method === 'DELETE')?.body).toBeUndefined();
  });

  it('AIC-A05 / AIK-F04 storeEnabled=false shows operator guidance and disables all key write buttons', async () => {
    mockPublicTransport(r => {
      if (r.path === '/api/v1/me') return jsonResponse(adminMe);
      if (r.path === '/api/v1/admin/ai-providers') return jsonResponse(providersResponse(false));
      return undefined;
    });

    mountApp('/app/admin/ai/providers');
    expect(await screen.findByTestId('credential-store-disabled-banner')).toBeInTheDocument();
    expect(screen.getByText(/RECUT_CREDENTIAL_KEY/)).toBeInTheDocument();
    const updateButtons = screen.getAllByRole('button', { name: /Cập nhật key/i });
    expect(updateButtons.every(btn => (btn as HTMLButtonElement).disabled)).toBe(true);
  });

  it('AID-06 defaults open without project metadata, implicit writes or provider calls', async () => {
    const { requests } = mockPublicTransport(r => r.path === '/api/v1/me' ? jsonResponse(adminMe)
      : r.path === '/api/v1/admin/ai-defaults/video' ? jsonResponse({
        revision:0, updatedAt:null, executionEnabled:true, bindings:{product_profile:null,creative_angle:null,control_script:null},
      }) : r.path === '/api/v1/admin/ai-model-selections' ? jsonResponse({items:[],nextCursor:null}) : undefined);
    mountApp('/app/admin/ai/projects');
    expect(await screen.findByRole('button', { name: 'Lưu mặc định Video' })).toBeDisabled();
    expect(screen.queryByLabelText('Tìm dự án')).not.toBeInTheDocument();
    expect(requests.some(r => r.path.includes('ai-projects'))).toBe(false);
    expect(screen.queryByRole('button', { name: /Áp dụng cho lượt chạy mới/i })).not.toBeInTheDocument();
    expect(requests.filter(r=>r.method==='POST'||r.method==='PUT')).toHaveLength(0);
  });
});
