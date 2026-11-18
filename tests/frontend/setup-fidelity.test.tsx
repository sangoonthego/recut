import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { creativeAngleKeys } from '@/features/creative-angle';
import { angleBatchState, jsonResponse, scriptState, setupState } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';

afterEach(resetBaseline);
it('save during project A → B cannot confirm A or navigate from B after stale save', async () => {
  let release!: (value: Response) => void;
  const { requests } = mockPublicTransport(r => r.method === 'PUT' ? new Promise<Response>(resolve => { release = resolve; }) : undefined);
  mountApp('/app/projects/project-1/creative-settings');
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-1'));
  fireEvent.change(screen.getByTestId('setup-cta-input'), { target: { value: 'A edited' } });
  fireEvent.click(screen.getByTestId('setup-continue'));
  await waitFor(() => expect(release).toBeDefined());
  await visit('/app/projects/project-2/creative-settings');
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-2'));
  await act(async () => { release(jsonResponse(setupState('project-1', false).setup)); });
  expect(requests.filter(r => r.path.endsWith('/confirm'))).toEqual([]);
  expect(window.location.pathname).toBe('/app/projects/project-2/creative-settings');
  expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-2');
});
it.each(['wrong-project', 'wrong-version', 'draft', 'latest-changed'] as const)('confirmation %s cannot advance', async mismatch => {
  let value = setupState('project-1', false); let confirmed = false;
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-setup')) {
      if (r.method === 'PUT') return jsonResponse(value.setup);
      if (confirmed) return jsonResponse(mismatch === 'latest-changed' ? { ...value, setup: { ...value.setup!, status: 'approved', version: 2 }, creativeAngleReady: true } : { ...value, creativeAngleReady: true });
      return jsonResponse(value);
    }
    if (r.path.endsWith('/confirm')) {
      confirmed = true;
      value = { ...value, setup: { ...value.setup!, status: 'approved' }, creativeAngleReady: true };
      return jsonResponse({ ...value.setup!, ...(mismatch === 'wrong-project' ? { projectId: 'other' } : mismatch === 'wrong-version' ? { version: 2 } : mismatch === 'draft' ? { status: 'draft' } : {}) });
    }
  });
  mountApp('/app/projects/project-1/creative-settings');
  await screen.findByTestId('setup-cta-input');
  fireEvent.click(screen.getByTestId('setup-continue'));
  await waitFor(() => expect(confirmed).toBe(true));
  await waitFor(() => expect(screen.getByTestId('setup-continue')).toBeEnabled());
  expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
  if (mismatch === 'latest-changed') expect(requests.filter(r => r.path.endsWith('/creative-setup') && r.method === 'GET').length).toBeGreaterThan(1);
  expect(window.location.pathname).toBe('/app/projects/project-1/creative-settings');
});
it('approved refresh renders valid custom duration and tone exactly, CTA edit preserves nested voice', async () => {
  let value = setupState(); value.setup = { ...value.setup!, durationSeconds: 300, tone: 'x'.repeat(64), voiceConfig: { pronunciation: { terms: ['A'] }, speed: 0.9 } };
  const { requests } = mockPublicTransport(r => {
    if (!r.path.endsWith('/creative-setup')) return;
    if (r.method === 'PUT') { value = { ...value, setup: { ...value.setup!, ...(r.body as object), version: 2, status: 'draft' } }; return jsonResponse(value.setup); }
    return jsonResponse(value);
  });
  const mounted = mountApp('/app/projects/project-1/creative-settings');
  await waitFor(() => expect(screen.getByTestId('setup-duration-current')).toHaveTextContent('300s'));
  expect(screen.getByTestId('setup-tone-current')).toHaveTextContent('x'.repeat(64));
  fireEvent.change(screen.getByTestId('setup-cta-input'), { target: { value: 'CTA only' } });
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(requests.find(r => r.method === 'PUT')?.body).toMatchObject({ durationSeconds: 300, tone: 'x'.repeat(64), voiceConfig: { pronunciation: { terms: ['A'] }, speed: 0.9 } }));
  mounted.unmount(); mountApp('/app/projects/project-1/creative-settings');
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA only'));
  expect(screen.getByTestId('setup-duration-current')).toHaveTextContent('300s');
});

