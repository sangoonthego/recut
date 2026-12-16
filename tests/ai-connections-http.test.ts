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
