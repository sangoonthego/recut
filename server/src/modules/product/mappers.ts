import type { components } from '../../../../contracts/generated/public';
import type { ProfileRecord, ProjectRecord } from '../job/repository';

// Owner identity and persistence naming never escape in public DTOs.
export function projectResponse(record: ProjectRecord): components['schemas']['Project'] {
  return { id: record.id, name: record.title, createdAt: record.createdAt };
}
export function profileResponse(record: ProfileRecord): components['schemas']['ProductProfile'] {
  return { id: record.id, projectId: record.projectId, productId: record.projectId, version: record.revision,
    facts: record.analysis, provenance: record.provenance, status: 'draft' };
}
