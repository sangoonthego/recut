import { createHash, randomUUID } from 'node:crypto';
import { ADAPTER_VERSION, DESIGN_ADAPTER_VERSION, designCapabilities, type DesignCapability, capabilities, ConnectionError, type Capability, type Protocol } from '../domain/model';
import { bindingColumns, type DesignBindings, type DesignConfigRecord, type DesignTestRecord, type AuditRecord, type Bindings, type CatalogOutcome, type CommandRecord,
  type ConfigRecord, type DefaultWorkflow, type DefaultsRecord, type SelectionRecord, type VersionRecord, type TestRecord } from '../domain/records';
import type { ConnectionStore, ConnectionUnit } from './ports/store';
import type { ConnectionCipher } from './ports/cipher';
import type { ConnectionTransport } from './ports/transport';
import type { ModelRunner } from './ports/model-runner';

export interface PageQuery { limit?: number; cursor?: string }
interface WriteContext { actor: string; key: string }
const fail = (status: number, code: string): never => { throw new ConnectionError(status, code); };
const first = <T>(rows: T[]): T => rows[0] ?? fail(404, 'NOT_FOUND');
export const publicVersion = (v: VersionRecord) => ({ id:v.id, connectionId:v.connectionId, revision:v.revision,
  baseUrl:v.baseUrl, protocol:v.protocol, last4:v.last4, createdAt:v.createdAt });
const bindingsOf = (record?: ConfigRecord | DefaultsRecord): Bindings => ({ product_profile:record?.productProfileSelectionId ?? null,
  creative_angle:record?.creativeAngleSelectionId ?? null, control_script:record?.controlScriptSelectionId ?? null });
