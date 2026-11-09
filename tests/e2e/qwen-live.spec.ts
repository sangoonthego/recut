import { expect, test, type Page } from '@playwright/test';
import type { components } from '../../contracts/generated/public';
import type { ScriptDiagnostic } from './qwen-live-diagnostics';

type Dto = components['schemas'];
type Mode = 'mock' | 'live' | 'diagnostic-mock' | 'diagnostic-live' | 'diagnostic-live-03'
  | 'child-live' | 'child-script-retry' | 'child-script-retry-02' | 'child-script-new';
type Budget = { mode: Mode; used: { product: boolean; angle: boolean; script: boolean } };

async function read<T>(page: Page, url: string): Promise<T> {
  const response = await page.request.get(url);
  expect(response.status(), `GET ${url}`).toBe(200);
  return await response.json() as T;
}

async function completedJob(page: Page, id: string, phase: string): Promise<Dto['Job']> {
  for (let attempt = 0; attempt < 240; attempt++) {
    const job = await read<Dto['Job']>(page, `/api/v1/jobs/${id}`);
    if (job.state === 'SUCCEEDED') return job;
    if (['FAILED_FINAL', 'FAILED_RETRYABLE', 'CANCELLED'].includes(job.state)) {
      if (phase === 'Control Script') {
        const diagnostic = await read<ScriptDiagnostic>(page, '/__e2e/script-diagnostic');
        console.log(`Safe Script diagnostic: ${diagnostic.category}; ${diagnostic.reasons.join(', ') || 'no reason available'};`
          + ` fields: ${diagnostic.fields?.join(', ') || 'none'}.`);
      }
      throw new Error(`${phase} Job did not complete: ${job.state} (${job.error?.code ?? 'no-code'}).`);
    }
    await page.waitForTimeout(500);
  }
  throw new Error(`${phase} Job did not complete before the timeout.`);
}

async function budget(page: Page) { return read<Budget>(page, '/__e2e/budget'); }

