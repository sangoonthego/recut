import type { components } from '../../../../contracts/generated/public';

type Dto = components['schemas'];
/** Conservative stale-source diagnostic, not an atomic server input-version proof. */
export function profilePredatesProduct(state: Dto['ProductProfileState'] | undefined) {
  return Boolean(state?.profile && Date.parse(state.product.updatedAt) > Date.parse(state.profile.provenance.createdAt));
}
export function profileMatchesJob(state: Dto['ProductProfileState'], job: Dto['Job'], productId: string) {
  const profile = state.profile;
  return !profilePredatesProduct(state) && job.state === 'SUCCEEDED' && job.result?.kind === 'PRODUCT_PROFILE'
    && state.product.id === productId && state.product.projectId === job.projectId
    && state.job?.id === job.id && state.job.projectId === job.projectId && state.job.state === 'SUCCEEDED'
    && state.job.result?.kind === job.result.kind
    && state.job.result.id === job.result.id && state.job.result.version === job.result.version
    && profile?.projectId === job.projectId && profile.productId === productId
    && profile.id === job.result.id && profile.version === job.result.version;
}
export function sameApprovedProfile(actual: Dto['ProductProfile'] | undefined, expected: Dto['ProductProfile']) {
  return actual?.status === 'approved' && actual.id === expected.id && actual.version === expected.version
    && actual.projectId === expected.projectId && actual.productId === expected.productId;
}
export function profileStateIsCurrent(state: Dto['ProductProfileState'] | undefined, projectId: string) {
  const profile = state?.profile;
  return Boolean(state && profile && state.product.projectId === projectId && profile.projectId === projectId
    && profile.productId === state.product.id && profile.status !== 'superseded' && !profilePredatesProduct(state)
    && (!state.job || profileMatchesJob(state, state.job, state.product.id)));
}
