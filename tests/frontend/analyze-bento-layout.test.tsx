import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AnalyzePage } from '@/features/product';
import { GenerationStepper } from '@/components/projects/GenerationStepper';
import { GenerationWorkflowShell } from '@/app/layouts/GenerationWorkflowShell';
import { facts, setup } from '../fixtures/creative-angle';
import { productState } from './baseline-fixtures';

const provenance = {
  provider: 'deterministic-local',
  modelVersion: '1',
  promptVersion: 'none',
  configurationVersion: '1',
  inputDigest: 'fixture',
  simulated: true,
  createdAt: setup.createdAt,
};
const profile = {
  id: 'profile-1',
  projectId: 'project-1',
  productId: 'product-1',
  version: 1,
  status: 'draft',
  facts,
  provenance,
};
const product = { ...productState().product, id: 'product-1', name: facts.name, brand: facts.brand, category: facts.category };
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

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

describe('AnalyzePage Option A (Balanced Bento) & compact readable GenerationStepper', () => {
  it('places product identity + 3 signal rows on the left and media + reviews + AI suggestions on the right without duplicate back button', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/analyze" element={<AnalyzePage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/demo/analyze') },
    );

    expect(screen.getByTestId('product-profile-heading')).toHaveTextContent('Sản phẩm');
    expect(screen.getAllByTestId('profile-confirm')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Về dự án/ })).not.toBeInTheDocument();

    const identityCard = screen.getByTestId('product-identity-card');
    expect(within(identityCard).getByText('Thông tin sản phẩm')).toBeInTheDocument();
    expect(within(identityCard).getByText('Lợi ích phát hiện')).toBeInTheDocument();
    expect(within(identityCard).getByText('Claim phát hiện')).toBeInTheDocument();
    expect(within(identityCard).getByText('Thành phần chính')).toBeInTheDocument();
    expect(within(identityCard).getByRole('button', { name: 'Chỉnh sửa' })).toBeInTheDocument();
    expect(within(identityCard).queryByRole('button', { name: 'Chỉnh sửa thương hiệu' })).not.toBeInTheDocument();
    expect(within(identityCard).queryByRole('button', { name: 'Chỉnh sửa giá' })).not.toBeInTheDocument();

    const supportCol = screen.getByTestId('product-support-column');
    expect(within(supportCol).getByText('Tài sản sản phẩm')).toBeInTheDocument();
    expect(within(supportCol).getByText('Review khách hàng')).toBeInTheDocument();
    expect(within(supportCol).getByText('4.8 / 5.0')).toBeInTheDocument();
    expect(within(supportCol).getByText('Gợi ý creative từ AI')).toBeInTheDocument();
  });

  it('preserves chip add/remove and edit modal interactions in the Bento layout', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/analyze" element={<AnalyzePage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/demo/analyze') },
    );

    const identityCard = screen.getByTestId('product-identity-card');
    fireEvent.click(within(identityCard).getByRole('button', { name: 'Chỉnh sửa' }));
    expect(screen.getByRole('heading', { name: 'Chỉnh sửa thông tin sản phẩm' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    const addButtons = within(identityCard).getAllByRole('button', { name: 'Thêm' });
    fireEvent.click(addButtons[0]);
    const chipInput = screen.getByPlaceholderText('Tăng sinh collagen...');
    fireEvent.change(chipInput, { target: { value: 'Khóa ẩm 24h' } });
    fireEvent.keyDown(chipInput, { key: 'Enter' });
    expect(within(identityCard).getByText('Khóa ẩm 24h')).toBeInTheDocument();

    fireEvent.click(within(identityCard).getByRole('button', { name: 'Xóa Khóa ẩm 24h' }));
    expect(within(identityCard).queryByText('Khóa ẩm 24h')).not.toBeInTheDocument();
  });

  it('preserves server-profile honesty (no fake 4.8/5.0 review) inside the right support column', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.endsWith('/product-media')) return Promise.resolve(json({ items: [] }));
        return Promise.resolve(json({ product, profile }));
      }),
    );

    render(
      <Routes>
        <Route path="/app/projects/:projectId/product" element={<AnalyzePage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/project-1/product') },
    );

    await screen.findByTestId('product-profile-heading');
    const supportCol = screen.getByTestId('product-support-column');
    expect(within(supportCol).queryByText('4.8 / 5.0')).not.toBeInTheDocument();
    expect(within(supportCol).getByText(/Chưa có review khách hàng/)).toBeInTheDocument();
    expect(within(supportCol).getByText('Thông tin làm cơ sở creative')).toBeInTheDocument();
    expect(within(supportCol).getByTestId('product-media-picker')).toBeInTheDocument();
  });

  it('renders GenerationStepper with larger readable step titles (text-sm) and descriptions (text-xs) while preserving the 5-button contract', () => {
    render(
      <GenerationStepper projectId="project-1" currentStep={1} completedSteps={[1]} enabledSteps={[1, 2]} />,
      { wrapper: createWrapper('/app/projects/project-1/product') },
    );

    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(5);
    expect(screen.queryByText('1 / 5')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sản phẩm — đã xác nhận' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'Creative Angle — chưa mở' })).toBeDisabled();

    const stepTitle = screen.getByText('Sản phẩm');
    const stepDesc = screen.getByText('Đã xác nhận');
    expect(stepTitle.className).toContain('text-[15.5px]');
    expect(stepDesc.className).toContain('text-[12.5px]');
  });

  it('narrows the GenerationWorkflowShell right rail while preserving the top Về dự án link', () => {
    render(
      <GenerationWorkflowShell projectId="demo" slug="product">
        <div>Workspace content</div>
      </GenerationWorkflowShell>,
      { wrapper: createWrapper('/app/projects/demo/product') },
    );

    expect(screen.getByRole('link', { name: 'Về dự án' })).toBeInTheDocument();
    const aside = screen.getByRole('complementary');
    expect(aside.className).toContain('xl:w-[196px]');
  });
});