test('QLE-006: CeraVe Product, Angle and Script persist and recover through Qwen', async ({ page }) => {
  test.skip(['child-script-retry', 'child-script-retry-02', 'child-script-new'].includes(process.env.RECUT_QWEN_E2E_MODE ?? ''),
    'Script-only modes use the existing project.');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const identity = await read<{ purpose: string; database: string; mode: Mode }>(page, '/__e2e/identity');
  expect(identity.purpose).toBe(identity.mode === 'child-live' ? 'QWEN-CHILD-P1-01' : 'QWEN-LIVE-E2E-01');
  expect(identity.database).toBe(identity.mode === 'child-live' ? 'isolated-child-branch' : 'owned-container');
  expect(identity.mode).toBe(process.env.RECUT_QWEN_E2E_MODE);
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: false });
  const diagnostic = identity.mode.startsWith('diagnostic-');
  const upstreamProvider = diagnostic ? 'deterministic-local' : 'xkiro-qwen';

  await page.goto('/app/projects/new/product');
  await page.getByTestId('product-manual-mode').click();
  await page.getByRole('button', { name: 'Điền CeraVe từ nguồn hãng' }).click();
  await expect(page.getByTestId('product-name')).toHaveValue('CeraVe Kem dưỡng ẩm toàn thân');
  const projectResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === '/api/v1/projects');
  const productJobResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && /\/api\/v1\/products\/[^/]+\/product-profile-jobs$/.test(new URL(response.url()).pathname));
  await page.getByTestId('product-submit').click();
  const projectHttp = await projectResponse;
  expect(projectHttp.status()).toBe(201);
  const project = await projectHttp.json() as Dto['Project'];
  if (identity.mode === 'child-live') console.log(`Child-branch CeraVe project ID: ${project.id}.`);
  const productJobHttp = await productJobResponse;
  expect(productJobHttp.status()).toBe(202);
  const productAccepted = await productJobHttp.json() as Dto['JobAccepted'];
  expect(productAccepted.simulated).toBe(diagnostic);
  await completedJob(page, productAccepted.jobId, 'Product Profile');
  await expect.poll(async () => {
    if (page.url().includes('/creative-settings')) return 'setup';
    if (await page.getByRole('button', { name: 'Kiểm tra tiến trình' }).isVisible()) return 'resume';
    return 'waiting';
  }, { timeout: 15_000 }).not.toBe('waiting');
  if (!page.url().includes('/creative-settings')) await page.getByRole('button', { name: 'Kiểm tra tiến trình' }).click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${project.id}/creative-settings$`));
  const profilePath = `/api/v1/projects/${project.id}/product-profile`;
  const profile = await read<Dto['ProductProfileState']>(page, profilePath);
  expect(profile.profile?.status).toBe('approved');
  expect(profile.profile?.facts.name).toBe('CeraVe Kem dưỡng ẩm toàn thân');
  expect(profile.profile?.provenance.provider).toBe(upstreamProvider);
  expect(profile.profile?.provenance.simulated).toBe(diagnostic);
  expect(profile.job?.id).toBe(productAccepted.jobId);
  expect((await budget(page)).used).toEqual({ product: !diagnostic, angle: false, script: false });
  await page.reload();
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  expect((await read<Dto['ProductProfileState']>(page, profilePath)).profile?.id).toBe(profile.profile?.id);
  console.log(`${identity.mode}: Product Profile persisted and reloaded (${upstreamProvider}).`);

  await page.getByTestId('setup-cta-input').fill('Tìm hiểu sản phẩm');
  await page.getByRole('button', { name: '15s', exact: true }).click();
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${project.id}/angles$`));
  const angleResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === `/api/v1/projects/${project.id}/creative-angles/generate`);
  await page.getByTestId('angle-generate').click();
  const angleHttp = await angleResponse;
  expect(angleHttp.status()).toBe(202);
  const angleAccepted = await angleHttp.json() as Dto['JobAccepted'];
  expect(angleAccepted.simulated).toBe(diagnostic);
  await completedJob(page, angleAccepted.jobId, 'Creative Angle');
  await expect(page.getByTestId('angle-card')).toHaveCount(3);
  const anglePath = `/api/v1/projects/${project.id}/creative-angles`;
  const angles = await read<Dto['CreativeAngleState']>(page, anglePath);
  expect(angles.candidates).toHaveLength(3);
  expect(angles.candidates.every(angle => angle.provenance.provider === upstreamProvider
    && angle.provenance.simulated === diagnostic)).toBe(true);
  expect((await budget(page)).used).toEqual({ product: !diagnostic, angle: !diagnostic, script: false });
  await page.getByRole('radio').nth(1).click();
  await page.getByTestId('angle-confirm').click();
  await expect(page).toHaveURL(new RegExp(`/app/projects/${project.id}/script$`));
  const selected = (await read<Dto['CreativeAngleState']>(page, anglePath)).candidates.filter(angle => angle.status === 'selected');
  expect(selected).toHaveLength(1);
  await page.reload();
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  expect((await read<Dto['CreativeAngleState']>(page, anglePath)).candidates.filter(angle => angle.status === 'selected')
    .map(angle => angle.id)).toEqual(selected.map(angle => angle.id));
  console.log(`${identity.mode}: Creative Angle persisted and reloaded (${upstreamProvider}).`);

  const scriptResponse = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === `/api/v1/projects/${project.id}/control-scripts/generate`);
  await page.getByTestId('script-generate').click();
  const scriptHttp = await scriptResponse;
  expect(scriptHttp.status()).toBe(202);
  const scriptAccepted = await scriptHttp.json() as Dto['JobAccepted'];
  expect(scriptAccepted.simulated).toBe(false);
  await completedJob(page, scriptAccepted.jobId, 'Control Script');
  await expect(page.getByTestId('script-title')).toBeVisible();
  const scriptPath = `/api/v1/projects/${project.id}/control-script`;
  const script = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(script.script?.provenance.provider).toBe('xkiro-qwen');
  expect(script.script?.provenance.simulated).toBe(false);
  expect(script.script?.status).toBe('draft');
  expect(script.job?.id).toBe(scriptAccepted.jobId);
  const scriptDiagnostic = await read<ScriptDiagnostic>(page, '/__e2e/script-diagnostic');
  if (identity.mode === 'diagnostic-live-03' && scriptDiagnostic.category === 'semantic-invalid') {
    expect(scriptDiagnostic.reasons).toEqual(['scene-order']);
  } else {
    expect(scriptDiagnostic).toEqual({ category: 'valid', reasons: [] });
  }
  expect((await budget(page)).used).toEqual({ product: !diagnostic, angle: !diagnostic, script: true });
  await page.getByTestId('script-confirm').click();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  const persisted = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(persisted.approvedScript?.id).toBe(script.script?.id);
  expect(persisted.approvedScript?.provenance.provider).toBe('xkiro-qwen');
  expect(persisted.approvedScript?.provenance.simulated).toBe(false);
  expect(persisted.controlledVariantsReady).toBe(true);
  expect(errors).toHaveLength(0);
  console.log(`${identity.mode}: Control Script approved and reloaded with Qwen provenance.`);
});

