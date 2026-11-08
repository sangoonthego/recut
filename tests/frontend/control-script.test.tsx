import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';
import { angleBatchState, jsonResponse, scriptState } from './baseline-fixtures';

afterEach(resetBaseline);

it('CS-FE-001: real Script route reads current server context and never renders demo content', async () => {
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script')
    ? jsonResponse(scriptState('project-1', 'empty')) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('control-script-heading')).toBeInTheDocument();
  expect(screen.getByTestId('script-generate')).toBeEnabled();
  expect(screen.queryByText('Xem storyboard chi tiết')).not.toBeInTheDocument();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it('CS-FE-002: current draft saves an edit with expectedRevision, then explicitly confirms', async () => {
  let state = scriptState();
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/control-script')) return jsonResponse(state);
    if (request.method === 'PUT' && request.path === '/api/v1/control-scripts/script-project-1') {
      const body = request.body as { title: string; scenes: NonNullable<typeof state.script>['content']['scenes'] };
      state = { ...state, script: { ...state.script!, revision: 2, userEdited: true,
        content: { ...state.script!.content, title: body.title, scenes: body.scenes } } };
      return jsonResponse(state.script);
    }
    if (request.method === 'POST' && request.path === '/api/v1/control-scripts/script-project-1/confirm') {
      const approved = { ...state.script!, status: 'approved' as const, confirmedAt: '2026-10-28T00:00:00.000Z' };
      state = { ...state, script: approved, approvedScript: approved, controlledVariantsReady: true };
      return jsonResponse(approved);
    }
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('control-script-heading')).toBeInTheDocument();
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Kịch bản đã sửa' } });
  fireEvent.change(screen.getByTestId('script-scene-text-0'), { target: { value: 'Product project-1 · bản sửa' } });
  expect(screen.getByTestId('script-confirm')).toBeDisabled();
  fireEvent.click(screen.getByTestId('script-save'));
  await waitFor(() => expect(requests.some(request => request.method === 'PUT')).toBe(true));
  const save = requests.find(request => request.method === 'PUT')!;
  expect(save.body).toMatchObject({ expectedRevision: 1, title: 'Kịch bản đã sửa' });
  expect(save.headers.has('idempotency-key')).toBe(false);
  await waitFor(() => expect(screen.getByTestId('script-confirm')).toBeEnabled());
  fireEvent.click(screen.getByTestId('script-confirm'));
  await waitFor(() => expect(requests.some(request => request.path.endsWith('/confirm') && request.method === 'POST')).toBe(true));
  expect(requests.find(request => request.path.endsWith('/confirm'))?.body).toEqual({ expectedRevision: 2 });
  await waitFor(() => expect(screen.getByTestId('script-approved')).toBeInTheDocument());
  expect(state.approvedScript?.status).toBe('approved');
});

