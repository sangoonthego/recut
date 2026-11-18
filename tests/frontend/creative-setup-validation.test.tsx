import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { creativeSetupInputFromView, creativeSetupWorkspaceView } from '@/features/creative-setup';
import { setupState, jsonResponse } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';
import { toast } from 'sonner';
import type { SuiteConfig } from '../e2e/creative-setup-suite-data';

let directory: string;
let config: SuiteConfig;
beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'recut-setup-validation-'));
  const output = path.join(directory, 'config.json');
  execFileSync(process.env.RECUT_CS_PYTHON ?? 'python', ['scripts/testing/creative-setup/export-data.py',
    'tests/fixtures/creative-setup/Creative_Setup_Test_Data.xlsx', output], { timeout: 30000 });
  config = JSON.parse(fs.readFileSync(output, 'utf8')) as SuiteConfig;
}, 30000);
afterEach(resetBaseline);
afterAll(() => {
  if (!directory) return;
  const resolved = fs.realpathSync(directory);
  if (path.dirname(resolved) !== fs.realpathSync(os.tmpdir()) || !path.basename(resolved).startsWith('recut-setup-validation-')
    || fs.lstatSync(directory).isSymbolicLink()) throw Error('Unexpected validation fixture directory');
  fs.rmSync(resolved, { recursive: true });
});

function mountDraft() {
  let current = setupState('project-1', false);
  current = { ...current, setup: { ...current.setup!, ...config.suite.data.base } };
  const { requests } = mockPublicTransport(request => {
    if (!request.path.endsWith('/creative-setup')) return;
    if (request.method === 'GET') return jsonResponse(current);
    if (request.method === 'PUT') {
      current = { ...current, setup: { ...current.setup!, ...(request.body as object), status: 'draft' } };
      return jsonResponse(current.setup);
    }
  });
  mountApp('/app/projects/project-1/creative-settings');
  return requests;
}

it.each(['platform', 'objective', 'duration'] as const)('CS-11 blank %s blocks writes and correction restores Save', async field => {
  const requests = mountDraft();
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue(config.suite.data.base.cta));
  fireEvent.click(screen.getByTestId(`setup-${field}-clear`));
  expect(screen.getByTestId(`setup-${field}-error`)).toHaveAttribute('role', 'alert');
  expect(screen.getByTestId(`setup-${field}-group`)).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByTestId('setup-save-draft')).toBeDisabled();
  expect(screen.getByTestId('setup-continue')).toBeDisabled();
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  fireEvent.click(screen.getByTestId('setup-continue'));
  expect(requests.filter(request => request.method !== 'GET')).toHaveLength(0);
  const input = config.suite.data.base;
  const value = field === 'duration' ? input.durationSeconds + 's' : input[field];
  fireEvent.click(screen.getByRole('button', { name: value, exact: true }));
  expect(screen.queryByTestId(`setup-${field}-error`)).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(requests.filter(request => request.method === 'PUT')).toHaveLength(1));
  expect(requests.find(request => request.method === 'PUT')?.body).toMatchObject(input);
});

it('CS-08 retains oversized notes, blocks writes and saves the corrected boundary', async () => {
  const requests = mountDraft();
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue(config.suite.data.base.cta));
  const limits = config.suite.data.limits;
  const notes = screen.getByTestId('setup-notes-input');
  const oversized = limits.character.repeat(limits.oversizedNotes);
  fireEvent.change(notes, { target: { value: oversized } });
  expect(screen.getByTestId('setup-notes-error')).toHaveAttribute('role', 'alert');
  expect(notes).toHaveAttribute('aria-describedby', expect.stringContaining('setup-notes-error'));
  expect(notes).toHaveValue(oversized);
  expect(screen.getByTestId('setup-save-draft')).toBeDisabled();
  expect(screen.getByTestId('setup-continue')).toBeDisabled();
  expect(requests.filter(request => request.method === 'PUT')).toHaveLength(0);
  const boundary = limits.character.repeat(limits.maxNotes);
  fireEvent.change(notes, { target: { value: boundary } });
  expect(screen.queryByTestId('setup-notes-error')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(requests.find(request => request.method === 'PUT')?.body).toMatchObject({ notes: boundary }));
});

