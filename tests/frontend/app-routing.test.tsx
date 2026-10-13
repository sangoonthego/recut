import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useReCutStore } from '@/store/useReCutStore';
import { demoContentAngles, demoGenerationVariants } from '@/data/demoGeneration';
import { demoHypotheses } from '@/data/demoHypotheses';
import { angleState, jobState, jsonResponse, productState, setupState } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline, visit } from './baseline-harness';

afterEach(resetBaseline);
describe('Actual App router (never a replacement route table)', () => {
  it.each(['/app/projects/demo/upload', '/app/projects/demo/product'])('R01 CURRENT_BEHAVIOR %s opens Product input without backend creation', async path => {
    const { requests } = mockPublicTransport(); mountApp(path);
    await screen.findByTestId('product-manual-mode');
    expect(window.location.pathname).toBe('/app/projects/demo/product');
    expect(requests).toEqual([]);
  });
  it('R02 KNOWN_DEFECT FE-DEFECT-004 real existing Product defaults to new-input screen although shell restores profile', async () => {
    const { requests } = mockPublicTransport(); mountApp('/app/projects/project-1/product');
    await screen.findByTestId('product-manual-mode');
    await screen.findByText('Product project-1');
    expect(screen.queryByTestId('product-profile-heading')).not.toBeInTheDocument();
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
    await screen.findByTestId('setup-heading');
    expect(window.location.pathname).toBe('/app/projects/project-1/creative-settings');
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
  });
  it('R03 KNOWN_DEFECT FE-DEFECT-004 Analyze redirect drops legacy review and lands in input, unlike direct component test', async () => {
    mockPublicTransport(); mountApp('/app/projects/project-1/analyze?review=legacy');
    await screen.findByTestId('product-manual-mode');
    expect(window.location.pathname + window.location.search).toBe('/app/projects/project-1/product');
    expect(screen.queryByTestId('product-profile-heading')).not.toBeInTheDocument();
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
  it('S06 KNOWN_DEFECT FE-DEFECT-018 Profile background refetch overwrites open Product draft', async () => {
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
    expect(input).toHaveValue('Refetched name');
  });
  it('R04/S02 VERIFIED_PASS demo Setup does not fetch or inherit real approval', async () => {
    const { requests } = mockPublicTransport(); mountApp('/app/projects/demo/creative-settings');
    await screen.findByTestId('setup-heading');
    expect(requests).toEqual([]);
    await visit('/app/projects/project-1/creative-settings');
    await waitFor(() => expect(screen.getByTestId('setup-cta-input')).toHaveValue('CTA project-1'));
    expect(requests.some(r => r.path.includes('/project-1/'))).toBe(true);
  });
  it('R05/S08 KNOWN_DEFECT FE-DEFECT-005 actual real Angle renders fixture candidates and continues without confirmation', async () => {
    const { requests } = mockPublicTransport(); mountApp('/app/projects/project-1/angles');
    await screen.findByRole('heading', { name: 'Chọn góc nội dung' });
    for (const angle of demoContentAngles) expect(screen.getByText(angle.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Tiếp tục/ }));
    await waitFor(() => expect(window.location.pathname).toBe('/app/projects/project-1/script'));
    expect(requests.every(r => r.method === 'GET')).toBe(true);
    expect(useReCutStore.getState().selectedContentAngle).toBe('angle-1');
  });
  it.each(['script', 'variants'])('R06/R07 KNOWN_DEFECT FE-DEFECT-006 direct real %s renders fixtures without prerequisites', async slug => {
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse(productState('project-1', false)) : undefined);
    mountApp(`/app/projects/project-1/${slug}`);
    await screen.findByTestId('generation-workflow');
    await waitFor(() => expect(screen.getByRole('button', { name: /Thiết lập creative/ })).toBeDisabled());
    expect(window.location.pathname).toBe(`/app/projects/project-1/${slug}`);
    expect(screen.getByRole('button', { name: slug === 'script' ? /Script & Storyboard/ : /Biến thể/ })).toHaveAttribute('aria-current', 'step');
    if (slug === 'script') expect(screen.getAllByText(/Nuvia/).length).toBeGreaterThan(0);
    else for (const variant of demoGenerationVariants) expect(screen.getAllByText(variant.title).length).toBeGreaterThan(0);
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
  it.each(['/app/creative-library', '/app/experiments', '/app/not-a-route'])('R08 CURRENT_BEHAVIOR unregistered %s falls back to public landing', async path => {
    mockPublicTransport(); mountApp(path);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(screen.queryByTestId('generation-workflow')).not.toBeInTheDocument();
  });
  it('R07 VERIFIED_PASS confirmed Angle is reflected in real shell completion, not fixture selection', async () => {
    mockPublicTransport(r => r.path.endsWith('/creative-angles') ? jsonResponse(angleState('project-1', true)) : undefined);
    mountApp('/app/projects/project-1/script');
    await waitFor(() => expect(screen.getByRole('button', { name: /Creative Angle — đã xác nhận/ })).toBeInTheDocument());
  });
  it('CS04 KNOWN_DEFECT FE-DEFECT-001/002/003 actual Setup CTA-only PUT loses duration/voice/tone', async () => {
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
      durationSeconds: 45, aspectRatio: '9:16', language: 'vi', tone: 'Chuyên nghiệp', cta: 'Only CTA edited',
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
    await screen.findByTestId('product-manual-mode');
    expect(window.location.pathname).toBe('/app/projects/project-1/product');
  });
  it('R07 CURRENT_BEHAVIOR missing project identity gets safe review error; default Product still accepts new-input mode', async () => {
    mockPublicTransport(() => jsonResponse({ code: 'NOT_FOUND', message: 'Internal project id', details: {}, requestId: 'baseline-request', retryable: false }, 404));
    mountApp('/app/projects/missing-id/product?review=legacy');
    await screen.findByRole('alert'); expect(screen.queryByText('Internal project id')).not.toBeInTheDocument();
    await visit('/app/projects/missing-id/product'); await screen.findByTestId('product-manual-mode');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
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
    await screen.findByRole('heading', { name: title });
    expect(window.location.pathname).toBe(`/app/projects/demo/${slug}`); expect(requests).toEqual([]);
  });
  it.each(['/app', '/app/projects', '/auth', '/'])('R00 VERIFIED_PASS top-level actual route %s renders its registered surface', async path => {
    const { requests } = mockPublicTransport(); mountApp(path);
    if (path === '/app') await screen.findByRole('heading', { name: 'Bạn muốn bắt đầu từ đâu?' });
    else if (path === '/app/projects') await screen.findByRole('heading', { name: 'Dự án' });
    else if (path === '/auth') await screen.findByPlaceholderText('Enter your email');
    else expect(document.querySelector('main h1')).not.toBeNull();
    expect(window.location.pathname).toBe(path); expect(requests).toEqual([]);
  });
  it('R08 CURRENT_BEHAVIOR actual Sidebar library link clicks through unregistered route to landing', async () => {
    mockPublicTransport(); mountApp('/app/projects/demo/product');
    const link = document.querySelector('a[href="/app/creative-library"]'); expect(link).not.toBeNull();
    fireEvent.click(link!); await waitFor(() => expect(window.location.pathname).toBe('/'));
  });
  it('P05 KNOWN_DEFECT FE-DEFECT-016 cancelled Profile review renders creating-spinner with no recovery', async () => {
    mockPublicTransport(r => r.path.endsWith('/product-profile') ? jsonResponse({ product: productState().product, job: jobState('CANCELLED') }) : undefined);
    mountApp('/app/projects/project-1/product?review=legacy');
    await waitFor(() => expect(screen.getByTestId('profile-job-state')).toHaveTextContent('CANCELLED'));
    expect(screen.getByRole('heading', { name: 'Đang tạo Hồ sơ sản phẩm' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại cùng công việc/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('profile-recovery-state').querySelector('.animate-spin')).not.toBeNull();
  });
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-004 / FE-PRODUCT-RECOVERY: actual Product/Analyze restore existing review');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-005 / FE-ANGLE-INTEGRATION: actual real route renders API workspace and explicit confirm');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-006 / FE-GENERATION-GUARDS: deny direct Script/Variants without confirmed artifacts');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-018 / FE-PRODUCT-DRAFT: background refetch preserves dirty Product draft');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-016 / FE-PRODUCT-LIFECYCLE: cancelled Profile has a terminal recovery UX');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-019 / FE-MOBILE-CTA: Script approval CTA fits 375px workspace (V01 browser evidence)');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-020 / FE-MOBILE-CTA: Variants continue CTA fits 375px workspace (V01 browser evidence)');
});