test('QCP-005: retry the existing child-branch Script Job once, confirm and reload', async ({ page }) => {
  test.skip(process.env.RECUT_QWEN_E2E_MODE !== 'child-script-retry', 'Only the approved retry mode runs this case.');
  const projectId = '7220aef3-42c7-4917-81e4-d349c7c55091';
  const identity = await read<{ purpose: string; database: string; mode: Mode }>(page, '/__e2e/identity');
  expect(identity).toEqual({ purpose: 'QWEN-CHILD-P1-01', database: 'isolated-child-branch',
    mode: 'child-script-retry' });
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: false });
  const profile = await read<Dto['ProductProfileState']>(page,
    `/api/v1/projects/${projectId}/product-profile`);
  expect(profile.profile?.status).toBe('approved');
  expect(profile.profile?.provenance.provider).toBe('xkiro-qwen');
  const angles = await read<Dto['CreativeAngleState']>(page,
    `/api/v1/projects/${projectId}/creative-angles`);
  expect(angles.candidates.filter(angle => angle.status === 'selected')).toHaveLength(1);
  expect(angles.candidates.every(angle => angle.provenance.provider === 'xkiro-qwen')).toBe(true);

  const scriptPath = `/api/v1/projects/${projectId}/control-script`;
  const before = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(before.script).toBeUndefined();
  expect(before.approvedScript).toBeUndefined();
  const jobId = before.job?.id;
  if (!jobId) throw new Error('The approved Script Job is missing.');
  expect(before.job?.state).toBe('FAILED_RETRYABLE');
  expect(before.job?.attempt).toBe(1);

  await page.goto(`/app/projects/${projectId}/script`);
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Thử lại cùng Job' });
  await expect(retry).toBeEnabled();
  const responsePromise = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === `/api/v1/jobs/${jobId}/retry`);
  await retry.click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const accepted = await response.json() as Dto['Job'];
  expect(accepted.id).toBe(jobId);
  expect(accepted.projectId).toBe(projectId);
  const completed = await completedJob(page, jobId, 'Control Script');
  expect(completed.attempt).toBe(2);
  await expect(page.getByTestId('script-title')).toBeVisible();
  const draft = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(draft.script?.status).toBe('draft');
  expect(draft.script?.provenance.provider).toBe('xkiro-qwen');
  expect(draft.script?.provenance.simulated).toBe(false);
  expect(draft.job?.id).toBe(jobId);
  const diagnostic = await read<ScriptDiagnostic>(page, '/__e2e/script-diagnostic');
  if (diagnostic.category === 'semantic-invalid') expect(diagnostic.reasons).toEqual(['scene-order']);
  else expect(diagnostic).toEqual({ category: 'valid', reasons: [] });
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: true });

  await page.getByTestId('script-confirm').click();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  const persisted = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(persisted.approvedScript?.id).toBe(draft.script?.id);
  expect(persisted.approvedScript?.provenance.provider).toBe('xkiro-qwen');
  expect(persisted.controlledVariantsReady).toBe(true);
  console.log(`child-script-retry: approved Script persisted and reloaded in project ${projectId}.`);
});

