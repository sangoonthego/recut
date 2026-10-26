import type { components as PublicComponents } from '../../../../contracts/generated/public';
import type { components as AiComponents } from '../../../../contracts/generated/internal-ai';
import type { JobStatus } from '../foundation/repository';

export class ProductProfileConfirmationError extends Error {
  constructor(readonly code: 'SCRIPT_GENERATION_ACTIVE') {
    super('Control Script generation is active.');
    this.name = 'ProductProfileConfirmationError';
  }
}

type PublicDto = PublicComponents['schemas'];
type AiDto = AiComponents['schemas'];

export type ProductInformationRecord = PublicDto['Product'];

export interface ProductProfileRecord {
  id: string;
  projectId: string;
  productId: string;
  version: number;
  status: 'draft' | 'approved' | 'superseded';
  facts: AiDto['ProductIntelligenceResult']['facts'];
  provenance: AiDto['ProductIntelligenceResult']['provenance'];
  confirmedAt?: string;
}

export interface ProductProfileJobRecord {
  id: string;
  projectId: string;
  productId: string;
  status: JobStatus;
  stage?: 'ANALYZING' | 'VALIDATING';
  attempt: number;
  maxAttempts: number;
  result?: { kind: 'PRODUCT_PROFILE'; id: string; version: number };
  errorCode?: string;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface StartProfileJobInput {
  projectId: string;
  productId: string;
  idempotencyKey: string;
  reason?: string;
}

export interface CompleteProductProfileInput {
  jobId: string;
  aiRunId: string;
  output: AiDto['ProductIntelligenceResult'];
  latencyMs: number;
}

export type ProductProfileJobStateCode = 'JOB_NOT_RETRYABLE' | 'JOB_NOT_CANCELLABLE' | 'JOB_NOT_RUNNING';

export class ProductProfileJobStateError extends Error {
  constructor(public readonly code: ProductProfileJobStateCode) {
    super('Product Profile job state does not allow this operation.');
    this.name = 'ProductProfileJobStateError';
  }
}

export interface ProductProfileRepository {
  putProduct(projectId: string, ownerUserId: string, input: PublicDto['ProductInput']): Promise<ProductInformationRecord | undefined>;
  updateProduct(productId: string, ownerUserId: string, input: PublicDto['UpdateProductRequest']): Promise<ProductInformationRecord | undefined>;
  getOwnedProductByProject(projectId: string, ownerUserId: string): Promise<ProductInformationRecord | undefined>;
  getOwnedProduct(productId: string, ownerUserId: string): Promise<ProductInformationRecord | undefined>;
  getProductForJob(productId: string, projectId: string): Promise<ProductInformationRecord | undefined>;
  getOwnedProfile(profileId: string, ownerUserId: string): Promise<ProductProfileRecord | undefined>;
  getLatestProfileByProject(projectId: string, ownerUserId: string): Promise<ProductProfileRecord | undefined>;
  confirmProfile(profileId: string, ownerUserId: string): Promise<ProductProfileRecord | undefined>;
  createProductProfileJob(input: StartProfileJobInput): Promise<{ value: ProductProfileJobRecord; replayed: boolean }>;
  getOwnedProductProfileJob(jobId: string, ownerUserId: string): Promise<ProductProfileJobRecord | undefined>;
  getLatestProductProfileJob(projectId: string, ownerUserId: string): Promise<ProductProfileJobRecord | undefined>;
  claimNextProductProfileJob(): Promise<ProductProfileJobRecord | undefined>;
  requeueProductProfileJob(jobId: string, ownerUserId: string): Promise<ProductProfileJobRecord | undefined>;
  cancelProductProfileJob(jobId: string, ownerUserId: string): Promise<ProductProfileJobRecord | undefined>;
  recoverInterruptedProductProfileJobs(): Promise<number>;
  createProductIntelligenceRun(job: ProductProfileJobRecord, input: AiDto['ProductIntelligenceInput'], descriptor: {
    provider: string; model: string; modelVersion: string; promptVersion: string; configurationVersion: string;
  }): Promise<{ id: string }>;
  completeProductProfile(input: CompleteProductProfileInput): Promise<ProductProfileRecord>;
  failProductProfileJob(job: ProductProfileJobRecord, aiRunId: string | undefined, code: string, message: string,
    retryable: boolean, latencyMs: number): Promise<ProductProfileJobRecord>;
}