it.each(['timeout', 'offline'] as const)('CS-14 failed Setup save (%s) preserves edits and can retry the same payload', async failure => {
  let state = setupState('project-1', false);
  let saves = 0;
  const { requests } = mockPublicTransport(request => {
    if (!request.path.endsWith('/creative-setup')) return;
    if (request.method === 'GET') return jsonResponse(state);
    if (request.method !== 'PUT') return;
    if (++saves === 1) {
      if (failure === 'offline') return Promise.reject(new TypeError('private transport detail'));
      return jsonResponse({ code: 'TIMEOUT', message: 'private transport detail', details: {},
        requestId: 'setup-timeout', retryable: true }, 504);
    }
    state = { ...state, setup: { ...state.setup!, ...(request.body as object), status: 'draft' } };
    return jsonResponse(state.setup);
  });
  mountApp('/app/projects/project-1/creative-settings');
  const cta = await screen.findByTestId('setup-cta-input');
  const notes = screen.getByTestId('setup-notes-input');
  const save = screen.getByTestId('setup-save-draft');
  fireEvent.change(cta, { target: { value: 'CTA to preserve' } });
  fireEvent.change(notes, { target: { value: 'Notes to preserve' } });
  fireEvent.click(save);
  expect(await screen.findByText('Chưa thể lưu thiết lập')).toBeVisible();
  expect(await screen.findByText(failure === 'offline' ? /Không thể kết nối tới máy chủ.*thử lại/i
    : /Yêu cầu mất quá nhiều thời gian.*thử lại/i)).toBeVisible();
  expect(screen.queryByText(/private transport detail/)).not.toBeInTheDocument();
  expect(cta).toHaveValue('CTA to preserve');
  expect(notes).toHaveValue('Notes to preserve');
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  await waitFor(() => expect(saves).toBe(2));
  await waitFor(() => expect(save).toBeEnabled());
  const writes = requests.filter(request => request.method === 'PUT');
  expect(writes).toHaveLength(2);
  expect(writes[0].body).toMatchObject({ cta: 'CTA to preserve', notes: 'Notes to preserve' });
  expect(writes[1].body).toEqual(writes[0].body);
  expect(requests.filter(request => request.path.endsWith('/confirm'))).toHaveLength(0);
});

