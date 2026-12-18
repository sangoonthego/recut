import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { EncryptedConnectionCipher } from '../server/src/modules/ai-connections/adapters/outbound/crypto/cipher';
import { ManagedModelRunner, managedFetch } from '../server/src/modules/ai-connections/adapters/outbound/ai/model-runner';
import { guardDisabledManagedExecution } from '../server/src/modules/ai-connections/adapters/outbound/persistence/disabled-guard';
import type { VersionRecord } from '../server/src/modules/ai-connections/domain/records';
import { realAngleFixture } from '../ai/evaluation/creative-angle-real-fixtures';
import { executeValidatedCreativeAngles } from '../server/src/integrations/ai/creative-angle';
import { generateCreativeAngles } from '../ai/capabilities/creative-angle-generation';
import fixture from '../contracts/fixtures/control-script-v1.json';
import type { ControlScriptInput } from '../ai/capabilities/control-script-generation';
import { createScriptSnapshot, createScriptResultBoundary } from '../server/src/modules/control-script';
import { AiConnectionsService } from '../server/src/modules/ai-connections/application/service';
import type { ConnectionStore, ConnectionUnit, QueryOptions } from '../server/src/modules/ai-connections/application/ports/store';
import type { Records, CommandRecord } from '../server/src/modules/ai-connections/domain/records';
import { normalizeEndpoint } from '../server/src/modules/ai-connections/adapters/outbound/http/safe-transport';
const cipher=new EncryptedConnectionCipher(Buffer.alloc(32,5));
const id=randomUUID();
const version:VersionRecord={id,connectionId:randomUUID(),revision:1,baseUrl:'https://synthetic.example/v1',protocol:'openai_chat_completions',...cipher.seal(id,'synthetic-secret'),createdBy:randomUUID(),createdAt:new Date().toISOString()};
test('AICI02 encrypted version identity rejects ciphertext/key swaps and idempotency uses canonical keyed digest',()=>{
  assert.equal(cipher.open(version),'synthetic-secret');
  assert.throws(()=>cipher.open({...version,id:randomUUID()}),{code:'AI_CREDENTIAL_UNAVAILABLE'});
  assert.throws(()=>cipher.open({...version,keyVersion:2}),{code:'AI_CREDENTIAL_UNAVAILABLE'});
  assert.throws(()=>new EncryptedConnectionCipher(Buffer.alloc(32,6)).open(version),{code:'AI_CREDENTIAL_UNAVAILABLE'});
  assert.equal(cipher.digest({a:1,b:2}),cipher.digest({b:2,a:1}));
  assert.notEqual(cipher.digest({apiKey:'one'}),cipher.digest({apiKey:'two'}));
});
test('AICI04 Chat compatibility maps model, bounded tokens and canonical JSON projection in one request',async()=>{
  let calls=0;
  const fetch=managedFetch({request:async(base,key,suffix,raw)=>{
    calls++;assert.equal(base,version.baseUrl);assert.equal(key,'synthetic-secret');assert.equal(suffix,'/chat/completions');
    const body=raw as {model:string;max_tokens:number;messages:{role:string;content:string}[]};
    assert.equal(body.model,'chosen-model');assert.equal(body.max_tokens,512);
    assert.match(body.messages.at(-1)!.content,/required/);
    return {status:200,body:{choices:[{finish_reason:'stop',message:{content:'{"ok":true}'}}]}};
  }},version,'synthetic-secret',512);
  const result=await fetch('https://api.openai.com/v1/responses',{method:'POST',body:JSON.stringify({model:'chosen-model',input:[{role:'user',content:'JSON'}],text:{format:{schema:{type:'object',required:['ok']}}}})});
  assert.equal((await result.json()).status,'completed');assert.equal(calls,1);
});
test('AICI04 Responses passes safe transport once and rejects incomplete provider output',async()=>{
  let calls=0,observed='';
  const fetch=managedFetch({request:async(_base,_key,suffix,body)=>{
    calls++;assert.equal(suffix,'/responses');assert.equal((body as {max_output_tokens:number}).max_output_tokens,1024);
    return {status:200,body:{status:'incomplete'}};
  }},{...version,protocol:'openai_responses'},'synthetic-secret',1024,r=>{observed=r;});
  await assert.rejects(fetch('https://api.openai.com/v1/responses',{method:'POST',body:'{"model":"x"}'}));
  assert.equal(calls,1);assert.equal(observed,'output_invalid');
});
test('AICI07 disabling managed mode rejects existing pinned Jobs and configured projects',async()=>{
  const execute=async()=>({rows:[{name:'ai_job_execution_configs',job_id:id,selection:id}]});
  const db={execute} as unknown as Parameters<typeof guardDisabledManagedExecution>[0];
  await assert.rejects(guardDisabledManagedExecution(db,{jobId:id}),{code:'AI_PROVIDER_NOT_CONFIGURED'});
  await assert.rejects(guardDisabledManagedExecution(db,{projectId:id,capability:'product_profile'}),{code:'AI_PROVIDER_NOT_CONFIGURED'});
  const legacy={execute:async()=>({rows:[{name:null}]})} as unknown as typeof db;
  await assert.doesNotReject(guardDisabledManagedExecution(legacy,{jobId:id}));
});
test('AICI04 managed Angle and Script keep canonical validation and actual descriptor provenance',async()=>{
  const angleFixture=realAngleFixture('serum','en');
  const canonical=await generateCreativeAngles(angleFixture.input);
  const runner=new ManagedModelRunner({request:async(_base,_key,_suffix,body)=>{
    const messages=(body as {messages:{role:string;content:string}[]}).messages;
    const isAngle=messages.some(m=>m.content.includes('allowed angleTypes'));
    const output=isAngle?{angleTypes:canonical.candidates.map(c=>c.angleType).reverse()}:fixture.result.content;
    return {status:200,body:{choices:[{finish_reason:'stop',message:{content:JSON.stringify(output)}}]}};
  }});
  const angle=runner.angle(version,'synthetic-secret','chosen-model');
  const angles=await executeValidatedCreativeAngles(angle,angleFixture.input);
  assert.equal(angles.provenance.provider,`managed:${version.connectionId}`);
  const script=runner.script(version,'synthetic-secret','chosen-model');
  const snapshot=createScriptSnapshot(fixture.input as ControlScriptInput);
  const result=createScriptResultBoundary().parseResult(await script.generate(snapshot.snapshot),{snapshot,descriptor:script.descriptor});
  assert.equal(result.provenance.provider,`managed:${version.connectionId}`);
});

