import type { components } from '../../../../contracts/generated/public';

type Dto = components['schemas'];
type State = Dto['ControlScriptState'];
type Script = Dto['ControlScript'];

export function scriptStateOwned(state: State | undefined, projectId: string): state is State {
  return Boolean(state && state.projectId === projectId
    && (!state.script || state.script.projectId === projectId)
    && (!state.approvedScript || state.approvedScript.projectId === projectId)
    && (!state.job || state.job.projectId === projectId));
}

export function sameScriptContext(a: Script['context'] | undefined, b: Script['context'] | undefined): boolean {
  return Boolean(a && b && a.profileId === b.profileId && a.profileVersion === b.profileVersion
    && a.setupId === b.setupId && a.setupVersion === b.setupVersion && a.angleId === b.angleId
    && a.angleBatch === b.angleBatch && a.angleGenerationId === b.angleGenerationId
    && a.contextDigest === b.contextDigest);
}

export function currentScript(state: State | undefined, projectId: string): Script | undefined {
  if (!scriptStateOwned(state, projectId) || !state.contextCurrent || !state.script
    || !sameScriptContext(state.script.context, state.currentContext)
    || state.script.status === 'superseded') return undefined;
  return state.script;
}

export function currentApprovedScript(state: State | undefined, projectId: string): Script | undefined {
  if (!scriptStateOwned(state, projectId) || !state.controlledVariantsReady || !state.approvedScript
    || state.approvedScript.status !== 'approved'
    || !sameScriptContext(state.approvedScript.context, state.currentContext)) return undefined;
  return state.approvedScript;
}

export function activeScriptJob(state: State | undefined, projectId: string): boolean {
  return scriptStateOwned(state, projectId) && ['QUEUED', 'RUNNING'].includes(state.job?.state ?? '');
}

export function awaitingScriptArtifact(state: State | undefined, projectId: string): boolean {
  return scriptStateOwned(state, projectId) && state.job?.state === 'SUCCEEDED'
    && state.job.result?.kind === 'CONTROL_SCRIPT' && state.script?.jobId !== state.job.id;
}
