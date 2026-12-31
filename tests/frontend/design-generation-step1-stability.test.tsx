import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AppProviders } from '@/app/providers/AppProviders';
import App from '@/App';
import type { DesignCampaignDto } from '@/api/design-generation';
import {
  clearPersistedLiveDesignIds,
  setDesignGenerationModeOverrideForTest,
} from '@/features/design-generation/services/live/mode-config';

const NOW = '2026-12-30T12:00:00.000Z';

function json(body: unknown, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: status === 204 ? undefined : { 'content-type': 'application/json' },
  });
}

function makeFakeImageFile(name: string, seedByte: number): File {
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, seedByte, seedByte + 1, seedByte + 2]);
  return new File([bytes], name, { type: 'image/png', lastModified: 1_700_000_000_000 + seedByte });
}

interface MockServerOptions {
  readonly delayUploadMs?: number;
  readonly delayDeleteMs?: number;
  readonly holdUpload?: (attempt: number) => Promise<void>;
  readonly holdProductSave?: (attempt: number, body: Record<string, unknown>) => Promise<void>;
  readonly failUploadIndices?: ReadonlySet<number>;
  readonly failPatchAttempts?: ReadonlySet<number>;
  readonly failProductSaveAttempts?: ReadonlySet<number>;
  readonly pinnedMediaIds?: ReadonlySet<string>;
  readonly enableSecondCampaign?: boolean;
}

