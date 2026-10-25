import type { components as PublicComponents } from '../../../../contracts/generated/public';

type PublicDto = PublicComponents['schemas'];

export type CreativeSetupRecord = PublicDto['CreativeSetup'];
export type CreativeSetupInputRecord = PublicDto['CreativeSetupInput'];

export class CreativeSetupPrerequisiteError extends Error {
  constructor(public readonly code: 'PROFILE_NOT_CONFIRMED' | 'PROJECT_NOT_FOUND', message: string) {
    super(message);
    this.name = 'CreativeSetupPrerequisiteError';
  }
}

export class CreativeSetupStateError extends Error {
  constructor(public readonly code: 'SETUP_NOT_CONFIRMABLE' | 'SCRIPT_GENERATION_ACTIVE', message: string) {
    super(message);
    this.name = 'CreativeSetupStateError';
  }
}

export interface CreativeSetupRepository {
  getOwnedSetup(setupId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined>;
  getLatestSetupByProject(projectId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined>;
  getAllSetupsByProject(projectId: string, ownerUserId: string): Promise<CreativeSetupRecord[]>;
  saveSetupDraft(projectId: string, ownerUserId: string, input: CreativeSetupInputRecord): Promise<CreativeSetupRecord>;
  confirmSetup(setupId: string, ownerUserId: string): Promise<CreativeSetupRecord | undefined>;
  isProjectProfileApproved(projectId: string, ownerUserId: string): Promise<boolean>;
}
