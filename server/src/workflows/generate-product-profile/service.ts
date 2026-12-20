import { isDeepStrictEqual } from 'node:util';
import type { components as PublicComponents } from '../../../../contracts/generated/public';
import type { components as AiComponents } from '../../../../contracts/generated/internal-ai';
import { ContractViolation, validateContract } from '../../../../contracts/runtime';
import type { FoundationRepository } from '../../modules/foundation/repository';
import { PersistenceConflictError } from '../../modules/foundation/repository';
import type { ProductProfileRepository } from '../../modules/product-profile/repository';
import { ProductProfileConfirmationError, ProductProfileJobStateError } from '../../modules/product-profile/repository';
import { AppError } from '../../shared/errors';
import { dispatchProvider, type ProviderRoute } from '../../shared/kernel/provider-route';
import {
  fixedProviderSource,
  isProviderSource,
  isProviderUnavailableCredentialError,
  type ProviderSource,
} from '../../shared/kernel/provider-source';
import {
  executeValidatedProductIntelligence,
  ProductIntelligenceConfigurationError,
  ProductIntelligenceOutputError,
  type ProductIntelligenceProvider,
} from '../../integrations/ai/product-intelligence';
import { jobDto, productDto, profileDto } from './mappers';

type PublicDto = PublicComponents['schemas'];
type AiDto = AiComponents['schemas'];

function assertIdempotencyKey(key: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(key)) {
    throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Supply a valid Idempotency-Key.');
  }
}

interface ProjectPersistenceRecord {
  id: string;
  title: string;
  createdAt: Date;
}

export function productIntelligenceInput(jobId: string, product: PublicDto['Product']): AiDto['ProductIntelligenceInput'] {
  const input: PublicDto['ProductInput'] = {
    name: product.name,
    brand: product.brand,
    category: product.category,
    description: product.description,
    ...(product.sourceUrl ? { sourceUrl: product.sourceUrl } : {}),
    ...(product.productType ? { productType: product.productType } : {}),
    benefits: product.benefits,
    ingredients: product.ingredients,
    claims: product.claims,
    ...(product.targetAudience ? { targetAudience: product.targetAudience } : {}),
  };
  const result = { taskId: jobId, input };
  validateContract('ProductIntelligenceInput', result);
  return result;
}

function assertEvidenceBackedFacts(input: AiDto['ProductIntelligenceInput'], output: AiDto['ProductIntelligenceResult']) {
  const supplied = input.input;
  const onlySupplied = (values: string[], allowed: string[] | undefined) => values.every(value => (allowed ?? []).includes(value));
  if (!onlySupplied(output.facts.benefits, supplied.benefits)
    || !onlySupplied(output.facts.ingredients, supplied.ingredients)
    || !onlySupplied(output.facts.claims, supplied.claims)
    || !output.facts.usps.every(value => [...(supplied.benefits ?? []), ...(supplied.claims ?? [])].includes(value))
    || output.facts.useCases.length > 0
    || (output.facts.productType && output.facts.productType !== supplied.productType)
    || (output.facts.targetAudience && output.facts.targetAudience !== supplied.targetAudience)) {
    throw new AppError(422, 'AI_UNSUPPORTED_FACT', 'Product Intelligence output contains a fact not supported by Product input.');
  }
}

export class ProductProfileApplicationService {
  private working = false;
  private readonly source: ProviderSource<ProductIntelligenceProvider>;
  private readonly closeRoute?: (runId: string, latencyMs: number) => Promise<void>;

  constructor(
    private readonly foundation: FoundationRepository,
    private readonly profiles: ProductProfileRepository,
    private readonly provider: ProductIntelligenceProvider | ProviderSource<ProductIntelligenceProvider>,
    private readonly route?: ProviderRoute<ProductIntelligenceProvider>,
    routeOptions?: { readonly close?: (runId: string, latencyMs: number) => Promise<void> },
  ) {
    this.source = isProviderSource(provider) ? provider : fixedProviderSource(provider, route?.backups);
    this.closeRoute = route?.close ?? routeOptions?.close;
  }