function createStep1MockServer(options: MockServerOptions = {}) {
  let revision = 1;
  let mediaSeq = 0;
  let uploadCalls = 0;
  let deleteCalls = 0;
  let patchCalls = 0;
  let productSaveCalls = 0;
  let analysisCalls = 0;
  let lastSavedProduct: Record<string, unknown> | null = null;
  let lastAnalysisRevision: number | null = null;
  let lastAnalysisRefs: string[] = [];
  let secondCampaignPatchCalls = 0;
  let secondCampaignActiveRefs: string[] = [];

  const allMedia: DesignCampaignDto['references'][number][] = [];
  let activeRefIds: string[] = [];
  let primaryMediaId: string | null = null;
  const productRecord = {
    id: 'prod_s1',
    projectId: 'proj_s1',
    name: '',
    brand: '',
    category: 'Skincare' as const,
    productType: '',
    description: '',
    benefits: [] as string[],
    ingredients: [] as string[],
    claims: [] as string[],
    createdAt: NOW,
    updatedAt: NOW,
  };

  const buildCampaign = (): DesignCampaignDto => ({
    draft: {
      id: 'dc_s1',
      projectId: 'proj_s1',
      productId: 'prod_s1',
      revision,
      state: 'DRAFT',
      title: 'IMAGE MD Campaign',
      referenceIds: [...activeRefIds],
      primaryMediaId,
      settings: {
        themeId: 'botanical-editorial',
        requestedRoles: ['hero'],
        includeContent: true,
        locale: 'vi-VN',
        platform: 'instagram',
        objective: 'awareness',
      },
      profile: null,
    },
    references: [...allMedia],
    analysis: null,
    analysisJobId: null,
    eligibility: { digest: 'dig_' + revision, assignments: [] },
    activeJobIds: [],
    generation: null,
  });

  const fetchImpl = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url.includes('/api/v1/me')) {
      return json({ id: 'u_owner', role: 'marketer', status: 'active', email: 'owner@recut.test', fullName: 'Owner' });
    }
    if (url.includes('/api/v1/projects/proj_s1/product-media') && method === 'POST') {
      uploadCalls += 1;
      const attempt = uploadCalls;
      if (options.holdUpload) await options.holdUpload(attempt);
      if (options.delayUploadMs) await new Promise((r) => setTimeout(r, options.delayUploadMs));
      if (options.failUploadIndices?.has(attempt)) {
        return json({ code: 'STORAGE_UNAVAILABLE', message: 'Temporary storage error', details: {}, requestId: 'req', retryable: true }, 503);
      }
      if (allMedia.length >= 10) {
        return json({ code: 'MEDIA_LIMIT_REACHED', message: 'A product can have at most 10 images.', details: { limit: 10 }, requestId: 'req' }, 409);
      }
      const form = init?.body as FormData;
      const file = form?.get('file') as File | null;
      const name = file?.name ?? `img_${attempt}.png`;
      let sha256 = `sha_${name}_${file?.size ?? 0}`;
      if (file && typeof crypto !== 'undefined' && crypto.subtle) {
        const buf = typeof file.arrayBuffer === 'function'
          ? await file.arrayBuffer()
          : await new Promise<ArrayBuffer>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as ArrayBuffer);
              reader.onerror = () => reject(reader.error);
              reader.readAsArrayBuffer(file);
            });
        const dig = await crypto.subtle.digest('SHA-256', buf);
        sha256 = Array.from(new Uint8Array(dig), (b) => b.toString(16).padStart(2, '0')).join('');
      }
      mediaSeq += 1;
      const item: DesignCampaignDto['references'][number] = {
        id: `med_${mediaSeq}`,
        projectId: 'proj_s1',
        productId: 'prod_s1',
        role: allMedia.length === 0 ? 'hero' : 'gallery',
        mediaType: 'image/png',
        sizeBytes: file?.size ?? 11,
        sha256,
        width: 1024,
        height: 1024,
        originalFilename: name,
        createdAt: NOW,
      };
      allMedia.push(item);
      return json(item, 201);
    }
    if (/\/api\/v1\/product-media\/([^/]+)\/content/.test(url) && method === 'GET') {
      return new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { 'content-type': 'image/png' } });
    }
    const deleteMatch = url.match(/\/api\/v1\/product-media\/([^/?]+)$/);
    if (deleteMatch && method === 'DELETE') {
      deleteCalls += 1;
      const mediaId = deleteMatch[1];
      if (activeRefIds.includes(mediaId) || options.pinnedMediaIds?.has(mediaId)) {
        return json({ code: 'MEDIA_IN_USE', message: 'Media is referenced by a campaign or its history.', details: {}, requestId: 'req' }, 409);
      }
      // Mirrors ProductMediaService.delete: DB delete commits immediately BEFORE external Cloudinary blob deletion returns 204
      const idx = allMedia.findIndex((m) => m.id === mediaId);
      if (idx >= 0) allMedia.splice(idx, 1);
      if (options.delayDeleteMs) await new Promise((r) => setTimeout(r, options.delayDeleteMs));
      return json(null, 204);
    }
    if (url.includes('/api/v1/projects/proj_s1/product') && method === 'GET') {
      return json(productRecord);
    }
    if (url.includes('/api/v1/projects/proj_s1/product') && method === 'PUT') {
      productSaveCalls += 1;
      const attempt = productSaveCalls;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (options.holdProductSave) await options.holdProductSave(attempt, body);
      if (options.failProductSaveAttempts?.has(attempt)) {
        return json({ code: 'SERVICE_UNAVAILABLE', message: 'Temporary save failure', details: {}, requestId: 'req', retryable: true }, 503);
      }
      Object.assign(productRecord, {
        name: String(body.name ?? ''),
        brand: String(body.brand ?? ''),
        category: (body.category === 'Cosmetics' ? 'Cosmetics' : 'Skincare') as 'Skincare' | 'Cosmetics',
        productType: String(body.productType ?? body.category ?? ''),
        description: String(body.description ?? ''),
        benefits: Array.isArray(body.benefits) ? body.benefits : [],
        updatedAt: NOW,
      });
      lastSavedProduct = { ...productRecord };
      return json(productRecord);
    }
    if (url.includes('/api/v1/projects/proj_s1/design-campaign') && method === 'GET') {
      return json(buildCampaign());
    }
    if (/\/api\/v1\/design-campaigns\/dc_s1(?:\?|$)/.test(url) && method === 'PATCH') {
      patchCalls += 1;
      const attempt = patchCalls;
      if (options.failPatchAttempts?.has(attempt)) {
        return json({ code: 'SERVICE_UNAVAILABLE', message: 'Temporary draft patch failure', details: {}, requestId: 'req', retryable: true }, 503);
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        expectedRevision?: number;
        referenceIds?: string[];
        primaryMediaId?: string | null;
      };
      if (body.expectedRevision !== revision) {
        return json({ code: 'DESIGN_REVISION_CONFLICT', message: 'Revision conflict', details: {}, requestId: 'req' }, 409);
      }
      if (Array.isArray(body.referenceIds)) {
        // Mirrors DesignCampaignService.updateDesignDraft line 1627: missing mediaId throws 404 NOT_FOUND
        for (const id of body.referenceIds) {
          if (!allMedia.some((m) => m.id === id)) {
            return json({ code: 'NOT_FOUND', message: 'Resource not found.', details: {}, requestId: 'req' }, 404);
          }
        }
      }
      revision += 1;
      if (Array.isArray(body.referenceIds)) {
        activeRefIds = [...body.referenceIds];
        primaryMediaId = body.primaryMediaId ?? null;
      }
      return json(buildCampaign().draft);
    }
    if (options.enableSecondCampaign && url.includes('/api/v1/projects/proj_s2/product') && method === 'GET') {
      return json({ ...productRecord, id: 'prod_s2', projectId: 'proj_s2', brand: 'Campaign B', name: 'Campaign B Serum' });
    }
    if (options.enableSecondCampaign && url.includes('/api/v1/projects/proj_s2/design-campaign') && method === 'GET') {
      return json({
        ...buildCampaign(),
        draft: {
          ...buildCampaign().draft,
          id: 'dc_s2',
          projectId: 'proj_s2',
          productId: 'prod_s2',
          revision: 1,
          title: 'Campaign B',
          referenceIds: [...secondCampaignActiveRefs],
          primaryMediaId: secondCampaignActiveRefs[0] ?? null,
        },
        references: [],
      });
    }
    if (options.enableSecondCampaign && /\/api\/v1\/design-campaigns\/dc_s2(?:\?|$)/.test(url) && method === 'PATCH') {
      secondCampaignPatchCalls += 1;
      const body = JSON.parse(String(init?.body ?? '{}')) as { referenceIds?: string[] };
      if (Array.isArray(body.referenceIds)) secondCampaignActiveRefs = [...body.referenceIds];
      return json({ ...buildCampaign().draft, id: 'dc_s2', projectId: 'proj_s2', productId: 'prod_s2', revision: 2 });
    }
    if (options.enableSecondCampaign && url.includes('/api/v1/design-campaigns/dc_s2/adaptive-configuration')) {
      return json({ code: 'NOT_FOUND', message: 'Not configured', details: {}, requestId: 'req' }, 404);
    }
    if (url.includes('/api/v1/design-campaigns/dc_s1/adaptive-configuration') && method === 'GET') {
      return json({ code: 'NOT_FOUND', message: 'Not configured', details: {}, requestId: 'req' }, 404);
    }
    if (url.includes('/api/v1/design-campaigns/dc_s1/analyses') && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { expectedRevision?: number };
      if (body.expectedRevision !== revision) {
        return json({ code: 'DESIGN_REVISION_CONFLICT', message: 'Revision conflict', details: {}, requestId: 'req' }, 409);
      }
      analysisCalls += 1;
      lastAnalysisRevision = body.expectedRevision;
      lastAnalysisRefs = [...activeRefIds];
      return json({
        campaignId: 'dc_s1',
        jobId: `job_ana_${analysisCalls}`,
        generationId: null,
        statusUrl: `/api/v1/design-jobs/job_ana_${analysisCalls}`,
        simulated: false,
      }, 202);
    }
    if (url.includes('/api/v1/design-jobs/job_ana_') && method === 'GET') {
      return json({
        id: 'job_ana_1',
        campaignId: 'dc_s1',
        operation: 'ANALYSIS',
        state: 'RUNNING',
        revision: 1,
        simulated: false,
        updatedAt: NOW,
      });
    }
    return json({ code: 'NOT_FOUND', message: 'Unhandled mock route: ' + method + ' ' + url, details: {}, requestId: 'req' }, 404);
  });

  return {
    fetchImpl,
    get uploadCalls() { return uploadCalls; },
    get deleteCalls() { return deleteCalls; },
    get patchCalls() { return patchCalls; },
    get productSaveCalls() { return productSaveCalls; },
    get analysisCalls() { return analysisCalls; },
    get lastSavedProduct() { return lastSavedProduct; },
    get lastAnalysisRevision() { return lastAnalysisRevision; },
    get lastAnalysisRefs() { return lastAnalysisRefs; },
    get activeRefIds() { return activeRefIds; },
    get allMedia() { return allMedia; },
    get secondCampaignPatchCalls() { return secondCampaignPatchCalls; },
    get secondCampaignActiveRefs() { return secondCampaignActiveRefs; },
    productRecord,
  };
}

