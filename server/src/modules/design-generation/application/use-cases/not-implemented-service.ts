import { DesignDomainError } from '../../domain/model';
import type { DesignGenerationService } from '../ports/service';

function notImplemented(operation: string): never {
  throw new DesignDomainError(
    'DESIGN_NOT_IMPLEMENTED',
    `Design Generation operation "${operation}" is not implemented in Phase 1.`,
    false,
  );
}

/**
 * Minimal Phase 1 stub returning explicit HTTP 501 DESIGN_NOT_IMPLEMENTED
 * so HTTP boundary, Ajv schemas, auth, and behavioral RED DB baselines run cleanly.
 */
export class NotImplementedDesignGenerationService implements DesignGenerationService {
  async ensureDesignCampaign(): ReturnType<DesignGenerationService['ensureDesignCampaign']> {
    return notImplemented('ensureDesignCampaign');
  }

  async readDesignCampaign(): ReturnType<DesignGenerationService['readDesignCampaign']> {
    return notImplemented('readDesignCampaign');
  }

  async readDesignAdaptiveConfiguration(): ReturnType<DesignGenerationService['readDesignAdaptiveConfiguration']> {
    return notImplemented('readDesignAdaptiveConfiguration');
  }

  async saveDesignAdaptiveConfiguration(): ReturnType<DesignGenerationService['saveDesignAdaptiveConfiguration']> {
    return notImplemented('saveDesignAdaptiveConfiguration');
  }

  async readDesignAdaptivePlan(): ReturnType<DesignGenerationService['readDesignAdaptivePlan']> {
    return notImplemented('readDesignAdaptivePlan');
  }

  async createDesignAdaptivePlan(): ReturnType<DesignGenerationService['createDesignAdaptivePlan']> {
    return notImplemented('createDesignAdaptivePlan');
  }

  async confirmDesignAdaptivePlan(): ReturnType<DesignGenerationService['confirmDesignAdaptivePlan']> {
    return notImplemented('confirmDesignAdaptivePlan');
  }

  async generateDesignAdaptiveCampaign(): ReturnType<DesignGenerationService['generateDesignAdaptiveCampaign']> {
    return notImplemented('generateDesignAdaptiveCampaign');
  }

  async readDesignAdaptiveGenerationExecution(): ReturnType<DesignGenerationService['readDesignAdaptiveGenerationExecution']> {
    return notImplemented('readDesignAdaptiveGenerationExecution');
  }

  async previewDesignAdaptiveAssetRefinement(): ReturnType<DesignGenerationService['previewDesignAdaptiveAssetRefinement']> {
    return notImplemented('previewDesignAdaptiveAssetRefinement');
  }

  async refineDesignAdaptiveAsset(): ReturnType<DesignGenerationService['refineDesignAdaptiveAsset']> {
    return notImplemented('refineDesignAdaptiveAsset');
  }

  async selectDesignAdaptiveAssetVersion(): ReturnType<DesignGenerationService['selectDesignAdaptiveAssetVersion']> {
    return notImplemented('selectDesignAdaptiveAssetVersion');
  }

  async readDesignProductIntelligence(): ReturnType<DesignGenerationService['readDesignProductIntelligence']> {
    return notImplemented('readDesignProductIntelligence');
  }

  async readDesignConfirmedProductIntelligence(): ReturnType<DesignGenerationService['readDesignConfirmedProductIntelligence']> {
    return notImplemented('readDesignConfirmedProductIntelligence');
  }

  async updateDesignDraft(): ReturnType<DesignGenerationService['updateDesignDraft']> {
    return notImplemented('updateDesignDraft');
  }

  async analyzeDesignProduct(): ReturnType<DesignGenerationService['analyzeDesignProduct']> {
    return notImplemented('analyzeDesignProduct');
  }

  async confirmDesignProduct(): ReturnType<DesignGenerationService['confirmDesignProduct']> {
    return notImplemented('confirmDesignProduct');
  }

  async reviseDesignProductProfile(): ReturnType<DesignGenerationService['reviseDesignProductProfile']> {
    return notImplemented('reviseDesignProductProfile');
  }

  async generateDesignCampaign(): ReturnType<DesignGenerationService['generateDesignCampaign']> {
    return notImplemented('generateDesignCampaign');
  }

  async readDesignJob(): ReturnType<DesignGenerationService['readDesignJob']> {
    return notImplemented('readDesignJob');
  }

  async retryDesignJob(): ReturnType<DesignGenerationService['retryDesignJob']> {
    return notImplemented('retryDesignJob');
  }

  async cancelDesignJob(): ReturnType<DesignGenerationService['cancelDesignJob']> {
    return notImplemented('cancelDesignJob');
  }

  async regenerateDesignAsset(): ReturnType<DesignGenerationService['regenerateDesignAsset']> {
    return notImplemented('regenerateDesignAsset');
  }

  async reviewDesignAsset(): ReturnType<DesignGenerationService['reviewDesignAsset']> {
    return notImplemented('reviewDesignAsset');
  }

  async updateDesignContent(): ReturnType<DesignGenerationService['updateDesignContent']> {
    return notImplemented('updateDesignContent');
  }

  async regenerateDesignContent(): ReturnType<DesignGenerationService['regenerateDesignContent']> {
    return notImplemented('regenerateDesignContent');
  }

  async listDesignContentVersions(): ReturnType<DesignGenerationService['listDesignContentVersions']> {
    return notImplemented('listDesignContentVersions');
  }

  async generateDesignAdaptiveContent(): ReturnType<DesignGenerationService['generateDesignAdaptiveContent']> {
    return notImplemented('generateDesignAdaptiveContent');
  }

  async selectDesignContentVersion(): ReturnType<DesignGenerationService['selectDesignContentVersion']> {
    return notImplemented('selectDesignContentVersion');
  }

  async readDesignArtifact(): ReturnType<DesignGenerationService['readDesignArtifact']> {
    return notImplemented('readDesignArtifact');
  }

  async prepareDesignExport(): ReturnType<DesignGenerationService['prepareDesignExport']> {
    return notImplemented('prepareDesignExport');
  }
}