test('QCP-006: create one new Script Job on the child branch, confirm and reload if valid', async ({ page }) => {
  test.skip(process.env.RECUT_QWEN_E2E_MODE !== 'child-script-new', 'Only the newly approved Script mode runs this case.');
  const projectId = '7220aef3-42c7-4917-81e4-d349c7c55091';
  const identity = await read<{ purpose: string; database: string; mode: Mode }>(page, '/__e2e/identity');
  expect(identity).toEqual({ purpose: 'QWEN-CHILD-P1-01', database: 'isolated-child-branch', mode: 'child-script-new' });
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: false });

  const profile = await read<Dto['ProductProfileState']>(page, `/api/v1/projects/${projectId}/product-profile`);
  expect(profile.profile?.status).toBe('approved');
  expect(profile.profile?.provenance.provider).toBe('xkiro-qwen');
  const angles = await read<Dto['CreativeAngleState']>(page, `/api/v1/projects/${projectId}/creative-angles`);
  expect(angles.candidates.filter(angle => angle.status === 'selected')).toHaveLength(1);
  expect(angles.candidates.every(angle => angle.provenance.provider === 'xkiro-qwen')).toBe(true);
  const scriptPath = `/api/v1/projects/${projectId}/control-script`;
  const before = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(before.script).toBeUndefined();
  expect(before.approvedScript).toBeUndefined();
  expect(before.job?.state).toBe('FAILED_FINAL');
  expect(before.job?.attempt).toBe(2);
  const previousJobId = before.job?.id;
  if (!previousJobId) throw new Error('Previous terminal Script Job is missing.');

  await page.goto(`/app/projects/${projectId}/script`);
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  await expect(page.getByTestId('script-generate')).toBeEnabled();
  const responsePromise = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === `/api/v1/projects/${projectId}/control-scripts/generate`);
  await page.getByTestId('script-generate').click();
  const response = await responsePromise;
  expect(response.status()).toBe(202);
  const accepted = await response.json() as Dto['JobAccepted'];
  expect(accepted.jobId).not.toBe(previousJobId);
  const completed = await completedJob(page, accepted.jobId, 'Control Script');
  expect(completed.projectId).toBe(projectId);
  expect(completed.attempt).toBe(1);
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: true });

  const diagnostic = await read<ScriptDiagnostic>(page, '/__e2e/script-diagnostic');
  expect(diagnostic).toEqual({ category: 'valid', reasons: [] });
  const draft = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(draft.job?.id).toBe(accepted.jobId);
  expect(draft.script?.status).toBe('draft');
  expect(draft.script?.provenance.provider).toBe('xkiro-qwen');
  expect(draft.script?.provenance.simulated).toBe(false);
  expect(draft.script?.content.title.trim().length).toBeGreaterThan(0);
  expect(draft.script?.content.scenes.length).toBeGreaterThan(0);

  await expect(page.getByTestId('script-title')).toBeVisible();
  await page.getByTestId('script-confirm').click();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  const persisted = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(persisted.approvedScript?.id).toBe(draft.script?.id);
  expect(persisted.approvedScript?.provenance.provider).toBe('xkiro-qwen');
  expect(persisted.controlledVariantsReady).toBe(true);
  console.log(`child-script-new: approved Script persisted and reloaded in project ${projectId}.`);
});

