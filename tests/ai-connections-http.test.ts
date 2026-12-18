import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHttpServer } from '../server/src/app/server/http';
import { DevIdentityVerifier } from '../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { registerAiConnectionsRoutes, type AiConnectionsService } from '../server/src/modules/ai-connections';
import { isActiveAdmin } from '../server/src/modules/admin';
const owner='00000000-0000-4000-8000-000000000001';
test('AICI03 invalid semantic reason, malformed IDs and unknown query fields fail before service invocation',async()=>{
  let writes=0;
  const service={createConnection:async()=>{writes++;return {};}} as unknown as AiConnectionsService;
  const app=createHttpServer({mode:'dev',verifier:new DevIdentityVerifier(new Map([['admin-token',owner]])),
    userRepository:{findOrProvisionUser:async()=>({id:owner,role:'admin',status:'active'})}},false);
  registerAiConnectionsRoutes(app,service,isActiveAdmin);
  try{
    const response=await app.inject({method:'POST',url:'/api/v1/admin/ai-connections',headers:{authorization:'Bearer admin-token','idempotency-key':'request-001'},
      payload:{name:'Gateway',baseUrl:'https://gateway.example/v1',protocol:'openai_responses',apiKey:'synthetic-secret',reason:'x         '}});
    assert.equal(response.statusCode,422,response.body);assert.equal(writes,0);
    assert.ok(!response.body.includes('synthetic-secret'));
    for(const url of ['/api/v1/admin/ai-connections?unknown=x','/api/v1/admin/ai-model-selections?connectionVersionId=------------------------------------']){
      const result=await app.inject({url,headers:{authorization:'Bearer admin-token'}});assert.equal(result.statusCode,422);
    }
  }finally{await app.close();}
});

test('DGA-02 admin-only Design routes reject extra keys, absent consent and wrong-owner roles before service calls', async () => {
  let admin = false;
  const app = createHttpServer({ mode: 'dev', verifier: new DevIdentityVerifier(new Map([['admin-token',owner]])),
    userRepository: { findOrProvisionUser: async () => ({ id: owner, role: admin ? 'admin' : 'marketer', status: 'active' }) } }, false);
  const bindings = { product_understanding: null, campaign_planner: null, marketing_content: null };
  registerAiConnectionsRoutes(app, { getDesignConfig: async () => ({ projectId: owner, revision: 0, updatedAt: null, bindings, executionEnabled: false }) } as unknown as AiConnectionsService, isActiveAdmin);
  const url = '/api/v1/admin/ai-projects/' + owner + '/design-config';
  const headers = { authorization: 'Bearer admin-token', 'idempotency-key': 'design-key-001' };
  try {
    assert.equal((await app.inject({url,headers})).statusCode, 403);
    admin = true;
    const read = await app.inject({url,headers});
    assert.equal(read.statusCode, 200, read.body);
    assert.equal(read.headers['cache-control'], 'no-store');
    assert.deepEqual(read.json().bindings, bindings);
    const bad = await app.inject({url, headers, method:'PUT', payload: {
      expectedRevision: 0, bindings: { ...bindings, control_script: null }, reason: 'Invalid binding map',
    }});
    assert.equal(bad.statusCode, 422);
    const probe = await app.inject({url: '/api/v1/admin/ai-model-selections/' + owner + '/design-tests', method: 'POST',
      headers, payload: {capability:'campaign_planner', consentToProviderRequest: false}});
    assert.equal(probe.statusCode, 422);
  } finally { await app.close(); }
});

test('AID-01 system defaults are admin-only, require no project and reject cross-module input', async () => {
  let admin = false;
  const app = createHttpServer({ mode: 'dev', verifier: new DevIdentityVerifier(new Map([['admin-token',owner]])),
    userRepository: { findOrProvisionUser: async () => ({ id: owner, role: admin ? 'admin' : 'marketer', status: 'active' }) } }, false);
  const design = { product_understanding: null, campaign_planner: null, marketing_content: null };
  const video = { product_profile: null, creative_angle: null, control_script: null };
  const read = (_actor: string, module: string) => ({ bindings: module === 'video' ? video : design,
    revision: 0, updatedAt: null, executionEnabled: true });
  registerAiConnectionsRoutes(app, { getDefaults: read, putDefaults: read } as unknown as AiConnectionsService, isActiveAdmin);
  const headers = { authorization: 'Bearer admin-token', 'idempotency-key': 'defaults-001' };
  try {
    for (const module of ['video', 'design']) {
      const url = '/api/v1/admin/ai-defaults/' + module;
      const payload = { expectedRevision: 0, reason: 'Configure defaults', bindings: module === 'video' ? video : design };
      const put = { method: 'PUT' as const, url, headers, payload };
      admin = false;
      assert.equal((await app.inject({url,headers})).statusCode, 403);
      assert.equal((await app.inject(put)).statusCode, 403);
      admin = true;
      const result = await app.inject({url,headers});
      assert.equal(result.statusCode, 200);
      assert.equal(result.headers['cache-control'], 'no-store');
      assert.deepEqual(result.json(), read(owner, module));
      assert.equal((await app.inject(put)).statusCode, 200);
      assert.equal((await app.inject({...put, payload: {...payload, projectId: owner}})).statusCode, 422);
      assert.equal((await app.inject({...put, payload: {...payload, bindings: module === 'video' ? design : video}})).statusCode, 422);
      assert.equal((await app.inject({...put, headers: { authorization: headers.authorization }})).statusCode, 422);
    }
  } finally { await app.close(); }
});