class MemoryStore implements ConnectionStore,ConnectionUnit {
  rows=new Map<keyof Records,unknown[]>();
  tail:Promise<unknown>=Promise.resolve();
  async find<K extends keyof Records>(kind:K,filters:Partial<Records[K]>={},options:QueryOptions<Records[K]>={}):Promise<Records[K][]> {
    let rows=(this.rows.get(kind)??[]) as Records[K][];
    rows=rows.filter(row=>Object.entries(filters).every(([key,value])=>row[key as keyof Records[K]]===value));
    if(options.since)rows=rows.filter(row=>String(row[options.since!.field]??'')>options.since!.value);
    if(options.orderBy)rows=[...rows].sort((a,b)=>String(a[options.orderBy!]).localeCompare(String(b[options.orderBy!]))*(options.descending?-1:1));
    return rows.slice(0,options.limit??rows.length);
  }
  async insert<K extends keyof Records>(kind:K,row:Records[K]){this.rows.set(kind,[...this.rows.get(kind)??[],row]);}
  async updateCommand(commandId:string,patch:Partial<CommandRecord>){Object.assign((await this.find('commands',{id:commandId}))[0],patch);}
  async removeCommand(commandId:string){this.rows.set('commands',(await this.find('commands')).filter(c=>c.id!==commandId));}
  async defaultsAvailable(){return true;}
  async assertAdmin(actorId:string){assert.equal(actorId,'admin');}
  async lockProject(){/* Not used by command tests. */}
  async projects(){return [];}
  async read<T>(action:(u:ConnectionUnit)=>Promise<T>){return action(this);}
  transaction<T>(_locks:readonly string[],action:(u:ConnectionUnit)=>Promise<T>):Promise<T>{
    const result=this.tail.then(()=>action(this));this.tail=result.catch(()=>{});return result;
  }
}
test('AICI05 concurrent probes share durable reservation, and same-key replay never dispatches twice',async()=>{
  const store=new MemoryStore();let release:()=>void=()=>{},calls=0;
  const pending=new Promise<void>(resolve=>{release=resolve;});
  const service=new AiConnectionsService(store,cipher,{request:async()=>{calls++;await pending;return {status:200,body:{data:[{id:'m'}]}};}},{test:async()=> 'ok'},normalizeEndpoint);
  const connection=await service.createConnection({actor:'admin',key:'create-001'},{name:'Test',baseUrl:version.baseUrl,protocol:version.protocol,apiKey:'synthetic-secret',reason:'Create test gateway'});
  const command={actor:'admin',key:'probe-001'};
  const first=service.discover(command,connection.latestVersion.id);
  while(!calls)await new Promise(resolve=>setTimeout(resolve,1));
  await assert.rejects(service.discover(command,connection.latestVersion.id),{code:'AI_REQUEST_IN_PROGRESS'});
  await assert.rejects(service.discover({actor:'admin',key:'probe-002'},connection.latestVersion.id),{code:'RATE_LIMITED'});
  release();const result=await first;
  assert.deepEqual(await service.discover(command,connection.latestVersion.id),result);assert.equal(calls,1);
});
test('AICI05 unknown test completion remains fail-closed on replay after restart window',async()=>{
  const store=new MemoryStore();let time=Date.parse('2026-11-24T00:00:00Z'),calls=0;
  const service=new AiConnectionsService(store,cipher,{request:async()=>({status:200,body:{data:[{id:'m'}]}})},
    {test:async()=>{calls++;throw new Error('simulated process interruption');}},normalizeEndpoint,()=>new Date(time));
  const command=(key:string)=>({actor:'admin',key});
  const connection=await service.createConnection(command('create-001'),{name:'Test',baseUrl:version.baseUrl,protocol:version.protocol,apiKey:'synthetic-secret',reason:'Create test gateway'});
  const catalog=await service.discover(command('catalog-001'),connection.latestVersion.id);
  const selection=await service.selectModel(command('select-001'),{catalogId:catalog.id,modelId:'m',name:'Model',reason:'Select test model'});
  const input={mode:'smoke' as const,capability:null,consentToProviderRequest:true as const};
  await assert.rejects(service.testModel(command('testing-001'),selection.id,input));
  time+=71000;
  await assert.rejects(service.testModel(command('testing-001'),selection.id,input),{code:'AI_REQUEST_IN_DOUBT'});
  assert.equal(calls,1);
});

