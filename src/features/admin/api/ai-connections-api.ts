import { publicClient } from '@/api/client';
import type { components } from '../../../../contracts/generated/public';
type Dto=components['schemas'];
export type ConnectionDto=Dto['AiConnection'];
export type CatalogDto=Dto['AiModelCatalog'];
export type ConfigDto=Dto['AiProjectConfig'];
export const aiConnectionsApi={
  connections:(cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-connections',{query:{limit:'100',cursor},signal}),
  versions:(connectionId:string,cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-connections/{connectionId}/versions',{params:{connectionId},query:{limit:'100',cursor},signal}),
  create:(body:Dto['AiConnectionCreateInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-connections',{body,idempotencyKey,signal}),
  version:(connectionId:string,body:Dto['AiConnectionVersionInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-connections/{connectionId}/versions',{params:{connectionId},body,idempotencyKey,signal}),
  discover:(versionId:string,idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-connection-versions/{versionId}/catalog',{params:{versionId},body:{},idempotencyKey,signal,timeoutMs:15000}),
  selections:(cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-model-selections',{query:{limit:'100',cursor},signal}),
  select:(body:Dto['AiModelSelectionInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-model-selections',{body,idempotencyKey,signal}),
  test:(selectionId:string,body:Dto['AiModelTestInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('post','/api/v1/admin/ai-model-selections/{selectionId}/tests',{params:{selectionId},body,idempotencyKey,signal,timeoutMs:65000}),
  projects:(q?:string,cursor?:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-projects',{query:{q:q||undefined,cursor,limit:'100'},signal}),
  config:(projectId:string,signal?:AbortSignal)=>publicClient('get','/api/v1/admin/ai-projects/{projectId}/config',{params:{projectId},signal}),
  apply:(projectId:string,body:Dto['AiProjectConfigInput'],idempotencyKey:string,signal?:AbortSignal)=>publicClient('put','/api/v1/admin/ai-projects/{projectId}/config',{params:{projectId},body,idempotencyKey,signal}),
};
