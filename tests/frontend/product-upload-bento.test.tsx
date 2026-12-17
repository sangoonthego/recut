import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { UploadPage } from '@/features/product/pages/UploadPage';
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
});

describe('UploadPage Option B (Balanced Bento + 3-Tab Signals) & Ultra-Compact Stepper', () => {
  it('renders unified compact header without watermarks and splits form into balanced core + signals/media Bento cards', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/product" element={<UploadPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/new/product') },
    );

    expect(screen.getByRole('heading', { name: 'Thông tin sản phẩm' })).toBeInTheDocument();
    expect(screen.getByTestId('product-verified-prefill')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Đặt lại form sản phẩm' })).toBeInTheDocument();
    expect(screen.queryByText(/Good Beauty/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Desirable/)).not.toBeInTheDocument();

    const coreCard = screen.getByTestId('product-core-card');
    expect(within(coreCard).getByTestId('product-name')).toBeInTheDocument();
    expect(within(coreCard).getByTestId('product-brand')).toBeInTheDocument();
    expect(within(coreCard).getByLabelText('Nhóm sản phẩm')).toBeInTheDocument();
    const familyTrigger = within(coreCard).getByRole('button', { name: 'Chọn nhóm sản phẩm: Skincare' });
    fireEvent.click(familyTrigger);
    const familyList = within(coreCard).getByRole('listbox', { name: 'Danh sách nhóm sản phẩm' });
    fireEvent.click(within(familyList).getByRole('option', { name: 'Cosmetics' }));
    expect(within(coreCard).getByRole('button', { name: 'Chọn nhóm sản phẩm: Cosmetics' })).toBeInTheDocument();
    expect(within(coreCard).getByLabelText('Nhóm sản phẩm')).toHaveValue('Cosmetics');
    expect(within(coreCard).getByTestId('product-description')).toBeInTheDocument();

    const rightCard = screen.getByTestId('product-signals-media-card');
    const tablist = within(rightCard).getByRole('tablist', { name: 'Tín hiệu sản phẩm' });
    expect(within(tablist).getByRole('tab', { name: /Lợi ích \(0\)/, selected: true })).toBeInTheDocument();
    expect(within(tablist).getByRole('tab', { name: /Thành phần \(0\)/, selected: false })).toBeInTheDocument();
    expect(within(tablist).getByRole('tab', { name: /Claims \(0\)/, selected: false })).toBeInTheDocument();
    expect(within(rightCard).getByTestId('product-media-picker')).toBeInTheDocument();
    expect(screen.queryByText(/Thêm thông tin chi tiết/)).not.toBeInTheDocument();

    expect(screen.getByTestId('product-submit').closest('form')).toBe(
      screen.getByTestId('product-name').closest('form'),
    );
  });

  it('switches between Lợi ích, Thành phần, and Claims tabs, updates counts, and syncs with CeraVe prefill & reset', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/product" element={<UploadPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/new/product') },
    );

    const rightCard = screen.getByTestId('product-signals-media-card');

    // Add ingredient via tab
    fireEvent.click(within(rightCard).getByRole('tab', { name: /Thành phần \(0\)/ }));
    const ingInput = within(rightCard).getByPlaceholderText(/Ceramide/);
    fireEvent.change(ingInput, { target: { value: 'Ceramide NP' } });
    fireEvent.keyDown(ingInput, { key: 'Enter' });
    expect(within(rightCard).getByRole('tab', { name: /Thành phần \(1\)/, selected: true })).toBeInTheDocument();
    expect(within(rightCard).getByText('Ceramide NP')).toBeInTheDocument();

    // Add claim via tab
    fireEvent.click(within(rightCard).getByRole('tab', { name: /Claims \(0\)/ }));
    const claimInput = within(rightCard).getByPlaceholderText(/claim/i);
    fireEvent.change(claimInput, { target: { value: 'Không hương liệu' } });
    fireEvent.keyDown(claimInput, { key: 'Enter' });
    expect(within(rightCard).getByRole('tab', { name: /Claims \(1\)/, selected: true })).toBeInTheDocument();

    // Prefill CeraVe updates all 3 tabs
    fireEvent.click(screen.getByTestId('product-verified-prefill'));
    expect(within(rightCard).getByRole('tab', { name: /Lợi ích \(2\)/ })).toBeInTheDocument();
    expect(within(rightCard).getByRole('tab', { name: /Thành phần \(4\)/ })).toBeInTheDocument();
    expect(within(rightCard).getByRole('tab', { name: /Claims \(2\)/ })).toBeInTheDocument();

    // Reset clears all 3 tabs
    fireEvent.click(screen.getByRole('button', { name: 'Đặt lại form sản phẩm' }));
    expect(within(rightCard).getByRole('tab', { name: /Lợi ích \(0\)/ })).toBeInTheDocument();
    expect(within(rightCard).getByRole('tab', { name: /Thành phần \(0\)/ })).toBeInTheDocument();
    expect(within(rightCard).getByRole('tab', { name: /Claims \(0\)/ })).toBeInTheDocument();
  });

  it('narrows GenerationWorkflowShell rail to 196px with crisp 15.5px step titles and non-truncating step 2 subtitle', () => {
    render(
      <GenerationWorkflowShell projectId="demo" slug="product">
        <div>Product stage</div>
      </GenerationWorkflowShell>,
      { wrapper: createWrapper('/app/projects/demo/product') },
    );

    const nav = screen.getByRole('navigation', { name: 'Quy trình tạo creative' });
    expect(within(nav).getAllByRole('button')).toHaveLength(5);
    expect(within(nav).getByText('Sản phẩm').className).toContain('text-[15.5px]');
    expect(within(nav).getByText('Mục tiêu & nền tảng').className).toContain('text-[12.5px]');
    expect(screen.getByRole('complementary').className).toContain('xl:w-[196px]');
    expect(screen.getByTestId('generation-workflow').innerHTML).toContain('max-w-[1680px]');
  });

  it('uses roomy spacing, wider grid gaps, and taller core inputs in UploadPage Bento workspace', () => {
    render(
      <Routes>
        <Route path="/app/projects/:projectId/product" element={<UploadPage />} />
      </Routes>,
      { wrapper: createWrapper('/app/projects/new/product') },
    );

    const coreCard = screen.getByTestId('product-core-card');
    const rightCard = screen.getByTestId('product-signals-media-card');
    const description = screen.getByTestId('product-description');
    const bentoGrid = coreCard.parentElement?.parentElement;

    expect(coreCard.className).toContain('p-5');
    expect(coreCard.className).toContain('sm:p-6');
    expect(rightCard.className).toContain('p-5');
    expect(rightCard.className).toContain('sm:p-6');
    expect(description.className).toContain('min-h-[108px]');
    expect(bentoGrid?.className).toContain('gap-5');
  });
});
