import type { components } from '../../../../contracts/generated/public';
type SetupState = components['schemas']['CreativeSetupState'];
type Setup = components['schemas']['CreativeSetup'];

export function setupStateMatchesProject(state: SetupState | undefined, projectId: string) {
  return state?.projectId === projectId && (!state.setup || state.setup.projectId === projectId);
}
export function approvedSetupMatches(actual: Setup | undefined, expected: Pick<Setup, 'id' | 'version' | 'projectId'>) {
  return actual?.status === 'approved' && actual.id === expected.id && actual.version === expected.version
    && actual.projectId === expected.projectId;
}