test('DGA-01 Design bindings require fresh, step-specific tests; saves are audited, revisioned and separate from Video', async () => {
  const store = new MemoryStore();
  let time = Date.parse('2026-12-17T00:00:00Z');
  const service = new AiConnectionsService(store, cipher, { request: async () => { throw new Error('No request on save'); } },
    { test: async () => 'ok' }, normalizeEndpoint, () => new Date(time), true);
  const projectId = randomUUID(), selectionId = randomUUID();
  await store.insert('versions', { ...version, ...cipher.seal(version.id, 'synthetic-secret') });
  await store.insert('selections', { id: selectionId, name: 'Design', modelId: 'design-model',
    connectionVersionId: version.id, catalogId: randomUUID(), createdBy: 'admin', createdAt: new Date(time).toISOString() });
  const bindings = { product_understanding: selectionId, campaign_planner: null, marketing_content: null };
  const input = { expectedRevision: 0, bindings, reason: 'Configure the design VLM' };
  const write = { actor: 'admin', key: 'design-config-key' };
  assert.equal((await service.getDesignConfig('admin', projectId)).revision, 0);
  await assert.rejects(service.getDesignConfig('marketer', projectId));
  await assert.rejects(service.putDesignConfig(write, projectId, input), { code: 'AI_CAPABILITY_NOT_VERIFIED' });
  assert.equal((await store.find('designConfigs')).length, 0);
  const result = await service.testDesignModel({ actor: 'admin', key: 'design-test-key' }, selectionId,
    { capability: 'product_understanding', consentToProviderRequest: true });
  assert.equal(result.result, 'ok');
  await assert.rejects(service.putDesignConfig(write, projectId, {
    ...input, bindings: { ...bindings, campaign_planner: selectionId },
  }), { code: 'AI_CAPABILITY_NOT_VERIFIED' });
  const config = await service.putDesignConfig(write, projectId, input);
  assert.deepEqual(config.bindings, bindings);
  assert.deepEqual(await service.putDesignConfig(write, projectId, input), config);
  assert.equal((await service.getConfig('admin', projectId)).revision, 0);
  assert.equal((await store.find('audit')).length, 1);
  await assert.rejects(service.putDesignConfig({ ...write, key: 'other-key' }, projectId, input), { code: 'REVISION_CONFLICT' });
  time += 86_400_001;
  await assert.rejects(service.putDesignConfig({ ...write, key: 'expired-key' }, randomUUID(), input), { code: 'AI_CAPABILITY_NOT_VERIFIED' });
  const cleared = await service.putDesignConfig({ ...write, key: 'clear-config' }, projectId, {
    ...input, expectedRevision: 1, bindings: { ...bindings, product_understanding: null },
  });
  assert.equal(cleared.revision, 2);
  assert.equal(cleared.bindings.product_understanding, null);
});

