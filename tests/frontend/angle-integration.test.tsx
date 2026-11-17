import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { angleBatchState, angleState, jsonResponse, timestamp } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';
import { useReCutStore } from '@/store/useReCutStore';
import { demoContentAngles } from '@/data/demoGeneration';
import { sameJsonSnapshot } from '@/features/creative-angle/model/snapshot-equality';

afterEach(resetBaseline);
it('selected refresh restores ONE backend decision/history, never demo/local selection', async () => {
  const value = angleBatchState('project-1', true);
  value.history = [{ ...value.candidates[1], id: 'historical-choice', generationId: 'historical-job', batch: 1 }];
  useReCutStore.setState({ selectedContentAngle: 'angle-3' });
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value) : undefined);
  mountApp('/app/projects/project-1/angles');
  await screen.findByTestId('control-script-ready');
  expect(screen.getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true')).toHaveLength(1);
  expect(screen.getAllByRole('radio')[1]).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByText('Lịch sử hướng đã xác nhận (1)')).toBeInTheDocument();
  expect(useReCutStore.getState().selectedContentAngle).toBe('angle-3');
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it.each(['profile', 'setup', 'generation', 'duplicate', 'result', 'result-version', 'readiness-only'] as const)('invalid %s context/batch cannot confirm or complete Angle', async defect => {
  const value = angleBatchState();
  if (defect === 'profile') value.candidates[0].profileId = 'another-profile';
  if (defect === 'setup') value.candidates[0].setupId = 'another-setup';
  if (defect === 'generation') value.candidates[0].generationId = 'older-job';
  if (defect === 'duplicate') value.candidates[0].id = value.candidates[1].id;
  if (defect === 'result') value.job!.result!.id = 'older-result';
  if (defect === 'result-version') value.job!.result!.version = 99;
  if (defect === 'readiness-only') value.controlScriptReady = true;
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value) : undefined);
  mountApp('/app/projects/project-1/angles');
  await screen.findByTestId('angle-heading');
  if (defect === 'readiness-only') fireEvent.click(screen.getAllByRole('radio')[0]);
  else expect(screen.getAllByRole('radio').every(r => (r as HTMLButtonElement).disabled)).toBe(true);
  expect(screen.queryByTestId('control-script-ready')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Creative Angle/ })).not.toHaveAccessibleName(/đã xác nhận/);
  if (defect !== 'readiness-only') expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it.each(['wrong-project', 'wrong-id', 'unselected', 'new-context', 'new-batch'] as const)('confirmation %s receipt/latest snapshot never advances', async defect => {
  let value = angleBatchState();
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-angles')) return jsonResponse(value);
    if (r.path.endsWith('/confirm')) {
      value = angleBatchState('project-1', true);
      const receipt = { ...value.candidates[1] };
      if (defect === 'wrong-project') receipt.projectId = 'project-2';
      if (defect === 'wrong-id') receipt.id = 'another-choice';
      if (defect === 'unselected') receipt.status = 'candidate';
      if (defect === 'new-context') value.profile = { ...value.profile, version: 2 };
      if (defect === 'new-batch') value = angleBatchState('project-1', true, 'new-job', 2);
      return jsonResponse(receipt);
    }
  });
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getAllByRole('radio')[1]); fireEvent.click(screen.getByTestId('angle-confirm'));
  await screen.findByRole('alert');
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
  expect(window.location.pathname).toBe('/app/projects/project-1/angles');
  expect(screen.queryByTestId('generation-unavailable')).not.toBeInTheDocument();
});

it('latest context changes during preflight denies stale candidate confirmation before POST', async () => {
  let newer = false;
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse({ ...angleBatchState(),
    setup: { ...angleBatchState().setup, version: newer ? 2 : 1 } }) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getAllByRole('radio')[1]); newer = true; fireEvent.click(screen.getByTestId('angle-confirm'));
  await screen.findByRole('alert');
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
  expect(window.location.pathname).toContain('/project-1/angles');
});

