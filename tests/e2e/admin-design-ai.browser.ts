import { test, expect } from '@playwright/test';
import type { components } from '../../contracts/generated/public';

const id = '00000000-0000-4000-8000-000000000001';
const time = new Date().toISOString();
const steps = ['product_understanding', 'campaign_planner', 'marketing_content'] as const;

for (const defaults of [true, false]) test(defaults
  ? 'AID-05 Admin sets Design defaults before a project exists'
  : 'DGA-08 Admin verifies a Design model and saves project-specific settings separately', async ({page}, info) => {
  const errors: string[] = [];
  const writes: string[] = [];
  let config: components['schemas']['DesignAiDefaults'] = { revision: 0, updatedAt: null, executionEnabled: true,
    bindings: { product_understanding: null, campaign_planner: null, marketing_content: null },
  };
  const checks: components['schemas']['DesignAiChecks'] = {
    product_understanding: null, campaign_planner: null, marketing_content: null,
  };
  page.on('pageerror', error => errors.push(error.name));
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname;
    if (url.origin !== 'http://127.0.0.1:4175') return route.abort();
    if (!path.startsWith('/api/')) return route.continue();
    const send = (json: unknown) => route.fulfill({json});
    if (request.method() !== 'GET') {
      writes.push(path);
      expect(request.headers()['idempotency-key']).toBeTruthy();
    }
    if (path === '/api/v1/me') return send({id, role:'admin', status:'active', fullName:'Admin Demo', email:'admin@example.invalid', avatarUrl:null});
    if (path === '/api/v1/admin/ai-connections') return send({items:[], storeEnabled:true, nextCursor:null});
    if (path === '/api/v1/admin/ai-model-selections') return send({nextCursor:null, items:[{
      id, name:'Studio', modelId:'studio-vision', protocol:'openai_responses', connectionVersionId:id, createdAt:time,
      smokeTest:null, capabilityTests:{product_profile:null,creative_angle:null,control_script:null},
    }]});
    if (path.endsWith('/design-tests')) {
      if (request.method()==='GET') return send(checks);
      const { capability, consentToProviderRequest } = request.postDataJSON();
      expect(consentToProviderRequest).toBe(true);
      expect(capability).toBe('product_understanding');
      checks.product_understanding = {id,selectionId:id,adapterVersion:'managed-design-v1',capability,result:'ok',testedAt:time};
      return send(checks.product_understanding);
    }
    if (defaults && path === '/api/v1/admin/ai-defaults/video') return send({revision:0,updatedAt:null,executionEnabled:true,
      bindings:{product_profile:null,creative_angle:null,control_script:null}});
    if (path === (defaults ? '/api/v1/admin/ai-defaults/design' : '/api/v1/admin/ai-projects/' + id + '/design-config')) {
      if (request.method()==='PUT') {
        const body = request.postDataJSON();
        expect(body.bindings).toEqual({product_understanding:id,campaign_planner:null,marketing_content:null});
        expect(body.expectedRevision).toBe(0);
        config = {...config, revision:1, updatedAt:time, bindings:body.bindings};
      }
      return send(defaults ? config : {...config,projectId:id});
    }
    errors.push(path);
    return route.abort();
  });
  await page.goto('/app/admin/ai/connections');
  const run = page.getByRole('button',{name:'Chạy thử Studio'});
  await expect(run).toBeDisabled();
  await page.locator('#admin-test-capability-select + button').click();
  await page.getByRole('listbox').getByRole('option',{name:/Phân tích sản phẩm/}).click();
  await page.getByRole('checkbox',{name:/Tôi đồng ý gửi/}).check();
  await run.click();
  await expect(page.getByText(/Phân tích sản phẩm · Đạt/)).toBeVisible();
  if (defaults) {
    await page.goto('/app/admin/ai/projects');
    await expect(page.getByText('Model mặc định cho dự án mới')).toBeVisible();
    await expect(page.locator('#admin-project-binding-product_profile + button')).toBeVisible();
    await page.getByRole('button',{name:'Thiết kế quảng cáo'}).click();
  } else {
    await page.goto('/app/admin/ai/projects/' + id + '?module=design');
  }
  await expect(page.getByTestId('design-ai-config')).toBeVisible();
  const first = page.locator('#design-' + steps[0]);
  await expect(first.locator('option[value="' + id + '"]')).toBeEnabled();
  await page.locator('#design-' + steps[0] + ' + button').click();
  await page.getByRole('listbox').getByRole('option',{name:/studio-vision/}).click();
  await page.getByLabel(/Lý do thay đổi/).fill('Dùng model đọc ảnh sản phẩm');
  await page.getByRole('button',{name:defaults ? 'Lưu mặc định Thiết kế' : 'Áp dụng cho lượt thiết kế mới'}).click();
  await expect(page.getByText(/Đã lưu cấu hình thiết kế phiên bản 1/)).toBeVisible();
  await page.reload();
  await expect(first).toHaveValue(id);
  for (const key of steps.slice(1)) await expect(page.locator('#design-' + key)).toHaveValue('');
  expect(writes).toHaveLength(2);
  expect(errors).toEqual([]);
  await page.getByTestId('design-ai-config').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('design-admin.png'),animations:'disabled'});
});