it('CS-FE-003: absent approved Angle blocks generation and keeps direct real route honest', async () => {
  const state = scriptState('project-1', 'empty');
  delete state.currentContext;
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('control-script-heading')).toBeInTheDocument();
  expect(screen.getByTestId('script-generate')).toBeDisabled();
  expect(screen.getByRole('link', { name: 'Quay lại Creative Angle' })).toHaveAttribute('href', '/app/projects/project-1/angles');
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it('CS-FE-004: generation retains one Job identity through polling and exposes the persisted draft', async () => {
  let state = scriptState('project-1', 'empty');
  let reads = 0;
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/control-script')) {
      reads++;
      if (state.job?.state === 'QUEUED' && reads > 3) state = scriptState('project-1', 'draft');
      return jsonResponse(state);
    }
    if (request.path.endsWith('/control-scripts/generate') && request.method === 'POST') {
      state = { ...state, job: { id: 'script-job-project-1', projectId: 'project-1', state: 'QUEUED',
        attempt: 1, createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z' } };
      return jsonResponse({ jobId: 'script-job-project-1', statusUrl: '/api/v1/jobs/script-job-project-1', simulated: true }, 202);
    }
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-generate')).toBeEnabled();
  fireEvent.click(screen.getByTestId('script-generate'));
  await waitFor(() => expect(requests.some(request => request.path.endsWith('/control-scripts/generate') && request.method === 'POST')).toBe(true));
  const posts = requests.filter(request => request.path.endsWith('/control-scripts/generate') && request.method === 'POST');
  expect(posts).toHaveLength(1);
  expect(posts[0].headers.get('idempotency-key')).toBeTruthy();
  expect(posts[0].body).toEqual({});
  await waitFor(() => expect(window.location.search).toContain('scriptJob=script-job-project-1'));
  expect(await screen.findByTestId('script-title')).toHaveValue('Kịch bản project-1');
  expect(screen.getByTestId('script-confirm')).toBeEnabled();
});

it('CS-FE-005: retryable Job uses the same ID; no second generation or raw provider error', async () => {
  let state = scriptState('project-1', 'empty');
  state.job = { id: 'script-job-project-1', projectId: 'project-1', state: 'FAILED_RETRYABLE', attempt: 1,
    createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z',
    error: { code: 'AI_PROVIDER_ERROR', message: 'private upstream payload', details: {},
      requestId: 'script-request', retryable: true } };
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/control-script')) return jsonResponse(state);
    if (request.path.endsWith('/jobs/script-job-project-1/retry')) {
      state = { ...state, job: { ...state.job!, state: 'RUNNING', attempt: 2 } };
      return jsonResponse(state.job);
    }
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByRole('button', { name: 'Thử lại cùng Job' })).toBeEnabled();
  expect(screen.getByTestId('script-generate')).toBeDisabled();
  expect(screen.queryByText('private upstream payload')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại cùng Job' }));
  await waitFor(() => expect(requests.some(request => request.path.endsWith('/jobs/script-job-project-1/retry'))).toBe(true));
  expect(requests.filter(request => request.path.endsWith('/control-scripts/generate') && request.method === 'POST')).toEqual([]);
});

it('QR-004: the server deadline disables retry while leaving cancel available', async () => {
  const state = scriptState('project-1', 'empty');
  const retryAt = new Date(Date.now() + 60_000).toISOString();
  state.job = { id: 'script-job-project-1', projectId: 'project-1', state: 'FAILED_RETRYABLE', attempt: 1,
    createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z',
    error: { code: 'AI_PROVIDER_ERROR', message: 'Provider failure', details: { retryAt },
      requestId: 'script-request', retryable: true } };
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script')
    ? jsonResponse(state) : undefined);
  mountApp('/app/projects/project-1/script');
  const retry = await screen.findByRole('button', { name: 'Thử lại cùng Job' });
  expect(retry).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Hủy Job' })).toBeEnabled();
  expect(screen.getByText('Đang chờ để thử lại cùng Job.')).toBeVisible();
  fireEvent.click(retry);
  expect(requests.filter(request => request.method === 'POST')).toEqual([]);
  state.job.error!.details.retryAt = new Date(0).toISOString();
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái' }));
  await waitFor(() => expect(retry).toBeEnabled());
});

it('CS-FE-006: revision conflict preserves unsaved editor values and sends no stale PUT', async () => {
  let state = scriptState();
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-title')).toBeInTheDocument();
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Bản sửa chưa lưu' } });
  state = { ...state, script: { ...state.script!, revision: 2 } };
  fireEvent.click(screen.getByTestId('script-save'));
  expect(await screen.findByText(/Bản Script đã thay đổi ở nơi khác/)).toBeInTheDocument();
  expect(screen.getByTestId('script-title')).toHaveValue('Bản sửa chưa lưu');
  expect(requests.filter(request => request.method === 'PUT')).toEqual([]);
  expect(screen.getByTestId('script-confirm')).toBeDisabled();
});

it('CS-FE-007: editing an approved Control creates a new draft while the prior approval stays visible', async () => {
  let state = scriptState('project-1', 'approved');
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/control-script')) return jsonResponse(state);
    if (request.method === 'PUT' && request.path === '/api/v1/control-scripts/script-project-1') {
      const body = request.body as { title: string; scenes: NonNullable<typeof state.script>['content']['scenes'] };
      state = { ...state, script: { ...state.script!, id: 'script-project-1-v2', version: 2, revision: 1,
        parentScriptId: 'script-project-1', status: 'draft', userEdited: true, confirmedAt: undefined,
        content: { ...state.script!.content, title: body.title, scenes: body.scenes } } };
      return jsonResponse(state.script);
    }
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-approved')).toBeInTheDocument();
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Bản v2' } });
  fireEvent.click(screen.getByTestId('script-save'));
  await waitFor(() => expect(requests.some(request => request.method === 'PUT')).toBe(true));
  await waitFor(() => expect(screen.getByTestId('script-title')).toHaveValue('Bản v2'));
  expect(screen.getByTestId('script-approved')).toHaveTextContent('phiên bản 1');
  expect(state.script?.parentScriptId).toBe('script-project-1');
  expect(state.approvedScript?.id).toBe('script-project-1');
});

it('CS-FE-008: real stepper derives Script completion from approved server state, never unlocks Variants', async () => {
  mockPublicTransport(request => request.path.endsWith('/creative-angles')
    ? jsonResponse(angleBatchState('project-1', true))
    : request.path.endsWith('/control-script') ? jsonResponse(scriptState('project-1', 'approved')) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-approved')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: /Script & Storyboard — đã xác nhận/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Biến thể/ })).toBeDisabled();
});

it('CS-FE-009: unsaved edits block regeneration; restoring original content clears the dirty state', async () => {
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script')
    ? jsonResponse(scriptState()) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-title')).toHaveValue('Kịch bản project-1');
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Chưa lưu' } });
  expect(screen.getByTestId('script-generate')).toBeDisabled();
  expect(screen.getByTestId('script-save')).toBeEnabled();
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Kịch bản project-1' } });
  expect(screen.getByTestId('script-generate')).toBeEnabled();
  expect(screen.getByTestId('script-save')).toBeDisabled();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it('CS-FE-010: stale context preserves unsaved Script text for review but blocks save/confirm', async () => {
  let state = scriptState();
  mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state) : undefined);
  const { client } = mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-title')).toBeInTheDocument();
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Nội dung chưa lưu' } });
  state = { ...state, contextCurrent: false, currentContext: { ...state.currentContext!, contextDigest: 'b'.repeat(64) } };
  await act(async () => { await client.invalidateQueries({ queryKey: ['control-script-state', 'project-1'] }); });
  expect(screen.getByTestId('script-title')).toHaveValue('Nội dung chưa lưu');
  await waitFor(() => expect(screen.getByTestId('script-save')).toBeDisabled());
  expect(screen.getByTestId('script-confirm')).toBeDisabled();
  expect(screen.getByText(/Bản Script gần nhất thuộc bối cảnh cũ/)).toBeInTheDocument();
});

it('CS-FE-011: switching projects never carries a dirty Script draft into another project', async () => {
  mockPublicTransport(request => {
    const match = request.path.match(/^\/api\/v1\/projects\/(project-[12])\/control-script$/);
    return match ? jsonResponse(scriptState(match[1], 'draft')) : undefined;
  });
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-title')).toHaveValue('Kịch bản project-1');
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Nội dung project 1 chưa lưu' } });
  await visit('/app/projects/project-2/script');
  await waitFor(() => expect(screen.getByTestId('script-title')).toHaveValue('Kịch bản project-2'));
});

it('CS-FE-012: a successful Job without a matching saved Script stays in recovery, not generation-ready', async () => {
  const state = scriptState('project-1', 'empty');
  state.job = { id: 'script-job-project-1', projectId: 'project-1', state: 'SUCCEEDED', attempt: 1,
    result: { kind: 'CONTROL_SCRIPT', id: 'script-project-1', version: 1 },
    createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z' };
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByText(/đang đối chiếu bản Script được lưu/)).toBeInTheDocument();
  expect(screen.getByTestId('script-generate')).toBeDisabled();
  expect(screen.queryByTestId('script-approved')).not.toBeInTheDocument();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it.each(['QUEUED', 'RUNNING', 'FAILED_FINAL', 'CANCELLED'] as const)(
  'CS-FE-013: %s Job shows only contract-legal actions and never auto-approves', async jobStatus => {
    const state = scriptState('project-1', 'empty');
    state.job = { id: 'script-job-project-1', projectId: 'project-1', state: jobStatus, attempt: 1,
      createdAt: '2026-10-28T00:00:00.000Z', updatedAt: '2026-10-28T00:00:00.000Z' };
    const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state) : undefined);
    mountApp('/app/projects/project-1/script');
    expect(await screen.findByTestId('script-job-state')).toBeInTheDocument();
    expect((screen.getByTestId('script-generate') as HTMLButtonElement).disabled)
      .toBe(jobStatus === 'QUEUED' || jobStatus === 'RUNNING');
    expect(Boolean(screen.queryByRole('button', { name: 'Hủy Job' }))).toBe(jobStatus === 'QUEUED');
    expect(screen.queryByRole('button', { name: 'Thử lại cùng Job' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('script-approved')).not.toBeInTheDocument();
    expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
  },
);

it('CS-FE-014: historical approved Control is fetched by its version API for read-only inspection', async () => {
  const state = scriptState('project-1', 'approved');
  const approved = state.approvedScript!;
  state.script = { ...approved, id: 'script-project-1-v2', version: 2, revision: 1,
    status: 'draft', parentScriptId: approved.id, confirmedAt: undefined };
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state)
    : request.path === `/api/v1/control-scripts/${approved.id}` ? jsonResponse(approved) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-approved')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Xem Control đã lưu' }));
  expect(await screen.findByTestId('script-version-inspection')).toHaveTextContent('Phiên bản đã lưu');
  await waitFor(() => expect(requests.some(request => request.path === `/api/v1/control-scripts/${approved.id}`)).toBe(true));
  expect(screen.getByTestId('script-version-inspection')).toHaveTextContent('v1');
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it('CS-FE-015: a late save from project A never replaces project B editor state', async () => {
  let release: ((response: Response) => void) | undefined;
  mockPublicTransport(request => {
    const match = request.path.match(/^\/api\/v1\/projects\/(project-[12])\/control-script$/);
    if (match) return jsonResponse(scriptState(match[1], 'draft'));
    if (request.method === 'PUT' && request.path === '/api/v1/control-scripts/script-project-1')
      return new Promise<Response>(resolve => { release = resolve; });
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-title')).toHaveValue('Kịch bản project-1');
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Bản sửa project 1' } });
  fireEvent.click(screen.getByTestId('script-save'));
  await waitFor(() => expect(release).toBeDefined());
  await visit('/app/projects/project-2/script');
  await waitFor(() => expect(screen.getByTestId('script-title')).toHaveValue('Kịch bản project-2'));
  const old = scriptState('project-1', 'draft').script!;
  await act(async () => release!(jsonResponse({ ...old, revision: 2,
    content: { ...old.content, title: 'Bản sửa project 1' } })));
  expect(screen.getByTestId('script-title')).toHaveValue('Kịch bản project-2');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('CS-FE-016: a newer successful Job without its Script blocks edits and confirmation of the old draft', async () => {
  const state = scriptState('project-1', 'draft');
  state.job = { ...state.job!, id: 'new-script-job', result: { kind: 'CONTROL_SCRIPT', id: 'new-script', version: 2 } };
  const { requests } = mockPublicTransport(request => request.path.endsWith('/control-script') ? jsonResponse(state) : undefined);
  mountApp('/app/projects/project-1/script');
  expect(await screen.findByTestId('script-title')).toBeInTheDocument();
  fireEvent.change(screen.getByTestId('script-title'), { target: { value: 'Không được lưu bản cũ' } });
  expect(screen.getByTestId('script-save')).toBeDisabled();
  expect(screen.getByTestId('script-confirm')).toBeDisabled();
  expect(screen.getByTestId('script-generate')).toBeDisabled();
  expect(requests.filter(request => request.method !== 'GET')).toEqual([]);
});

it('CS-FE-017: removing optional camera direction saves and reconciles the returned JSON', async () => {
  let state = scriptState('project-1', 'draft');
  state.script!.content.scenes[0].cameraDirection = 'Quay chậm';
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/control-script')) return jsonResponse(state);
    if (request.method === 'PUT' && request.path === '/api/v1/control-scripts/script-project-1') {
      const body = request.body as { title: string; scenes: NonNullable<typeof state.script>['content']['scenes'] };
      state = { ...state, script: { ...state.script!, revision: 2, userEdited: true,
        content: { ...state.script!.content, title: body.title, scenes: body.scenes } } };
      return jsonResponse(state.script);
    }
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  await screen.findByTestId('script-title');
  fireEvent.change(screen.getAllByLabelText('Chuyển động máy quay')[0], { target: { value: '' } });
  fireEvent.click(screen.getByTestId('script-save'));
  await waitFor(() => expect(requests.some(request => request.method === 'PUT')).toBe(true));
  await waitFor(() => expect(screen.getByTestId('script-confirm')).toBeEnabled());
  expect(state.script?.content.scenes[0]).not.toHaveProperty('cameraDirection');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('CS-FE-018: scene split, move and removal preserve IDs, ordering and a contiguous timeline', async () => {
  let state = scriptState('project-1', 'draft');
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/control-script')) return jsonResponse(state);
    if (request.method === 'PUT' && request.path === '/api/v1/control-scripts/script-project-1') {
      const body = request.body as { title: string; scenes: NonNullable<typeof state.script>['content']['scenes'] };
      state = { ...state, script: { ...state.script!, revision: 2, userEdited: true,
        content: { ...state.script!.content, title: body.title, scenes: body.scenes } } };
      return jsonResponse(state.script);
    }
    return undefined;
  });
  mountApp('/app/projects/project-1/script');
  await screen.findByTestId('script-title');
  fireEvent.click(screen.getByRole('button', { name: 'Chia cảnh 1' }));
  expect(screen.getAllByTestId('script-scene')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Di chuyển cảnh 2 xuống' }));
  fireEvent.click(screen.getByRole('button', { name: 'Xóa cảnh 3' }));
  expect(screen.getAllByTestId('script-scene')).toHaveLength(3);
  fireEvent.click(screen.getByTestId('script-save'));
  await waitFor(() => expect(requests.some(request => request.method === 'PUT')).toBe(true));
  const body = requests.find(request => request.method === 'PUT')!.body as { scenes: NonNullable<typeof state.script>['content']['scenes'] };
  expect(new Set(body.scenes.map(scene => scene.id)).size).toBe(3);
  expect(body.scenes.map(scene => scene.order)).toEqual([0, 1, 2]);
  expect(body.scenes[0].startSeconds).toBe(0);
  expect(body.scenes[1].startSeconds).toBe(body.scenes[0].endSeconds);
  expect(body.scenes[2].startSeconds).toBe(body.scenes[1].endSeconds);
  expect(body.scenes[2].endSeconds).toBe(15);
}, 15000);
