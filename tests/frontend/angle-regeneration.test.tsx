import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { angleBatchState, angleState, jsonResponse } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

afterEach(resetBaseline);

it.each([false, true])('CA12 Cancel preserves tentative/persisted selection, batch and history (confirmed=%s)', async confirmed => {
  const current = angleBatchState('project-1', confirmed);
  current.history = [{ ...angleBatchState('project-1', true, 'previous-job').candidates[1] }];
  const original = structuredClone(current);
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(current) : undefined);
  mountApp('/app/projects/project-1/angles');
  await screen.findByTestId('angle-heading');
  if (!confirmed) fireEvent.click(screen.getAllByRole('radio')[1]);
  fireEvent.click(screen.getByTestId('angle-generate'));
  const dialog = screen.getByRole('alertdialog', { name: 'Tạo lại 3 hướng sáng tạo?' });
  expect(dialog).toHaveAccessibleDescription();
  const cancel = within(dialog).getByRole('button', { name: 'Hủy' });
  await waitFor(() => expect(cancel).toHaveFocus());
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
  fireEvent.click(cancel);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(screen.getAllByRole('radio')[1]).toHaveAttribute('aria-checked', 'true');
  expect(screen.getAllByTestId('angle-card')[0]).toHaveAttribute('data-angle-id', original.candidates[0].id);
  expect(screen.getByText('Lịch sử hướng đã xác nhận (1)')).toBeInTheDocument();
  expect(current).toEqual(original);
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
  await waitFor(() => expect(screen.getByTestId('angle-generate')).toHaveFocus());
});

it('CA12 Escape dismisses the accessible dialog and restores the regeneration trigger', async () => {
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(angleBatchState()) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getByTestId('angle-generate'));
  const dialog = screen.getByRole('alertdialog');
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  await waitFor(() => expect(screen.getByTestId('angle-generate')).toHaveFocus());
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('CA12 Confirm generates exactly one new batch, clears tentative selection and keeps history', async () => {
  let current = angleBatchState();
  const history = [angleBatchState('project-1', true, 'historical-job').candidates[1]];
  current.history = history;
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-angles')) return jsonResponse(current);
    if (r.path.endsWith('/generate')) {
      current = { ...angleBatchState('project-1', false, 'new-job', 2), history };
      return jsonResponse({ jobId: 'new-job', statusUrl: '/api/v1/jobs/new-job', simulated: true }, 202);
    }
  });
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getAllByRole('radio')[1]);
  fireEvent.click(screen.getByTestId('angle-generate'));
  const confirm = within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Tạo lại 3 hướng' });
  fireEvent.click(confirm); fireEvent.click(confirm);
  await waitFor(() => expect(screen.getAllByTestId('angle-card')[0]).toHaveAttribute('data-angle-id', 'new-job-angle-1'));
  expect(requests.filter(r => r.path.endsWith('/generate'))).toHaveLength(1);
  expect(screen.getAllByRole('radio').every(r => r.getAttribute('aria-checked') === 'false')).toBe(true);
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  expect(screen.getByText('Lịch sử hướng đã xác nhận (1)')).toBeInTheDocument();
  expect(current.history).toEqual(history);
});

it('CA12 initial generation runs immediately without a confirmation dialog', async () => {
  let current = angleState();
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-angles')) return jsonResponse(current);
    if (r.path.endsWith('/generate')) {
      current = angleBatchState();
      return jsonResponse({ jobId: current.job!.id, statusUrl: `/api/v1/jobs/${current.job!.id}`, simulated: true }, 202);
    }
  });
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getByTestId('angle-generate'));
  await waitFor(() => expect(requests.filter(r => r.path.endsWith('/generate'))).toHaveLength(1));
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  await screen.findByTestId('angle-job-state');
});

it('CA12 regeneration remains available for an unchanged outdated batch after upstream approval', async () => {
  let current = angleBatchState('project-1', true);
  const historical = current.candidates[1];
  current.setup = { ...current.setup, id: 'new-setup', version: 2 };
  current.contextCurrent = false;
  current.controlScriptReady = false;
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-angles')) return jsonResponse(current);
    if (r.path.endsWith('/generate')) {
      const next = angleBatchState('project-1', false, 'fresh-job', 2);
      current = { ...next, setup: current.setup, history: [historical],
        candidates: next.candidates.map(angle => ({ ...angle, setupId: current.setup.id })) };
      return jsonResponse({ jobId: 'fresh-job', statusUrl: '/api/v1/jobs/fresh-job', simulated: true }, 202);
    }
  });
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  fireEvent.click(screen.getByTestId('angle-generate'));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Tạo lại 3 hướng' }));
  await waitFor(() => expect(screen.getAllByTestId('angle-card')[0]).toHaveAttribute('data-angle-id', 'fresh-job-angle-1'));
  expect(requests.filter(r => r.path.endsWith('/generate'))).toHaveLength(1);
  expect(current.history).toEqual([historical]);
});

it('CA12 Script-active rejection preserves the current selection and safe error handling', async () => {
  const current = angleBatchState();
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(current)
    : r.path.endsWith('/generate') ? jsonResponse({ code: 'SCRIPT_GENERATION_ACTIVE', message: 'Private server trace',
      details: {}, requestId: 'script-active', retryable: false }, 409) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getAllByRole('radio')[1]);
  fireEvent.click(screen.getByTestId('angle-generate'));
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Tạo lại 3 hướng' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('script-active');
  expect(alert).not.toHaveTextContent('Private server trace');
  expect(screen.getAllByRole('radio')[1]).toHaveAttribute('aria-checked', 'true');
  expect(screen.getAllByTestId('angle-card')[0]).toHaveAttribute('data-angle-id', current.candidates[0].id);
  expect(screen.queryByTestId('control-script-ready')).not.toBeInTheDocument();
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
});

it.each(['profile', 'setup', 'job', 'job-state', 'batch', 'candidate', 'readiness'] as const)(
  'CA12 delayed confirmation rejects changed %s before POST', async changed => {
    let current = angleBatchState();
    const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(current) : undefined);
    const { client } = mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
    fireEvent.click(screen.getByTestId('angle-generate'));
    const dialog = screen.getByRole('alertdialog');
    current = structuredClone(current);
    if (changed === 'profile') current.profile.version++;
    if (changed === 'setup') current.setup.version++;
    if (changed === 'job') current.job!.id = 'other-job';
    if (changed === 'job-state') current.job!.state = 'RUNNING';
    if (changed === 'batch') current = angleBatchState('project-1', false, 'newer-job', 2);
    if (changed === 'candidate') current.candidates[0].candidate.title = 'Changed candidate';
    if (changed === 'readiness') current.contextCurrent = false;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tạo lại 3 hướng' }));
    await waitFor(() => expect(client.getQueryData(['creative-angle-state', 'project-1'])).toEqual(current));
    await act(async () => { await Promise.resolve(); });
    expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
    expect(window.location.pathname).toBe('/app/projects/project-1/angles');
  });
