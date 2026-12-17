import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreativeSettingsPage } from '@/features/creative-setup';
import { GenerationWorkflowShell } from '@/app/layouts/GenerationWorkflowShell';

function createWrapper(initialPath: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CreativeSettingsPage Option B (Balanced Bento + Pink Selection) & Compact Stepper', () => {
  it('removes the "Bước 2 / 5 · Generation" badge, hides Platform UI, defaults to 15s & 9:16, and splits configuration and constraints into balanced 2-column Bento cards', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/creative-settings" element={<CreativeSettingsPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/demo/creative-settings') },
    );

    expect(screen.getByTestId('setup-heading')).toHaveTextContent('Thiết lập creative');
    expect(screen.queryByText(/Bước 2 \/ 5/i)).not.toBeInTheDocument();

    const configCard = screen.getByTestId('setup-config-card');
    expect(within(configCard).getByText('Tone giọng')).toBeInTheDocument();
    expect(within(configCard).queryByText('Nền tảng')).not.toBeInTheDocument();
    expect(within(configCard).queryByTestId('setup-platform-group')).not.toBeInTheDocument();
    expect(within(configCard).queryByRole('button', { name: /TikTok|Meta Reels|YouTube Shorts/i })).not.toBeInTheDocument();
    expect(within(configCard).queryByText(/TikTok/)).not.toBeInTheDocument();
    expect(within(configCard).getByText('Thời lượng video')).toBeInTheDocument();
    expect(within(configCard).getByTestId('setup-duration-current')).toHaveTextContent('15s');
    expect(within(configCard).getByTestId('setup-duration-current')).toHaveAttribute('aria-pressed', 'true');
    expect(within(configCard).queryByRole('button', { name: '30s' })).not.toBeInTheDocument();
    expect(within(configCard).queryByRole('button', { name: '45s' })).not.toBeInTheDocument();
    expect(within(configCard).getByText('Định dạng')).toBeInTheDocument();
    expect(within(configCard).getByTestId('setup-format-current')).toHaveTextContent('9:16');
    expect(within(configCard).getByTestId('setup-format-current')).toHaveAttribute('aria-pressed', 'true');
    expect(within(configCard).queryByRole('button', { name: '1:1' })).not.toBeInTheDocument();
    expect(within(configCard).queryByRole('button', { name: '16:9' })).not.toBeInTheDocument();
    expect(within(configCard).getByText('Mục tiêu')).toBeInTheDocument();
    expect(within(configCard).getByText('Ngôn ngữ')).toBeInTheDocument();
    expect(within(configCard).getByTestId('setup-cta-input')).toBeInTheDocument();

    const constraintsCard = screen.getByTestId('setup-constraints-card');
    expect(within(constraintsCard).getByText('Ràng buộc sáng tạo')).toBeInTheDocument();
    expect(within(constraintsCard).getByText(/Ràng buộc tuyên bố & an toàn/)).toBeInTheDocument();
    expect(within(constraintsCard).getByTestId('setup-notes-input')).toBeInTheDocument();

    expect(screen.getByTestId('setup-continue')).toBeInTheDocument();
  });

  it('defaults a new server project setup to 15s and 9:16, hides Platform UI, and preserves contract platform on save', async () => {
    const savedBodies: unknown[] = [];
    vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, options?: RequestInit) => {
      if (options?.method === 'PUT') {
        const body = JSON.parse(options.body as string);
        savedBodies.push(body);
        return Promise.resolve(new Response(JSON.stringify({
          id: 'setup-1',
          projectId: 'project-1',
          version: 1,
          status: 'draft',
          ...body,
          createdAt: '2026-11-26T00:00:00.000Z',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return Promise.resolve(new Response(JSON.stringify({
        projectId: 'project-1',
        creativeAngleReady: false,
        versions: [],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }));

    render(
      <Routes>
        <Route path="/app/projects/:projectId/creative-settings" element={<CreativeSettingsPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/project-1/creative-settings') },
    );

    const configCard = await screen.findByTestId('setup-config-card');
    expect(within(configCard).queryByText('Nền tảng')).not.toBeInTheDocument();
    expect(within(configCard).queryByTestId('setup-platform-group')).not.toBeInTheDocument();
    expect(within(configCard).queryByText(/TikTok/)).not.toBeInTheDocument();
    expect(within(configCard).getByTestId('setup-duration-current')).toHaveTextContent('15s');
    expect(within(configCard).queryByTestId('setup-duration-clear')).not.toBeInTheDocument();
    expect(within(configCard).queryByRole('button', { name: '30s' })).not.toBeInTheDocument();
    expect(within(configCard).queryByRole('button', { name: '45s' })).not.toBeInTheDocument();
    expect(within(configCard).getByTestId('setup-format-current')).toHaveTextContent('9:16');
    expect(within(configCard).queryByRole('button', { name: '1:1' })).not.toBeInTheDocument();
    expect(within(configCard).queryByRole('button', { name: '16:9' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('setup-save-draft'));
    await vi.waitFor(() => expect(savedBodies).toHaveLength(1));
    expect(savedBodies[0]).toMatchObject({
      platform: 'TikTok',
      durationSeconds: 15,
      aspectRatio: '9:16',
    });
  });

  it('keeps pink selection border accent (Option B) and updates selection state, constraints, and notes counter interactively', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/creative-settings" element={<CreativeSettingsPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/demo/creative-settings') },
    );

    const configCard = screen.getByTestId('setup-config-card');
    const activeTone = within(configCard).getByTestId('setup-tone-current');
    expect(activeTone.className).toContain('border-primary');

    const clinicalBtn = within(configCard).getByRole('button', { name: 'Clinical' });
    fireEvent.click(clinicalBtn);
    expect(clinicalBtn).toHaveAttribute('aria-pressed', 'true');
    expect(clinicalBtn.className).toContain('border-primary');

    const constraintsCard = screen.getByTestId('setup-constraints-card');
    const creativeInput = within(constraintsCard).getByPlaceholderText(/Thêm ràng buộc sáng tạo/);
    fireEvent.change(creativeInput, { target: { value: 'Hiển thị giá cuối video' } });
    fireEvent.keyDown(creativeInput, { key: 'Enter' });
    expect(within(constraintsCard).getByText('Hiển thị giá cuối video')).toBeInTheDocument();

    const notesInput = within(constraintsCard).getByTestId('setup-notes-input');
    const noteText = 'Tập trung kết cấu mỏng nhẹ';
    fireEvent.change(notesInput, { target: { value: noteText } });
    expect(within(constraintsCard).getByText(`${[...noteText].length} / 2.000 ký tự`)).toBeInTheDocument();
  });

  it('renders GenerationStepper compactly (p-2.5) with larger step titles (text-[15px]) and narrows the shell rail to 204px', () => {
    render(
      <GenerationWorkflowShell projectId="demo" slug="creative-settings">
        <div>Setup stage</div>
      </GenerationWorkflowShell>,
      { wrapper: createWrapper('/app/projects/demo/creative-settings') },
    );

    const nav = screen.getByRole('navigation', { name: 'Quy trình tạo creative' });
    expect(nav.className).toContain('p-2.5');
    expect(within(nav).getAllByRole('button')).toHaveLength(5);

    const stepTitle = within(nav).getByText('Thiết lập creative');
    expect(stepTitle.className).toContain('text-[15.5px]');

    const aside = screen.getByRole('complementary');
    expect(aside.className).toContain('xl:w-[196px]');
  });
});