const designBindingsOf = (record?: DesignConfigRecord | DefaultsRecord): DesignBindings => ({
  product_understanding: record?.understandingId ?? null,
  campaign_planner: record?.plannerId ?? null,
  marketing_content: record?.contentId ?? null,
});
const configView = (projectId: string, record?: ConfigRecord) => ({ projectId, revision:record?.revision ?? 0, bindings:bindingsOf(record), updatedAt:record?.createdAt ?? null });
const scopeDigest=(scope:string)=>createHash('sha256').update(scope).digest('hex');
function cursor(query: PageQuery, scope: string) {
  const limit = query.limit ?? 25;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) fail(422,'VALIDATION_ERROR');
  if (!query.cursor) return { limit };
  try {
    if (query.cursor.length>512 || !/^[\w-]+$/.test(query.cursor)) throw new Error();
    const parsed = JSON.parse(Buffer.from(query.cursor,'base64url').toString());
    if (parsed.scope!==scopeDigest(scope) || typeof parsed.value!=='string' || !Number.isFinite(Date.parse(parsed.value))
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parsed.id)) throw new Error();
    return { limit, after:{value:parsed.value,id:parsed.id as string} };
  } catch { return fail(422,'VALIDATION_ERROR'); }
}
function page<T extends {id:string;createdAt:string}>(rows:T[], limit:number, scope:string) {
  const items=rows.slice(0,limit), last=items.at(-1);
  return {items,nextCursor:rows.length>limit && last ? Buffer.from(JSON.stringify({scope:scopeDigest(scope),value:last.createdAt,id:last.id})).toString('base64url') : null};
}
export function providerOutcome(status: number): CatalogOutcome {
  return status>=200 && status<300 ? 'ok' : status===401 || status===403 ? 'auth_rejected'
    : status===429 ? 'quota_limited' : 'upstream_unavailable';
}
export class AiConnectionsService {
  constructor(readonly store: ConnectionStore, private readonly cipher: ConnectionCipher | null,
    private readonly transport: ConnectionTransport, private readonly runner: ModelRunner,
    private readonly normalizeUrl: (value:string)=>string, private readonly clock=()=>new Date(),
    private readonly designExecutionEnabled = false) {}
  private now() { return this.clock().toISOString(); }
  private requiredCipher() { return this.cipher ?? fail(503,'CREDENTIAL_STORE_DISABLED'); }
  private async read<T>(actor:string, action:(u:ConnectionUnit)=>Promise<T>):Promise<T> {
    return this.store.read(async u=>{ await u.assertAdmin(actor); return action(u); });
  }
  private async existing(u:ConnectionUnit, context:WriteContext, operation:string, resource:string, input:unknown) {
    const cipher=this.requiredCipher();
    if (!/^[\x21-\x7e]{8,128}$/.test(context.key)) fail(422,'VALIDATION_ERROR');
    const digest=cipher.digest(input);
    const [old]=await u.find('commands',{actorId:context.actor,operation,resource,requestKey:context.key});
    if (old) {
      if(old.state==='completed' && old.expiresAt<=this.now()) { await u.removeCommand(old.id); return {digest}; }
      if(old.requestDigest!==digest) fail(409,'IDEMPOTENCY_CONFLICT');
      if(old.state==='completed') return {digest,replay:old.response};
      fail(409, old.state==='in_doubt' || Date.parse(old.reservedAt)+70_000<this.clock().getTime() ? 'AI_REQUEST_IN_DOUBT':'AI_REQUEST_IN_PROGRESS');
    }
    return {digest};
  }
  private command(context:WriteContext, operation:string, resource:string, digest:string, versionId:string|null, outbound:boolean):CommandRecord {
    const now=this.now();
    return {id:randomUUID(),actorId:context.actor,operation,resource,requestKey:context.key,requestDigest:digest,
      state:'pending',connectionVersionId:versionId,response:null,responseStatus:null,reservedAt:now,
      outboundStartedAt:outbound?now:null,finishedAt:null,expiresAt:new Date(this.clock().getTime()+86_400_000).toISOString()};
  }
  private commandLock(c:WriteContext, op:string, resource:string) { return `command:${c.actor}:${op}:${resource}:${c.key}`; }
  private async write<T>(c:WriteContext, op:string, resource:string, input:unknown, locks:string[], action:(u:ConnectionUnit)=>Promise<T>, status=201):Promise<T> {
    return this.store.transaction([this.commandLock(c,op,resource),...locks],async u=>{
      await u.assertAdmin(c.actor);
      const found=await this.existing(u,c,op,resource,input);
      if('replay' in found) return found.replay as T;
      const result=await action(u), command=this.command(c,op,resource,found.digest,null,false);
      await u.insert('commands',{...command,state:'completed',response:result,responseStatus:status,finishedAt:this.now()});
      return result;
    });
  }
  private audit(u:ConnectionUnit,c:WriteContext,action:AuditRecord['action'],resourceId:string,reason:string,metadata:AuditRecord['metadata']) {
    return u.insert('audit',{id:randomUUID(),actorId:c.actor,action,resourceId,reason,metadata,createdAt:this.now()});
  }
  async listConnections(actor:string,query:PageQuery) {
    const scope='connections', p=cursor(query,scope);
    return this.read(actor,async u=>{
      const rows=await u.find('connections',{}, {orderBy:'createdAt',limit:p.limit+1,after:p.after});
      const result=page(rows,p.limit,scope);
      return {...result,storeEnabled:!!this.cipher,items:await Promise.all(result.items.map(async row=>({id:row.id,name:row.name,createdAt:row.createdAt,
        latestVersion:publicVersion(first(await u.find('versions',{connectionId:row.id},{orderBy:'revision',descending:true,limit:1})))})))};
    });
  }
  async createConnection(c:WriteContext,input:{name:string;baseUrl:string;protocol:Protocol;apiKey:string;reason:string}) {
    return this.write(c,'createConnection','connections',input,[],async u=>{
      const id=randomUUID(),versionId=randomUUID(),now=this.now();
      const version:VersionRecord={id:versionId,connectionId:id,revision:1,baseUrl:this.normalizeUrl(input.baseUrl),protocol:input.protocol,
        ...this.requiredCipher().seal(versionId,input.apiKey),createdBy:c.actor,createdAt:now};
      await u.insert('connections',{id,name:input.name,createdBy:c.actor,createdAt:now});
      await u.insert('versions',version);
      await this.audit(u,c,'connection.created',id,input.reason,{connectionVersionId:versionId});
      return {id,name:input.name,createdAt:now,latestVersion:publicVersion(version)};
    });
  }
  async listVersions(actor:string,connectionId:string,query:PageQuery) {
    const scope=`versions:${connectionId}`,p=cursor(query,scope);
    return this.read(actor,async u=>{
      first(await u.find('connections',{id:connectionId}));
      const result=page(await u.find('versions',{connectionId},{orderBy:'createdAt',limit:p.limit+1,after:p.after}),p.limit,scope);
      return {...result,items:result.items.map(publicVersion)};
    });
  }
  async createVersion(c:WriteContext,connectionId:string,input:{baseUrl:string;protocol:Protocol;apiKey:string;expectedRevision:number;reason:string}) {
    return this.write(c,'createVersion',connectionId,input,[`connection:${connectionId}`],async u=>{
      const previous=first(await u.find('versions',{connectionId},{orderBy:'revision',descending:true,limit:1}));
      if(previous.revision!==input.expectedRevision) fail(409,'REVISION_CONFLICT');
      const id=randomUUID(),version:VersionRecord={id,connectionId,revision:previous.revision+1,baseUrl:this.normalizeUrl(input.baseUrl),protocol:input.protocol,
        ...this.requiredCipher().seal(id,input.apiKey),createdBy:c.actor,createdAt:this.now()};
      await u.insert('versions',version);
      await this.audit(u,c,'connection.version_created',connectionId,input.reason,{connectionVersionId:id,revision:version.revision});
      return publicVersion(version);
    });
  }
  private async outbound<T>(c:WriteContext,op:string,resource:string,input:unknown,versionId:string,
    dispatch:(v:VersionRecord,key:string)=>Promise<T>,persist:(u:ConnectionUnit,result:T)=>Promise<void>):Promise<T> {
    const lock=this.commandLock(c,op,resource);
    const reserved=await this.store.transaction([lock,`outbound:actor:${c.actor}`,`outbound:version:${versionId}`],async u=>{
      await u.assertAdmin(c.actor);
      const existing=await this.existing(u,c,op,resource,input);
      if('replay' in existing) return {replay:existing.replay as T};
      const version=first(await u.find('versions',{id:versionId}));
      const secret=this.requiredCipher().open(version);
      const since=new Date(this.clock().getTime()-60_000).toISOString();
      const [actorCalls,versionCalls]=await Promise.all([
        u.find('commands',{actorId:c.actor},{since:{field:'outboundStartedAt',value:since}}),
        u.find('commands',{connectionVersionId:versionId},{since:{field:'outboundStartedAt',value:since}}),
      ]);
      if(actorCalls.length>=5 || versionCalls.length>=5 || versionCalls.some(x=>x.state==='pending')) fail(429,'RATE_LIMITED');
      const command=this.command(c,op,resource,existing.digest,versionId,true);
      await u.insert('commands',command);
      return {command,version,secret};
    });
    if('replay' in reserved) return reserved.replay as T;
    const result=await dispatch(reserved.version,reserved.secret);
    return this.store.transaction([lock],async u=>{
      await u.assertAdmin(c.actor);
      await persist(u,result);
      await u.updateCommand(reserved.command.id,{state:'completed',response:result,responseStatus:200,finishedAt:this.now()});
      return result;
    });
  }
  async discover(c:WriteContext,versionId:string) {
    return this.outbound(c,'catalog',versionId,{},versionId,async (version,key)=>{
      let result:CatalogOutcome='upstream_unavailable',models:{id:string}[]=[];
      try {
        const response=await this.transport.request(version.baseUrl,key,'/models'); result=providerOutcome(response.status);
        if(result==='ok') {
          const body=response.body as {data?:unknown;has_more?:unknown;next?:unknown;next_page?:unknown;next_page_token?:unknown};
          if(!body || !Array.isArray(body.data) || body.data.length>500 || body.has_more===true || body.next || body.next_page || body.next_page_token) throw new Error('Invalid catalog');
          const ids=new Set<string>();
          for(const model of body.data) {
            if(!model || typeof model!=='object' || typeof model.id!=='string' || !/^[\x21-\x7e]{1,200}$/.test(model.id)) throw new Error('Invalid model');
            ids.add(model.id);
          }
          models=[...ids].map(id=>({id}));
        }
      } catch(error) { result=error instanceof ConnectionError ? error.code==='AI_ENDPOINT_BLOCKED'?'endpoint_blocked':error.code==='AI_TIMEOUT'?'timeout':error.code==='AI_UPSTREAM_INVALID'?'upstream_invalid':'upstream_unavailable':'upstream_invalid'; models=[]; }
      return {id:randomUUID(),connectionVersionId:versionId,result,models,fetchedAt:this.now()};
    },(u,result)=>u.insert('catalogs',result));
  }
  async selectModel(c:WriteContext,input:{name:string;catalogId:string;modelId:string;reason:string}) {
    return this.write(c,'selectModel','selections',input,[],async u=>{
      const catalog=first(await u.find('catalogs',{id:input.catalogId}));
      if(Date.parse(catalog.fetchedAt)+86_400_000<this.clock().getTime()) fail(409,'AI_CATALOG_EXPIRED');
      if(catalog.result!=='ok' || !catalog.models.some(m=>m.id===input.modelId)) fail(422,'AI_MODEL_NOT_LISTED');
      const selection:SelectionRecord={id:randomUUID(),name:input.name,connectionVersionId:catalog.connectionVersionId,catalogId:catalog.id,
        modelId:input.modelId,createdBy:c.actor,createdAt:this.now()};
      await u.insert('selections',selection);
      await this.audit(u,c,'model.selected',selection.id,input.reason,{connectionVersionId:selection.connectionVersionId,modelId:selection.modelId});
      return this.selectionView(u,selection);
    });
  }
  private async selectionView(u:ConnectionUnit,s:SelectionRecord) {
    const version=first(await u.find('versions',{id:s.connectionVersionId}));
    const tests=await u.find('tests',{selectionId:s.id},{orderBy:'testedAt',descending:true});
    return {id:s.id,name:s.name,connectionVersionId:s.connectionVersionId,modelId:s.modelId,protocol:version.protocol,createdAt:s.createdAt,
      smokeTest:tests.find(t=>t.mode==='smoke')??null,
      capabilityTests:{product_profile:tests.find(t=>t.capability==='product_profile')??null,creative_angle:tests.find(t=>t.capability==='creative_angle')??null,control_script:tests.find(t=>t.capability==='control_script')??null}};
  }
  async listSelections(actor:string,query:PageQuery & {connectionVersionId?:string}) {
    const scope=`selections:${query.connectionVersionId??''}`,p=cursor(query,scope);
    return this.read(actor,async u=>{
      const result=page(await u.find('selections',query.connectionVersionId?{connectionVersionId:query.connectionVersionId}:{},{orderBy:'createdAt',limit:p.limit+1,after:p.after}),p.limit,scope);
      return {...result,items:await Promise.all(result.items.map(row=>this.selectionView(u,row)))};
    });
  }
  async testModel(c:WriteContext,selectionId:string,input:{mode:'smoke'|'capability';capability:Capability|null;consentToProviderRequest:true;maxOutputTokens?:number}) {
    const selection=await this.read(c.actor,async u=>first(await u.find('selections',{id:selectionId})));
    const maxOutputTokens=input.maxOutputTokens??1024;
    return this.outbound(c,'modelTest',selectionId,input,selection.connectionVersionId,async(version,key):Promise<TestRecord>=>{
      const result=await this.runner.test(version,key,selection,input.mode,input.capability,maxOutputTokens);
      return {id:randomUUID(),selectionId,mode:input.mode,capability:input.capability,result,adapterVersion:ADAPTER_VERSION,maxOutputTokens,testedAt:this.now()};
    },(u,result)=>u.insert('tests',result));
  }
  private async requireDesign(u: ConnectionUnit) {
    if (u.designAvailable && !await u.designAvailable()) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
  }

