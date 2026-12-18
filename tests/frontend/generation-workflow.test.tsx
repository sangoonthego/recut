import React, { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GenerationStepper } from '@/components/projects/GenerationStepper';
import { GenerationWorkflowShell } from '@/app/layouts/GenerationWorkflowShell';
import { CreativeSettingsPage } from '@/features/creative-setup';
import { AnalyzePage } from '@/features/product';
import { ProductStageRedirect } from '@/features/product';
import { facts, setup } from '../fixtures/creative-angle';
import { productState } from './baseline-fixtures';

const provenance = { provider: 'deterministic-local', modelVersion: '1', promptVersion: 'none', configurationVersion: '1', inputDigest: 'fixture', simulated: true, createdAt: setup.createdAt };
const profile = { id: 'profile-1', projectId: 'project-1', productId: 'product-1', version: 1, status: 'approved', facts, provenance };
const product = { ...productState().product, id: 'product-1', name: facts.name, brand: facts.brand, category: facts.category };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });
function wrapper(path = '/app/projects/project-1/creative-settings') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}>{children}</MemoryRouter></QueryClientProvider>;
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('has exactly five visible stages and does not infer completion from the current route', () => {
  render(<GenerationStepper projectId="project-1" currentStep={3} completedSteps={[]} enabledSteps={[1]} />, { wrapper: wrapper() });
  expect(screen.getAllByRole('button')).toHaveLength(5);
  for (const label of ['Sản phẩm', 'Thiết lập creative', 'Creative Angle', 'Script & Storyboard', 'Biến thể']) expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
  expect(screen.queryByText('Hồ sơ sản phẩm')).not.toBeInTheDocument();
  expect(screen.queryByText('Review')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /đã xác nhận/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Creative Angle/ })).toHaveAttribute('aria-current', 'step');
  expect(screen.getByRole('button', { name: /Script & Storyboard/ })).toBeDisabled();
});

it('shell readiness comes from confirmed backend artifacts, not the Angle URL', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => Promise.resolve(json(url.endsWith('/product-profile')
    ? { product, profile } : { projectId: 'project-1', setup: { ...setup, status: 'draft' }, versions: [], creativeAngleReady: false }))));
  render(<GenerationWorkflowShell projectId="project-1" slug="angles"><p>Workspace</p></GenerationWorkflowShell>, { wrapper: wrapper() });
  await waitFor(() => expect(screen.getByRole('button', { name: /Sản phẩm — đã xác nhận/ })).toBeEnabled());
  expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeEnabled();
  expect(screen.getByRole('button', { name: /Thiết lập creative/ })).not.toHaveAccessibleName(/đã xác nhận/);
  expect(screen.getByRole('button', { name: /Creative Angle/ })).toBeDisabled();
});

it('shell rejects an approved Setup from another project despite a true readiness flag', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => Promise.resolve(json(url.endsWith('/product-profile')
    ? { product, profile } : { projectId: 'project-1', setup: { ...setup, projectId: 'project-2', status: 'approved' }, versions: [], creativeAngleReady: true }))));
  render(<GenerationWorkflowShell projectId="project-1" slug="angles"><p>Workspace</p></GenerationWorkflowShell>, { wrapper: wrapper() });
  await waitFor(() => expect(screen.getByRole('button', { name: /Sản phẩm — đã xác nhận/ })).toBeEnabled());
  expect(screen.getByRole('button', { name: /Creative Angle/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Thiết lập creative/ })).not.toHaveAccessibleName(/đã xác nhận/);
});

it('DIRECT_COMPONENT synthetic Analyze→review wiring confirms once; not actual App router proof', async () => {
  let status = 'draft';
  const fetchMock = vi.fn().mockImplementation((url: string) => {
    if (url.endsWith('/product-media')) return Promise.resolve(json({ items: [] }));
    if (url.endsWith('/confirm')) { status = 'approved'; return Promise.resolve(json({ ...profile, status })); }
    return Promise.resolve(json({ product, profile: { ...profile, status } }));
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<Routes>
    <Route path="/app/projects/:projectId/analyze" element={<ProductStageRedirect />} />
    <Route path="/app/projects/:projectId/product" element={<AnalyzePage />} />
    <Route path="/app/projects/:projectId/creative-settings" element={<h1>Next Setup</h1>} />
  </Routes>, { wrapper: wrapper('/app/projects/project-1/analyze') });
  await screen.findByTestId('product-profile-heading');
  expect(screen.getByTestId('product-profile-heading')).toHaveTextContent('Sản phẩm');
  expect(screen.getAllByTestId('profile-confirm')).toHaveLength(1);
  expect(screen.queryByText('4.8 / 5.0')).not.toBeInTheDocument();
  expect(screen.getByText(/Chưa có review khách hàng/)).toBeInTheDocument();
  expect(await screen.findByText(/Chưa có hình ảnh sản phẩm được lưu/)).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('profile-confirm'));
  await screen.findByRole('heading', { name: 'Next Setup' });
  expect(status).toBe('approved');
  expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/confirm'))).toHaveLength(1);
});

