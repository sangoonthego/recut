import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { submitProductAndVerifyProfile, readPublic, generateAndReadAngles, type Dto } from './product-flow';
import { captureK6 } from '../../scripts/testing/creative-setup/k6-output';
import { validateContract } from '../../contracts/runtime';
import { planControlledVariant } from '../../ai/capabilities/variant-planning';
import { acceptVariantPlan, assertControlledInput, type ExperimentControl } from '../../server/src/modules/experiment/controlled-variant';
import type { components } from '../../contracts/generated/internal-ai';
import type { FeatureConfig } from '../../scripts/testing/features/model';
import { dashboardEnabled } from '../../scripts/testing/features/catalog';
import { executeVuLevels, type VuPlan } from '../../scripts/testing/features/vu-benchmark';

const config = JSON.parse(fs.readFileSync(process.env.RECUT_FEATURE_CONFIG!, 'utf8')) as FeatureConfig;
const feature = config.feature;
const evidence = process.env.RECUT_CS13_EVIDENCE_DIR!;
const input = config.suite.data;
const write = (name: string, value: unknown) => fs.writeFileSync(path.join(evidence, name), JSON.stringify(value, null, 2), { flag: 'wx' });
async function product(page: Page) {
  const base = feature === 'PI' ? input.base as Dto['ProductInput'] : input.fixture;
  return submitProductAndVerifyProfile(page, base.name, { brand: base.brand!, description: base.description!,
    category: feature === 'PI' ? (input.base as Dto['ProductInput']).category : undefined });
}
async function angles(page: Page) {
  const flow = await product(page);
  for (const value of [input.base.platform, input.base.objective, input.base.tone,
    input.base.durationSeconds + 's', input.base.aspectRatio])
    await page.getByRole('button', { name: String(value), exact: true }).click();
  await page.getByTestId('setup-cta-input').fill(String(input.base.cta ?? ''));
  await page.getByTestId('setup-continue').click();
  await expect(page).toHaveURL(/\/angles$/);
  const statePath = '/api/v1/projects/' + flow.projectId + '/creative-angles';
  const state = await generateAndReadAngles(page, statePath);
  for (const [field, value] of Object.entries(input.base)) {
    const actual = (state.setup as unknown as Record<string, unknown>)[field];
    expect(Array.isArray(value) ? actual ?? [] : actual).toEqual(value);
  }
  return { ...flow, statePath, state };
}

if (feature === 'PI') {
  test('PI data-driven product and Profile Save/readback/reload', async ({ page }) => {
    const flow = await product(page);
    expect(flow.product).toMatchObject(input.base);
    await page.reload();
    expect(await readPublic(page, '/api/v1/projects/' + flow.projectId + '/product')).toEqual(flow.product);
    expect(await readPublic(page, '/api/v1/product-profiles/' + flow.profile.id)).toEqual(flow.profile);
    write('data-observation.json', { feature, supplied: input.base, persisted: flow.product,
      profile: { id: flow.profile.id, status: flow.profile.status, simulated: flow.profile.provenance.simulated }, reload: true });
  });
  test('PI validation rejects missing/wrong-type/format inputs without writes', async ({ page }) => {
    const flow = await product(page);
    const endpoint = '/api/v1/projects/' + flow.projectId + '/product';
    const schema = JSON.parse(fs.readFileSync('contracts/schemas/foundation.json', 'utf8')).$defs.ProductInput;
    const invalid: Record<string, unknown>[] = [];
    for (const field of schema.required) {
      const missing = { ...input.base }; delete missing[field]; invalid.push(missing);
      invalid.push({ ...input.base, [field]: 42 });
    }
    invalid.push({ ...input.base, sourceUrl: 'ftp://example.invalid/product' });
    invalid.push({ ...input.base, category: 'unsupported' });
    for (const data of invalid) {
      const response = await page.request.put(endpoint, { data });
      expect(response.status()).toBe(422); validateContract('Error', await response.json());
      expect(await readPublic(page, endpoint)).toEqual(flow.product);
    }
  });
}

if (feature === 'PI' || feature === 'CA') {
  test(feature + ' ownership rejects foreign/anonymous requests without mutation', async ({ page }) => {
    const flow = feature === 'PI' ? await product(page) : await angles(page);
    const endpoint = '/api/v1/projects/' + flow.projectId + (feature === 'PI' ? '/product' : '/creative-angles');
    const before = await readPublic(page, endpoint);
    const foreign = await page.request.get(endpoint, { headers: { 'x-recut-test-identity': 'foreign' } });
    expect(foreign.status()).toBe(404);
    const anonymous = await page.request.get(endpoint, { headers: { 'x-recut-test-identity': 'anonymous' } });
    expect(anonymous.status()).toBe(401);
    const mutation = feature === 'PI'
      ? await page.request.put(endpoint, { data: input.edited, headers: { 'x-recut-test-identity': 'foreign' } })
      : await page.request.post('/api/v1/creative-angles/' + (flow as Awaited<ReturnType<typeof angles>>).state.candidates[0].id + '/confirm',
        { headers: { 'x-recut-test-identity': 'foreign' } });
    expect(mutation.status()).toBe(404);
    expect(await readPublic(page, endpoint)).toEqual(before);
  });
}

