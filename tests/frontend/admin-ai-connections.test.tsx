import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { mockPublicTransport, mountApp, resetBaseline } from './baseline-harness';
import { jsonResponse } from './baseline-fixtures';
afterEach(resetBaseline);
const id='00000000-0000-4000-8000-000000000001';
const me={id,email:'admin@fixture.invalid',fullName:'Admin',avatarUrl:null,role:'admin',status:'active'};
const version={id,connectionId:id,revision:1,baseUrl:'https://gateway.example/v1',protocol:'openai_chat_completions',last4:'cret',createdAt:'2026-11-24T00:00:00Z'};
it('AICI09 connection form saves via public API without automatic probe or retained secret',async()=>{
  let saved=false;
  const {requests}=mockPublicTransport(r=>{
    if(r.path==='/api/v1/me')return jsonResponse(me);
    if(r.path==='/api/v1/admin/ai-connections'){
      if(r.method==='POST'){saved=true;return jsonResponse({id,name:'My gateway',latestVersion:version,createdAt:version.createdAt},201);}
      return jsonResponse({storeEnabled:true,items:saved?[{id,name:'My gateway',latestVersion:version,createdAt:version.createdAt}]:[],nextCursor:null});
    }
    if(r.path==='/api/v1/admin/ai-model-selections')return jsonResponse({items:[],nextCursor:null});
  });
  const {client}=mountApp('/app/admin/ai/connections');
  await act(async () => { await vi.dynamicImportSettled(); });
  await waitFor(()=>expect(screen.getByRole('button',{name:'Thêm kết nối'})).toBeEnabled(),{timeout:8000});
  fireEvent.click(screen.getByRole('button',{name:'Thêm kết nối'}));
  fireEvent.change(screen.getByLabelText('Tên kết nối'),{target:{value:'My gateway'}});
  fireEvent.change(screen.getByLabelText('Base URL'),{target:{value:'https://gateway.example/v1'}});
  fireEvent.change(screen.getByLabelText('API key'),{target:{value:'synthetic-secret'}});
  fireEvent.change(screen.getByLabelText('Lý do'),{target:{value:'Configure my gateway'}});
  fireEvent.click(screen.getByRole('button',{name:'Lưu kết nối'}));
  await screen.findByText('My gateway');
  await waitFor(()=>expect(screen.queryByLabelText('API key')).not.toBeInTheDocument());
  expect(requests.filter(r=>r.method==='POST')).toHaveLength(1);
  expect(requests.find(r=>r.method==='POST')?.headers.get('Idempotency-Key')).toBeTruthy();
  expect(JSON.stringify(client.getQueryCache().getAll().map(q=>q.state.data))).not.toContain('synthetic-secret');
  expect(JSON.stringify(client.getMutationCache().getAll())).not.toContain('synthetic-secret');
},15_000);
it('AICI09 project configuration shows real readback and cannot bind smoke-only model',async()=>{
  mockPublicTransport(r=>{
    if(r.path==='/api/v1/me')return jsonResponse(me);
    if(r.path==='/api/v1/admin/ai-model-selections')return jsonResponse({items:[{id,name:'My model',connectionVersionId:id,modelId:'model-1',protocol:'openai_responses',createdAt:version.createdAt,smokeTest:{result:'ok'},capabilityTests:{product_profile:null,creative_angle:null,control_script:null}}],nextCursor:null});
    if(r.path===`/api/v1/admin/ai-projects/${id}/config`)return jsonResponse({projectId:id,revision:1,updatedAt:version.createdAt,bindings:{product_profile:null,creative_angle:null,control_script:null}});
  });
  mountApp(`/app/admin/ai/projects/${id}`);
  await screen.findByText('Revision 1');
  expect(screen.getByLabelText('Sản phẩm')).toBeInTheDocument();
  expect((await screen.findAllByRole('option',{name:/My model/})).every(option=>(option as HTMLOptionElement).disabled)).toBe(true);
  expect(screen.getByText(/Thiết lập creative: nhập thủ công/)).toBeInTheDocument();
});
it('AICI09 failed connection save keeps form and retry key instead of being mistaken for lost permission',async()=>{
  const {requests}=mockPublicTransport(r=>{
    if(r.path==='/api/v1/me')return jsonResponse(me);
    if(r.path==='/api/v1/admin/ai-connections')return r.method==='GET'
      ?jsonResponse({storeEnabled:true,items:[],nextCursor:null})
      :jsonResponse({code:'AI_ENDPOINT_BLOCKED',message:'Rejected',details:{},requestId:'test',retryable:false},422);
    if(r.path==='/api/v1/admin/ai-model-selections')return jsonResponse({items:[],nextCursor:null});
  });
  mountApp('/app/admin/ai/connections');
  await waitFor(()=>expect(screen.getByRole('button',{name:'Thêm kết nối'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Thêm kết nối'}));
  for(const [label,value] of [['Tên kết nối','Gateway'],['Base URL','https://invalid.example/v1'],['API key','synthetic-secret'],['Lý do','Configure gateway']])
    fireEvent.change(screen.getByLabelText(label),{target:{value}});
  fireEvent.click(screen.getByRole('button',{name:'Lưu kết nối'}));
  await screen.findByRole('alert');
  expect(screen.getByLabelText('API key')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Lưu kết nối'}));
  await waitFor(()=>expect(requests.filter(r=>r.method==='POST')).toHaveLength(2));
  const posts=requests.filter(r=>r.method==='POST');
  expect(posts[0].headers.get('Idempotency-Key')).toBe(posts[1].headers.get('Idempotency-Key'));
},15_000);

const designBindings = { product_understanding: null, campaign_planner: null, marketing_content: null };
const designModel = {
  id, name: 'Studio', modelId: 'studio-vision', connectionVersionId: id, protocol: 'openai_chat_completions',
  createdAt: version.createdAt, smokeTest: { result: 'ok' },
  capabilityTests: { product_profile: null, creative_angle: null, control_script: null },
};

it('DGA-03 saves only the tested Design step, leaves Video unchanged and never probes on save', async () => {
  const path = '/api/v1/admin/ai-projects/' + id + '/design-config';
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/me') return jsonResponse(me);
    if (r.path === '/api/v1/admin/ai-model-selections') return jsonResponse({ items: [designModel], nextCursor: null });
    if (r.path.endsWith('/design-tests')) return jsonResponse({
      product_understanding: { id, selectionId: id, capability: 'product_understanding', result: 'ok',
        testedAt: new Date().toISOString(), adapterVersion: 'managed-design-v1' },
      campaign_planner: null, marketing_content: null,
    });
    if (r.path === path) return jsonResponse({ projectId: id, executionEnabled: true, revision: r.method === 'PUT' ? 1 : 0,
      updatedAt: null, bindings: r.method === 'PUT' ? { ...designBindings, product_understanding: id } : designBindings });
  });
  mountApp('/app/admin/ai/projects/' + id + '?module=design');
  await screen.findByTestId('design-ai-config');
  const field = (key: string) => document.getElementById('design-' + key) as HTMLSelectElement;
  await waitFor(() => expect(field('product_understanding').querySelector('option[value="' + id + '"]')).toBeEnabled());
  expect(field('marketing_content').querySelector('option[value="' + id + '"]')).toBeDisabled();
  expect(field('campaign_planner').querySelector('option[value="' + id + '"]')).toBeDisabled();
  fireEvent.change(field('product_understanding'), { target: { value: id } });
  fireEvent.change(screen.getByLabelText(/Lý do thay đổi/), { target: { value: 'Gán model đọc nhãn sản phẩm' } });
  fireEvent.click(screen.getByRole('button', { name: 'Áp dụng cho lượt thiết kế mới' }));
  await screen.findByText(/Đã lưu cấu hình thiết kế phiên bản 1/);
  const writes = requests.filter(r => r.method !== 'GET');
  expect(writes).toHaveLength(1);
  expect(writes[0].path).toBe(path);
  expect(writes[0].headers.get('Idempotency-Key')).toBeTruthy();
  expect(writes[0].body).toEqual({ expectedRevision: 0, reason: 'Gán model đọc nhãn sản phẩm',
    bindings: { ...designBindings, product_understanding: id } });
  expect(requests.some(r => r.path.endsWith('/config'))).toBe(false);
}, 20000);

it('DGA-04 Design model test requires separate consent and sends no project data or key', async () => {
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/me') return jsonResponse(me);
    if (r.path === '/api/v1/admin/ai-connections') return jsonResponse({ items: [], nextCursor: null, storeEnabled: true });
    if (r.path === '/api/v1/admin/ai-model-selections') return jsonResponse({ items: [designModel], nextCursor: null });
    if (r.path.endsWith('/design-tests')) return jsonResponse(r.method === 'GET' ? designBindings : { result: 'ok' });
  });
  mountApp('/app/admin/ai/connections');
  const run = await screen.findByRole('button', { name: 'Chạy thử Studio' });
  fireEvent.change(document.getElementById('admin-test-capability-select')!, { target: { value: 'marketing_content' } });
  expect(run).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: /Tôi đồng ý gửi/ }));
  fireEvent.click(run);
  await waitFor(() => expect(requests.filter(r => r.method === 'POST')).toHaveLength(1));
  const probe = requests.find(r => r.method === 'POST')!;
  expect(probe.path).toBe('/api/v1/admin/ai-model-selections/' + id + '/design-tests');
  expect(probe.body).toEqual({ capability: 'marketing_content', consentToProviderRequest: true });
  await waitFor(() => expect(run).toBeDisabled());
}, 20000);