it('late project A confirmation cannot navigate from project B', async () => {
  let complete: ((value: Response) => void) | undefined;
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(angleBatchState(r.path.includes('/project-2/') ? 'project-2' : 'project-1'))
    : r.path.endsWith('/confirm') ? new Promise<Response>(resolve => { complete = resolve; }) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getAllByRole('radio')[1]); fireEvent.click(screen.getByTestId('angle-confirm'));
  await waitFor(() => expect(complete).toBeDefined());
  await visit('/app/projects/project-2/angles'); await screen.findByText('API hướng 1 project-2');
  await act(async () => { complete!(jsonResponse(angleBatchState('project-1', true).candidates[1])); });
  expect(window.location.pathname).toBe('/app/projects/project-2/angles');
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('duplicate generation intent is serialized, ambiguous retry reuses key, deliberate next batch gets a new key', async () => {
  let value = angleState(), attempt = 0;
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-angles')) return jsonResponse(value);
    if (r.path.endsWith('/generate')) {
      attempt++;
      if (attempt === 1) return jsonResponse({ code: 'INTERNAL_ERROR', message: 'Private SQL', details: {}, requestId: 'mock', retryable: true }, 503);
      value = angleBatchState('project-1', false, `batch-${attempt}`, attempt);
      return jsonResponse({ jobId: value.job!.id, statusUrl: `/api/v1/jobs/${value.job!.id}`, simulated: true }, 202);
    }
  });
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  fireEvent.click(screen.getByTestId('angle-generate')); fireEvent.click(screen.getByTestId('angle-generate'));
  await screen.findByRole('alert'); expect(requests.filter(r => r.path.endsWith('/generate'))).toHaveLength(1);
  expect(screen.getByRole('alert')).not.toHaveTextContent('Private SQL');
  fireEvent.click(screen.getByTestId('angle-generate'));
  await waitFor(() => expect(window.location.search).toContain('angleJob=batch-2'));
  await waitFor(() => expect(screen.getByTestId('angle-generate')).toBeEnabled());
  fireEvent.click(screen.getByTestId('angle-generate'));
  fireEvent.click(screen.getByRole('button', { name: 'Tạo lại 3 hướng', exact: true }));
  await waitFor(() => expect(window.location.search).toContain('angleJob=batch-3'));
  const writes = requests.filter(r => r.path.endsWith('/generate'));
  expect(writes).toHaveLength(3);
  expect(writes[0].headers.get('Idempotency-Key')).toBe(writes[1].headers.get('Idempotency-Key'));
  expect(writes[2].headers.get('Idempotency-Key')).not.toBe(writes[1].headers.get('Idempotency-Key'));
});

