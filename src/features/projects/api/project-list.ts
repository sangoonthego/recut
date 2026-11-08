import type { components } from '../../../../contracts/generated/public';
import { publicClient } from '@/api/client';

export type SavedProject = components['schemas']['ProjectListItem'];

export function listSavedProjects(search: string, cursor: string | null, signal?: AbortSignal) {
  return publicClient('get', '/api/v1/projects', {
    query: { ...(search ? { q: search } : {}), ...(cursor ? { cursor } : {}) }, signal,
  });
}

const stepPaths: Record<SavedProject['resumeStep'], string> = {
  product: 'product',
  'creative-setup': 'creative-settings',
  'creative-angle': 'angles',
  'control-script': 'script',
};

export const savedProjectPath = (project: SavedProject) =>
  `/app/projects/${encodeURIComponent(project.id)}/${stepPaths[project.resumeStep]}`;

export const savedProjectStageLabel: Record<SavedProject['resumeStep'], string> = {
  product: 'Product',
  'creative-setup': 'Creative Setup',
  'creative-angle': 'Creative Angle',
  'control-script': 'Control Script',
};
