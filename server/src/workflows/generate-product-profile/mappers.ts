import type { components } from '../../../../contracts/generated/public';
import type { ProductInformationRecord, ProductProfileJobRecord, ProductProfileRecord } from '../../modules/product-profile/repository';

type Dto = components['schemas'];

export function productDto(product: ProductInformationRecord): Dto['Product'] {
  return { ...product };
}

export function profileDto(profile: ProductProfileRecord): Dto['ProductProfile'] {
  return {
    id: profile.id,
    projectId: profile.projectId,
    productId: profile.productId,
    version: profile.version,
    facts: profile.facts,
    provenance: profile.provenance,
    status: profile.status,
    ...(profile.confirmedAt ? { confirmedAt: profile.confirmedAt } : {}),
  };
}

export function jobDto(job: ProductProfileJobRecord): Dto['Job'] {
  const base: Dto['Job'] = {
    id: job.id,
    projectId: job.projectId,
    state: job.status,
    attempt: job.attempt,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
  if (job.stage) base.stage = job.stage;
  if (job.status === 'SUCCEEDED' && job.result) {
    base.result = job.result;
  }
  if (['FAILED_RETRYABLE', 'FAILED_FINAL'].includes(job.status) && job.errorCode) {
    base.error = {
      code: job.errorCode,
      message: job.errorMessage ?? 'Product Profile generation failed.',
      details: {},
      requestId: `job_${job.id}`,
      retryable: job.status === 'FAILED_RETRYABLE',
    };
  }
  return base;
}
