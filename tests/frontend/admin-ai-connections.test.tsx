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