it('CS-08 oversized notes block locally and corrected notes retain safe server-error handling', async () => {
  const { requests } = mockPublicTransport(request => request.method === 'PUT'
    ? jsonResponse({ code: 'VALIDATION_ERROR', message: 'private validation detail', details: {},
      requestId: 'setup-validation', retryable: false }, 422) : undefined);
  mountApp('/app/projects/project-1/creative-settings');
  const notes = await screen.findByTestId('setup-notes-input');
  const originalNotes = (notes as HTMLTextAreaElement).value;
  const oversized = 'a'.repeat(2001);
  fireEvent.change(notes, { target: { value: oversized } });
  expect(screen.getByTestId('setup-notes-error')).toBeVisible();
  expect(screen.getByTestId('setup-save-draft')).toBeDisabled();
  expect(screen.getByTestId('setup-continue')).toBeDisabled();
  expect(notes).toHaveValue(oversized);
  expect(requests.filter(request => request.method === 'PUT')).toHaveLength(0);
  fireEvent.change(notes, { target: { value: originalNotes } });
  expect(screen.queryByTestId('setup-notes-error')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  expect(await screen.findByText('Chưa thể lưu thiết lập')).toBeVisible();
  expect(await screen.findByText(/Mã hỗ trợ: setup-validation/)).toBeVisible();
  expect(screen.queryByText(/private validation detail/)).not.toBeInTheDocument();
  expect(notes).toHaveValue(originalNotes);
  expect(requests.filter(request => request.method === 'PUT').map(request => request.body))
    .toEqual([expect.objectContaining({ notes: originalNotes })]);
  expect(requests.filter(request => request.path.endsWith('/confirm'))).toHaveLength(0);
});

async function approveRevisedSetupWithCachedAngle(pauseAngleRefresh = false) {
  const projectId = 'project-1';
  const angleUrl = `/app/projects/${projectId}/angles`;
  const priorAngle = angleBatchState(projectId, true);
  const originalSetup = priorAngle.setup;
  const draft = { ...originalSetup, id: 'revised-setup', version: 2, status: 'draft' as const, cta: 'Revised CTA' };
  const approved = { ...draft, status: 'approved' as const };
  const staleAngle = { ...priorAngle, setup: approved, contextCurrent: false, controlScriptReady: false };
  let setup = setupState(projectId);
  let angleRefreshStarted = false;
  let releaseAngleRefresh!: () => void;
  const angleRefresh = new Promise<void>(resolve => { releaseAngleRefresh = resolve; });
  const { requests } = mockPublicTransport(request => {
    if (request.path.endsWith('/creative-angles')) {
      if (setup.setup !== approved) return jsonResponse(priorAngle);
      if (!pauseAngleRefresh) return jsonResponse(staleAngle);
      angleRefreshStarted = true;
      return angleRefresh.then(() => jsonResponse(staleAngle));
    }
    if (request.path.endsWith('/control-script')) return jsonResponse(scriptState(projectId, 'empty'));
    if (request.path.endsWith('/creative-setup')) {
      if (request.method === 'GET') return jsonResponse(setup);
      expect(request.body).toMatchObject({ cta: draft.cta });
      setup = { projectId, setup: draft, versions: [draft, originalSetup], creativeAngleReady: false };
      return jsonResponse(draft);
    }
    if (request.path === `/api/v1/creative-setups/${draft.id}/confirm`) {
      setup = { projectId, setup: approved, versions: [approved, { ...originalSetup, status: 'superseded' }], creativeAngleReady: true };
      return jsonResponse(approved);
    }
  });
  const { client } = mountApp(angleUrl);
  // Match the production freshness window, which the ordinary test harness omits.
  client.setQueryDefaults(creativeAngleKeys.state(projectId), { staleTime: 15_000, refetchOnWindowFocus: false });
  await screen.findByTestId('control-script-ready');
  expect(screen.getByTestId('angle-confirm')).toBeEnabled();
  await visit(`/app/projects/${projectId}/creative-settings`);
  const cta = await screen.findByTestId('setup-cta-input');
  await waitFor(() => expect(cta).toHaveValue(originalSetup.cta));
  fireEvent.change(cta, { target: { value: draft.cta } });
  fireEvent.click(screen.getByTestId('setup-continue'));
  if (pauseAngleRefresh) {
    await waitFor(() => expect(angleRefreshStarted || window.location.pathname === angleUrl).toBe(true));
    expect(client.getQueryData(creativeAngleKeys.state(projectId))).toBeUndefined();
    expect(screen.queryByTestId('control-script-ready')).not.toBeInTheDocument();
    expect(angleRefreshStarted).toBe(true);
    await act(async () => { releaseAngleRefresh(); });
  }
  await waitFor(() => expect(window.location.pathname).toBe(angleUrl));
  await screen.findByTestId('angle-heading');
  return { angleUrl, requests, priorAngle, approved };
}

it('CS-07 Setup approval refreshes a warm Angle cache before presenting current readiness', async () => {
  const { approved } = await approveRevisedSetupWithCachedAngle(true);
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  expect(screen.queryByTestId('control-script-ready')).not.toBeInTheDocument();
  expect(screen.getByTestId('angle-context')).toHaveTextContent(`Thiết lập v${approved.version}`);
  expect(screen.getByTestId('angle-context')).toHaveTextContent(approved.cta);
  expect(screen.getByRole('button', { name: /Script & Storyboard/ })).toBeDisabled();
});

it('CA-13 the prior selected Angle remains readable but cannot be selected or confirmed under the revised Setup', async () => {
  const { angleUrl, requests, priorAngle } = await approveRevisedSetupWithCachedAngle();
  const prior = priorAngle.candidates.find(candidate => candidate.status === 'selected')!;
  const retainedCard = screen.getAllByTestId('angle-card').find(card => card.dataset.angleId === prior.id)!;
  const priorRadio = within(retainedCard).getByRole('radio');
  expect(priorRadio).toHaveAttribute('aria-checked', 'false');
  expect(priorRadio).toBeDisabled();
  expect(within(retainedCard).getByText('Lựa chọn đã lưu · chỉ để tham khảo')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('Bối cảnh đã thay đổi');
  const confirm = screen.getByTestId('angle-confirm');
  expect(confirm).toBeDisabled();
  fireEvent.click(confirm);
  expect(requests.some(request => request.method === 'POST' && request.path.includes('/creative-angles/'))).toBe(false);
  expect(window.location.pathname).toBe(angleUrl);
  expect(screen.getByTestId('angle-generate')).toBeEnabled();
});
