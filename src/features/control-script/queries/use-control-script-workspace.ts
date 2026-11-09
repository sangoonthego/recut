import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { components } from '../../../../contracts/generated/public';
import { PublicApiError } from '@/api/client';
import { activeScriptJob, awaitingScriptArtifact, currentApprovedScript, currentScript, sameScriptContext,
  scriptStateOwned } from '../api/script-readiness';
import { sameJsonValue } from '../model/json-equality';
import { moveScene, removeScene, splitScene } from '../model/scene-operations';
import { useConfirmControlScript, useControlScriptState, useGenerateControlScript,
  useSaveControlScript, useScriptJobAction } from './control-script-hooks';

type Dto = components['schemas'];
type Scene = Dto['ControlScriptScene'];
type Script = Dto['ControlScript'];
type Draft = { id: string; revision: number; contextDigest: string; title: string; scenes: Scene[]; dirty: boolean };

function draftFrom(script: Script): Draft {
  return { id: script.id, revision: script.revision, contextDigest: script.context.contextDigest,
    title: script.content.title, scenes: structuredClone(script.content.scenes), dirty: false };
}

export function useControlScriptWorkspace(projectId: string) {
  const [search, setSearch] = useSearchParams();
  const acceptedJobId = search.get('scriptJob');
  const state = useControlScriptState(projectId, acceptedJobId);
  const generate = useGenerateControlScript(projectId);
  const save = useSaveControlScript(projectId);
  const confirm = useConfirmControlScript(projectId);
  const jobAction = useScriptJobAction(projectId);
  const [draft, setDraft] = useState<Draft>();
  const [operationError, setOperationError] = useState<unknown>();
  const generationKey = useRef<{ contextDigest: string; key: string }>();
  const busy = useRef(false);
  const alive = useRef(true);
  const contextRef = useRef(projectId); contextRef.current = projectId;
  const isCurrent = () => alive.current && contextRef.current === projectId;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    setDraft(undefined);
    setOperationError(undefined);
    generationKey.current = undefined;
  }, [projectId]);

  const data = scriptStateOwned(state.data, projectId) ? state.data : undefined;
  const loadError = state.data && !data ? new PublicApiError({ code: 'BAD_RESPONSE' }) : state.error;
  const script = currentScript(data, projectId);
  const approved = currentApprovedScript(data, projectId);
  const referenceMismatch = Boolean(acceptedJobId && (data?.job?.id !== acceptedJobId
    || data.job.state === 'SUCCEEDED' && data.script?.jobId !== acceptedJobId));
  const activeJob = activeScriptJob(data, projectId);
  const awaitingArtifact = awaitingScriptArtifact(data, projectId);
  const conflict = Boolean(draft && (!script || draft.id !== script.id || draft.revision !== script.revision
    || draft.contextDigest !== script.context.contextDigest));
  const mutationPending = generate.isPending || save.isPending || confirm.isPending || jobAction.isPending;
  const canGenerate = Boolean(data?.currentContext && !activeJob && data.job?.state !== 'FAILED_RETRYABLE'
    && !awaitingArtifact && !draft?.dirty && !referenceMismatch && !mutationPending);
  const canSave = Boolean(draft?.dirty && !conflict && script && !activeJob && !awaitingArtifact && !referenceMismatch && !mutationPending);
  const canConfirm = Boolean(script?.status === 'draft' && draft && !draft.dirty && !conflict
    && !activeJob && !awaitingArtifact && !referenceMismatch && !mutationPending);

  useEffect(() => {
    setDraft(previous => {
      if (!script) return previous?.dirty ? previous : undefined;
      if (previous?.id === script.id && previous.revision === script.revision
        && previous.contextDigest === script.context.contextDigest) return previous;
      return previous?.dirty ? previous : draftFrom(script);
    });
  }, [script]);

  const fresh = async () => {
    const result = await state.refetch();
    if (result.error) throw result.error;
    if (!scriptStateOwned(result.data, projectId)) throw new PublicApiError({ code: 'BAD_RESPONSE' });
    return result.data;
  };

  const runGeneration = async () => {
    if (busy.current || !canGenerate || !data?.currentContext) return;
    busy.current = true; setOperationError(undefined);
    try {
      const before = await fresh();
      if (!isCurrent()) return;
      if (!before.currentContext || !sameScriptContext(before.currentContext, data.currentContext)
        || activeScriptJob(before, projectId) || awaitingScriptArtifact(before, projectId)
        || before.job?.state === 'FAILED_RETRYABLE'
        || acceptedJobId && before.job?.id !== acceptedJobId) throw new PublicApiError({ code: 'SCRIPT_CONTEXT_STALE' });
      const digest = before.currentContext.contextDigest;
      if (generationKey.current?.contextDigest !== digest) generationKey.current = { contextDigest: digest, key: crypto.randomUUID() };
      const accepted = await generate.mutateAsync(generationKey.current.key);
      if (!isCurrent()) return;
      if (!accepted.jobId || !accepted.statusUrl.endsWith(`/jobs/${accepted.jobId}`)) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      generationKey.current = undefined;
      setSearch(previous => { const next = new URLSearchParams(previous); next.set('scriptJob', accepted.jobId); return next; }, { replace: true });
      await fresh();
    } catch (error) { if (isCurrent()) setOperationError(error); }
    finally { busy.current = false; }
  };

  const updateTitle = (title: string) => setDraft(previous => previous && { ...previous, title,
    dirty: !script || title !== script.content.title || !sameJsonValue(previous.scenes, script.content.scenes) });
  const updateScene = (index: number, patch: Partial<Scene>) => setDraft(previous => {
    if (!previous) return previous;
    const scenes = previous.scenes.map((scene, i) => {
      if (i !== index) return scene;
      const next = { ...scene, ...patch };
      if (Object.prototype.hasOwnProperty.call(patch, 'cameraDirection') && patch.cameraDirection === undefined)
        delete next.cameraDirection;
      return next;
    });
    return { ...previous, scenes, dirty: !script || previous.title !== script.content.title
      || !sameJsonValue(scenes, script.content.scenes) };
  });
  const changeScenes = (operation: (scenes: Scene[]) => Scene[] | undefined) => setDraft(previous => {
    if (!previous) return previous;
    const scenes = operation(previous.scenes);
    if (!scenes) return previous;
    return { ...previous, scenes, dirty: !script || previous.title !== script.content.title
      || !sameJsonValue(scenes, script.content.scenes) };
  });
  const split = (index: number) => changeScenes(scenes => splitScene(scenes, index, crypto.randomUUID()));
  const remove = (index: number) => changeScenes(scenes => removeScene(scenes, index));
  const move = (index: number, offset: -1 | 1) => changeScenes(scenes => moveScene(scenes, index, offset));
  const discard = () => { setDraft(script ? draftFrom(script) : undefined); setOperationError(undefined); };
  const clearJobReference = () => setSearch(previous => {
    const next = new URLSearchParams(previous); next.delete('scriptJob'); return next;
  }, { replace: true });

  const saveDraft = async () => {
    if (busy.current || !canSave || !draft || !script) return;
    busy.current = true; setOperationError(undefined);
    try {
      const before = await fresh();
      if (!isCurrent()) return;
      const latest = currentScript(before, projectId);
      if (!latest || activeScriptJob(before, projectId) || awaitingScriptArtifact(before, projectId) || latest.id !== draft.id
        || latest.revision !== draft.revision || latest.context.contextDigest !== draft.contextDigest
        || acceptedJobId && before.job?.id !== acceptedJobId) throw new PublicApiError({ code: 'SCRIPT_REVISION_CONFLICT' });
      const response = await save.mutateAsync({ scriptId: draft.id,
        body: { expectedRevision: draft.revision, title: draft.title, scenes: draft.scenes } });
      if (!isCurrent()) return;
      if (response.projectId !== projectId || response.status !== 'draft'
        || !sameScriptContext(response.context, latest.context)) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      const after = await fresh();
      if (!isCurrent()) return;
      const saved = currentScript(after, projectId);
      if (!saved || saved.id !== response.id || saved.revision !== response.revision
        || !sameJsonValue(saved.content.scenes, draft.scenes)
        || saved.content.title !== draft.title) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      setDraft(draftFrom(saved));
    } catch (error) { if (isCurrent()) setOperationError(error); }
    finally { busy.current = false; }
  };

  const confirmDraft = async () => {
    if (busy.current || !canConfirm || !draft || !script) return;
    busy.current = true; setOperationError(undefined);
    try {
      const before = await fresh();
      if (!isCurrent()) return;
      const latest = currentScript(before, projectId);
      if (!latest || latest.status !== 'draft' || activeScriptJob(before, projectId) || awaitingScriptArtifact(before, projectId)
        || latest.id !== draft.id || latest.revision !== draft.revision
        || latest.context.contextDigest !== draft.contextDigest
        || acceptedJobId && before.job?.id !== acceptedJobId) throw new PublicApiError({ code: 'SCRIPT_REVISION_CONFLICT' });
      const response = await confirm.mutateAsync({ scriptId: draft.id, expectedRevision: draft.revision });
      if (!isCurrent()) return;
      if (response.id !== draft.id || response.projectId !== projectId || response.status !== 'approved'
        || response.revision !== draft.revision) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      const after = await fresh();
      if (!isCurrent()) return;
      const approvedLatest = currentApprovedScript(after, projectId);
      if (!approvedLatest || approvedLatest.id !== response.id || approvedLatest.revision !== response.revision)
        throw new PublicApiError({ code: 'BAD_RESPONSE' });
      setDraft(draftFrom(approvedLatest));
    } catch (error) { if (isCurrent()) setOperationError(error); }
    finally { busy.current = false; }
  };

  const runJobAction = async (action: 'retry' | 'cancel') => {
    if (busy.current || referenceMismatch || !data?.job) return;
    const expectedId = data.job.id;
    busy.current = true; setOperationError(undefined);
    try {
      const before = await fresh();
      if (!isCurrent()) return;
      if (before.job?.id !== expectedId || acceptedJobId && acceptedJobId !== expectedId
        || !(action === 'retry' ? before.job.state === 'FAILED_RETRYABLE'
          : ['QUEUED', 'FAILED_RETRYABLE'].includes(before.job.state))) throw new PublicApiError({ code: 'SCRIPT_CONTEXT_STALE' });
      const result = await jobAction.mutateAsync({ jobId: expectedId, action });
      if (!isCurrent()) return;
      if (result.id !== expectedId || result.projectId !== projectId) throw new PublicApiError({ code: 'BAD_RESPONSE' });
      await fresh();
    } catch (error) { if (isCurrent()) setOperationError(error); }
    finally { busy.current = false; }
  };

  return { state, data, loadError, script, approved, draft, conflict, referenceMismatch, activeJob, awaitingArtifact,
    canGenerate, canSave, canConfirm, mutationPending, operationError,
    runGeneration, updateTitle, updateScene, split, remove, move, discard, clearJobReference, saveDraft, confirmDraft, runJobAction };
}