if (feature === 'CA') {
  test('CA data-driven ONE selection and persisted context', async ({ page }) => {
    const flow = await angles(page);
    const index = input.capabilities.selectionIndex!;
    const selected = flow.state.candidates[index];
    await page.getByRole('radio').nth(index).click();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(1);
    await page.getByTestId('angle-confirm').click();
    await expect(page).toHaveURL(/\/script$/);
    const confirmed = await readPublic<Dto['CreativeAngleState']>(page, flow.statePath);
    expect(confirmed.candidates.filter(candidate => candidate.status === 'selected')).toEqual([
      expect.objectContaining({ id: selected.id, profileId: flow.profile.id, setupId: flow.state.setup.id }),
    ]);
    const invalid = await page.request.post('/api/v1/creative-angles/' + selected.id + '/confirm', { data: { selectedIds: flow.state.candidates.map(candidate => candidate.id) } });
    expect(invalid.status()).toBe(422);
    expect(await readPublic(page, flow.statePath)).toEqual(confirmed);
    await page.goto('/app/projects/' + flow.projectId + '/angles'); await page.reload();
    await expect(page.getByRole('radio').nth(index)).toHaveAttribute('aria-checked', 'true');
    write('data-observation.json', { feature, selectionIndex: index, selectedId: selected.id,
      suppliedSetup: input.base, persistedSetup: flow.state.setup, reload: true, simulated: true });
  });
  test('CA prerequisites reject generation/invalid bodies without publishing candidates', async ({ page }) => {
    const flow = await product(page);
    const endpoint = '/api/v1/projects/' + flow.projectId + '/creative-angles';
    const rejected = await page.request.post(endpoint + '/generate', { data: {},
      headers: { 'Idempotency-Key': 'prerequisite-' + flow.projectId } });
    expect(rejected.status()).toBe(409);
    const unavailable = await page.request.get(endpoint);
    expect(unavailable.status()).toBe(409);
    validateContract('Error', await unavailable.json());
    await page.getByTestId('setup-continue').click();
    await expect(page).toHaveURL(/\/angles$/);
    const before = await readPublic<Dto['CreativeAngleState']>(page, endpoint);
    expect(before.candidates).toEqual([]);
    expect(before.job).toBeUndefined();
    const malformed = await page.request.post(endpoint + '/generate', { data: { unsupported: true },
      headers: { 'Idempotency-Key': 'invalid-' + flow.projectId } });
    expect(malformed.status()).toBe(422);
    expect((await readPublic<Dto['CreativeAngleState']>(page, endpoint)).candidates).toEqual([]);
  });
}

if (feature === 'CV') {
  test('CV domain ONE change, locks, ownership and append-only lineage', async () => {
    const request = structuredClone(input.base.plan) as components['schemas']['VariantPlanInput'];
    const experiment: ExperimentControl = { id: request.experimentId, ownerId: 'owner', approvedScriptVersionId: request.control.scriptVersionId,
      specification: { experimentId: request.experimentId, control: request.control, intervention: request.intervention, lockedVariables: request.lockedVariables } };
    const original = structuredClone(experiment);
    const output = await planControlledVariant(request); validateContract('VariantPlanResult', output);
    expect(output.attributes[request.intervention.changedVariable]).toEqual(request.targetValue);
    for (const lock of request.lockedVariables) expect(output.attributes[lock]).toEqual(request.control.attributes[lock]);
    const first = acceptVariantPlan(experiment, 'owner', request, output, []);
    expect(acceptVariantPlan(experiment, 'owner', request, output, [first]).id).toBe(first.id);
    expect(() => acceptVariantPlan(experiment, 'foreign', request, output, [])).toThrow(/not found/);
    for (const lock of request.lockedVariables) expect(() => acceptVariantPlan(experiment, 'owner', request,
      { ...output, attributes: { ...output.attributes, [lock]: 'invalid change' } }, [])).toThrow(/locked/);
    const multipleUnlocked = { ...request, lockedVariables: request.lockedVariables.slice(0, 1) };
    validateContract('VariantPlanInput', multipleUnlocked);
    expect(() => assertControlledInput(multipleUnlocked)).toThrow(/exactly one/);
    const next = { ...request, taskId: 'next-job', targetValue: 'next-value' };
    const second = acceptVariantPlan(experiment, 'owner', next, await planControlledVariant(next), [first]);
    expect(second).toMatchObject({ version: 2, parentVersionId: first.id, experimentId: first.experimentId });
    expect(() => acceptVariantPlan(experiment, 'owner', { ...request, intervention: { ...request.intervention, id: 'different' } }, output, [first])).toThrow(/new experiment/);
    expect(() => acceptVariantPlan(experiment, 'owner', { ...request, control: { ...request.control, scriptVersionId: 'unapproved-baseline' } }, output, [first])).toThrow(/new experiment/);
    expect(experiment).toEqual(original);
    write('domain-observation.json', { supplied: request, first, second, scope: 'Pure deterministic controlled-plan validation. No public persistence, GPU or media generation.' });
  });
}