describe('RECUT-DG-S1-UX-STABILITY-01 — Step 1 Upload, Form & State Isolation', () => {
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.stubEnv('VITE_RECUT_DESIGN_WORKSPACE_ENABLED', 'true');
    setDesignGenerationModeOverrideForTest('backend');
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearPersistedLiveDesignIds('u_owner');
    clearPersistedLiveDesignIds('dev-local');
    URL.createObjectURL = vi.fn(() => 'blob:mock-preview-url');
    URL.revokeObjectURL = vi.fn();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    window.scrollTo = vi.fn();
  });

  afterEach(async () => {
    cleanup();
    await new Promise((r) => setTimeout(r, 0));
    vi.unstubAllEnvs();
    setDesignGenerationModeOverrideForTest(null);
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  });

  it('FIX-01 & FIX-04: uploads 5 images, deletes all 5, re-uploads exact same 5 files (and individual delete+reupload), and renders exactly ONE analysis action', async () => {
    const server = createStep1MockServer();
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    render(<AppProviders><App /></AppProviders>);

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 }) as HTMLInputElement;

    // FIX-04: Exactly ONE "Phân tích sản phẩm" button visible on Step 1
    expect(screen.getAllByRole('button', { name: /Phân tích sản phẩm/i })).toHaveLength(1);
    expect(screen.queryByTestId('analyze-product-button')).toBeNull();
    expect(screen.getByTestId('design-primary-action')).toHaveTextContent('Phân tích sản phẩm');

    // 1. Upload 5 images
    const fiveFiles = [1, 2, 3, 4, 5].map((i) => makeFakeImageFile(`image-md-${i}.png`, i * 10));
    fireEvent.change(fileInput, { target: { files: fiveFiles } });
    expect(fileInput.value).toBe('');

    await waitFor(() => {
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 5 ảnh');
    }, { timeout: 5000 });
    expect(server.uploadCalls).toBe(5);
    expect(server.activeRefIds).toHaveLength(5);

    // 2. Delete all 5 images one by one
    for (const id of [...server.activeRefIds]) {
      const menuBtn = screen.getByTestId(`reference-menu-${id}`);
      fireEvent.pointerDown(menuBtn, { button: 0, ctrlKey: false });
      fireEvent.click(menuBtn);
      const removeItem = await screen.findByTestId(`remove-reference-${id}`);
      fireEvent.click(removeItem);
      await waitFor(() => {
        expect(screen.queryByTestId(`reference-card-${id}`)).toBeNull();
      });
    }
    await waitFor(() => {
      expect(screen.getByTestId('reference-empty-state')).toBeInTheDocument();
      expect(server.allMedia).toHaveLength(0);
    });
    expect(server.deleteCalls).toBe(5);

    // 3. Re-upload the EXACT SAME 5 files -> all 5 succeed cleanly!
    const sameFiveFiles = [1, 2, 3, 4, 5].map((i) => makeFakeImageFile(`image-md-${i}.png`, i * 10));
    fireEvent.change(fileInput, { target: { files: sameFiveFiles } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 5 ảnh');
    }, { timeout: 5000 });
    expect(server.activeRefIds).toHaveLength(5);
    expect(server.allMedia).toHaveLength(5);
    expect(screen.queryByTestId('reference-upload-errors')).toBeNull();

    // 4. Delete and re-upload a single individual reference
    const firstId = server.activeRefIds[0];
    const menuBtn = screen.getByTestId(`reference-menu-${firstId}`);
    fireEvent.pointerDown(menuBtn, { button: 0, ctrlKey: false });
    fireEvent.click(menuBtn);
    fireEvent.click(await screen.findByTestId(`remove-reference-${firstId}`));
    await waitFor(() => {
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 4 ảnh');
    });

    fireEvent.change(fileInput, { target: { files: [makeFakeImageFile('image-md-1.png', 10)] } });
    await waitFor(() => {
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 5 ảnh');
    });
    expect(server.activeRefIds).toHaveLength(5);
  }, 15_000);

  it('FIX-01 (pinned reuse & race): re-attaches pinned historical media without re-uploading and never resurrects deleted pending upload on delayed response', async () => {
    let releaseUpload!: () => void;
    let holdActive = false;
    const server = createStep1MockServer({
      pinnedMediaIds: new Set(['med_1']),
      holdUpload: async () => {
        if (!holdActive) return;
        await new Promise<void>((resolve) => {
          releaseUpload = resolve;
        });
      },
    });
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    render(<AppProviders><App /></AppProviders>);
    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 }) as HTMLInputElement;

    // Upload 1 pinned file, delete it (backend returns 409 MEDIA_IN_USE so it stays in allMedia), then re-upload same bytes -> reused with 0 new POST /product-media!
    fireEvent.change(fileInput, { target: { files: [makeFakeImageFile('pinned-serum.png', 77)] } });
    await waitFor(() => expect(screen.getByTestId('reference-card-med_1')).toBeInTheDocument());
    expect(server.uploadCalls).toBe(1);

    const menuBtn = screen.getByTestId('reference-menu-med_1');
    fireEvent.pointerDown(menuBtn, { button: 0, ctrlKey: false });
    fireEvent.click(menuBtn);
    fireEvent.click(await screen.findByTestId('remove-reference-med_1'));
    await waitFor(() => expect(screen.getByTestId('reference-empty-state')).toBeInTheDocument());
    expect(server.allMedia).toHaveLength(1); // pinned asset preserved

    fireEvent.change(fileInput, { target: { files: [makeFakeImageFile('pinned-serum.png', 77)] } });
    await waitFor(() => expect(screen.getByTestId('reference-card-med_1')).toBeInTheDocument());
    // Reused existing stored asset cleanly without duplicate upload!
    expect(server.uploadCalls).toBe(1);
    expect(server.activeRefIds).toEqual(['med_1']);

    // Delayed upload response after cancelling pending file -> must NOT resurrect deleted reference
    holdActive = true;
    fireEvent.change(fileInput, { target: { files: [makeFakeImageFile('cancelled-in-flight.png', 88)] } });
    await waitFor(() => expect(server.uploadCalls).toBe(2));
    const removePendingBtn = await screen.findByLabelText('Gỡ ảnh chờ tải lên cancelled-in-flight.png');
    fireEvent.click(removePendingBtn);
    releaseUpload();

    await new Promise((r) => setTimeout(r, 80));
    expect(server.activeRefIds).toEqual(['med_1']);
    expect(screen.queryByTestId('reference-card-med_2')).toBeNull();
  });

  it('FIX-02 & FIX-03: keeps product fields editable during active upload, preserves focus/cursor/latest edit when older autosave arrives late, recovers from failures, and submits latest state to analysis without duplicates', async () => {
    let releaseUpload!: () => void;
    let releaseFirstSave!: () => void;
    let releaseSecondSave!: () => void;

    const server = createStep1MockServer({
      holdUpload: () => new Promise<void>((resolve) => { releaseUpload = resolve; }),
      holdProductSave: async (attempt) => {
        if (attempt === 1) {
          await new Promise<void>((resolve) => { releaseFirstSave = resolve; });
        } else if (attempt === 2) {
          await new Promise<void>((resolve) => { releaseSecondSave = resolve; });
        }
      },
      failProductSaveAttempts: new Set([3]),
    });

    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    render(<AppProviders><App /></AppProviders>);

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 });
    const brandInput = screen.getByTestId('design-product-brand') as HTMLInputElement;
    const categorySelect = screen.getByTestId('design-product-category');
    const nameInput = screen.getByTestId('design-product-name') as HTMLInputElement;

    // Start an upload that stays in flight
    fireEvent.change(fileInput, { target: { files: [makeFakeImageFile('active-upload.png', 33)] } });
    await waitFor(() => expect(screen.getByText('Đang tải lên 1 ảnh sản phẩm…')).toBeInTheDocument());

    // FIX-02: Product fields MUST remain enabled & editable while image is actively uploading!
    expect(brandInput).toBeEnabled();
    expect(nameInput).toBeEnabled();
    expect(screen.getByTestId('design-primary-action')).toBeDisabled(); // Disabled while uploading
    expect(screen.getByTestId('design-primary-action')).toHaveTextContent('Đang tải ảnh…');

    // Type continuously while upload is in flight -> focus & cursor preserved!
    brandInput.focus();
    fireEvent.change(brandInput, { target: { value: 'IMAGE MD' } });
    fireEvent.change(categorySelect, { target: { value: 'Skincare' } });
    nameInput.focus();
    fireEvent.change(nameInput, { target: { value: 'Restoring Power-C' } });
    nameInput.setSelectionRange(17, 17);
    expect(document.activeElement).toBe(nameInput);

    // Release upload once POST /product-media is actually in flight
    await waitFor(() => expect(server.uploadCalls).toBe(1));
    releaseUpload();
    await waitFor(() => expect(screen.getByTestId('reference-card-med_1')).toBeInTheDocument());

    // FIX-03: Wait for debounced autosave #1 to start (600ms) -> inputs MUST NOT disable or lose focus!
    await waitFor(() => expect(server.productSaveCalls).toBe(1), { timeout: 2500 });
    expect(nameInput).toBeEnabled();
    expect(document.activeElement).toBe(nameInput);
    expect(screen.queryByText('Đang tải chiến dịch…')).toBeNull();

    // Continue typing while autosave #1 is still pending -> triggers newer edit + autosave #2
    fireEvent.change(nameInput, { target: { value: 'Restoring Power-C Serum 30ml' } });
    await waitFor(() => expect(server.productSaveCalls).toBe(2), { timeout: 2500 });
    expect(nameInput.isConnected).toBe(true);
    expect(document.activeElement).toBe(nameInput);

    // Resolve autosave #2 FIRST, then resolve older autosave #1 LATE -> newer local value MUST NOT be overwritten!
    releaseSecondSave();
    await new Promise((r) => setTimeout(r, 30));
    expect(nameInput.isConnected).toBe(true);
    expect(document.activeElement).toBe(nameInput);
    releaseFirstSave();
    await new Promise((r) => setTimeout(r, 30));

    expect(nameInput.value).toBe('Restoring Power-C Serum 30ml');
    expect(document.activeElement).toBe(nameInput);

    // Trigger autosave #3 which fails (503) -> input preserved + recoverable error banner shown
    fireEvent.change(nameInput, { target: { value: 'Restoring Power-C Serum V2' } });
    await waitFor(() => expect(screen.getByTestId('product-autosave-error')).toBeInTheDocument(), { timeout: 2500 });
    expect(nameInput.value).toBe('Restoring Power-C Serum V2');
    expect(nameInput).toBeEnabled();

    // Recover from autosave failure via inline retry button
    fireEvent.click(screen.getByTestId('retry-product-autosave-button'));
    await waitFor(() => expect(screen.queryByTestId('product-autosave-error')).toBeNull());
    expect(server.lastSavedProduct?.name).toBe('Restoring Power-C Serum V2');

    // FIX-04: Click single canonical analysis CTA twice rapidly -> submits ONLY ONE analysis with latest persisted state!
    const primaryBtn = screen.getByTestId('design-primary-action');
    expect(primaryBtn).toBeEnabled();
    fireEvent.click(primaryBtn);
    fireEvent.click(primaryBtn);

    await waitFor(() => expect(server.analysisCalls).toBe(1));
    expect(server.lastAnalysisRefs).toEqual(['med_1']);
    expect(server.lastSavedProduct?.brand).toBe('IMAGE MD');
    expect(server.lastSavedProduct?.name).toBe('Restoring Power-C Serum V2');
  }, 15_000);

  it('FIX-03 (reload recovery): persists edited draft in background and recovers it cleanly after reload', async () => {
    const server = createStep1MockServer();
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    const firstRender = render(<AppProviders><App /></AppProviders>);

    fireEvent.change(await screen.findByTestId('design-product-brand', {}, { timeout: 5000 }), { target: { value: 'IMAGE MD' } });
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
    fireEvent.change(screen.getByTestId('design-product-name'), { target: { value: 'Restoring Youth Serum' } });

    // Wait for background autosave to persist
    await waitFor(() => expect(server.productSaveCalls).toBe(1), { timeout: 2500 });
    await waitFor(() => expect(server.lastSavedProduct?.name).toBe('Restoring Youth Serum'));

    // Simulate reload by unmounting and mounting fresh AppProviders
    firstRender.unmount();
    render(<AppProviders><App /></AppProviders>);

    await waitFor(() => {
      expect((screen.getByTestId('design-product-brand') as HTMLInputElement).value).toBe('IMAGE MD');
      expect((screen.getByTestId('design-product-name') as HTMLInputElement).value).toBe('Restoring Youth Serum');
    }, { timeout: 5000 });
  });

  it('STAB-02 (delete/re-upload race): slow Cloudinary DELETE never causes stale 404 NOT_FOUND on immediate re-upload of same files', async () => {
    const server = createStep1MockServer({ delayDeleteMs: 120 });
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    render(<AppProviders><App /></AppProviders>);

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 }) as HTMLInputElement;
    const batch = [
      makeFakeImageFile('serum011.jpg', 11),
      makeFakeImageFile('serum012.jpg', 12),
      makeFakeImageFile('serum014.jpg', 14),
      makeFakeImageFile('serum015.jpg', 15),
    ];

    fireEvent.change(fileInput, { target: { files: batch } });
    await waitFor(() => expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 4 ảnh'), { timeout: 5000 });

    // Rapidly delete all 4 images while DELETE calls are slow (120ms after Postgres commit)
    for (const id of [...server.activeRefIds]) {
      const menuBtn = screen.getByTestId(`reference-menu-${id}`);
      fireEvent.pointerDown(menuBtn, { button: 0, ctrlKey: false });
      fireEvent.click(menuBtn);
      fireEvent.click(await screen.findByTestId(`remove-reference-${id}`));
      await waitFor(() => expect(screen.queryByTestId(`reference-card-${id}`)).toBeNull());
    }

    // IMMEDIATELY re-upload the exact same 4 files BEFORE slow DELETEs settle -> zero 404 NOT_FOUND errors!
    const reupload = [
      makeFakeImageFile('serum011.jpg', 11),
      makeFakeImageFile('serum012.jpg', 12),
      makeFakeImageFile('serum014.jpg', 14),
      makeFakeImageFile('serum015.jpg', 15),
    ];
    fireEvent.change(fileInput, { target: { files: reupload } });

    await waitFor(() => expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 4 ảnh'), { timeout: 5000 });
    expect(server.activeRefIds).toHaveLength(4);
    expect(server.allMedia).toHaveLength(4);
    expect(screen.queryByTestId('reference-upload-errors')).toBeNull();
  }, 15_000);

  it('STAB-02 (partial failure, idempotent retry without duplicate media, accurate footer count, readiness blocking, and immediate analyze after edit)', async () => {
    // Upload succeeds for all 4 images, but PATCH #2 (for serum012.jpg) fails with 503!
    const server = createStep1MockServer({
      failPatchAttempts: new Set([2]),
    });
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    render(<AppProviders><App /></AppProviders>);

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 }) as HTMLInputElement;
    fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'IMAGE MD' } });
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
    fireEvent.change(screen.getByTestId('design-product-name'), { target: { value: 'Power-C Serum' } });

    // Upload 4 images concurrently with pending product autosave
    const files4 = [
      makeFakeImageFile('serum011.jpg', 11),
      makeFakeImageFile('serum012.jpg', 12),
      makeFakeImageFile('serum014.jpg', 14),
      makeFakeImageFile('serum015.jpg', 15),
    ];
    fireEvent.change(fileInput, { target: { files: files4 } });

    // Wait for batch to finish: 3 attached, 1 failed (serum012.jpg)
    await waitFor(() => {
      expect(screen.getByTestId('pending-upload-card-serum012.jpg')).toBeInTheDocument();
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 3 ảnh · 1 ảnh tải thất bại');
    }, { timeout: 5000 });

    // Footer MUST count ONLY 3 valid attached images (NEVER 4!) and primary analysis CTA MUST be DISABLED!
    expect(server.activeRefIds).toHaveLength(3);
    expect(screen.getByTestId('step-product-failed-uploads-warning')).toBeInTheDocument();
    expect(screen.getByTestId('step-product-footer-reference-count')).toHaveTextContent('3 ảnh hợp lệ');
    expect(screen.getByTestId('design-primary-action')).toBeDisabled();
    expect(screen.getByTestId('reference-upload-errors')).toHaveTextContent('serum012.jpg');

    const uploadsBeforeRetry = server.uploadCalls;
    expect(uploadsBeforeRetry).toBe(4); // POST /product-media succeeded for all 4 before PATCH #2 failed

    // Click Retry on serum012.jpg -> MUST attach existing uploaded media WITHOUT creating a duplicate POST /product-media!
    fireEvent.click(screen.getByRole('button', { name: 'Thử tải lại serum012.jpg' }));
    await waitFor(() => {
      expect(screen.queryByTestId('pending-upload-card-serum012.jpg')).toBeNull();
      expect(screen.getByTestId('reference-count-badge')).toHaveTextContent('Đã tải lên 4 ảnh');
      expect(screen.getByTestId('design-primary-action')).toBeEnabled();
    }, { timeout: 5000 });

    expect(server.uploadCalls).toBe(4); // ZERO duplicate media upload!
    expect(server.activeRefIds).toHaveLength(4);
    expect(screen.queryByTestId('reference-upload-errors')).toBeNull();
    expect(screen.getByTestId('step-product-footer-reference-count')).toHaveTextContent('4 ảnh');

    // Immediate analysis submission right after editing a field (BEFORE 600ms debounce timer fires!)
    fireEvent.change(screen.getByTestId('design-product-name'), { target: { value: 'IMAGE MD Restoring Power-C Serum 30ml' } });
    fireEvent.click(screen.getByTestId('design-primary-action'));

    await waitFor(() => expect(server.analysisCalls).toBe(1), { timeout: 5000 });
    expect(server.lastSavedProduct?.name).toBe('IMAGE MD Restoring Power-C Serum 30ml');
    expect(server.lastAnalysisRefs).toHaveLength(4);
  }, 15_000);

  it('STAB-02 (remove failed reference unblocks analysis & campaign switch isolates in-flight uploads)', async () => {
    let releaseSlowUpload!: () => void;
    const server = createStep1MockServer({
      failUploadIndices: new Set([2]),
      holdUpload: async (attempt) => {
        if (attempt === 3) {
          await new Promise<void>((resolve) => { releaseSlowUpload = resolve; });
        }
      },
      enableSecondCampaign: true,
    });
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s1');
    const view = render(<AppProviders><App /></AppProviders>);

    const fileInput = await screen.findByTestId('reference-file-input', {}, { timeout: 5000 }) as HTMLInputElement;
    fireEvent.change(screen.getByTestId('design-product-brand'), { target: { value: 'IMAGE MD' } });
    fireEvent.change(screen.getByTestId('design-product-category'), { target: { value: 'Skincare' } });
    fireEvent.change(screen.getByTestId('design-product-name'), { target: { value: 'Power-C Serum' } });

    // Upload 2 files: file 1 succeeds, file 2 fails (503) -> analysis blocked
    fireEvent.change(fileInput, {
      target: { files: [makeFakeImageFile('ok-1.png', 21), makeFakeImageFile('bad-2.png', 22)] },
    });
    await waitFor(() => {
      expect(screen.getByTestId('reference-card-med_1')).toBeInTheDocument();
      expect(screen.getByTestId('pending-upload-card-bad-2.png')).toBeInTheDocument();
      expect(screen.getByTestId('step-product-failed-uploads-warning')).toBeInTheDocument();
      expect(screen.getByTestId('design-primary-action')).toBeDisabled();
    }, { timeout: 5000 });
    expect(screen.getByTestId('step-product-footer-reference-count')).toHaveTextContent('1 ảnh hợp lệ');

    // Explicitly removing the failed file clears its error and unblocks analysis with the 1 valid reference!
    fireEvent.click(screen.getByLabelText('Gỡ ảnh chờ tải lên bad-2.png'));
    await waitFor(() => {
      expect(screen.queryByTestId('pending-upload-card-bad-2.png')).toBeNull();
      expect(screen.queryByTestId('reference-upload-errors')).toBeNull();
      expect(screen.getByTestId('design-primary-action')).toBeEnabled();
    });

    // Now start a slow upload (attempt #3) on Campaign A, then switch to Campaign B while it is in flight!
    fireEvent.change(fileInput, { target: { files: [makeFakeImageFile('slow-a.png', 23)] } });
    await waitFor(() => expect(server.uploadCalls).toBe(3));

    // Navigate to Campaign B (proj_s2)
    window.history.pushState({}, '', '/app/design-generation/product?projectId=proj_s2');
    view.unmount();
    render(<AppProviders><App /></AppProviders>);
    await waitFor(() => {
      expect((screen.getByTestId('design-product-brand') as HTMLInputElement).value).toBe('Campaign B');
    }, { timeout: 5000 });

    // Resolve Campaign A's in-flight upload late -> MUST NOT leak into Campaign B!
    releaseSlowUpload();
    await new Promise((r) => setTimeout(r, 80));
    expect(server.secondCampaignPatchCalls).toBe(0);
    expect(server.secondCampaignActiveRefs).toEqual([]);
    expect(screen.getByTestId('reference-empty-state')).toBeInTheDocument();
  }, 15_000);
});
