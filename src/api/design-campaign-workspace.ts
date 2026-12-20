import type { components } from '../../contracts/generated/public';
import { publicClient } from './client';

export type WorkspaceCampaign = components['schemas']['DesignWorkspaceItem'];
export type WorkspaceQuery = components['schemas']['DesignWorkspaceQuery'];
export type WorkspaceCreate = components['schemas']['DesignWorkspaceCreate'];
export type WorkspaceUpdate = components['schemas']['DesignWorkspaceUpdate'];

export function listWorkspaceCampaigns(query: WorkspaceQuery, signal?: AbortSignal) {
  return publicClient('get', '/api/v1/design-campaigns', { query, signal });
}

export function createWorkspaceCampaign(body: WorkspaceCreate, idempotencyKey: string) {
  return publicClient('post', '/api/v1/design-campaigns', { body, idempotencyKey });
}

export function updateWorkspaceCampaign(campaignId: string, body: WorkspaceUpdate) {
  return publicClient('patch', '/api/v1/design-campaigns/{campaignId}/workspace', { params: { campaignId }, body });
}

export function removeWorkspaceCampaign(campaignId: string, expectedRevision: number) {
  return publicClient('delete', '/api/v1/design-campaigns/{campaignId}/workspace', {
    params: { campaignId }, body: { expectedRevision },
  });
}