it('accepted new Angle Job reference hides old retry/cancel/generation mutations', async () => {
  const value = angleState(); value.job = { id: 'old-job', projectId: 'project-1', state: 'FAILED_RETRYABLE', attempt: 1,
    error: { code: 'INTERNAL_ERROR', message: 'Private old error', details: {}, requestId: 'mock', retryable: true }, createdAt: timestamp, updatedAt: timestamp };
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value) : undefined);
  mountApp('/app/projects/project-1/angles?angleJob=new-job'); await screen.findByTestId('angle-heading');
  expect(screen.queryByRole('button', { name: 'Thử lại cùng công việc' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Hủy công việc' })).not.toBeInTheDocument();
  expect(screen.getByTestId('angle-generate')).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra bộ đề xuất mới' }));
  await waitFor(() => expect(requests.filter(r => r.path.endsWith('/creative-angles')).length).toBeGreaterThan(1));
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('explicit demo Angle retains canonical local candidates without API calls', async () => {
  const { requests } = mockPublicTransport(); mountApp('/app/projects/demo/angles');
  await screen.findByRole('heading', { name: 'Chọn góc nội dung' });
  for (const candidate of demoContentAngles) expect(screen.getByText(candidate.title)).toBeInTheDocument();
  expect(requests).toEqual([]);
});

it('snapshot equality preserves object-order independence without accepting changed grounding', () => {
  expect(sameJsonSnapshot({ title: 'A', grounding: [{ field: 'name', value: 'B' }] }, { grounding: [{ value: 'B', field: 'name' }], title: 'A' })).toBe(true);
  expect(sameJsonSnapshot({ grounding: ['A', 'B'] }, { grounding: ['B', 'A'] })).toBe(false);
});

function restoredJob(state: 'QUEUED' | 'RUNNING' | 'FAILED_RETRYABLE' | 'FAILED_FINAL' | 'CANCELLED') {
  const value = angleState();
  value.job = { id: 'angle-job', projectId: 'project-1', state, attempt: 1, createdAt: timestamp, updatedAt: timestamp,
    ...(state === 'RUNNING' ? { stage: 'PLANNING' as const } : {}),
    ...(state.startsWith('FAILED') ? { error: { code: 'AI_PROVIDER_ERROR', message: 'Private provider trace', details: {}, requestId: 'mock', retryable: state === 'FAILED_RETRYABLE' } } : {}) };
  return value;
}
it.each(['QUEUED', 'RUNNING', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'] as const)('owned %s Job restores exact legal retry/cancel behavior without false confirmation', async status => {
  let value = restoredJob(status);
  const { requests } = mockPublicTransport(r => {
    if (r.path.endsWith('/creative-angles')) return jsonResponse(value);
    if (r.path.endsWith('/retry')) { value = restoredJob('QUEUED'); return jsonResponse(value.job); }
    if (r.path.endsWith('/cancel')) { value = restoredJob('CANCELLED'); return jsonResponse(value.job); }
  });
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-job-state');
  expect(screen.getByTestId('angle-job-state')).toHaveTextContent(status);
  expect(screen.getByTestId('angle-confirm')).toBeDisabled();
  expect(screen.queryByText('Private provider trace')).not.toBeInTheDocument();
  if (status === 'FAILED_RETRYABLE' || status === 'QUEUED') {
    const action = status === 'QUEUED' ? 'Hủy công việc' : 'Thử lại cùng công việc';
    fireEvent.click(screen.getByRole('button', { name: action }));
    await waitFor(() => expect(screen.getByTestId('angle-job-state')).toHaveTextContent(status === 'QUEUED' ? 'CANCELLED' : 'QUEUED'));
    expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
    expect(requests.find(r => r.method === 'POST')?.path).toBe(`/api/v1/jobs/angle-job/${status === 'QUEUED' ? 'cancel' : 'retry'}`);
  } else {
    expect(screen.queryByRole('button', { name: 'Hủy công việc' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại cùng công việc' })).not.toBeInTheDocument();
    expect(requests.every(r => r.method === 'GET')).toBe(true);
  }
  expect(requests.some(r => r.path.endsWith('/generate') || r.path.endsWith('/confirm'))).toBe(false);
});

it.each(['job', 'state'] as const)('fresh %s change blocks old retry command before POST', async changed => {
  let value = restoredJob('FAILED_RETRYABLE');
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value) : undefined);
  const { client } = mountApp('/app/projects/project-1/angles'); await screen.findByRole('button', { name: 'Thử lại cùng công việc' });
  const reads = requests.filter(r => r.path.endsWith('/creative-angles')).length;
  value = restoredJob(changed === 'state' ? 'RUNNING' : 'FAILED_RETRYABLE');
  if (changed === 'job') value.job!.id = 'newer-job';
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại cùng công việc' }));
  await waitFor(() => expect(requests.filter(r => r.path.endsWith('/creative-angles')).length).toBeGreaterThan(reads));
  // Wait for the preflight response to be installed; this is not an immediate no-write assertion.
  await waitFor(() => expect(screen.getByTestId('angle-job-state')).toHaveTextContent(value.job!.state));
  await waitFor(() => expect(client.getQueryData<typeof value>(['creative-angle-state', 'project-1'])?.job?.id).toBe(value.job!.id));
  await act(async () => { await Promise.resolve(); });
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
});

it.each(['id', 'project'] as const)('invalid retry receipt %s fails safely without claiming readiness', async wrong => {
  const value = restoredJob('FAILED_RETRYABLE');
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value)
    : r.path.endsWith('/retry') ? jsonResponse({ ...restoredJob('QUEUED').job!, ...(wrong === 'id' ? { id: 'other-job' } : { projectId: 'other-project' }) }) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByRole('button', { name: 'Thử lại cùng công việc' });
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại cùng công việc' }));
  await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(2));
  await waitFor(() => expect(requests.filter(r => r.method === 'POST')).toHaveLength(1));
  expect(screen.queryByTestId('control-script-ready')).not.toBeInTheDocument();
  expect(window.location.pathname).toBe('/app/projects/project-1/angles');
});

it('simulation disclosure follows persisted provenance, never hardcodes fake output for non-simulated snapshots', async () => {
  const value = angleBatchState(); value.candidates = value.candidates.map(a => ({ ...a, provenance: { ...a.provenance, simulated: false } }));
  mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading');
  expect(screen.queryByText('Đề xuất mô phỏng xác định, không phải kết quả chiến dịch thực tế.')).not.toBeInTheDocument();
  expect(screen.getByText('Đề xuất hỗ trợ sáng tạo, không phải kết quả chiến dịch hay cam kết hiệu suất.')).toBeInTheDocument();
});

it.each(['position', 'digest'] as const)('changed candidate %s on preflight cannot mutate stale choice', async changed => {
  let value = angleBatchState();
  const { requests } = mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(value) : undefined);
  mountApp('/app/projects/project-1/angles'); await screen.findByTestId('angle-heading'); fireEvent.click(screen.getAllByRole('radio')[1]);
  value = structuredClone(value);
  if (changed === 'position') { value.candidates[0].position = 2; value.candidates[1].position = 1; }
  else value.candidates[1].provenance.inputDigest = 'another-input';
  fireEvent.click(screen.getByTestId('angle-confirm')); await screen.findByRole('alert');
  expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
});
