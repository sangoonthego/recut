import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthPort } from '@/features/auth/model/auth-port';
import { useReCutStore } from '@/store/useReCutStore';
import { demoContentAngles, demoGenerationVariants } from '@/data/demoGeneration';
import { demoHypotheses } from '@/data/demoHypotheses';
import { angleState, angleBatchState, jobState, jsonResponse, productState, scriptState, setupState } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';

afterEach(resetBaseline);
describe('Actual App router (never a replacement route table)', () => {
  it.each([[false, '/app'], [true, '/app'], [false, '/app/projects/demo/product']] as const)(
    'logout works with sidebar collapsed=%s at %s and requires login after reload', async (collapsed, path) => {
    vi.stubEnv('DEV', true);
    localStorage.setItem('recut-sidebar-collapsed', String(collapsed));
    mockPublicTransport(r => r.path === '/api/v1/projects' ? jsonResponse({ items: [], nextCursor: null }) : undefined);
    const view = mountApp(path);
    expect(screen.queryByRole('button', { name: 'Tài khoản & Cài đặt' })).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: /^Hồ sơ người dùng/ });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    const logout = await screen.findByRole('menuitem', { name: 'Đăng xuất' });
    expect(logout).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(logout);
    await waitFor(() => expect(window.location.pathname).toBe('/auth'));
    await screen.findByRole('button', { name: 'Continue with Google' });
    await visit('/app');
    await waitFor(() => expect(window.location.pathname).toBe('/auth'));
    view.unmount();
    mountApp('/app');
    await waitFor(() => expect(window.location.pathname).toBe('/auth'));
    fireEvent.click(await screen.findByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => expect(window.location.pathname).toBe('/app'));
    await screen.findByRole('heading', { name: 'Bạn muốn bắt đầu từ đâu?' });
  }, 60000);

  it.each(['/app/projects/demo/upload', '/app/projects/demo/product'])('R01 CURRENT_BEHAVIOR %s opens Product input without backend creation', async path => {
    const { requests } = mockPublicTransport(); mountApp(path);
    await screen.findByTestId('product-manual-mode');
    expect(window.location.pathname).toBe('/app/projects/demo/product');
    expect(requests).toEqual([]);
  });
  it('R02 ACCEPTANCE FE-DEFECT-004 real existing Product restores persisted review', async () => {
    const { requests } = mockPublicTransport(); mountApp('/app/projects/project-1/product');
    await screen.findByTestId('product-profile-heading');
    expect(screen.queryByTestId('product-manual-mode')).not.toBeInTheDocument();
    expect(requests.some(r => r.path.endsWith('/product-profile'))).toBe(true);
    expect(requests.every(r => r.method === 'GET')).toBe(true);
  });
  it('R03 VERIFIED_PASS explicit legacy review uses real Profile, confirm once then actual Setup', async () => {
    let approved = false;
    const { requests } = mockPublicTransport(r => {
      if (r.path.endsWith('/product-profile')) return jsonResponse(productState('project-1', approved));
      if (r.path.endsWith('/confirm')) { approved = true; return jsonResponse(productState().profile); }
    });
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('product-profile-heading');
    expect(screen.getByTestId('profile-status')).toHaveAttribute('data-status', 'draft');
    expect(screen.getByText(/Chưa có review khách hàng/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('profile-confirm'));
    await act(async () => { await vi.dynamicImportSettled(); });
    await screen.findByTestId('setup-heading');
    expect(window.location.pathname).toBe('/app/projects/project-1/creative-settings');
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
  });
  it('R03 ACCEPTANCE FE-DEFECT-004 Analyze redirect preserves legacy review', async () => {
    mockPublicTransport(); mountApp('/app/projects/project-1/analyze?review=legacy');
    await screen.findByTestId('product-profile-heading');
    expect(window.location.pathname + window.location.search).toBe('/app/projects/project-1/product?review=legacy');
  });
  it('R04/S01/CS07 VERIFIED_PASS real project switching uses separate Query keys and resets dirty Setup', async () => {
    mockPublicTransport(); const { client } = mountApp('/app/projects/project-1/creative-settings');
    const first = await screen.findByTestId('setup-cta-input');
    await waitFor(() => expect(first).toHaveValue('CTA project-1'));
    fireEvent.change(first, { target: { value: 'Unsaved project 1' } });
    await visit('/app/projects/project-2/creative-settings');
    await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-2'));
    expect(client.getQueryData(['creative-setup-state', 'project-1'])).toMatchObject({ projectId: 'project-1' });
    expect(client.getQueryData(['creative-setup-state', 'project-2'])).toMatchObject({ projectId: 'project-2' });
    await visit('/app/projects/project-1/creative-settings');
    await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-1'));
  });
  it('CS05 VERIFIED_PASS actual Setup background refetch preserves dirty draft', async () => {
    let cta = 'Server first';
    mockPublicTransport(r => r.path.endsWith('/creative-setup') ? jsonResponse({ ...setupState(), setup: { ...setupState().setup!, cta } }) : undefined);
    const { client } = mountApp('/app/projects/project-1/creative-settings');
    await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('Server first'));
    fireEvent.change(screen.getByTestId('setup-cta-input'), { target: { value: 'Dirty draft' } });
    cta = 'Server refetched';
    await act(async () => { await client.invalidateQueries({ queryKey: ['creative-setup-state', 'project-1'] }); });
    expect(screen.getByTestId('setup-cta-input')).toHaveValue('Dirty draft');
  });
  it('S06 ACCEPTANCE FE-DEFECT-018 Profile background refetch preserves open dirty draft', async () => {
    let name = 'Original name';
    mockPublicTransport(r => {
      if (!r.path.endsWith('/product-profile')) return;
      const state = productState(); state.product.name = name; state.profile!.facts.name = name;
      return jsonResponse(state);
    });
    const { client } = mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('product-profile-heading');
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa tên sản phẩm' }));
    const dialog = screen.getByRole('dialog');
    const input = within(dialog).getAllByRole('textbox')[0];
    fireEvent.change(input, { target: { value: 'Unsaved user edit' } });
    name = 'Refetched name';
    await act(async () => { await client.invalidateQueries({ queryKey: ['product-profile-state', 'project-1'] }); });
    expect(input).toHaveValue('Unsaved user edit');
  });
  it('R04/S02 VERIFIED_PASS demo Setup does not fetch or inherit real approval', async () => {
    const { requests } = mockPublicTransport(); mountApp('/app/projects/demo/creative-settings');
    await screen.findByTestId('setup-heading');
    expect(requests).toEqual([]);
    await visit('/app/projects/project-1/creative-settings');
    await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-1'));
    expect(requests.some(r => r.path.includes('/project-1/'))).toBe(true);
  });
  it('R05/S08 ACCEPTANCE FE-DEFECT-005 actual real Angle uses three API candidates and ONE explicit confirmation', async () => {
    let value = angleBatchState();
    const { requests } = mockPublicTransport(r => {
      if (r.path.endsWith('/creative-angles')) return jsonResponse(value);
      if (r.path.endsWith('/control-script')) return jsonResponse(scriptState('project-1', 'empty'));
      if (r.path.endsWith('/confirm')) { value = angleBatchState('project-1', true); return jsonResponse(value.candidates[1]); }
    });
    mountApp('/app/projects/project-1/angles');
    await screen.findByTestId('angle-heading');
    expect(screen.getAllByTestId('angle-card')).toHaveLength(3);
    for (const angle of demoContentAngles) expect(screen.queryByText(angle.title)).not.toBeInTheDocument();
    expect(screen.getByTestId('angle-confirm')).toBeDisabled();
    fireEvent.click(screen.getAllByRole('radio')[1]);
    expect(requests.filter(r => r.method === 'POST')).toHaveLength(0);
    fireEvent.click(screen.getByTestId('angle-confirm'));
    fireEvent.click(screen.getByTestId('angle-confirm'));
    await waitFor(() => expect(window.location.pathname).toBe('/app/projects/project-1/script'));
    expect(requests.filter(r => r.method === 'POST')).toHaveLength(1);
    expect(requests.find(r => r.method === 'POST')?.path).toBe('/api/v1/creative-angles/angle-job-project-1-angle-2/confirm');
    expect(await screen.findByTestId('control-script-heading')).toBeInTheDocument();
  });
  it('R06 direct real Script shows missing prerequisite without demo fixtures', async () => {
    const script = scriptState('project-1', 'empty'); delete script.currentContext;
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse(productState('project-1', false))
      : r.path.endsWith('/control-script') ? jsonResponse(script) : undefined);
    mountApp('/app/projects/project-1/script');
    await screen.findByTestId('generation-workflow');
    await waitFor(() => expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeDisabled());
    expect(window.location.pathname).toBe('/app/projects/project-1/script');
    expect(screen.getByRole('button', { name: /Script & Storyboard/ })).toHaveAttribute('aria-current', 'step');
    expect(await screen.findByTestId('control-script-heading')).toBeInTheDocument();
    expect(screen.getByTestId('script-generate')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Xem storyboard chi tiết' })).not.toBeInTheDocument();
  });
  it('R07 direct real Variants remains unavailable without fixtures', async () => {
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse(productState('project-1', false)) : undefined);
    mountApp('/app/projects/project-1/variants');
    await screen.findByTestId('generation-workflow');
    expect(screen.getByRole('button', { name: /Biến thể/ })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByTestId('generation-unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xem storyboard chi tiết' })).not.toBeInTheDocument();
    for (const variant of demoGenerationVariants) expect(screen.queryByText(variant.title)).not.toBeInTheDocument();
  });
  it('R07 VERIFIED_PASS local progress cannot unlock real stepper when server artifacts are missing', async () => {
    useReCutStore.setState({ currentStep: 7, approvedScriptId: 'script-local', selectedContentAngle: 'angle-3' });
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse(productState('project-1', false)) : undefined);
    mountApp('/app/projects/project-1/product');
    const workflow = await screen.findByTestId('generation-workflow');
    expect(within(workflow).getByRole('button', { name: /Creative Angle/ })).toBeDisabled();
    expect(within(workflow).getByRole('button', { name: /Script & Storyboard/ })).toBeDisabled();
    expect(within(workflow).getByRole('button', { name: /Biến thể/ })).toBeDisabled();
  });
  it('R07 VERIFIED_PASS locked Optimizer route redirects to highest unlocked stage', async () => {
    useReCutStore.setState({ projectMode: 'Optimizer', pipelineStage: 'EMPTY' });
    mockPublicTransport(); mountApp('/app/projects/demo/learn');
    await screen.findByTestId('product-manual-mode');
    expect(window.location.pathname).toBe('/app/projects/demo/product');
  });
  it.each(['/app/not-a-route'])('R08 CURRENT_BEHAVIOR unregistered %s falls back to public landing', async path => {
    mockPublicTransport(); mountApp(path);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByTestId('generation-workflow')).not.toBeInTheDocument();
  });
  it('R07 VERIFIED_PASS confirmed Angle is reflected in real shell completion, not fixture selection', async () => {
    mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(angleState('project-1', true)) : undefined);
    mountApp('/app/projects/project-1/script');
    await waitFor(() => expect(screen.getByRole('button', { name: /Creative Angle — đã xác nhận/ })).toBeInTheDocument());
  });
  it('CS04 ACCEPTANCE FE-DEFECT-001/002/003 actual CTA-only PUT preserves duration/voice/tone', async () => {
    let state = setupState(); state.setup = { ...state.setup!, durationSeconds: 60, tone: 'Tự nhiên', voiceConfig: { voice: 'female-vi' } };
    const { requests } = mockPublicTransport(r => {
      if (!r.path.endsWith('/creative-setup')) return;
      if (r.method === 'PUT') { state = { ...state, setup: { ...state.setup!, ...r.body as object, version: 2, status: 'draft' } }; return jsonResponse(state.setup); }
      return jsonResponse(state);
    });
    mountApp('/app/projects/project-1/creative-settings');
    await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-1'));
    fireEvent.change(screen.getByTestId('setup-cta-input'), { target: { value: 'Only CTA edited' } });
    fireEvent.click(screen.getByTestId('setup-save-draft'));
    await waitFor(() => expect(requests.some(r => r.method === 'PUT')).toBe(true));
    expect(requests.find(r => r.method === 'PUT')?.body).toEqual({ platform: 'TikTok', objective: 'Chuyển đổi',
      durationSeconds: 60, aspectRatio: '9:16', language: 'vi', tone: 'Tự nhiên', voiceConfig: { voice: 'female-vi' }, cta: 'Only CTA edited',
      claimSafetyConstraints: ['Chỉ dùng thông tin đã cung cấp'] });
  });
  it('R07 VERIFIED_PASS Setup missing Profile prerequisite offers localized recovery, not raw message', async () => {
    mockPublicTransport(r => r.path.endsWith('/creative-setup') ? jsonResponse({ code: 'PROFILE_NOT_CONFIRMED',
      message: 'Internal technical profile detail', details: {}, requestId: 'baseline-request', retryable: false }, 409) : undefined);
    mountApp('/app/projects/project-1/creative-settings');
    await screen.findByTestId('setup-prerequisite-alert');
    expect(screen.getByRole('heading', { name: 'Chưa xác nhận Hồ sơ sản phẩm' })).toBeInTheDocument();
    expect(screen.queryByText('Internal technical profile detail')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Quay lại Sản phẩm' }));
    await screen.findByTestId('product-profile-heading');
    expect(window.location.pathname).toBe('/app/projects/project-1/product');
  });
  it('R07 ACCEPTANCE missing project identity is never treated as new Product intent', async () => {
    mockPublicTransport(() => jsonResponse({ code: 'NOT_FOUND', message: 'Internal project id', details: {}, requestId: 'baseline-request', retryable: false }, 404));
    mountApp('/app/projects/missing-id/product?review=legacy');
    await screen.findByRole('alert'); expect(screen.queryByText('Internal project id')).not.toBeInTheDocument();
    await visit('/app/projects/missing-id/product'); await screen.findByRole('alert');
    expect(screen.queryByTestId('product-manual-mode')).not.toBeInTheDocument();
  });
  it('S01/P10 VERIFIED_PASS Query read is aborted on rapid real→demo switch and never contaminates demo', async () => {
    const { requests } = mockPublicTransport(r => new Promise<Response>((_resolve, reject) => {
      r.signal!.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    }));
    mountApp('/app/projects/project-1/product?review=legacy');
    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    await visit('/app/projects/demo/product'); await screen.findByTestId('product-manual-mode');
    expect(requests.every(r => r.signal!.aborted)).toBe(true);
    expect(screen.queryByText('Cancelled')).not.toBeInTheDocument();
  });
  it.each([
    ['decompose', 'Phân rã creative'], ['timeline', 'Dòng thời gian chức năng'], ['align', 'Căn chỉnh hiệu suất'],
    ['hypothesis', 'Giả thuyết vùng yếu'], ['remake', 'Tái tạo thông minh cục bộ'], ['test', 'Thiết lập thử nghiệm'],
    ['learn', 'Kết quả thử nghiệm & Bài học'],
  ])('R01 CURRENT_BEHAVIOR unlocked Optimizer %s remains registered and demo-local', async (slug, title) => {
    const store = useReCutStore.getState(); store.loadDemo(); store.completeAnalysis(); store.generateVariants(); store.completeExperiment();
    store.setHypotheses(demoHypotheses);
    useReCutStore.setState({ projectMode: 'Optimizer', pipelineStage: 'LEARNING_SAVED' });
    const { requests } = mockPublicTransport(); mountApp(`/app/projects/demo/${slug}`);
    await act(async () => { await vi.dynamicImportSettled(); });
    await screen.findByRole('heading', { name: title });
    expect(window.location.pathname).toBe(`/app/projects/demo/${slug}`); expect(requests).toEqual([]);
  });
  it.each(['/', '/magnific'])('R00 default public entry %s renders Magnific instead of the old landing', async path => {
    const { requests } = mockPublicTransport(); mountApp(path);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('From product insight to');
    expect(screen.queryByText('Tạo mới. Tối ưu đúng chỗ.')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe(path);
    expect(requests).toEqual([]);
  });
  it.each(['/app', '/app/projects'])('R00 VERIFIED_PASS top-level actual route %s renders its registered surface', async path => {
    const { requests } = mockPublicTransport(); mountApp(path);
    if (path === '/app') await screen.findByRole('heading', { name: 'Bạn muốn bắt đầu từ đâu?' });
    else if (path === '/app/projects') await screen.findByRole('heading', { name: 'Dự án' });
    else expect(document.querySelector('main h1')).not.toBeNull();
    expect(window.location.pathname).toBe(path);
    if (path === '/app/projects') {
      await waitFor(() => expect(requests.filter(r => r.path !== '/api/v1/me')).toHaveLength(1));
      expect(requests.filter(r => r.path !== '/api/v1/me')[0]).toMatchObject({ method: 'GET', path: '/api/v1/projects' });
    } else expect(requests.filter(r => r.path !== '/api/v1/me')).toEqual([]);
  });
  it('R00 VERIFIED_PASS /auth renders unavailable sign-in honestly', async () => {
    const { requests } = mockPublicTransport();
    mountApp('/auth', 'unconfigured');
    await screen.findByPlaceholderText('Enter your email');
    expect(screen.getByRole('button', { name: /Continue with Google/i })).toBeDisabled();
    expect(window.location.pathname).toBe('/auth');
    expect(requests).toEqual([]);
  });
  it.each(['Continue with Google', 'Continue with Apple', 'Continue with SSO', 'Continue with email'])(
    'R00 local demo keeps landing and sign-in, then %s opens workspace', async buttonName => {
      vi.stubEnv('DEV', true);
      const { requests } = mockPublicTransport();
      mountApp('/');
      expect(window.location.pathname).toBe('/');
      fireEvent.click(screen.getAllByRole('link', { name: 'Log in', exact: true })[0]);
      await waitFor(() => expect(window.location.pathname).toBe('/auth'));
      const button = screen.getByRole('button', { name: buttonName });
      expect(button).toBeEnabled();
      fireEvent.click(button);
      await waitFor(() => expect(window.location.pathname).toBe('/app/projects'));
      await waitFor(() => expect(requests.filter(r => r.path !== '/api/v1/me')).toHaveLength(1));
      expect(requests.filter(r => r.path !== '/api/v1/me')[0]).toMatchObject({ method: 'GET', path: '/api/v1/projects' });
    },
  );
  it('R00 local Supabase entry retains the public landing page', async () => {
    vi.stubEnv('DEV', true);
    const authPort: AuthPort = {
      signInWithGoogle: vi.fn().mockResolvedValue(undefined),
      getSession: vi.fn().mockResolvedValue(null),
      getAccessToken: vi.fn().mockResolvedValue(null),
      refreshSession: vi.fn().mockResolvedValue(null),
      subscribe: vi.fn().mockReturnValue(() => {}),
      signOut: vi.fn().mockResolvedValue(undefined),
    };
    const { requests } = mockPublicTransport();
    mountApp('/', 'supabase', authPort);
    expect(document.querySelector('main h1')).not.toBeNull();
    expect(window.location.pathname).toBe('/');
    expect(requests).toEqual([]);
  });
  it.each([['Creative Library', '/app/creative-library'], ['Thử nghiệm', '/app/experiments']])(
    'R08 navigation preserves the signed-in workspace for %s', async (label, path) => {
      const port: AuthPort = {
        signInWithGoogle: vi.fn(), getSession: vi.fn().mockResolvedValue({ subject: 'navigation-user', expiresAt: 2000000000 }),
        getAccessToken: vi.fn(), refreshSession: vi.fn(), subscribe: vi.fn().mockReturnValue(() => {}), signOut: vi.fn(),
      };
      mockPublicTransport(); mountApp('/app', 'dev', port);
      fireEvent.click(await screen.findByRole('link', { name: label, exact: true }));
      await screen.findByRole('heading', { name: label });
      expect(window.location.pathname).toBe(path);
      expect(screen.getByText('Tính năng chưa khả dụng.')).toBeInTheDocument();
      expect(screen.getByRole('complementary', { name: 'ReCut Navigation Rail' })).toBeInTheDocument();
      expect(port.signOut).not.toHaveBeenCalled();
      await visit(path);
      expect(await screen.findByRole('heading', { name: label })).toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Trang chủ', exact: true }));
      await screen.findByRole('heading', { name: 'Bạn muốn bắt đầu từ đâu?' });
    }, 20000,
  );
  it('P05 ACCEPTANCE FE-DEFECT-016 cancelled Profile review is terminal with explicit recovery', async () => {
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ product: productState().product, job: jobState('CANCELLED') }) : undefined);
    mountApp('/app/projects/project-1/product?review=legacy');
    await waitFor(() => expect(screen.getByTestId('profile-job-state')).toHaveTextContent('CANCELLED'));
    expect(screen.getByRole('heading', { name: 'Đã hủy tạo Hồ sơ sản phẩm' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại cùng công việc/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-recovery-state').querySelector('.animate-spin')).toBeNull();
  });
  it('DESIRED_ACCEPTANCE FE-DEFECT-016 cancelled Profile never offers confirmation or same-job retry', async () => {
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ product: productState().product, job: jobState('CANCELLED') }) : undefined);
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByRole('heading', { name: 'Đã hủy tạo Hồ sơ sản phẩm' });
    expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại cùng công việc/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Về Dự án' })).toBeInTheDocument();
  });
  it.each(['RUNNING', 'CANCELLED', 'FAILED_FINAL', 'FAILED_RETRYABLE'] as const)('PL-REVIEW old Profile with latest %s Job is not confirmation evidence', async state => {
    const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({
      ...productState('project-1', false), job: jobState(state),
    }) : undefined);
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('profile-recovery-state');
    expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
  });
  it('PL-STEPPER old approved Profile with a newer running Job cannot unlock Setup through navigation', async () => {
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({
      ...productState(), job: jobState('RUNNING'),
    }) : undefined);
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('profile-recovery-state');
    expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeDisabled();
  });
  it.each(['project', 'result'] as const)('PL-REVIEW latest succeeded Job with wrong %s cannot approve displayed Profile', async kind => {
    const job = jobState('SUCCEEDED');
    if (kind === 'project') job.projectId = 'other-project';
    else job.result = { kind: 'PRODUCT_PROFILE', id: 'other-profile', version: 2 };
    const { requests } = mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({
      ...productState('project-1', false), job,
    }) : undefined);
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('profile-recovery-state');
    expect(screen.queryByTestId('profile-confirm')).not.toBeInTheDocument();
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
  });
  it('PL-REVIEW newer pending Job during confirmation cannot unlock Creative Setup', async () => {
    let confirmed = false;
    const { requests } = mockPublicTransport(r => {
      if (r.path.endsWith('/product-profile')) return jsonResponse({ ...productState('project-1', confirmed),
        job: confirmed ? { ...jobState('RUNNING'), id: 'newer-job' } : jobState('SUCCEEDED') });
      if (r.path.endsWith('/confirm')) { confirmed = true; return jsonResponse(productState().profile); }
    });
    mountApp('/app/projects/project-1/product?review=legacy');
    await screen.findByTestId('profile-confirm');
    fireEvent.click(screen.getByTestId('profile-confirm'));
    await screen.findByTestId('profile-recovery-state');
    expect(window.location.pathname).toBe('/app/projects/project-1/product');
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
  });
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-019 / FE-MOBILE-CTA: Script approval CTA fits 375px workspace (V01 browser evidence)');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-020 / FE-MOBILE-CTA: Variants continue CTA fits 375px workspace (V01 browser evidence)');
});
