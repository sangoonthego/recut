import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { demoNuviaProductAnalysis } from '@/data/demoGeneration';
import { jobState, jsonResponse, productState } from './baseline-fixtures';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';

afterEach(resetBaseline);
const advance = async (milliseconds = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); }); };
function submissionTransport(options: { state?: ReturnType<typeof jobState>['state']; failConfirm?: boolean; failProduct?: boolean } = {}) {
  return mockPublicTransport(r => {
    if (r.path === '/api/v1/projects' && r.method === 'POST') return jsonResponse({ id: 'created-1', name: 'New', createdAt: '2026-10-01T00:00:00.000Z' }, 201);
    if (r.path.endsWith('/product') && r.method === 'PUT') return options.failProduct
      ? jsonResponse({ code: 'INTERNAL_ERROR', message: 'private detail', details: {}, requestId: 'baseline-request', retryable: true }, 500)
      : jsonResponse(productState('created-1').product);
    if (r.path.endsWith('/product-profile-jobs')) return jsonResponse({ jobId: 'job-created-1', statusUrl: '/api/v1/jobs/job-created-1', simulated: true }, 202);
    if (r.path.endsWith('/product-profile')) return jsonResponse(options.state
      ? { product: productState('created-1').product, job: jobState(options.state, 'created-1') } : productState('created-1'));
    if (r.path.endsWith('/confirm')) return options.failConfirm
      ? jsonResponse({ code: 'PROFILE_NOT_READY', message: 'Not ready', details: {}, requestId: 'baseline-request', retryable: false }, 409)
      : jsonResponse(productState('created-1').profile);
  });
}
async function manualSubmit() {
  mountApp('/app/projects/demo/product');
  fireEvent.click(screen.getByTestId('product-manual-mode'));
  fireEvent.click(screen.getByTestId('product-prefill'));
  fireEvent.click(screen.getByTestId('product-submit'));
  await advance();
}
async function linkSubmit(sourceUrl: string) {
  mountApp('/app/projects/demo/product');
  fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value: sourceUrl } });
  fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
  fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua animation' }));
  fireEvent.click(screen.getByRole('button', { name: /^Tiếp tục/ }));
  await advance();
}
describe('Actual Product handlers → publicClient → mocked transport', () => {
  it('P02 VERIFIED_PASS manual exact public payload, deliberate unsupported price/image omission and one confirmation', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport(); await manualSubmit();
    expect(requests.find(r => r.method === 'PUT')?.body).toEqual({ name: 'Nuvia Ceramide Barrier Cream', brand: 'Nuvia',
      category: 'Skincare', productType: 'Kem dưỡng',
      description: 'Kem dưỡng phục hồi hàng rào da với Ceramide, Panthenol và Squalane giúp cấp ẩm sâu, làm dịu da tức thì và giảm khô rát sau liệu trình điều trị.',
      benefits: ['Phục hồi hàng rào da', 'Cấp ẩm sâu', 'Làm dịu da tức thì'],
      ingredients: ['Ceramide NP', 'Panthenol (B5)', 'Squalane thực vật', 'Niacinamide'],
      claims: ['Phục hồi hàng rào da sau 7 ngày', 'Không hương liệu nhân tạo', 'Đã kiểm nghiệm da liễu'],
      targetAudience: 'Nữ 22-35 tuổi, da nhạy cảm hoặc đang phục hồi' });
    await advance(200);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
  });
  it('P01/P03 KNOWN_DEFECT FE-DEFECT-007 unrelated link is paired with Nuvia fixture facts instead of source extraction', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport(); await linkSubmit('https://example.org/other-serum');
    expect(requests.find(r => r.method === 'PUT')?.body).toEqual({ name: 'Nuvia Ceramide Barrier Cream', brand: 'Nuvia',
      category: 'Skincare', productType: 'Cream', sourceUrl: 'https://example.org/other-serum',
      description: demoNuviaProductAnalysis.description, benefits: demoNuviaProductAnalysis.benefits,
      ingredients: demoNuviaProductAnalysis.ingredients, claims: demoNuviaProductAnalysis.claims,
      targetAudience: demoNuviaProductAnalysis.targetAudience });
  });
  it.each(['', 'ftp://example.org/product'])('P04 VERIFIED_PASS invalid source %s stays inline without creating project', source => {
    const { requests } = submissionTransport(); mountApp('/app/projects/demo/product');
    fireEvent.change(screen.getByPlaceholderText(/https:\/\/www.tiktok.com/), { target: { value: source } });
    fireEvent.click(screen.getByTitle('Nhập sản phẩm từ liên kết'));
    expect(screen.getByText(/Vui lòng nhập liên kết|Liên kết sản phẩm không hợp lệ/)).toBeInTheDocument();
    expect(requests).toEqual([]);
  });
  it('P04 KNOWN_DEFECT FE-DEFECT-008 http passes UI even though sourceUrl public schema requires https', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport(); await linkSubmit('http://example.org/product');
    expect(requests.find(r => r.method === 'PUT')?.body).toHaveProperty('sourceUrl', 'http://example.org/product');
  });
  it.each(['QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED_RETRYABLE', 'FAILED_FINAL', 'CANCELLED'] as const)('P05/P06 KNOWN_DEFECT FE-DEFECT-010 %s without profile: exactly twelve 200ms polls then false-success navigation', async state => {
    vi.useFakeTimers(); const success = vi.spyOn(toast, 'success');
    const { requests } = submissionTransport({ state }); await manualSubmit();
    for (let index = 0; index < 11; index++) await advance(200);
    expect(requests.filter(r => r.path.endsWith('/product-profile'))).toHaveLength(11);
    expect(window.location.pathname).toBe('/app/projects/demo/product');
    await advance(200);
    // Twelve handler polls plus the newly mounted real workflow shell's initial GET.
    expect(requests.filter(r => r.path.endsWith('/product-profile'))).toHaveLength(13);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
    expect(success).toHaveBeenCalledWith('Thông tin sản phẩm đã được lưu. Chuyển sang Thiết lập creative.');
  });
  it('P07 KNOWN_DEFECT FE-DEFECT-010 confirm conflict logs warning yet still displays success and navigates', async () => {
    vi.useFakeTimers(); const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { requests } = submissionTransport({ failConfirm: true }); await manualSubmit(); await advance(200);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(1);
    expect(warning).toHaveBeenCalledWith('Auto-confirm profile error:', expect.any(Error));
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
  });
  it('P01/P06 KNOWN_DEFECT FE-DEFECT-010 duplicated link polling also exhausts twelve attempts and falsely advances', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport({ state: 'RUNNING' });
    await linkSubmit('https://example.org/other-serum');
    for (let index = 0; index < 12; index++) await advance(200);
    expect(requests.filter(r => r.path.endsWith('/product-profile'))).toHaveLength(13);
    expect(requests.filter(r => r.path.endsWith('/confirm'))).toHaveLength(0);
    expect(window.location.pathname).toBe('/app/projects/created-1/creative-settings');
  });
  it('P08/P09 CURRENT_BEHAVIOR failure after creation stays on form, localizes error, retry uses NEW nonce/project creation', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport({ failProduct: true }); await manualSubmit();
    expect(window.location.pathname).toBe('/app/projects/demo/product');
    expect(requests.filter(r => r.path.endsWith('/product-profile-jobs'))).toHaveLength(0);
    expect(screen.queryByText('private detail')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('product-submit')); await advance();
    const creations = requests.filter(r => r.path === '/api/v1/projects');
    expect(creations).toHaveLength(2);
    expect(creations[0].headers.get('Idempotency-Key')).not.toBe(creations[1].headers.get('Idempotency-Key'));
  });
  it('P10 KNOWN_DEFECT FE-DEFECT-011 unfinished handler survives unmount and still polls/confirms', async () => {
    vi.useFakeTimers(); const { requests } = submissionTransport();
    const mounted = mountApp('/app/projects/demo/product');
    fireEvent.click(screen.getByTestId('product-manual-mode')); fireEvent.click(screen.getByTestId('product-prefill'));
    fireEvent.click(screen.getByTestId('product-submit')); await advance(); mounted.unmount(); await advance(200);
    expect(requests.some(r => r.path.endsWith('/confirm'))).toBe(true);
    expect(requests.find(r => r.path.endsWith('/confirm'))?.signal?.aborted).toBe(false);
  });
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-007 / FE-PRODUCT-GROUNDING: link facts come only from supplied source');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-008 / FE-PRODUCT-VALIDATION: reject non-HTTPS before submission');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-010 / FE-PRODUCT-LIFECYCLE: failed/missing/unfinished Profile never fabricates success');
  it.todo('DESIRED_ACCEPTANCE FE-DEFECT-011 / FE-EFFECT-CLEANUP: unmount cancels unfinished submission effects');
});