test(feature + ' capability assessment records bounded simulation and missing workflows', async ({ page, browser }) => {
  const flow = await product(page);
  if (feature === 'CV') {
    await page.goto('/app/projects/' + flow.projectId + '/variants');
    const unavailable = page.getByTestId('generation-unavailable');
    await expect(unavailable.getByRole('heading', { name: 'Bước này chưa được triển khai cho dự án thực' })).toBeVisible();
    await expect(unavailable.getByRole('button', { name: /Tạo|Render|Export/ })).toHaveCount(0);
  }
  write('capabilities.json', { feature, cases: config.suite.cases.map(item => item.caseId),
    browserVersion: browser.version(), simulatedProviders: flow.profile.provenance.simulated,
    externalInference: 'Not requested. The owned harness explicitly configures deterministic providers.',
    publicVariantsApi: 'No durable operation in the audited production composition/OpenAPI.',
    limits: feature === 'PI' ? 'Remote URL/image understanding and complete semantic/failure acceptance are not established.'
      : feature === 'CA' ? 'Live Gemini, semantic/claims rubric, provider faults and regeneration dialog acceptance remain pending.'
        : 'Pure controlled-plan rules exist. Durable real-project experiment/video/render/export APIs are unavailable.' });
  await page.screenshot({ path: path.join(evidence, 'capability.png') });
});

if (feature !== 'CV') {
  test(feature + ' API performance uses real owned public operations', async ({ page }) => {
    test.skip(process.env.RECUT_CS_K6_AVAILABLE !== '1', 'k6 unavailable');
    const planPath = path.join(evidence, 'benchmark-plan.json');
    if (fs.existsSync(planPath)) {
      const plan = JSON.parse(fs.readFileSync(planPath, 'utf8')) as VuPlan;
      test.setTimeout(240000 + 3 * (plan.options.durationSeconds + 36) * 1000);
      const comparison = await executeVuLevels({ directory: evidence, feature, config,
        command: process.env.RECUT_CS_K6_BIN!, dashboard: dashboardEnabled(feature, process.env), environment: process.env,
        prepare: async vus => {
          const projects: string[] = [];
          for (let index = 0; index < vus; index++) projects.push((feature === 'PI' ? await product(page) : await angles(page)).projectId);
          return projects;
        },
        verify: async projects => {
          for (const projectId of projects) {
            const restored = await readPublic<Record<string, unknown>>(page, '/api/v1/projects/' + projectId + (feature === 'PI' ? '/product' : '/creative-angles'));
            expect(restored.projectId).toBe(projectId);
            if (feature === 'PI') expect(restored).toMatchObject(input.base);
          }
        } });
      expect(comparison.status).toBe('PASS');
      return;
    }
    const workload = config.suite.workloads[0];
    const projects: string[] = [];
    for (let index = 0; index < workload.vus; index++) projects.push((feature === 'PI' ? await product(page) : await angles(page)).projectId);
    const dashboard = dashboardEnabled(feature, process.env);
    const result = captureK6(process.env.RECUT_CS_K6_BIN!, ['run', '--config', path.join(evidence, 'k6-options.json'),
      '--summary-export', path.join(evidence, 'k6-summary.json'), '--out', 'json=' + path.join(evidence, 'k6-raw.jsonl'),
      'scripts/performance/feature-api.js'], { ...process.env, RECUT_FEATURE_PROJECTS: JSON.stringify(projects),
      K6_NO_USAGE_REPORT: 'true', K6_NO_COLOR: 'true',
      K6_WEB_DASHBOARD: dashboard ? 'true' : 'false', K6_WEB_DASHBOARD_PORT: '-1',
      K6_WEB_DASHBOARD_HOST: '127.0.0.1', K6_WEB_DASHBOARD_OPEN: 'false', K6_WEB_DASHBOARD_PERIOD: '500ms',
      K6_WEB_DASHBOARD_EXPORT: dashboard ? path.join(evidence, 'k6-dashboard.html') : '',
    }, evidence);
    write('k6-execution.json', { ...result, scenarioId: workload.scenarioId, projects,
      dashboard: dashboard ? { httpPort: -1, export: 'k6-dashboard.html',
        exported: fs.existsSync(path.join(evidence, 'k6-dashboard.html')) } : null });
    expect(result.exit).toBe(0);
    if (dashboard) expect(fs.statSync(path.join(evidence, 'k6-dashboard.html')).size).toBeGreaterThan(0);
    for (const projectId of projects) {
      const restored = await readPublic<Record<string, unknown>>(page, '/api/v1/projects/' + projectId + (feature === 'PI' ? '/product' : '/creative-angles'));
      expect(restored.projectId).toBe(projectId);
      if (feature === 'PI') expect(restored).toMatchObject(input.base);
    }
  });
}