test('AID-02 defaults before any project, separate revisions, verified steps, replay and conflict', async () => {
  const store = new MemoryStore();
  store.lockProject = async () => { throw new Error('No project exists'); };
  let time = Date.parse('2026-12-17T01:00:00Z');
  const service = new AiConnectionsService(store, cipher, { request: async () => { throw new Error('Unexpected request'); } },
    { test: async () => 'ok' }, normalizeEndpoint, () => new Date(time), true);
  const write = () => ({ actor: 'admin', key: randomUUID() });
  const selectionId = randomUUID();
  await store.insert('versions', { ...version, ...cipher.seal(version.id, 'synthetic-secret') });
  await store.insert('selections', { id: selectionId, name: 'Default', modelId: 'test-model',
    connectionVersionId: version.id, catalogId: randomUUID(), createdBy: 'admin', createdAt: new Date(time).toISOString() });
  const bindings = { product_understanding: selectionId, campaign_planner: null, marketing_content: null };
  const input = { expectedRevision: 0, bindings, reason: 'Configure default model' };
  assert.equal((await service.getDefaults('admin', 'design')).revision, 0);
  await assert.rejects(service.putDefaults(write(), 'design', input), {code:'AI_CAPABILITY_NOT_VERIFIED'});
  await service.testDesignModel(write(), selectionId, { capability:'product_understanding', consentToProviderRequest:true });
  const key = write();
  const result = await service.putDefaults(key, 'design', input);
  assert.deepEqual(result.bindings, bindings);
  assert.deepEqual(await service.putDefaults(key, 'design', input), result);
  assert.deepEqual(await service.getDefaults('admin','design'), result);
  assert.equal((await service.getDefaults('admin','video')).revision, 0);
  await assert.rejects(service.putDefaults(write(), 'design', input), {code:'REVISION_CONFLICT'});
  await assert.rejects(service.putDefaults(write(), 'video', {...input,
    bindings: { product_profile: selectionId, creative_angle: null, control_script: null }}), {code:'AI_CAPABILITY_NOT_VERIFIED'});
  time += 86_400_001;
  await assert.rejects(service.putDefaults(write(), 'design', {...input, expectedRevision:1}), {code:'AI_CAPABILITY_NOT_VERIFIED'});
  assert.equal((await store.find('designConfigs')).length, 0);
  assert.equal((await store.find('configs')).length, 0);
});
