import { createHash, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { enterApprovedAngle, generateAndReadAngles, readPublic, type Dto } from './product-flow';
import { captureWorkflowQA } from './workflow-visual-qa';

test('CA-01/09/15 E2E-05/08 three real candidates, ONE selection and matching Script context', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const { projectId, statePath, context } = await enterApprovedAngle(page);
  const stepper = page.getByRole('navigation', { name: 'Quy trình tạo creative' });
  await expect(stepper.getByRole('button', { name: /Script & Storyboard/ })).toBeDisabled();
  await expect(stepper.getByRole('button', { name: /Biến thể/ })).toBeDisabled();
  const generated = await generateAndReadAngles(page, statePath);
  const third = generated.candidates[2];
  await expect(page.getByTestId('angle-confirm')).toBeDisabled();
  const confirmationPaths: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && /\/creative-angles\/[^/]+\/confirm$/.test(path)) confirmationPaths.push(path);
  });
  await page.getByRole('radio').nth(2).click();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(1);
  expect(confirmationPaths).toEqual([]);
  await page.getByTestId('angle-confirm').click();
  await expect(page).toHaveURL(/\/script$/);
  await expect(page.getByTestId('script-generate')).toBeEnabled();
  expect(confirmationPaths).toEqual(['/api/v1/creative-angles/' + third.id + '/confirm']);
  const scriptPath = `/api/v1/projects/${projectId}/control-script`;
  const lineage = {
    profileId: context.profile.id, profileVersion: context.profile.version,
    setupId: context.setup.id, setupVersion: context.setup.version,
    angleId: third.id, angleBatch: third.batch, angleGenerationId: third.generationId,
  };
  const contextDigest = createHash('sha256').update(JSON.stringify(['control-script-v1', projectId,
    lineage.profileId, lineage.profileVersion, lineage.setupId, lineage.setupVersion,
    lineage.angleId, lineage.angleBatch, lineage.angleGenerationId])).digest('hex');
  const approvedContext = { ...lineage, contextDigest };
  expect((await readPublic<Dto['ControlScriptState']>(page, scriptPath)).currentContext).toEqual(approvedContext);
  await page.getByTestId('script-generate').click();
  await expect(page.getByTestId('script-title')).toBeVisible();
  const script = await readPublic<Dto['ControlScriptState']>(page, scriptPath);
  expect(script).toMatchObject({ contextCurrent: true, currentContext: approvedContext,
    script: { context: approvedContext, status: 'draft', version: 1, provenance: { simulated: true } },
    job: { state: 'SUCCEEDED', result: { kind: 'CONTROL_SCRIPT', id: script.script?.id, version: 1 } } });
  await stepper.getByRole('button', { name: /Creative Angle/ }).click();
  await expect(page.getByRole('radio').nth(2)).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('radio').nth(2)).toHaveAttribute('aria-checked', 'true');
  const restored = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  const selected = restored.candidates.filter(angle => angle.status === 'selected');
  expect(selected).toHaveLength(1);
  expect(selected[0]).toMatchObject({ id: third.id, generationId: generated.job?.id });
  expect(selected[0].confirmedAt).toBeTruthy();
  expect(restored.job?.id).toBe(generated.job?.id);
  expect(restored.controlScriptReady).toBe(true);
  expect(errors).toEqual([]);
  await info.attach('owned-script-context', { body: JSON.stringify({ context: script.currentContext,
    persistedContext: script.script?.context, scriptId: script.script?.id, version: script.script?.version,
    job: script.job?.result }), contentType: 'application/json' });
  await captureWorkflowQA(page, info, 'creative-angle', 'angle-confirm');
});


test('CA-11/12 Angle #2 survives a fresh browser context and regeneration clears the current selection', async ({ page, browser }, info) => {
  const { projectId, statePath, context } = await enterApprovedAngle(page);
  const generate = async () => {
    const response = await page.request.post(`/api/v1/projects/${projectId}/creative-angles/generate`, { data: {}, headers: { 'Idempotency-Key': `e2e-angle-${randomUUID()}` } });
    expect(response.status()).toBe(202);
    const accepted = await response.json() as Dto['JobAccepted'];
    expect(accepted.simulated).toBe(true);
    await expect.poll(async () => {
      const state = await readPublic<Dto['CreativeAngleState']>(page, statePath);
      return state.job?.id === accepted.jobId ? state.job.state : 'WAITING_FOR_ACCEPTED_JOB';
    }).toBe('SUCCEEDED');
    const state = await readPublic<Dto['CreativeAngleState']>(page, statePath);
    expect(state.candidates).toHaveLength(3);
    expect(state.contextCurrent).toBe(true);
    expect(new Set(state.candidates.map(angle => angle.candidate.title)).size).toBe(3);
    expect(state.candidates.every(angle => angle.profileId === context.profile.id && angle.setupId === context.setup.id)).toBe(true);
    expect(state.candidates.every(angle => angle.status === 'candidate' && !angle.confirmedAt && angle.provenance.simulated)).toBe(true);
    expect(state.controlScriptReady).toBe(false);
    return state;
  };
  const first = await generate();
  await page.reload();
  expect((await readPublic<Dto['CreativeAngleState']>(page, statePath)).candidates).toEqual(first.candidates);
  const confirmation = await page.request.post(`/api/v1/creative-angles/${first.candidates[1].id}/confirm`);
  expect(confirmation.status()).toBe(200);
  const confirmed = await confirmation.json() as Dto['CreativeAngle'];
  expect(confirmed.id).toBe(first.candidates[1].id);
  expect(confirmed.status).toBe('selected');
  expect(confirmed.confirmedAt).toBeTruthy();
  await page.reload();
  const persisted = await readPublic<Dto['CreativeAngleState']>(page, statePath);
  expect(persisted.candidates.filter(angle => angle.status === 'selected')).toEqual([confirmed]);
  expect(persisted.controlScriptReady).toBe(true);
  expect(persisted.contextCurrent).toBe(true);
  const fresh = await browser.newContext({ baseURL: info.project.use.baseURL });
  try {
    const restoredPage = await fresh.newPage();
    const generationRequests: string[] = [];
    restoredPage.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/creative-angles/generate'))
        generationRequests.push(request.url());
    });
    await restoredPage.goto(`/app/projects/${projectId}/angles`);
    await expect(restoredPage.getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');
    expect(await readPublic<Dto['CreativeAngleState']>(restoredPage, statePath)).toEqual(persisted);
    expect(generationRequests).toEqual([]);
  } finally {
    await fresh.close();
  }
  const second = await generate();
  expect(second.candidates[0].generationId).not.toBe(first.candidates[0].generationId);
  expect(second.candidates[0].batch).toBe(first.candidates[0].batch + 1);
  expect(second.candidates.map(angle => angle.id).some(id => first.candidates.some(angle => angle.id === id))).toBe(false);
  expect(second.history).toContainEqual(confirmed);
  await page.reload();
  expect((await readPublic<Dto['CreativeAngleState']>(page, statePath)).candidates).toEqual(second.candidates);
});