test('QCP-008: retry only the newer CeraVe Script Job once, confirm and reload if valid', async ({ page }) => {
  test.skip(process.env.RECUT_QWEN_E2E_MODE !== 'child-script-retry-02', 'Only the newly approved retry mode runs this case.');
  const projectId = '7220aef3-42c7-4917-81e4-d349c7c55091';
  const jobId = '0c3b221e-db34-4fb1-9f55-8c1bbeda2ab1';
  const identity = await read<{ purpose: string; database: string; mode: Mode }>(page, '/__e2e/identity');
  expect(identity).toEqual({ purpose: 'QWEN-CHILD-P1-01', database: 'isolated-child-branch',
    mode: 'child-script-retry-02' });
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: false });
  const profile = await read<Dto['ProductProfileState']>(page,
    `/api/v1/projects/${projectId}/product-profile`);
  expect(profile.profile?.status).toBe('approved');
  expect(profile.profile?.provenance.provider).toBe('xkiro-qwen');
  const angles = await read<Dto['CreativeAngleState']>(page,
    `/api/v1/projects/${projectId}/creative-angles`);
  expect(angles.candidates.filter(angle => angle.status === 'selected')).toHaveLength(1);
  expect(angles.candidates.every(angle => angle.provenance.provider === 'xkiro-qwen')).toBe(true);
  const scriptPath = `/api/v1/projects/${projectId}/control-script`;
  const before = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(before.script).toBeUndefined();
  expect(before.approvedScript).toBeUndefined();
  expect(before.job?.id).toBe(jobId);
  expect(before.job?.state).toBe('FAILED_RETRYABLE');
  expect(before.job?.attempt).toBe(1);

  await page.goto(`/app/projects/${projectId}/script`);
  await expect(page.getByTestId('control-script-heading')).toBeVisible();
  const retry = page.getByRole('button', { name: 'Thử lại cùng Job' });
  await expect(retry).toBeEnabled();
  const responsePromise = page.waitForResponse(response => response.request().method() === 'POST'
    && new URL(response.url()).pathname === `/api/v1/jobs/${jobId}/retry`);
  await retry.click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const accepted = await response.json() as Dto['Job'];
  expect(accepted.id).toBe(jobId);
  expect(accepted.projectId).toBe(projectId);
  const completed = await completedJob(page, jobId, 'Control Script');
  expect(completed.attempt).toBe(2);
  expect((await budget(page)).used).toEqual({ product: false, angle: false, script: true });

  const diagnostic = await read<ScriptDiagnostic>(page, '/__e2e/script-diagnostic');
  expect(diagnostic).toEqual({ category: 'valid', reasons: [] });
  await expect(page.getByTestId('script-title')).toBeVisible();
  const draft = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(draft.job?.id).toBe(jobId);
  expect(draft.script?.status).toBe('draft');
  expect(draft.script?.provenance.provider).toBe('xkiro-qwen');
  expect(draft.script?.provenance.simulated).toBe(false);
  expect(draft.script?.content.title.trim().length).toBeGreaterThan(0);
  expect(draft.script?.content.scenes.length).toBeGreaterThan(0);

  await page.getByTestId('script-confirm').click();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('script-approved')).toBeVisible();
  const persisted = await read<Dto['ControlScriptState']>(page, scriptPath);
  expect(persisted.approvedScript?.id).toBe(draft.script?.id);
  expect(persisted.approvedScript?.version).toBe(draft.script?.version);
  expect(persisted.approvedScript?.provenance.provider).toBe('xkiro-qwen');
  expect(persisted.approvedScript?.provenance.simulated).toBe(false);
  expect(persisted.controlledVariantsReady).toBe(true);
  console.log(`child-script-retry-02: approved Script persisted and reloaded in project ${projectId}.`);
});
