import { publicClient } from '@/api/client';
import type { components } from '../../../../contracts/generated/public';
type Dto=components['schemas'];
export type ConnectionDto=Dto['AiConnection'];
export type CatalogDto=Dto['AiModelCatalog'];
export type ConfigDto = Dto['AiProjectConfig'] | Dto['VideoAiDefaults'];
export type DesignConfig = Dto['DesignAiConfig'] | Dto['DesignAiDefaults'];
export type DesignStep = keyof DesignConfig['bindings'];
export type DesignChecks = Dto['DesignAiChecks'];
export const aiConnectionsApi={
  designConfig: (projectId: string | undefined, signal?: AbortSignal): Promise<DesignConfig> =>
    projectId === undefined ? publicClient('get', '/api/v1/admin/ai-defaults/design', { signal }) :
    publicClient('get', '/api/v1/admin/ai-projects/{projectId}/design-config', { params: { projectId }, signal }),
  applyDesign: (projectId: string | undefined, body: Dto['DesignAiConfigInput'], idempotencyKey: string, signal?: AbortSignal) =>
    projectId === undefined ? publicClient('put', '/api/v1/admin/ai-defaults/design', { body, idempotencyKey, signal }) :
    publicClient('put', '/api/v1/admin/ai-projects/{projectId}/design-config', { params: { projectId }, body, idempotencyKey, signal }),
  designChecks: (selectionId: string, signal?: AbortSignal) =>
    publicClient('get', '/api/v1/admin/ai-model-selections/{selectionId}/design-tests', { params: { selectionId }, signal }),
  testDesign: (selectionId: string, capability: DesignStep, idempotencyKey: string, signal?: AbortSignal) =>
    publicClient('post', '/api/v1/admin/ai-model-selections/{selectionId}/design-tests', {
      params: { selectionId }, body: { capability, consentToProviderRequest: true }, idempotencyKey, signal, timeoutMs: 65_000,
    }),
  connections:(cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-connections',{query:{limit:'100',cursor},signal}),
  versions:(connectionId:string,cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-connections/{connectionId}/versions',{params:{connectionId},query:{limit:'100',cursor},signal}),
  create:(body:Dto['AiConnectionCreateInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-connections',{body,idempotencyKey,signal}),
  version:(connectionId:string,body:Dto['AiConnectionVersionInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-connections/{connectionId}/versions',{params:{connectionId},body,idempotencyKey,signal}),
  discover:(versionId:string,idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-connection-versions/{versionId}/catalog',{params:{versionId},body:{},idempotencyKey,signal,timeoutMs:15000}),
  selections:(cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-model-selections',{query:{limit:'100',cursor},signal}),
  select:(body:Dto['AiModelSelectionInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-model-selections',{body,idempotencyKey,signal}),
  test:(selectionId:string,body:Dto['AiModelTestInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-model-selections/{selectionId}/tests',{params:{selectionId},body,idempotencyKey,signal,timeoutMs:65000}),
  config: (projectId: string | undefined, signal?: AbortSignal): Promise<ConfigDto> =>
    projectId === undefined ? publicClient('get', '/api/v1/admin/ai-defaults/video', { signal }) :
    publicClient('get', '/api/v1/admin/ai-projects/{projectId}/config', { params: { projectId }, signal }),
  apply: (projectId: string | undefined, body: Dto['AiProjectConfigInput'], idempotencyKey: string, signal?: AbortSignal) =>
    projectId === undefined ? publicClient('put', '/api/v1/admin/ai-defaults/video', { body, idempotencyKey, signal }) :
    publicClient('put', '/api/v1/admin/ai-projects/{projectId}/config', { params: { projectId }, body, idempotencyKey, signal }),
};