it('DGA-09 missing migration keeps all three Design steps visible without pretending to save', async () => {
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/me') return jsonResponse(me);
    if (r.path.endsWith('/design-config')) return jsonResponse({
      code: 'DESIGN_CONFIG_UNAVAILABLE', message: 'Unavailable', retryable: false, details: {}, requestId: 'design-off',
    }, 503);
  });
  mountApp('/app/admin/ai/projects/' + id + '?module=design');
  await screen.findByText(/migration 0012/);
  expect(screen.getByText(/Phân tích sản phẩm · VLM/)).toBeInTheDocument();
  expect(screen.getByText(/Lập kế hoạch bộ ảnh · LLM/)).toBeInTheDocument();
  expect(screen.getByText(/Viết nội dung quảng cáo · LLM/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Áp dụng cho lượt thiết kế mới' })).toBeNull();
  expect(requests.every(r => r.method === 'GET')).toBe(true);
});

it('AID-04 selects and saves Video defaults before any project and switches workflows without listing projects', async () => {
  const path = '/api/v1/admin/ai-defaults/video';
  const bindings = { product_profile: null, creative_angle: null, control_script: null };
  const { requests } = mockPublicTransport(r => {
    if (r.path === '/api/v1/me') return jsonResponse(me);
    if (r.path === '/api/v1/admin/ai-model-selections') return jsonResponse({ items:[{
      ...designModel, capabilityTests:{ ...bindings, product_profile:{ result:'ok', adapterVersion:'managed-openai-v1',
        testedAt:new Date().toISOString() } },
    }], nextCursor:null });
    if (r.path === path) return jsonResponse({ executionEnabled:true, revision:r.method === 'PUT' ? 1 : 0,
      updatedAt:null, bindings:r.method === 'PUT' ? {...bindings,product_profile:id} : bindings });
    if (r.path === '/api/v1/admin/ai-defaults/design') return jsonResponse({ executionEnabled:true,
      revision:0, updatedAt:null, bindings:designBindings });
    if (r.path.endsWith('/design-tests')) return jsonResponse(designBindings);
  });
  mountApp('/app/admin/ai/projects');
  await screen.findByText('Model mặc định cho dự án mới');
  expect(screen.queryByPlaceholderText('Tên hoặc ID dự án')).toBeNull();
  const step = () => document.getElementById('admin-project-binding-product_profile') as HTMLSelectElement;
  await waitFor(() => expect(step()?.querySelector('option[value="' + id + '"]')).toBeEnabled());
  fireEvent.change(step(), {target:{value:id}});
  fireEvent.change(screen.getByLabelText('Lý do thay đổi'), {target:{value:'Dùng model video cho sản phẩm'}});
  fireEvent.click(screen.getByRole('button', {name:'Lưu mặc định Video'}));
  await screen.findByText('Đã lưu cấu hình Video phiên bản 1.');
  expect(step()).toHaveValue(id);
  fireEvent.click(screen.getByRole('button', {name:'Thiết kế quảng cáo'}));
  await screen.findByTestId('design-ai-config');
  expect(requests.some(r => r.path.includes('/ai-projects'))).toBe(false);
  const writes = requests.filter(r => r.method !== 'GET');
  expect(writes).toHaveLength(1);
  expect(writes[0].path).toBe(path);
  expect(writes[0].body).toEqual({ expectedRevision:0, reason:'Dùng model video cho sản phẩm',
    bindings:{ ...bindings, product_profile:id } });
}, 20000);