  async createProject(ownerUserId: string, key: string, request: PublicDto['CreateProjectRequest']) {
    validateContract('CreateProjectRequest', request);
    assertIdempotencyKey(key);
    try {
      const result = await this.foundation.createProject({ ownerUserId, idempotencyKey: key, title: request.name });
      const row = result.value as ProjectPersistenceRecord;
      return { id: row.id, name: row.title, createdAt: row.createdAt.toISOString() } satisfies PublicDto['Project'];
    } catch (error) {
      if (error instanceof PersistenceConflictError) {
        throw new AppError(409, error.code, 'Request conflicts with existing state.', { cause: error });
      }
      throw error;
    }
  }

  async getProject(ownerUserId: string, projectId: string) {
    const row = await this.foundation.findOwnedProject(projectId, ownerUserId) as ProjectPersistenceRecord | undefined;
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    return { id: row.id, name: row.title, createdAt: row.createdAt.toISOString() } satisfies PublicDto['Project'];
  }

  async putProduct(ownerUserId: string, projectId: string, input: PublicDto['ProductInput']) {
    validateContract('ProductInput', input);
    await this.getProject(ownerUserId, projectId);
    const product = await this.profiles.putProduct(projectId, ownerUserId, input);
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    return productDto(product);
  }

  async getProduct(ownerUserId: string, projectId: string) {
    const product = await this.profiles.getOwnedProductByProject(projectId, ownerUserId);
    if (!product?.name || !product.brand || !product.description) {
      throw new AppError(404, 'NOT_FOUND', 'Product information not found.');
    }
    return productDto(product);
  }

  async updateProduct(ownerUserId: string, productId: string, input: PublicDto['UpdateProductRequest']) {
    validateContract('UpdateProductRequest', input);
    const product = await this.profiles.updateProduct(productId, ownerUserId, input);
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    validateContract('Product', product);
    return productDto(product);
  }

  async startGeneration(ownerUserId: string, productId: string, key: string, input: PublicDto['GenerateProductProfileRequest']) {
    validateContract('GenerateProductProfileRequest', input);
    assertIdempotencyKey(key);
    const product = await this.profiles.getOwnedProduct(productId, ownerUserId);
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    try {
      const { value } = await this.profiles.createProductProfileJob({ projectId: product.projectId, productId,
        idempotencyKey: key, reason: input.reason });
      const accepted: PublicDto['JobAccepted'] = {
        jobId: value.id,
        statusUrl: `/api/v1/jobs/${value.id}`,
        simulated: this.source.simulationFor ? await this.source.simulationFor(value.id) : this.source.simulated,
      };
      return accepted;
    } catch (error) {
      if (error instanceof PersistenceConflictError) {
        throw new AppError(409, error.code, 'Request conflicts with existing state.', { cause: error });
      }
      throw error;
    }
  }

  async getState(ownerUserId: string, projectId: string): Promise<PublicDto['ProductProfileState']> {
    const product = await this.profiles.getOwnedProductByProject(projectId, ownerUserId);
    if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    const [profile, job] = await Promise.all([
      this.profiles.getLatestProfileByProject(projectId, ownerUserId),
      this.profiles.getLatestProductProfileJob(projectId, ownerUserId),
    ]);
    return {
      product: productDto(product),
      ...(profile ? { profile: profileDto(profile) } : {}),
      ...(job ? { job: jobDto(job) } : {}),
    };
  }

  async getProfile(ownerUserId: string, profileId: string) {
    const profile = await this.profiles.getOwnedProfile(profileId, ownerUserId);
    if (!profile) throw new AppError(404, 'NOT_FOUND', 'Product Profile not found.');
    return profileDto(profile);
  }

  async confirmProfile(ownerUserId: string, profileId: string) {
    try {
      const profile = await this.profiles.confirmProfile(profileId, ownerUserId);
      if (!profile) throw new AppError(404, 'NOT_FOUND', 'Product Profile not found.');
      return profileDto(profile);
    } catch (error) {
      if (error instanceof ProductProfileConfirmationError)
        throw new AppError(409, 'SCRIPT_GENERATION_ACTIVE', 'Control Script generation is active.');
      throw error;
    }
  }

  async getJob(ownerUserId: string, jobId: string) {
    const job = await this.profiles.getOwnedProductProfileJob(jobId, ownerUserId);
    if (!job) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
    return jobDto(job);
  }

