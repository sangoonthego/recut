import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { jsonResponse, setupState } from './baseline-fixtures';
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