it.each(['platform', 'objective', 'duration'] as const)('CS-11 mapper rejects blank %s before transport', field => {
  const state = setupState('project-1', false);
  state.setup = { ...state.setup!, ...config.suite.data.base };
  const view = creativeSetupWorkspaceView(state)!;
  expect(() => creativeSetupInputFromView({ ...view, [field]: '' })).toThrow();
});

it('CS-13 acknowledges every Save with one project-scoped success notification, including notes-only edits', async () => {
  const success = vi.spyOn(toast, 'success');
  const requests = mountDraft();
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue(config.suite.data.base.cta));
  for (const cta of ['First saved CTA', 'Second saved CTA']) {
    fireEvent.change(screen.getByTestId('setup-cta-input'), { target: { value: cta } });
    fireEvent.click(screen.getByTestId('setup-save-draft'));
    await waitFor(() => expect(success).toHaveBeenCalledTimes(cta.startsWith('First') ? 1 : 2));
    expect(success).toHaveBeenLastCalledWith(expect.stringContaining('Đã lưu thiết lập creative'),
      { id: 'creative-setup-save-project-1', description: cta });
  }
  fireEvent.change(screen.getByTestId('setup-notes-input'), { target: { value: 'Notes-only update' } });
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(success).toHaveBeenCalledTimes(3));
  expect(success.mock.calls.map(call => call[1]?.id)).toEqual(Array(3).fill('creative-setup-save-project-1'));
  expect(requests.filter(request => request.method === 'PUT')).toHaveLength(3);
  expect(requests.filter(request => request.method === 'PUT').at(-1)?.body)
    .toMatchObject({ cta: 'Second saved CTA', notes: 'Notes-only update' });
  expect(screen.getByTestId('setup-save-draft')).toBeEnabled();
  await waitFor(() => expect(document.querySelector('[data-sonner-toast][role="status"]'))
    .toHaveAttribute('aria-live', 'polite'));
});

it('CS-13 keeps project feedback separate and retains friendly errors, edits and a retry', async () => {
  const success = vi.spyOn(toast, 'success');
  const error = vi.spyOn(toast, 'error');
  let rejectSave = false;
  mockPublicTransport(request => {
    const match = request.path.match(/\/projects\/([^/]+)\/creative-setup$/);
    if (!match) return;
    const current = setupState(match[1], false);
    if (request.method === 'GET') return jsonResponse(current);
    if (request.method === 'PUT') {
      if (rejectSave) return jsonResponse({ error: { code: 'INTERNAL_ERROR', message: 'private exception' } }, 500);
      return jsonResponse({ ...current.setup!, ...(request.body as object), status: 'draft' });
    }
  });
  mountApp('/app/projects/project-1/creative-settings');
  await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toBeEnabled());
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(success).toHaveBeenCalledTimes(1));
  await visit('/app/projects/project-2/creative-settings');
  await waitFor(() => expect(screen.getByTestId('setup-save-draft')).toBeEnabled());
  fireEvent.change(screen.getByTestId('setup-cta-input'), { target: { value: 'Retry CTA' } });
  rejectSave = true;
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
  expect(success).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(error.mock.calls)).not.toContain('private exception');
  expect(error.mock.calls[0][1]?.id).toBeUndefined();
  expect(screen.getByTestId('setup-cta-input')).toHaveValue('Retry CTA');
  rejectSave = false;
  fireEvent.click(screen.getByTestId('setup-save-draft'));
  await waitFor(() => expect(success).toHaveBeenCalledTimes(2));
  expect(success.mock.calls.map(call => call[1]?.id))
    .toEqual(['creative-setup-save-project-1', 'creative-setup-save-project-2']);
  expect(success.mock.calls[1][1]?.description).toBe('Retry CTA');
});