  private designView(projectId: string, record?: DesignConfigRecord) {
    return {
      projectId, revision: record?.revision ?? 0, updatedAt: record?.createdAt ?? null,
      executionEnabled: this.designExecutionEnabled,
      bindings: designBindingsOf(record),
    };
  }

  private async lastDesignTest(u: ConnectionUnit, selectionId: string, capability: DesignCapability) {
    return (await u.find('designTests', { selectionId, capability },
      { orderBy: 'testedAt', descending: true, limit: 1 }))[0] ?? null;
  }

  async getDesignChecks(actor: string, selectionId: string) {
    return this.read(actor, async u => {
      await this.requireDesign(u);
      first(await u.find('selections', { id: selectionId }));
      return Object.fromEntries(await Promise.all(designCapabilities.map(async capability =>
        [capability, await this.lastDesignTest(u, selectionId, capability)])));
    });
  }

  async testDesignModel(c: WriteContext, selectionId: string, input: {
    capability: DesignCapability; consentToProviderRequest: true;
  }) {
    if (!designCapabilities.includes(input.capability) || input.consentToProviderRequest !== true) fail(422, 'VALIDATION_ERROR');
    const selection = await this.read(c.actor, async u => {
      await this.requireDesign(u);
      return first(await u.find('selections', { id: selectionId }));
    });
    if (selection.modelId.length > 128) fail(422, 'AI_MODEL_INCOMPATIBLE');
    return this.outbound(c, 'designModelTest', selectionId, input, selection.connectionVersionId,
      async (version, key): Promise<DesignTestRecord> => {
        const result = await this.runner.test(version, key, selection, 'capability', input.capability, 4096);
        return { id: randomUUID(), selectionId, capability: input.capability, result,
          adapterVersion: DESIGN_ADAPTER_VERSION, testedAt: this.now() };
      }, (u, result) => u.insert('designTests', result));
  }

