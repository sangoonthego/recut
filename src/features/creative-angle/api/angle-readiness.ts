import type { components } from '../../../../contracts/generated/public';
import { sameJsonSnapshot } from '../model/snapshot-equality';

type Dto = components['schemas'];
export function angleContextOwned(state: Dto['CreativeAngleState'] | undefined, projectId: string) {
  return Boolean(state && state.projectId === projectId && state.profile.projectId === projectId
    && state.setup.projectId === projectId && state.profile.status === 'approved' && state.setup.status === 'approved');
}
export function sameAngleContext(actual: Dto['CreativeAngleState'] | undefined, expected: Dto['CreativeAngleState']) {
  return angleContextOwned(actual, expected.projectId) && actual?.profile.id === expected.profile.id
    && actual.profile.productId === expected.profile.productId && actual.profile.version === expected.profile.version
    && actual.setup.id === expected.setup.id && actual.setup.version === expected.setup.version;
}
export function angleBatchCurrent(state: Dto['CreativeAngleState'] | undefined, projectId: string) {
  if (!state || !angleContextOwned(state, projectId) || !state.contextCurrent || state.candidates.length !== 3) return false;
  const first = state.candidates[0];
  if (new Set(state.candidates.map(a => a.id)).size !== 3
    || new Set(state.candidates.map(a => a.position)).size !== 3) return false;
  if (!state.candidates.every(a => a.projectId === projectId && a.profileId === state.profile.id
    && a.setupId === state.setup.id && a.generationId === first.generationId && a.batch === first.batch
    && a.position >= 1 && a.position <= 3)) return false;
  return !state.job || state.job.projectId === projectId && state.job.id === first.generationId
    && state.job.state === 'SUCCEEDED' && state.job.result?.kind === 'CREATIVE_ANGLE_SET'
    && state.job.result.version === first.batch
    && state.candidates.some(a => a.id === state.job?.result?.id);
}
export function confirmedAngle(state: Dto['CreativeAngleState'] | undefined, projectId: string) {
  if (!angleBatchCurrent(state, projectId) || !state?.controlScriptReady) return undefined;
  const selected = state.candidates.filter(a => a.status === 'selected');
  return selected.length === 1 && state.candidates.every(a => a.status === 'selected' || a.status === 'rejected')
    ? selected[0] : undefined;
}
export function sameAngleIdentity(actual: Dto['CreativeAngle'] | undefined, expected: Dto['CreativeAngle']) {
  return actual?.id === expected.id && actual.projectId === expected.projectId
    && actual.profileId === expected.profileId && actual.setupId === expected.setupId
    && actual.generationId === expected.generationId && actual.batch === expected.batch && actual.position === expected.position
    && actual.provenance.inputDigest === expected.provenance.inputDigest
    && sameJsonSnapshot(actual.candidate, expected.candidate);
}
export function sameSelectedAngle(actual: Dto['CreativeAngle'] | undefined, expected: Dto['CreativeAngle']) {
  return actual?.status === 'selected' && sameAngleIdentity(actual, expected);
}