it('Setup keeps edits made during save/confirm and does not navigate with the old submitted revision', async () => {
  let persisted = { ...setup, status: 'draft', cta: 'Original CTA' };
  let finishSave: ((response: Response) => void) | undefined;
  const submitted: string[] = [];
  const fetchMock = vi.fn().mockImplementation((url: string, options: RequestInit) => {
    if (url.endsWith('/product-profile')) return Promise.resolve(json({ product, profile }));
    if (options.method === 'PUT') {
      const input = JSON.parse(options.body as string);
      submitted.push(input.cta);
      persisted = { ...persisted, ...input, status: 'draft' };
      if (submitted.length === 1) return new Promise<Response>(resolve => { finishSave = resolve; });
      return Promise.resolve(json(persisted));
    }
    if (url.endsWith('/confirm')) { persisted = { ...persisted, status: 'approved' }; return Promise.resolve(json(persisted)); }
    return Promise.resolve(json({ projectId: 'project-1', setup: persisted, versions: [persisted], creativeAngleReady: persisted.status === 'approved' }));
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<Routes>
    <Route path="/app/projects/:projectId/creative-settings" element={<CreativeSettingsPage />} />
    <Route path="/app/projects/:projectId/angles" element={<h1>Next Angles</h1>} />
  </Routes>, { wrapper: wrapper() });
  const cta = await screen.findByTestId('setup-cta-input');
  await waitFor(() => expect(cta).toHaveValue('Original CTA'));
  expect(screen.queryByTestId('setup-confirm')).not.toBeInTheDocument();
  fireEvent.change(cta, { target: { value: 'Submitted CTA' } });
  fireEvent.click(screen.getByTestId('setup-continue'));
  await waitFor(() => expect(finishSave).toBeDefined());
  fireEvent.change(cta, { target: { value: 'Newer CTA' } });
  await act(async () => { finishSave!(json(persisted)); });
  await waitFor(() => expect(screen.getByTestId('setup-continue')).toBeEnabled());
  expect(cta).toHaveValue('Newer CTA');
  expect(screen.queryByRole('heading', { name: 'Next Angles' })).not.toBeInTheDocument();
  expect(screen.queryByTestId('angle-ready-badge')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId('setup-continue'));
  await screen.findByRole('heading', { name: 'Next Angles' });
  expect(submitted).toEqual(['Submitted CTA', 'Newer CTA']);
  expect(persisted.cta).toBe('Newer CTA');
});

it('starts upstream stage reads in parallel on deep workflow entry while retaining strict readiness gates', async () => {
  const started: string[] = [];
  const resolvers: Array<() => void> = [];
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
    started.push(new URL(url, 'http://localhost').pathname);
    return new Promise<Response>(resolve => {
      resolvers.push(() => resolve(json(
        url.endsWith('/product-profile') ? { product, profile: { ...profile, status: 'draft' } }
          : url.endsWith('/creative-setup') ? { projectId: 'project-1', setup: { ...setup, status: 'approved' }, versions: [], creativeAngleReady: true }
            : { projectId: 'project-1', profile, setup, candidates: [], history: [], contextCurrent: false, controlScriptReady: false },
      )));
    });
  }));
  render(<GenerationWorkflowShell projectId="project-1" slug="script"><p>Script Workspace</p></GenerationWorkflowShell>, {
    wrapper: wrapper('/app/projects/project-1/script'),
  });
  await waitFor(() => expect(started).toEqual([
    '/api/v1/projects/project-1/product-profile',
    '/api/v1/projects/project-1/creative-setup',
    '/api/v1/projects/project-1/creative-angles',
  ]));
  await act(async () => { for (const done of resolvers) done(); });
  expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeDisabled();
  expect(screen.getByRole('button', { name: /Creative Angle/ })).toBeDisabled();
});

it('triggers stage preload intent only for enabled stepper buttons', () => {
  const onStageIntent = vi.fn();
  render(
    <GenerationStepper projectId="project-1" currentStep={1} completedSteps={[1]} enabledSteps={[1, 2]} onStageIntent={onStageIntent} />,
    { wrapper: wrapper() },
  );
  fireEvent.mouseEnter(screen.getByRole('button', { name: /Creative Angle/ }));
  expect(onStageIntent).not.toHaveBeenCalled();
  fireEvent.mouseEnter(screen.getByRole('button', { name: /Thiết lập creative/ }));
  expect(onStageIntent).toHaveBeenCalledWith('creative-settings');
});
