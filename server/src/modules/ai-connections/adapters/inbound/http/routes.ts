import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import publicApi from '../../../../../../../contracts/openapi/public.json';
import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { components } from '../../../../../../../contracts/generated/public';
import { validateContract, type ContractName } from '../../../../../../../contracts/runtime';
import { send } from '../../../../../app/server/http';
import { AppError } from '../../../../../shared/errors';
import type { AiConnectionsService, PageQuery } from '../../../application/service';
import { ConnectionError } from '../../../domain/model';
type Dto = components['schemas'];
const invalid=():never=>{throw new AppError(422,'VALIDATION_ERROR','Invalid AI connection request.');};
function body<K extends ContractName & keyof Dto>(request:FastifyRequest,name:K):Dto[K] {
  try {validateContract(name,request.body);}catch{invalid();}
  const hasNull=(value:unknown):boolean=>typeof value==='string'?value.includes('\u0000'):
    value!==null&&typeof value==='object'?Object.values(value).some(hasNull):false;
  if(hasNull(request.body))invalid();
  const input=request.body as {reason?:string};
  if(typeof input.reason==='string' && input.reason.trim().length<10)invalid();
  return request.body as Dto[K];
}
function parameter(request:FastifyRequest,name:string):string {
  const value=(request.params as Record<string,unknown>)[name];
  if(typeof value!=='string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value))invalid();
  return value as string;
}
function query(request:FastifyRequest,extra:string[]=[]):PageQuery & {q?:string;ownerId?:string;connectionVersionId?:string} {
  const source=request.query as Record<string,unknown>;
  if(Object.keys(source).some(k=>!['limit','cursor',...extra].includes(k)))invalid();
  for(const value of Object.values(source))if(typeof value!=='string'||value.includes('\u0000'))invalid();
  const result={...source} as Record<string,string>;
  if(result.limit && !/^\d+$/.test(result.limit))invalid();
  if(result.q && (result.q.length>200 || !result.q.trim()))invalid();
  for(const name of ['ownerId','connectionVersionId'])if(result[name] && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(result[name]))invalid();
  return {...result,limit:result.limit?Number(result.limit):undefined};
}
function context(request:FastifyRequest) {
  if(Object.keys(request.query as object).length)invalid();
  const key=request.headers['idempotency-key'];
  if(typeof key!=='string' || !/^[\x21-\x7e]{8,128}$/.test(key))invalid();
  return {actor:request.ownerUserId,key:key as string};
}
const validator = addFormats(new Ajv2020({ strict: false, coerceTypes: false }));
const schemas = publicApi.components.schemas;
const inlineContract = {
  VideoAiDefaults: validator.compile(schemas.VideoAiDefaults),
  VideoAiDefaultsInput: validator.compile(schemas.VideoAiDefaultsInput),
  DesignAiDefaults: validator.compile(schemas.DesignAiDefaults),
  DesignAiDefaultsInput: validator.compile(schemas.DesignAiDefaultsInput),
  DesignAiConfig: validator.compile(schemas.DesignAiConfig),
  DesignAiConfigInput: validator.compile(schemas.DesignAiConfigInput),
  DesignAiChecks: validator.compile(schemas.DesignAiChecks),
  DesignAiTestInput: validator.compile(schemas.DesignAiTestInput),
  DesignAiTestResult: validator.compile(schemas.DesignAiTestResult),
};
function inlineBody<K extends 'VideoAiDefaultsInput' | 'DesignAiDefaultsInput' | 'DesignAiConfigInput' | 'DesignAiTestInput'>(request: FastifyRequest, schema: K): Dto[K] {
  if (!inlineContract[schema](request.body)) invalid();
  const value = request.body as Dto[K];
  if ('reason' in value && (value.reason.trim().length < 10 || value.reason.includes('\u0000'))) invalid();
  return value;
}
function readParam(request: FastifyRequest, name: string) {
  if (Object.keys(request.query as object).length) invalid();
  return parameter(request, name);
}
export function registerAiConnectionsRoutes(server:FastifyInstance, service:AiConnectionsService,
  isAdmin:(user:FastifyRequest['authUser'])=>boolean) {
  server.register(async app=>{
    app.addHook('onRequest',async(request,reply)=>{
      reply.header('Cache-Control','no-store');
      if(!isAdmin(request.authUser))throw new AppError(403,'FORBIDDEN','Access denied.');
    });
    const options={childLoggerFactory(logger:Parameters<NonNullable<import('fastify').RouteShorthandOptions['childLoggerFactory']>>[0],bindings:object){
      return logger.child(bindings,{serializers:{req:(r:{method:string})=>({method:r.method,url:'/api/v1/admin/ai-connections'}),err:()=>({message:'AI connection request failed.'})}});
    }};
    const handle=(schema:ContractName | keyof typeof inlineContract,status:number,action:(r:FastifyRequest)=>Promise<unknown>)=>async(request:FastifyRequest,reply:FastifyReply)=>{
      try {
        const response = await action(request);
        if (schema in inlineContract) {
          if (!inlineContract[schema as keyof typeof inlineContract](response)) throw new Error('Invalid AI response');
          return reply.code(status).send(response);
        }
        return send(reply, status, schema as ContractName, response);
      }
      catch(error){if(error instanceof ConnectionError)throw new AppError(error.status,error.code,'AI connection operation failed.');
        if(error instanceof AppError)throw error;
        throw new AppError(500,'INTERNAL_ERROR','AI connection operation failed.');}
    };
    app.get('/api/v1/admin/ai-connections',options,handle('AiConnectionList',200,r=>service.listConnections(r.ownerUserId,query(r))));
    app.post('/api/v1/admin/ai-connections',options,handle('AiConnection',201,r=>service.createConnection(context(r),body(r,'AiConnectionCreateInput'))));
    app.get('/api/v1/admin/ai-connections/:connectionId/versions',options,handle('AiConnectionVersionList',200,r=>service.listVersions(r.ownerUserId,parameter(r,'connectionId'),query(r))));
    app.post('/api/v1/admin/ai-connections/:connectionId/versions',options,handle('AiConnectionVersion',201,r=>service.createVersion(context(r),parameter(r,'connectionId'),body(r,'AiConnectionVersionInput'))));
    app.post('/api/v1/admin/ai-connection-versions/:versionId/catalog',options,handle('AiModelCatalog',200,r=>{body(r,'AiModelCatalogInput');return service.discover(context(r),parameter(r,'versionId'));}));
    app.get('/api/v1/admin/ai-model-selections',options,handle('AiModelSelectionList',200,r=>service.listSelections(r.ownerUserId,query(r,['connectionVersionId']))));
    app.post('/api/v1/admin/ai-model-selections',options,handle('AiModelSelection',201,r=>service.selectModel(context(r),body(r,'AiModelSelectionInput'))));
    app.post('/api/v1/admin/ai-model-selections/:selectionId/tests',options,handle('AiModelTestResult',200,r=>service.testModel(context(r),parameter(r,'selectionId'),body(r,'AiModelTestInput'))));
    const readDefaults = (workflow: 'video' | 'design') => (r: FastifyRequest) => {
      if (Object.keys(r.query as object).length) invalid();
      return service.getDefaults(r.ownerUserId, workflow);
    };
    app.get('/api/v1/admin/ai-defaults/video', options, handle('VideoAiDefaults', 200, readDefaults('video')));
    app.put('/api/v1/admin/ai-defaults/video', options, handle('VideoAiDefaults', 200,
      r => service.putDefaults(context(r), 'video', inlineBody(r, 'VideoAiDefaultsInput'))));
    app.get('/api/v1/admin/ai-defaults/design', options, handle('DesignAiDefaults', 200, readDefaults('design')));
    app.put('/api/v1/admin/ai-defaults/design', options, handle('DesignAiDefaults', 200,
      r => service.putDefaults(context(r), 'design', inlineBody(r, 'DesignAiDefaultsInput'))));
    app.get('/api/v1/admin/ai-projects/:projectId/design-config', options, handle('DesignAiConfig', 200,
      r => service.getDesignConfig(r.ownerUserId, readParam(r, 'projectId'))));
    app.put('/api/v1/admin/ai-projects/:projectId/design-config', options, handle('DesignAiConfig', 200,
      r => service.putDesignConfig(context(r), parameter(r, 'projectId'), inlineBody(r, 'DesignAiConfigInput'))));
    app.get('/api/v1/admin/ai-model-selections/:selectionId/design-tests', options, handle('DesignAiChecks', 200,
      r => service.getDesignChecks(r.ownerUserId, readParam(r, 'selectionId'))));
    app.post('/api/v1/admin/ai-model-selections/:selectionId/design-tests', options, handle('DesignAiTestResult', 200,
      r => service.testDesignModel(context(r), parameter(r, 'selectionId'), inlineBody(r, 'DesignAiTestInput'))));
    app.get('/api/v1/admin/ai-projects',options,handle('AiConfigurationProjectList',200,r=>service.listProjects(r.ownerUserId,query(r,['q','ownerId']))));
    app.get('/api/v1/admin/ai-projects/:projectId/config',options,handle('AiProjectConfig',200,r=>{if(Object.keys(r.query as object).length)invalid();return service.getConfig(r.ownerUserId,parameter(r,'projectId'));}));
    app.put('/api/v1/admin/ai-projects/:projectId/config',options,handle('AiProjectConfig',200,r=>service.putConfig(context(r),parameter(r,'projectId'),body(r,'AiProjectConfigInput'))));
  });
}