  private async verifyDesignBindings(u: ConnectionUnit, bindings: DesignBindings) {
    for (const capability of designCapabilities) {
      const selectionId = bindings[capability];
      if (!selectionId) continue;
      const model = first(await u.find('selections', { id: selectionId }));
      if (model.modelId.length > 128) fail(422, 'AI_MODEL_INCOMPATIBLE');
      const version = first(await u.find('versions', { id: model.connectionVersionId }));
      this.requiredCipher().open(version);
      const test = await this.lastDesignTest(u, selectionId, capability);
      if (test?.result !== 'ok' || test.adapterVersion !== DESIGN_ADAPTER_VERSION
        || !(Date.parse(test.testedAt) + 86_400_000 > this.clock().getTime())) fail(422, 'AI_CAPABILITY_NOT_VERIFIED');
    }
  }

  private async latestDefaults(u: ConnectionUnit, workflow: DefaultWorkflow) {
    if (!await u.defaultsAvailable()) fail(503, 'AI_DEFAULTS_UNAVAILABLE');
    if (workflow === 'design') await this.requireDesign(u);
    const [row] = await u.find('defaults', { workflow }, { orderBy: 'revision', descending: true, limit: 1 });
    return row;
  }

  private defaultsView(workflow: DefaultWorkflow, row?: DefaultsRecord) {
    return {
      revision: row?.revision ?? 0, updatedAt: row?.createdAt ?? null,
      executionEnabled: !!this.cipher && (workflow === 'video' || this.designExecutionEnabled),
      bindings: workflow === 'video' ? bindingsOf(row) : designBindingsOf(row),
    };
  }

