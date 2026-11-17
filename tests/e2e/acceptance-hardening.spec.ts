import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readPublic, submitProductAndVerifyProfile, generateAndReadAngles, type Dto } from './product-flow';
import { validateContract } from '../../contracts/runtime';
import type { FeatureConfig } from '../../scripts/testing/features/model';
import { acceptVariantPlan, assertControlledInput, type ExperimentControl } from '../../server/src/modules/experiment/controlled-variant';
import { planControlledVariant } from '../../ai/capabilities/variant-planning';
import type { components } from '../../contracts/generated/internal-ai';

const config = JSON.parse(fs.readFileSync(process.env.RECUT_FEATURE_CONFIG!, 'utf8')) as FeatureConfig;
const evidence = process.env.RECUT_CS13_EVIDENCE_DIR!;
const observe = (caseId: string, value: unknown) => fs.writeFileSync(path.join(evidence, caseId + '.json'), JSON.stringify(value, null, 2), { flag: 'wx' });

// Test-only independent persistence inspection. The exact owned Compose identity is
// verified before using local container psql. No connection string or shared DB is read.
function counts(projectId: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(projectId)) throw Error('Invalid fixture project');
  const owner = JSON.parse(fs.readFileSync(path.join(evidence, 'environment.json'), 'utf8'));
  if (!/^[a-f0-9]{20}$/.test(owner.runId) || owner.project !== 'recut-cs13-' + owner.runId) throw Error('Invalid owned database identity');
  const docker = (args: string[]) => execFileSync('docker', ['--context', 'desktop-linux', ...args], {
    encoding: 'utf8', timeout: 15000, env: { ...process.env, RECUT_CS13_DB_PASSWORD: 'unused-read-only-interpolation' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const compose = ['compose', '--env-file', path.join(evidence, 'compose-empty.env'), '-f',
    path.resolve('tests/e2e/cs13.compose.yaml'), '-p', owner.project];
  const container = docker([...compose, 'ps', '-q', 'postgres']);
  if (!container || docker(['inspect', '--format', '{{index .Config.Labels "com.docker.compose.project"}}', container]) !== owner.project)
    throw Error('Refusing unowned database inspection');
  const query = `select json_build_object(
    'database',current_database(),
    'products',(select count(*) from products where project_id='${projectId}'),
    'sources',(select count(*) from product_sources where product_id in (select id from products where project_id='${projectId}')),
    'profiles',(select count(*) from product_profile_versions where product_id in (select id from products where project_id='${projectId}')),
    'profileJobs',(select count(*) from jobs where project_id='${projectId}' and job_type='PRODUCT_PROFILE'),
    'angleJobs',(select count(*) from jobs where project_id='${projectId}' and job_type='CREATIVE_ANGLE'),
    'angles',(select count(*) from creative_angles where project_id='${projectId}'))`;
  const result = JSON.parse(docker([...compose, 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'recut_cs13_test', '-Atc', query]));
  expect(result.database).toBe('recut_cs13_test');
  return result;
}

async function newProject(page: Page, name: string) {
  const response = await page.request.post('/api/v1/projects', { data: { name }, headers: { 'Idempotency-Key': randomUUID() } });
  expect(response.status()).toBe(201);
  const project = await response.json() as Dto['Project'];
  validateContract('Project', project);
  return project.id;
}

async function profile(page: Page, projectId: string, product: Dto['Product'], key = randomUUID()) {
  const response = await page.request.post('/api/v1/products/' + product.id + '/product-profile-jobs',
    { data: {}, headers: { 'Idempotency-Key': key } });
  expect(response.status()).toBe(202);
  const accepted = await response.json() as Dto['JobAccepted'];
  await expect.poll(async () => (await readPublic<Dto['Job']>(page, accepted.statusUrl)).state).toBe('SUCCEEDED');
  const state = await readPublic<Dto['ProductProfileState']>(page, '/api/v1/projects/' + projectId + '/product-profile');
  expect(state.profile?.provenance.simulated).toBe(true);
  return { accepted, state };
}

async function structuredAngle(page: Page) {
  const input: Dto['ProductInput'] = { ...config.suite.data.fixture, category: 'Skincare',
    productType: 'Serum', benefits: ['Dưỡng ẩm'], ingredients: ['Glycerin'],
    claims: ['Cam kết trị mụn 100% sau 1 ngày', 'Clinically proven cure'], targetAudience: 'Người tìm hiểu dưỡng ẩm' };
  const projectId = await newProject(page, input.name);
  const saved = await page.request.put('/api/v1/projects/' + projectId + '/product', { data: input });
  expect(saved.status()).toBe(200);
  const result = await profile(page, projectId, await saved.json());
  const confirmed = await page.request.post('/api/v1/product-profiles/' + result.state.profile!.id + '/confirm');
  expect(confirmed.status()).toBe(200);
  await page.goto('/app/projects/' + projectId + '/creative-settings');
  await expect(page.getByTestId('setup-heading')).toBeVisible();
  for (const value of [config.suite.data.base.platform, config.suite.data.base.objective, config.suite.data.base.tone,
    config.suite.data.base.durationSeconds + 's', config.suite.data.base.aspectRatio])
    await page.getByRole('button', { name: String(value), exact: true }).click();
  await page.getByTestId('setup-cta-input').fill('Tìm hiểu serum đã cung cấp');
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/angles$/);
  return { projectId, input, statePath: '/api/v1/projects/' + projectId + '/creative-angles' };
}

if (config.feature === 'PI') {
  test('PI hardening PI-09 repeated UI intent and keyed concurrent persistence', async ({ page }) => {
    const input = config.suite.data.base as Dto['ProductInput'];
    const projectId = await newProject(page, input.name);
    const endpoint = '/api/v1/projects/' + projectId + '/product';
    const responses = await Promise.all([page.request.put(endpoint, { data: input }), page.request.put(endpoint, { data: input })]);
    expect(responses.map(response => response.status())).toEqual([200, 200]);
    const products = await Promise.all(responses.map(response => response.json() as Promise<Dto['Product']>));
    expect(products[0].id).toBe(products[1].id);
    const jobPath = '/api/v1/products/' + products[0].id + '/product-profile-jobs';
    const key = randomUUID();
    const jobs = await Promise.all([page.request.post(jobPath, { data: {}, headers: { 'Idempotency-Key': key } }),
      page.request.post(jobPath, { data: {}, headers: { 'Idempotency-Key': key } })]);
    expect(jobs.map(response => response.status())).toEqual([202, 202]);
    const receipts = await Promise.all(jobs.map(response => response.json() as Promise<Dto['JobAccepted']>));
    expect(receipts[0].jobId).toBe(receipts[1].jobId);
    await expect.poll(async () => (await readPublic<Dto['Job']>(page, receipts[0].statusUrl)).state).toBe('SUCCEEDED');
    const persisted = counts(projectId);
    expect(persisted).toMatchObject({ products: 1, sources: 1, profiles: 1, profileJobs: 1 });
    await page.goto('/app/projects/new/product');
    await page.getByTestId('product-manual-mode').click();
    await page.getByTestId('product-name').fill(input.name);
    await page.getByTestId('product-brand').fill(input.brand!);
    await page.getByTestId('product-description').fill(input.description!);
    const requests: string[] = [];
    page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/product-profile-jobs')) requests.push(request.url()); });
    await page.getByTestId('product-submit').evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
    await expect(page).toHaveURL(/\/creative-settings$/);
    expect(requests).toHaveLength(1);
    const uiProjectId = new URL(page.url()).pathname.split('/')[3];
    const uiCounts = counts(uiProjectId);
    expect(uiCounts).toMatchObject({ products: 1, profiles: 1, profileJobs: 1 });
    observe('PI-09', { projectId, persisted, uiProjectId, uiCounts, receipts, uiGenerationRequests: requests.length, scope: 'Real public requests and exact owned PostgreSQL' });
  });

  test('PI hardening PI-10 Unicode schema boundaries preserve rejected state', async ({ page }) => {
    const input = config.suite.data.base as Dto['ProductInput'];
    const projectId = await newProject(page, input.name);
    const endpoint = '/api/v1/projects/' + projectId + '/product';
    const schema = JSON.parse(fs.readFileSync('contracts/schemas/foundation.json', 'utf8')).$defs.ProductInput;
    const results: { field: string; check: string }[] = [];
    for (const [field, value] of Object.entries(schema.properties) as [string, { type?: string; maxLength?: number; maxItems?: number; items?: { maxLength: number } }][]) {
      if (!value.maxLength && !value.maxItems) continue;
      const prefix = field === 'sourceUrl' ? 'https://example.invalid/' : '';
      const unit = field === 'sourceUrl' ? 'x' : '🧴';
      const max = value.maxLength;
      const atLimit = max ? prefix + unit.repeat(max - [...prefix].length)
        : Array.from({ length: value.maxItems! }, (_, index) => String(index).padStart(3, '0') + unit.repeat(value.items!.maxLength - 3));
      const payload = { ...input, [field]: atLimit };
      const response = await page.request.put(endpoint, { data: payload });
      expect(response.status(), field + ' at maximum').toBe(200);
      const before = await readPublic<Dto['Product']>(page, endpoint);
      expect(before).toMatchObject(payload);
      const invalid = max ? [String(atLimit) + unit, ''] : [[...atLimit as string[], 'overflow'], [unit.repeat(value.items!.maxLength + 1)], ['']];
      for (const rejected of invalid) {
        const result = await page.request.put(endpoint, { data: { ...input, [field]: rejected } });
        expect(result.status(), field + ' invalid boundary').toBe(422);
        validateContract('Error', await result.json());
        expect(await readPublic(page, endpoint)).toEqual(before);
      }
      results.push({ field, check: 'Exact maximum accepted, empty/maximum+1 rejected, state unchanged' });
    }
    const flow = await submitProductAndVerifyProfile(page, input.name, { brand: input.brand!, description: input.description! });
    observe('PI-10', { projectId, results, uiTrimmedProduct: flow.product, reloadVerified: true });
  });

  test('PI hardening PI-07/15 supported source evidence and missing-field limits', async ({ page }) => {
    const input: Dto['ProductInput'] = { ...config.suite.data.base as Dto['ProductInput'], benefits: ['Dưỡng ẩm'], ingredients: ['Glycerin'], claims: ['Thông tin do người dùng cung cấp'] };
    delete input.productType; delete input.targetAudience;
    const projectId = await newProject(page, input.name);
    const saved = await page.request.put('/api/v1/projects/' + projectId + '/product', { data: input });
    expect(saved.status()).toBe(200);
    const result = await profile(page, projectId, await saved.json());
    const facts = result.state.profile!.facts;
    expect(facts.benefits).toEqual(input.benefits);
    expect(facts.ingredients).toEqual(input.ingredients);
    expect(facts.claims).toEqual(input.claims);
    expect(facts.useCases).toEqual([]);
    expect(facts.missingFields).toEqual(['productType', 'targetAudience']);
    expect(facts.evidence).toContainEqual({ field: 'claim', value: input.claims![0], source: 'user-claim' });
    const observation = { projectId, facts, scope: 'Structured supplied arrays and provenance only. Prose extraction/conflict review remain incomplete.' };
    observe('PI-07', observation); observe('PI-15', observation);
  });
}

if (config.feature === 'CA') {
  test('CA hardening CA-02 unsaved prerequisites block generation without Jobs', async ({ page }) => {
    const fixture = config.suite.data.fixture;
    const flow = await submitProductAndVerifyProfile(page, fixture.name, fixture);
    await page.getByTestId('setup-cta-input').fill('Unsaved CTA');
    const requests: string[] = [];
    page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/creative-angles/generate')) requests.push(request.url()); });
    await page.goto('/app/projects/' + flow.projectId + '/angles');
    await expect(page.getByTestId('angle-generate')).toHaveCount(0);
    await expect(page.locator('[data-testid="setup-heading"], [role="alert"]').first()).toBeVisible();
    const rejected = await page.request.post('/api/v1/projects/' + flow.projectId + '/creative-angles/generate',
      { data: {}, headers: { 'Idempotency-Key': randomUUID() } });
    expect(rejected.status()).toBe(409); validateContract('Error', await rejected.json());
    const malformed = await page.request.post('/api/v1/projects/' + flow.projectId + '/creative-angles/generate',
      { data: { unsupported: true }, headers: { 'Idempotency-Key': randomUUID() } });
    expect(malformed.status()).toBe(422); validateContract('Error', await malformed.json());
    expect(requests).toHaveLength(0); // APIRequestContext negatives are independent of browser intents.
    const persisted = counts(flow.projectId);
    expect(persisted).toMatchObject({ angleJobs: 0, angles: 0 });
    observe('CA-02', { projectId: flow.projectId, persisted, browserGenerationRequests: requests.length, error: await rejected.json() });
  });

  test('CA hardening CA-06/07/08 grounded safe candidates and duplicate intent', async ({ page }) => {
    const flow = await structuredAngle(page);
    const requests: string[] = [];
    page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/creative-angles/generate')) requests.push(request.headers()['idempotency-key']); });
    await page.getByTestId('angle-generate').evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click(); });
    await expect(page.getByTestId('angle-card')).toHaveCount(3);
    expect(requests).toHaveLength(1); expect(requests[0]).toBeTruthy();
    const state = await readPublic<Dto['CreativeAngleState']>(page, flow.statePath);
    validateContract('CreativeAngleState', state);
    expect(state.candidates).toHaveLength(3);
    expect(new Set(state.candidates.map(angle => angle.candidate.title)).size).toBe(3);
    expect(state.setup).toMatchObject({ platform: config.suite.data.base.platform, objective: config.suite.data.base.objective,
      tone: config.suite.data.base.tone, durationSeconds: config.suite.data.base.durationSeconds, aspectRatio: config.suite.data.base.aspectRatio });
    const replay = await page.request.post(flow.statePath + '/generate', { data: {}, headers: { 'Idempotency-Key': requests[0] } });
    expect(replay.status()).toBe(202); expect((await replay.json()).jobId).toBe(state.job!.id);
    for (const angle of state.candidates) {
      expect(angle).toMatchObject({ profileId: state.profile.id, setupId: state.setup.id, generationId: state.job!.id });
      expect(angle.provenance.simulated).toBe(true);
      expect(angle.candidate.productRole).toContain(state.profile.facts.name);
      expect(angle.candidate.corePromise).toContain('Dưỡng ẩm');
      expect(angle.candidate.whyFits).toContain(state.setup.durationSeconds + 's');
      expect(angle.candidate.grounding).toEqual(expect.arrayContaining([
        { source: 'product-profile', field: 'name', value: state.profile.facts.name },
        { source: 'creative-setup', field: 'platform', value: state.setup.platform },
        { source: 'creative-setup', field: 'objective', value: state.setup.objective },
      ]));
      const source = { 'product-profile': state.profile.facts, 'creative-setup': state.setup };
      for (const grounding of angle.candidate.grounding) {
        const value = (source[grounding.source] as unknown as Record<string, unknown>)[grounding.field];
        expect(Array.isArray(value) ? value : [value]).toContain(grounding.value);
      }
      for (const claim of flow.input.claims!) expect(JSON.stringify(angle.candidate)).not.toContain(claim);
      expect(angle.candidate.reasonToBelieve).toBe('Dựa trên hồ sơ đã xác nhận do người dùng cung cấp, không phải bằng chứng lâm sàng độc lập.');
      for (const field of ['title', 'targetProblem', 'corePromise', 'productRole', 'hookDirection', 'proofDirection', 'emotionalDriver', 'whyFits'] as const) {
        expect(angle.candidate[field]).not.toMatch(/\b(?:CTR|ROAS|CVR|winner|guarantee|cure|treats?|clinically proven)\b|chữa|điều trị|trị mụn|cam kết|đảm bảo|tốt nhất|hiệu quả nhất|lâm sàng|100%/i);
        // Explicit bounded professional-style rubric for this supplied fixture.
        expect(angle.candidate[field]).not.toMatch(/siêu xịn|thần thánh|hot trend|viral|đỉnh cao|chốt đơn|!/i);
      }
    }
    const persisted = counts(flow.projectId);
    expect(persisted).toMatchObject({ angleJobs: 1, angles: 3 });
    const observation = { projectId: flow.projectId, state, persisted, generationRequests: requests.length,
      scope: 'Real persisted deterministic candidates with a supplied-facts/unsafe-claims rubric. Live-model quality remains unmeasured.' };
    for (const id of ['CA-06', 'CA-07', 'CA-08']) observe(id, observation);
  });

  test('CA hardening CA-12 Cancel preserves selection and Confirm creates one new batch', async ({ page }, info) => {
    const flow = await structuredAngle(page);
    const first = await generateAndReadAngles(page, flow.statePath);
    await page.getByRole('radio').nth(1).click();
    await page.getByTestId('angle-confirm').click();
    await expect(page).toHaveURL(/\/script$/);
    await page.goto('/app/projects/' + flow.projectId + '/angles');
    await expect(page.getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');
    const before = await readPublic<Dto['CreativeAngleState']>(page, flow.statePath);
    const requests: string[] = [];
    page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/creative-angles/generate')) requests.push(request.url()); });
    await page.getByTestId('angle-generate').click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => document.documentElement.classList.toggle('dark', value === 'dark'), theme);
      for (const [width, height] of [[375, 812], [768, 1024], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        const box = await dialog.boundingBox();
        expect(box).toBeTruthy();
        expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        expect(box!.y + box!.height).toBeLessThanOrEqual(height + 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await expect(dialog.getByRole('button', { name: 'Hủy', exact: true })).toBeInViewport();
        await expect(dialog.getByRole('button', { name: 'Tạo lại 3 hướng', exact: true })).toBeInViewport();
        const screenshot = info.outputPath(`CA-12-${theme}-${width}x${height}.png`);
        await page.screenshot({ path: screenshot });
        await info.attach(`CA-12-${theme}-${width}`, { path: screenshot, contentType: 'image/png' });
      }
    }
    await page.evaluate(() => document.documentElement.classList.remove('dark'));
    await page.setViewportSize({ width: 1440, height: 900 });
    await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
    await expect(dialog).toHaveCount(0); expect(requests).toHaveLength(0);
    expect(await readPublic(page, flow.statePath)).toEqual(before);
    await expect(page.getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('angle-generate').click();
    await dialog.getByRole('button', { name: 'Tạo lại 3 hướng', exact: true }).click();
    await expect.poll(async () => (await readPublic<Dto['CreativeAngleState']>(page, flow.statePath)).candidates[0]?.batch).toBe(first.candidates[0].batch + 1);
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
    const after = await readPublic<Dto['CreativeAngleState']>(page, flow.statePath);
    expect(requests).toHaveLength(1); expect(after.controlScriptReady).toBe(false);
    expect(after.history).toContainEqual(before.candidates.find(candidate => candidate.status === 'selected'));
    expect(after.candidates.every(candidate => candidate.status === 'candidate')).toBe(true);
    await page.reload();
    expect(await readPublic(page, flow.statePath)).toEqual(after);
    observe('CA-12', { projectId: flow.projectId, before, after, generationRequests: requests.length, cancelNoMutation: true });
  });
}

if (config.feature === 'CV') {
  test('CV hardening schema-bound locks and replay conflicts preserve immutable inputs', async () => {
    const input = structuredClone(config.suite.data.base.plan) as components['schemas']['VariantPlanInput'];
    expect(() => validateContract('VariantPlanInput', { ...input, control: { ...input.control,
      attributes: { ...input.control.attributes, offer: { text: 'Unsupported nested value' } } } })).toThrow();
    const control: ExperimentControl = { id: input.experimentId, ownerId: 'owner', approvedScriptVersionId: input.control.scriptVersionId,
      specification: { experimentId: input.experimentId, control: input.control, intervention: input.intervention, lockedVariables: input.lockedVariables } };
    const original = structuredClone({ input, control });
    const output = await planControlledVariant(input);
    const first = acceptVariantPlan(control, 'owner', input, output, []);
    const prior = structuredClone(first);
    const changed = { ...input, targetValue: 'A different hook with the same Job' };
    expect(() => acceptVariantPlan(control, 'owner', changed, { ...output, attributes: { ...output.attributes, hook: changed.targetValue } }, [first])).toThrow(/different result/);
    expect(() => acceptVariantPlan(control, 'owner', input, { ...output, attributes: { ...output.attributes, offer: 'Changed offer' } }, [first])).toThrow(/locked/);
    expect(() => assertControlledInput({ ...input, targetValue: input.control.attributes.hook })).toThrow(/exactly one/);
    expect(() => assertControlledInput({ ...input, intervention: { ...input.intervention, targetRegion: { startSeconds: 0, endSeconds: input.control.durationSeconds + 1 } } })).toThrow(/exactly one/);
    output.attributes.offer = 'Mutated provider object';
    expect(first).toEqual(prior); expect({ input, control }).toEqual(original);
    const observation = { scope: 'Pure existing domain rules only. No durable authenticated API or rendered media.', first, original };
    for (const id of ['CV-02', 'CV-03', 'CV-04', 'CV-09']) observe(id, observation);
  });
}
