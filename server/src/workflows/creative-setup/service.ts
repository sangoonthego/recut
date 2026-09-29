import type { components as PublicComponents } from '../../../../contracts/generated/public';
import { validateContract } from '../../../../contracts/runtime';
import {
  CreativeSetupPrerequisiteError,
  CreativeSetupStateError,
  type CreativeSetupRepository,
} from '../../modules/creative-setup/repository';
import type { FoundationRepository } from '../../modules/foundation/repository';
import { AppError } from '../../shared/errors';

type PublicDto = PublicComponents['schemas'];

export class CreativeSetupApplicationService {
  constructor(
    private readonly foundation: FoundationRepository,
    private readonly repository: CreativeSetupRepository,
  ) {}

  async getState(ownerUserId: string, projectId: string): Promise<PublicDto['CreativeSetupState']> {
    const project = await this.foundation.findOwnedProject(projectId, ownerUserId);
    if (!project) throw new AppError(404, 'NOT_FOUND', 'Project not found.');

    const isProfileApproved = await this.repository.isProjectProfileApproved(projectId, ownerUserId);
    if (!isProfileApproved) {
      throw new AppError(409, 'PROFILE_NOT_CONFIRMED', 'Product Profile must be confirmed before Creative Setup.');
    }

    const [latest, all] = await Promise.all([
      this.repository.getLatestSetupByProject(projectId, ownerUserId),
      this.repository.getAllSetupsByProject(projectId, ownerUserId),
    ]);

    const creativeAngleReady = latest?.status === 'approved';

    return {
      projectId,
      ...(latest ? { setup: latest } : {}),
      creativeAngleReady,
      ...(all.length > 0 ? { versions: all } : {}),
    };
  }

  async saveSetup(ownerUserId: string, projectId: string, input: PublicDto['CreativeSetupInput']): Promise<PublicDto['CreativeSetup']> {
    validateContract('CreativeSetupInput', input);
    try {
      const saved = await this.repository.saveSetupDraft(projectId, ownerUserId, input);
      validateContract('CreativeSetup', saved);
      return saved;
    } catch (error) {
      if (error instanceof CreativeSetupPrerequisiteError) {
        if (error.code === 'PROJECT_NOT_FOUND') {
          throw new AppError(404, 'NOT_FOUND', 'Project not found.', { cause: error });
        }
        throw new AppError(409, error.code, error.message, { cause: error });
      }
      throw error;
    }
  }

  async getSetup(ownerUserId: string, setupId: string): Promise<PublicDto['CreativeSetup']> {
    const setup = await this.repository.getOwnedSetup(setupId, ownerUserId);
    if (!setup) throw new AppError(404, 'NOT_FOUND', 'Creative Setup not found.');
    validateContract('CreativeSetup', setup);
    return setup;
  }

  async confirmSetup(ownerUserId: string, setupId: string): Promise<PublicDto['CreativeSetup']> {
    try {
      const confirmed = await this.repository.confirmSetup(setupId, ownerUserId);
      if (!confirmed) throw new AppError(404, 'NOT_FOUND', 'Creative Setup not found.');
      validateContract('CreativeSetup', confirmed);
      return confirmed;
    } catch (error) {
      if (error instanceof CreativeSetupPrerequisiteError) {
        throw new AppError(409, error.code, error.message, { cause: error });
      }
      if (error instanceof CreativeSetupStateError) {
        throw new AppError(409, error.code, error.message, { cause: error });
      }
      throw error;
    }
  }
}