  getDefaults(actor: string, workflow: DefaultWorkflow) {
    return this.read(actor, async u => this.defaultsView(workflow, await this.latestDefaults(u, workflow)));
  }

  putDefaults(c: WriteContext, workflow: DefaultWorkflow, input: {
    expectedRevision: number; bindings: Bindings | DesignBindings; reason: string;
  }) {
    return this.write(c, 'putDefaults', workflow, input, ['defaults:' + workflow], async u => {
      const current = await this.latestDefaults(u, workflow);
      if ((current?.revision ?? 0) !== input.expectedRevision) fail(409, 'REVISION_CONFLICT');
      const { bindings } = input;
      const video = 'product_profile' in bindings;
      if (video !== (workflow === 'video')) fail(422, 'VALIDATION_ERROR');
      if (video) {
        for (const capability of capabilities) {
          const id = bindings[capability];
          if (id) await this.verifySelection(u, id, capability, true);
        }
      } else {
        if (!this.designExecutionEnabled && Object.values(bindings).some(Boolean)) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
        await this.verifyDesignBindings(u, bindings);
      }
      // The immutable row records actor, reason and bindings in the same transaction as the replay key.
      const row: DefaultsRecord = {
        id: randomUUID(), workflow, revision: input.expectedRevision + 1,
        reason: input.reason.trim(), updatedBy: c.actor, createdAt: this.now(),
        productProfileSelectionId: video ? bindings.product_profile : null,
        creativeAngleSelectionId: video ? bindings.creative_angle : null,
        controlScriptSelectionId: video ? bindings.control_script : null,
        understandingId: video ? null : bindings.product_understanding,
        plannerId: video ? null : bindings.campaign_planner,
        contentId: video ? null : bindings.marketing_content,
      };
      await u.insert('defaults', row);
      return this.defaultsView(workflow, row);
    }, 200);
  }