  async retryJob(ownerUserId: string, jobId: string) {
    try {
      const job = await this.profiles.requeueProductProfileJob(jobId, ownerUserId);
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
      return jobDto(job);
    } catch (error) {
      if (error instanceof ProductProfileJobStateError && error.code === 'JOB_NOT_RETRYABLE') {
        throw new AppError(409, 'JOB_NOT_RETRYABLE', 'This job cannot be retried.');
      }
      throw error;
    }
  }

  async cancelJob(ownerUserId: string, jobId: string) {
    try {
      const job = await this.profiles.cancelProductProfileJob(jobId, ownerUserId);
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Job not found.');
      return jobDto(job);
    } catch (error) {
      if (error instanceof ProductProfileJobStateError && error.code === 'JOB_NOT_CANCELLABLE') {
        throw new AppError(409, 'JOB_NOT_CANCELLABLE', 'This job cannot be cancelled.');
      }
      throw error;
    }
  }

  async recoverInterruptedJobs() {
    return this.profiles.recoverInterruptedProductProfileJobs();
  }

  async processNext(): Promise<boolean> {
    if (this.working) return false;
    this.working = true;
    try {
      const job = await this.profiles.claimNextProductProfileJob();
      if (!job) return false;
      const product = await this.profiles.getProductForJob(job.productId, job.projectId);
      if (!product) {
        await this.profiles.failProductProfileJob(job, undefined, 'PRODUCT_NOT_FOUND', 'Product no longer exists.', false, 0);
        return true;
      }
      const input = productIntelligenceInput(job.id, productDto(product));
      let runId: string | undefined;
      let startedAt = performance.now();
      try {
        const selection = await this.source.acquire(job.id);
        const route: ProviderRoute<ProductIntelligenceProvider> | undefined = selection.routed
          ? { backups: selection.backups, close: this.closeRoute ?? (async () => {}) }
          : undefined;
        const { output, descriptor } = await dispatchProvider(selection.primary, route, async (provider, started) => {
          runId = undefined;
          const run = await this.profiles.createProductIntelligenceRun(job, input, provider.descriptor);
          runId = run.id;
          started(run.id);
          startedAt = performance.now();
          return { output: await executeValidatedProductIntelligence(provider, input), descriptor: provider.descriptor };
        });
        if (!runId) throw new Error('Missing Product Intelligence run.');
        if (output.taskId !== job.id || !isDeepStrictEqual(
          [output.facts.name, output.facts.brand, output.facts.category],
          [product.name, product.brand, product.category],
        )) throw new AppError(422, 'AI_IDENTITY_MISMATCH', 'Product Intelligence output does not match the Product.');
        assertEvidenceBackedFacts(input, output);
        if (output.provenance.provider !== descriptor.provider || (selection.routed && output.provenance.modelVersion !== descriptor.modelVersion)
          || output.provenance.simulated !== descriptor.simulated) {
          throw new AppError(422, 'AI_PROVENANCE_MISMATCH', 'Provider provenance does not match the configured adapter.');
        }
        await this.profiles.completeProductProfile({ jobId: job.id, aiRunId: runId, output,
          latencyMs: Math.max(0, Math.round(performance.now() - startedAt)) });
      } catch (error) {
        if (isProviderUnavailableCredentialError(error)) {
          await this.profiles.failProductProfileJob(
            job,
            undefined,
            'AI_PROVIDER_NOT_CONFIGURED',
            'AI provider credentials are not configured.',
            true,
            Math.max(0, Math.round(performance.now() - startedAt)),
          );
          return true;
        }
        const final = error instanceof ContractViolation || error instanceof AppError
          || error instanceof ProductIntelligenceOutputError || error instanceof ProductIntelligenceConfigurationError;
        const code = error instanceof ContractViolation ? 'AI_SCHEMA_INVALID'
          : error instanceof AppError ? error.code
            : error instanceof ProductIntelligenceOutputError ? 'AI_OUTPUT_MALFORMED'
              : error instanceof ProductIntelligenceConfigurationError ? 'AI_PROVIDER_CONFIGURATION'
                : 'AI_PROVIDER_ERROR';
        await this.profiles.failProductProfileJob(job, runId, code,
          final ? 'Product Intelligence output was rejected.' : 'Product Intelligence provider is temporarily unavailable.',
          !final, Math.max(0, Math.round(performance.now() - startedAt)));
      }
      return true;
    } finally {
      this.working = false;
    }
  }
}
