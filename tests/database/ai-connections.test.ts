import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, after, test } from 'node:test';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDatabaseContext, type DatabaseContext } from '../../server/src/infrastructure/database/client';
import { databaseConfig } from '../../server/src/infrastructure/database/config';
import { migrateDatabase } from '../../server/src/shared/database/migrate';
import { AiConnectionsService, EncryptedConnectionCipher, PostgresConnectionStore, PostgresConnectionUnit, normalizeEndpoint } from '../../server/src/modules/ai-connections';
import { ConnectionError } from '../../server/src/modules/ai-connections/domain/model';
import { sql } from 'drizzle-orm';
import { composeBackend, createFoundationRepository } from '../../server/src/app/composition/backend';
import { extractProductFacts } from '../../ai/capabilities/product-intelligence';
import { createHttpServer } from '../../server/src/app/server/http';
import { DevIdentityVerifier } from '../../server/src/modules/auth/infrastructure/adapters/devIdentityVerifier';
import { registerAiConnectionsRoutes } from '../../server/src/modules/ai-connections';
import { isActiveAdmin } from '../../server/src/modules/admin';
import scriptFixture from '../../contracts/fixtures/control-script-v1.json';
import type { ConnectionTransport } from '../../server/src/modules/ai-connections';
delete process.env.DATABASE_URL;
process.env.TESTCONTAINERS_RYUK_DISABLED = 'true';
let container: StartedPostgreSqlContainer | undefined;
let context: DatabaseContext;
const actor = randomUUID();
before(async () => {
  container = await new PostgreSqlContainer('pgvector/pgvector:0.8.6-pg18-bookworm')
    .withDatabase('aic_owned_test').withUsername('aic_owned').withPassword('isolated-aic-test').start();
  context = createDatabaseContext(databaseConfig({ DATABASE_URL: container.getConnectionUri() }));
  await migrateDatabase(context);
  await context.pool.query('insert into users(id,email,role,status,created_at,updated_at) values($1,$2,$3,$4,now(),now())', [actor,'aic@fixture.invalid','admin','active']);
}, { timeout: 120000 });
after(async () => { await context?.close(); await container?.stop(); });
test('AICI08 all 49 tables migrate and history remains append-only', async () => {
  const tables = await context.pool.query("select tablename from pg_tables where schemaname='public'");
  assert.equal(tables.rows.length, 49);
  const id = randomUUID();
  await context.pool.query('insert into ai_connections(id,name,created_by,created_at) values($1,$2,$3,now())',[id,'Fixture',actor]);
  await assert.rejects(context.pool.query('update ai_connections set name=$1 where id=$2',['changed',id]));
  await assert.rejects(context.pool.query('delete from ai_connections where id=$1',[id]));
  await assert.rejects(context.pool.query('truncate ai_connection_audit'));
});
test('AICI08 completed command with NULL status is rejected by actual PostgreSQL CHECK', async () => {
  await assert.rejects(context.pool.query(`insert into ai_connection_commands
    (id,actor_id,operation,resource,request_key,request_digest,state,response,response_status,reserved_at,finished_at,expires_at)
    values($1,$2,'test','fixture','request-01',$3,'completed','{}',null,now(),now(),now()+interval '1 day')`,[randomUUID(),actor,'a'.repeat(64)]), { code:'23514' });
});
test('AICI03-07 encrypted create, catalog replay, capability admission, revision conflicts and immutable per-job pins', async () => {
  let calls=0;
  const cipher=new EncryptedConnectionCipher(Buffer.alloc(32,7));
  const service=new AiConnectionsService(new PostgresConnectionStore(context.db),cipher,
    {request:async()=>{calls++;return {status:200,body:{data:[{id:'fixture-model'}]}};}},
    {test:async()=>{calls++;return 'ok';}},normalizeEndpoint);
  const command=()=>({actor,key:randomUUID()});
  const creation=command(),input={name:'Gateway',baseUrl:'https://gateway.example/v1',protocol:'openai_chat_completions' as const,apiKey:'synthetic-test-secret',reason:'Configure test gateway'};
  const connection=await service.createConnection(creation,input);
  assert.deepEqual(await service.createConnection(creation,input),connection);
  await assert.rejects(service.createConnection(creation,{...input,name:'Other'}),{code:'IDEMPOTENCY_CONFLICT'});
  assert.equal(calls,0);
  assert.ok(!JSON.stringify(connection).includes(input.apiKey));
  const row=(await context.pool.query('select * from ai_connection_versions where id=$1',[connection.latestVersion.id])).rows[0];
  assert.ok(!row.ciphertext.toString().includes(input.apiKey));
  const discovery=command(),catalog=await service.discover(discovery,connection.latestVersion.id);
  assert.deepEqual(await service.discover(discovery,connection.latestVersion.id),catalog);
  assert.equal(calls,1);
  const selection=await service.selectModel(command(),{catalogId:catalog.id,modelId:'fixture-model',name:'Selected',reason:'Select fixture model'});
  const project=randomUUID();
  await context.pool.query('insert into projects(id,owner_user_id,idempotency_key,title,created_at,updated_at) values($1,$2,$3,$4,now(),now())',[project,actor,project,'Fixture project']);
  const bindings={product_profile:selection.id,creative_angle:null,control_script:null};
  await assert.rejects(service.putConfig(command(),project,{expectedRevision:0,bindings,reason:'Apply fixture model'}),{code:'AI_CAPABILITY_NOT_VERIFIED'});
  await service.testModel(command(),selection.id,{mode:'smoke',capability:null,consentToProviderRequest:true});
  await assert.rejects(service.putConfig(command(),project,{expectedRevision:0,bindings,reason:'Apply fixture model'}),{code:'AI_CAPABILITY_NOT_VERIFIED'});
  await service.testModel(command(),selection.id,{mode:'capability',capability:'product_profile',consentToProviderRequest:true});
  const config=await service.putConfig(command(),project,{expectedRevision:0,bindings,reason:'Apply fixture model'});
  assert.equal(config.revision,1);
  await assert.rejects(service.putConfig(command(),project,{expectedRevision:0,bindings,reason:'Apply stale model'}),{code:'REVISION_CONFLICT'});
  const job=randomUUID();
  await context.db.transaction(async tx=>{
    await tx.execute(sql`insert into jobs(id,project_id,job_type,status,idempotency_key,created_at,updated_at) values(${job},${project},'PRODUCT_PROFILE','QUEUED',${job},now(),now())`);
    await service.pin(new PostgresConnectionUnit(tx),job,project,'product_profile');
  });
  await service.createVersion(command(),connection.id,{expectedRevision:1,baseUrl:'https://second.example/v1',protocol:'openai_responses',apiKey:'second-synthetic-key',reason:'Rotate test endpoint'});
  await service.putConfig(command(),project,{expectedRevision:1,bindings:{product_profile:null,creative_angle:null,control_script:null},reason:'Return future jobs to legacy'});
  const pinned=await service.execution(job);
  assert.equal(pinned?.key,input.apiKey);
  assert.equal(pinned?.execution.baseUrl,input.baseUrl);
  assert.equal(pinned?.execution.connectionVersionId,connection.latestVersion.id);
  await context.pool.query("update jobs set status='CANCELLED' where id=$1",[job]);
  assert.equal((await service.listProjects(actor,{})).items.some(p=>p.id===project),true);
  const other=randomUUID();
  await context.pool.query('insert into users(id,email,role,created_at,updated_at) values($1,$2,$3,now(),now())',[other,'no-admin@fixture.invalid','marketer']);
  await assert.rejects(service.listConnections(other,{}),error=>error instanceof ConnectionError && error.status===403);
  const audit=(await context.pool.query('select * from ai_connection_audit')).rows;
  assert.ok(!JSON.stringify(audit).includes(input.apiKey));
});
test('AICI07 actual Product Job uses pinned gateway/model after config change and restart composition',async()=>{
  const calls:{url:string;key:string;model?:string}[]=[];
  const transport={request:async(baseUrl:string,key:string,suffix:string,raw?:unknown)=>{
    const body=raw as {model:string;messages?:{role:string;content:string}[];input?:{role:string;content:string}[]};
    calls.push({url:baseUrl,key,model:body?.model});
    if(suffix==='/models')return {status:200,body:{data:[{id:'product-fixture-model'}]}};
    const prompt=(body.messages??body.input)!.find(m=>m.role==='user')!.content;
    const input=JSON.parse(prompt);
    const result=await extractProductFacts({taskId:'fixture',input});
    const facts={...result.facts,productType:result.facts.productType??null,targetAudience:result.facts.targetAudience??null};
    return {status:200,body:{choices:[{finish_reason:'stop',message:{content:JSON.stringify(facts)}}]}};
  }};
  const foundation=createFoundationRepository(context.db);
  const env={RECUT_CREDENTIAL_KEY:Buffer.alloc(32,9).toString('base64'),RECUT_MANAGED_AI_ENABLED:'true'};
  const composed=composeBackend(context.db,foundation,env,{managedAi:{transport}});
  const service=composed.services.aiConnections!;
  const command=()=>({actor,key:randomUUID()});
  const connection=await service.createConnection(command(),{name:'Actual Job gateway',baseUrl:'https://job-gateway.example/v1',protocol:'openai_chat_completions',apiKey:'pinned-synthetic-secret',reason:'Actual Job test setup'});
  const catalog=await service.discover(command(),connection.latestVersion.id);
  const selection=await service.selectModel(command(),{catalogId:catalog.id,name:'Product model',modelId:'product-fixture-model',reason:'Select actual Job model'});
  const testResult=await service.testModel(command(),selection.id,{mode:'capability',capability:'product_profile',consentToProviderRequest:true,maxOutputTokens:4096});
  assert.equal(testResult.result,'ok');
  const project=randomUUID();await foundation.createProject({id:project,ownerUserId:actor,idempotencyKey:project,title:'Managed Job project'});
  await service.putConfig(command(),project,{expectedRevision:0,bindings:{product_profile:selection.id,creative_angle:null,control_script:null},reason:'Bind Product model'});
  const product=await composed.services.productProfile.putProduct(actor,project,{name:'Fixture cream',brand:'Fixture',category:'Skincare',description:'Supplied cream',benefits:['Moisturizes skin'],ingredients:[],claims:[]});
  const accepted=await composed.services.productProfile.startGeneration(actor,product.id,randomUUID(),{});
  assert.equal(accepted.simulated,false);
  await service.putConfig(command(),project,{expectedRevision:1,bindings:{product_profile:null,creative_angle:null,control_script:null},reason:'Change future jobs only'});
  const restarted=composeBackend(context.db,foundation,env,{managedAi:{transport}});
  // Earlier direct-pin fixture Job has no Product; process until the new owned Job finishes.
  for(let n=0;n<4;n++)if(!await restarted.services.productProfile.processNext())break;
  const job=(await context.pool.query('select status,error_code from jobs where id=$1',[accepted.jobId])).rows[0];
  assert.equal(job.status,'SUCCEEDED',JSON.stringify(job));
  assert.equal(calls.at(-1)?.url,'https://job-gateway.example/v1');
  assert.equal(calls.at(-1)?.key,'pinned-synthetic-secret');
  assert.equal(calls.at(-1)?.model,'product-fixture-model');
  const run=(await context.pool.query('select model,provider from ai_runs where job_id=$1',[accepted.jobId])).rows[0];
  assert.equal(run.model,'product-fixture-model');assert.equal(run.provider,`managed:${connection.id}`);
});
test('AICI03 actual HTTP401/403, closed input and secret-free response with public contract validation',async()=>{
  const service=new AiConnectionsService(new PostgresConnectionStore(context.db),new EncryptedConnectionCipher(Buffer.alloc(32,7)),
    {request:async()=>({status:200,body:{data:[]}})},{test:async()=> 'ok'},normalizeEndpoint);
  const app=createHttpServer({mode:'dev',verifier:new DevIdentityVerifier(new Map([['admin-test-token',actor],['marketer-test-token',randomUUID()]])),
    userRepository:{findOrProvisionUser:async principal=>({id:actor,role:principal.subject===actor?'admin':'marketer',status:'active'})}},false);
  registerAiConnectionsRoutes(app,service,isActiveAdmin);
  try{
    assert.equal((await app.inject({url:'/api/v1/admin/ai-connections'})).statusCode,401);
    assert.equal((await app.inject({url:'/api/v1/admin/ai-connections',headers:{authorization:'Bearer marketer-test-token'}})).statusCode,403);
    const response=await app.inject({method:'POST',url:'/api/v1/admin/ai-connections',headers:{authorization:'Bearer admin-test-token','idempotency-key':randomUUID()},payload:{name:'HTTP',baseUrl:'https://http.example/v1',protocol:'openai_responses',apiKey:'http-synthetic-secret',reason:'Create through HTTP'}});
    assert.equal(response.statusCode,201,response.body);assert.ok(!response.body.includes('http-synthetic-secret'));
    assert.equal(response.headers['cache-control'],'no-store');
    const invalid=await app.inject({method:'POST',url:'/api/v1/admin/ai-connections',headers:{authorization:'Bearer admin-test-token','idempotency-key':randomUUID()},payload:{apiKey:'http-synthetic-secret',extra:true}});
    assert.equal(invalid.statusCode,422);assert.ok(!invalid.body.includes('http-synthetic-secret'));
  }finally{await app.close();}
});
test('AICI07 real Angle and Script Jobs dispatch to their own selected gateways and preserve prerequisites',async()=>{
  const owner=randomUUID();
  await context.pool.query("insert into users(id,email,role,status,created_at,updated_at) values($1,$2,'admin','active',now(),now())",[owner,`${owner}@fixture.invalid`]);
  const calls:{base:string;model:string}[]=[];
  const transport:ConnectionTransport={request:async(base,_key,suffix,raw)=>{
    if(suffix==='/models')return {status:200,body:{data:[{id:'angle-model'},{id:'script-model'}]}};
    const body=raw as {model:string;messages?:{role:string;content:string}[];input?:{role:string;content:string}[]};
    calls.push({base,model:body.model});
    const messages=body.messages??body.input!;
    const input=JSON.parse(messages.find(m=>m.role==='user')!.content);
    const content=body.model==='angle-model'?{angleTypes:input.allowedTemplates.map((candidate:{angleType:string})=>candidate.angleType).reverse()}
      :structuredClone(scriptFixture.result.content);
    if('scenes' in content)for(const scene of content.scenes)for(const evidence of scene.evidence){
      const source=evidence.source==='product-profile'?input.profile:evidence.source==='creative-setup'?input.setup:input.angle;
      const value=evidence.field.split('/').slice(1).reduce((current:unknown,key:string)=>(current as Record<string,unknown>)[key.replace(/~1/g,'/').replace(/~0/g,'~')],source);
      evidence.value=typeof value==='string'?value:JSON.stringify(value);
    }
    const text=JSON.stringify(content);
    return {status:200,body:suffix==='/chat/completions'?{choices:[{finish_reason:'stop',message:{content:text}}]}
      :{object:'response',status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text,annotations:[]}]}]}};
  }};
  const env={RECUT_CREDENTIAL_KEY:Buffer.alloc(32,12).toString('base64'),RECUT_MANAGED_AI_ENABLED:'true'};
  const {services}=composeBackend(context.db,createFoundationRepository(context.db),env,{managedAi:{transport}});
  const managed=services.aiConnections!,command=()=>({actor:owner,key:randomUUID()});
  const selections:string[]=[];
  for(const [capability,model,baseUrl,protocol] of [
    ['creative_angle','angle-model','https://angle.example/v1','openai_chat_completions'],
    ['control_script','script-model','https://script.example/v1','openai_responses'],
  ] as const){
    const connection=await managed.createConnection(command(),{name:model,baseUrl,protocol,apiKey:`synthetic-${model}-secret`,reason:'Create separate gateway'});
    const catalog=await managed.discover(command(),connection.latestVersion.id);
    const selection=await managed.selectModel(command(),{catalogId:catalog.id,modelId:model,name:model,reason:'Select separate model'});
    const checked=await managed.testModel(command(),selection.id,{mode:'capability',capability,consentToProviderRequest:true,maxOutputTokens:4096});
    assert.equal(checked.result,'ok',capability);selections.push(selection.id);
  }
  const project=await services.productProfile.createProject(owner,randomUUID(),{name:'Three step fixture'});
  const product=await services.productProfile.putProduct(owner,project.id,{name:'Nuvia Cream',brand:'Nuvia',category:'Skincare',description:'Thông tin do người dùng cung cấp',benefits:['Hỗ trợ dưỡng ẩm'],ingredients:['Ceramide NP'],claims:[]});
  await services.productProfile.startGeneration(owner,product.id,randomUUID(),{});await services.productProfile.processNext();
  const profile=(await services.productProfile.getState(owner,project.id)).profile!;
  await services.productProfile.confirmProfile(owner,profile.id);
  const setup=await services.creativeSetup!.saveSetup(owner,project.id,{platform:'TikTok',objective:'Chuyển đổi',durationSeconds:15,aspectRatio:'9:16',language:'vi',tone:'Tự nhiên',cta:'Tìm hiểu sản phẩm',claimSafetyConstraints:[]});
  await services.creativeSetup!.confirmSetup(owner,setup.id);
  await managed.putConfig(command(),project.id,{expectedRevision:0,bindings:{product_profile:null,creative_angle:selections[0],control_script:selections[1]},reason:'Apply separate step models'});
  const angleJob=await services.creativeAngle!.generate(owner,project.id,randomUUID(),{});
  assert.equal(angleJob.simulated,false);await services.creativeAngle!.processNext();
  const angleState=await services.creativeAngle!.getState(owner,project.id);
  assert.equal(angleState.candidates.length,3,JSON.stringify(angleState.job));
  await services.creativeAngle!.confirm(owner,angleState.candidates[0].id);
  const scriptJob=await services.controlScript!.generate(owner,project.id,randomUUID());
  assert.equal(scriptJob.simulated,false);await services.controlScript!.processNext();
  const job=(await context.pool.query('select status,error_code from jobs where id=$1',[scriptJob.jobId])).rows[0];
  assert.equal(job.status,'SUCCEEDED',JSON.stringify(job));
  assert.deepEqual(calls.slice(-2),[{base:'https://angle.example/v1',model:'angle-model'},{base:'https://script.example/v1',model:'script-model'}]);
  const pins=(await context.pool.query('select capability,model_id from ai_job_execution_configs where project_id=$1 order by capability',[project.id])).rows;
  assert.deepEqual(pins,[{capability:'control_script',model_id:'script-model'},{capability:'creative_angle',model_id:'angle-model'}]);
});