  async getDesignConfig(actor: string, projectId: string) {
    return this.read(actor, async u => {
      await this.requireDesign(u);
      await u.lockProject(projectId);
      return this.designView(projectId, (await u.find('designConfigs', { projectId },
        { orderBy: 'revision', descending: true, limit: 1 }))[0]);
    });
  }

  async putDesignConfig(c: WriteContext, projectId: string, input: {
    expectedRevision: number; bindings: DesignBindings; reason: string;
  }) {
    return this.write(c, 'putDesignConfig', projectId, input, [], async u => {
      await this.requireDesign(u);
      await u.lockProject(projectId);
      if (!this.designExecutionEnabled && Object.values(input.bindings).some(Boolean)) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
      const [previous] = await u.find('designConfigs', { projectId }, { orderBy: 'revision', descending: true, limit: 1 });
      if ((previous?.revision ?? 0) !== input.expectedRevision) fail(409, 'REVISION_CONFLICT');
      await this.verifyDesignBindings(u, input.bindings);
      const row: DesignConfigRecord = {
        id: randomUUID(), projectId, revision: input.expectedRevision + 1, updatedBy: c.actor, createdAt: this.now(),
        understandingId: input.bindings.product_understanding,
        plannerId: input.bindings.campaign_planner, contentId: input.bindings.marketing_content,
      };
      await u.insert('designConfigs', row);
      await this.audit(u, c, 'project.config_applied', projectId, input.reason,
        { module: 'design', revision: row.revision, configId: row.id });
      return this.designView(projectId, row);
    }, 200);
  }

  // The database snapshots a config during admission. Never look up the latest project settings here.
  async designExecution(jobId: string, projectId: string, capability: DesignCapability) {
    return this.store.read(async u => {
      if (u.designAvailable && !await u.designAvailable()) {
        if (this.designExecutionEnabled) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
        return null;
      }
      const [pin] = await u.find('designPins', { jobId });
      if (!pin) return null;
      if (pin.projectId !== projectId) fail(404, 'NOT_FOUND');
      const config = first(await u.find('designConfigs', { projectId, id: pin.configId }));
      const selectionId = this.designView(projectId, config).bindings[capability];
      if (!selectionId) return null;
      if (!this.designExecutionEnabled) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
      const selection = first(await u.find('selections', { id: selectionId }));
      const version = first(await u.find('versions', { id: selection.connectionVersionId }));
      return { selection, version, key: this.requiredCipher().open(version), configId: config.id };
    });
  }

  /**
   * Read-only project-scoped resolution for standalone S2-P02 adaptive planning (decoupled from
   * design_jobs). Reads the project's latest designConfigs binding or falls back to the latest
   * design system defaults, decrypting the managed credential safely.
   */
  async designProjectExecution(projectId: string, capability: DesignCapability) {
    return this.store.read(async u => {
      if (u.designAvailable && !await u.designAvailable()) {
        if (this.designExecutionEnabled) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
        return null;
      }
      const [config] = await u.find('designConfigs', { projectId }, { orderBy: 'revision', descending: true, limit: 1 });
      let selectionId = this.designView(projectId, config).bindings[capability];
      let configId = config?.id ?? 'system-defaults';
      if (!selectionId && await u.defaultsAvailable()) {
        const [defaults] = await u.find('defaults', { workflow: 'design' }, { orderBy: 'revision', descending: true, limit: 1 });
        selectionId = designBindingsOf(defaults)[capability];
        if (defaults) configId = `defaults:${defaults.id}`;
      }
      if (!selectionId) return null;
      if (!this.designExecutionEnabled) fail(503, 'DESIGN_CONFIG_UNAVAILABLE');
      const selection = first(await u.find('selections', { id: selectionId }));
      const version = first(await u.find('versions', { id: selection.connectionVersionId }));
      return { selection, version, key: this.requiredCipher().open(version), configId };
    });
  }

  async listProjects(actor:string,query:PageQuery & {q?:string;ownerId?:string}) {
    const scope=`projects:${query.q??''}:${query.ownerId??''}`,p=cursor(query,scope);
    return this.read(actor,async u=>{
      const result=page(await u.projects({...query,limit:p.limit+1,after:p.after}),p.limit,scope);
      return {...result,items:result.items.map(({id,name,ownerId})=>({id,name,ownerId}))};
    });
  }
  async getConfig(actor:string,projectId:string) {
    return this.store.transaction([],async u=>{await u.assertAdmin(actor);await u.lockProject(projectId);
      return configView(projectId,(await u.find('configs',{projectId},{orderBy:'revision',descending:true,limit:1}))[0]);});
  }
  async verifySelection(u:ConnectionUnit,selectionId:string,capability:Capability,fresh:boolean) {
    const selection=first(await u.find('selections',{id:selectionId}));
    // Existing ai_runs model/version columns are128; reject rather than truncate or silently migrate them.
    if(selection.modelId.length>128) fail(422,'AI_MODEL_INCOMPATIBLE');
    const version=first(await u.find('versions',{id:selection.connectionVersionId}));
    try { this.requiredCipher().open(version); } catch { fail(422,'AI_CREDENTIAL_UNAVAILABLE'); }
    const [test]=await u.find('tests',{selectionId,capability,mode:'capability'},{orderBy:'testedAt',descending:true,limit:1});
    if(!test || test.result!=='ok' || test.adapterVersion!==ADAPTER_VERSION || fresh && Date.parse(test.testedAt)+86_400_000<this.clock().getTime()) fail(422,'AI_CAPABILITY_NOT_VERIFIED');
    return {selection,version};
  }
  async putConfig(c:WriteContext,projectId:string,input:{expectedRevision:number;bindings:Bindings;reason:string}) {
    return this.write(c,'putConfig',projectId,input,[],async u=>{
      await u.lockProject(projectId);
      const [previous]=await u.find('configs',{projectId},{orderBy:'revision',descending:true,limit:1});
      if((previous?.revision??0)!==input.expectedRevision) fail(409,'REVISION_CONFLICT');
      for(const capability of capabilities) if(input.bindings[capability]) await this.verifySelection(u,input.bindings[capability]!,capability,true);
      const row:ConfigRecord={id:randomUUID(),projectId,revision:input.expectedRevision+1,productProfileSelectionId:input.bindings.product_profile,
        creativeAngleSelectionId:input.bindings.creative_angle,controlScriptSelectionId:input.bindings.control_script,updatedBy:c.actor,createdAt:this.now()};
      await u.insert('configs',row);await this.audit(u,c,'project.config_applied',projectId,input.reason,{revision:row.revision});
      return configView(projectId,row);
    },200);
  }
  async pin(u:ConnectionUnit,jobId:string,projectId:string,capability:Capability) {
    await u.lockProject(projectId);
    const [config]=await u.find('configs',{projectId},{orderBy:'revision',descending:true,limit:1});
    const selectionId=config?.[bindingColumns[capability]];
    if(!config || !selectionId) return;
    const {selection,version}=await this.verifySelection(u,selectionId,capability,false);
    await u.insert('executions',{jobId,projectId,configId:config.id,capability,selectionId,connectionVersionId:version.id,
      modelId:selection.modelId,protocol:version.protocol,baseUrl:version.baseUrl,adapterVersion:ADAPTER_VERSION,createdAt:this.now()});
  }
  async execution(jobId:string) {
    return this.store.read(async u=>{
      const [execution]=await u.find('executions',{jobId});if(!execution)return null;
      const version=first(await u.find('versions',{id:execution.connectionVersionId}));
      if(execution.adapterVersion!==ADAPTER_VERSION || execution.baseUrl!==version.baseUrl || execution.protocol!==version.protocol) fail(503,'AI_CREDENTIAL_UNAVAILABLE');
      return {execution,version,key:this.requiredCipher().open(version)};
    });
  }
}
